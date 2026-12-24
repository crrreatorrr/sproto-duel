# Checking an online duel (`check/<sim version>.js`)

The hub can play a finished online duel again and see for itself who won. It needs two things: the **record** it
wrote while the match ran, and the **check file** of the simulation the host's page ran. The check file comes with
every web build. No page loads it.

The hub's side is not built yet. This page is the format it builds against. `MatchRecorder` in `src/check/record.ts`
is a working recorder to copy from, and the stand-in hub `src/net/FakeArenaServer.ts` shows where it is called.

## The check file

```js
const { check } = await import('/srv/play/sproto-duel/releases/<release>/check/<sim version>.js');
check(record) // -> { passed, winnerSeat, ticks, reason }
```

- `passed`: both seats' inputs lead from the hub's seed to the end of the match, and the rest of the record agrees.
- `winnerSeat`: who won the replayed match, 0 or 1. `null` for a draw, and whenever `passed` is false.
- `ticks`: how far the match was played again, 60 a second.
- `reason`: `null` when it passed, otherwise one of the texts below.
- It never throws, whatever it is given, and one answer does not depend on the ones before it.
- It is one CommonJS file without imports, about 0.35 MB, made by `scripts/build-check.mjs` from `src/check/server.ts`.
  `require()` and `import()` both find `check`.
- The file is named after the simulation (`DUEL_SIM_VERSION`, [SERVER-SIM.md](SERVER-SIM.md)). A change to `src/check`
  alone keeps the name, so take the file of the newest release that has it.

| `reason` | Meaning |
|---|---|
| `version` | The record names another simulation than this file |
| `player rejoined` | The host's connection broke, or a piece is missing |
| `not finished` | The pieces end before the match does |
| `inputs differ` | The guest's side is not what the hub passed on |
| `input not used` | Too much of the guest's input came in time and was played late or not at all |
| `late` | Input or a piece took longer than a bad connection explains |
| `too early` | A piece came before its ticks can have been played |
| `fingerprint differs` | The state a piece names is not the one of this match |
| `other winner` | The host's page reported another winner |
| `result differs` | The host's page reported another score |
| `bad record` | Not in the format below: a mistake in the program that wrote it |
| `error` | The check itself failed |

A match that is not confirmed proves nothing about the players: an honest pair with a very bad connection, or whose
browsers do not compute alike, looks the same.

The guest's RESULT is in the record but is not compared. When the two results differ and the record passes,
`winnerSeat` decides. The same goes for a match that is `disputed` because one RESULT never came (`no_result`): with
bots on uneven lines the host's was lost in 6 of 200 duels, because it came in a burst of more than four messages.
A hub that does not record loses it as often (5 of 200).

## What the hub and the pages say to each other

All of it is additive. `NET_VERSION` stays `2`: raising it would refuse every player whose page is still open from
before the release ("version mismatch") until they reload, and nothing here needs that.

| Message | New | Without it |
|---|---|---|
| HELLO (1) | `sim`: the page's simulation, 16 hex digits | An older page. As host: do not record |
| START (2) | `record: true`: this match is recorded, send the pieces | An older hub. The page sends no piece |
| PIECE (26) | Host to hub, once a second. Not passed on to the guest | Nothing to check: the match pays as today |
| OUTCOME (14) | `checking: true` on a disputed match that will be checked | The page shows what it shows today |

**The hub must say `record: true` in START, or it gets no pieces.** That is how a page knows an older hub, which
would count message 26 among the four messages a tick it takes from a player.

With `record: true` the host's page also takes every frame it is sent, however far ahead of the others. Without it,
it leaves out frames more than a minute ahead. The hub looks after that instead ("Which INPUT to pass on").

With `checking: true` the results page adds: "The server is checking this duel. If the replay confirms a winner, the
win counts."

## Message 26

The host's page sends one piece for every 60 sim ticks, right after the last of them:

```json
{ "n": 1, "i": ["AwAAAXQBQ3po2rGWmQAA", "AA=="], "g": [3674, 60], "h": "733d18b20af62ae8" }
```

- `n`: the piece's number from 0. Piece `n` holds the sim ticks `60 n` to `60 n + 59`.
- `i`: both seats' inputs by network seat, each a stream as in the input log ([SERVER-SIM.md](SERVER-SIM.md)).
- `g`: the guest frame behind each tick, as pairs of guest tick and number of ticks. `-1` is a tick for which no
  frame was there, `-2` one after the hub said that the guest left.
- `h`: a fingerprint of the match after the last of the 60 ticks, the seed and both staffs.

The ticks after the last whole piece are not sent. They are part of the 3.2 s pose after the last round, and the
check plays them itself. So nothing has to be sent when the match ends, and RESULT stays where it is. While the
host's connection is broken its pieces are lost, not sent again later.

## The record (format 1)

Plain JSON. Every field is required, others are ignored. `t` is always the number of hub ticks since START, 30 a
second (`tick - state.startedTick`).

| Field | What the hub writes |
|---|---|
| `format` | `1` |
| `sim` | `sim` of the host's HELLO |
| `seed`, `staffs`, `hostSeat` | As sent in START |
| `frames` | The guest's frames that were passed on to the host, as text (below) |
| `pieces` | Every PIECE of the host, in order: its `n`, `i`, `g` and `h`, and `t` when it came |
| `broken` | One `[seat, t]` whenever a seat leaves or joins again between START and the end |
| `results` | Each seat's RESULT, `{ winnerSeat, wins, rounds }`, or `null` |

Rules for the recorder:

- **Record a match only if the host's HELLO has a `sim`**, and say so in START, also in the START that a player gets
  who joins again.
- **Count message 26 apart** from the four messages a tick. Those are for input, snapshots, rounds and results: a
  piece must not push one of them out after a stall, and must not be lost to them. A second limit of a few pieces a
  tick is enough.
- Take PIECE from the host's seat only, while the match runs, up to 2,560 characters. The longest one a page can send
  is shorter. The first copy of a piece counts, and one with a lower number than the last is left out.
- Write down an INPUT at the moment it is **passed on**, and pass on only what was written down (next section). What
  was dropped (too long, too many, wrong phase) does not belong in the record.
- The guest sends every frame twice. The first copy counts.
- `broken` has no limit of its own; its entries count towards the 512 KB. A seat that joins with a new connection
  before the old one has closed gets an entry too.
- Stop at 512 KB of JSON text and keep nothing. The match pays as if it had not been recorded.
- Finish the record for the outcomes `verified`, `draw` and `disputed`. A record without pieces is
  none. The hub decides forfeits itself.
- A rematch is a match of its own, with a record of its own.
- Match id, accounts and names do not belong in the record.

### Which INPUT to pass on

The host's page plays from the frames it gets, and the check from the frames in the record, so the two must be the
same. In a match that is recorded, `MatchRecorder.input(t, body)` therefore decides about each INPUT as a whole:

- `true`: its frames are written down. Pass the message on as it came.
- `false`: nothing of it was. Drop it, and do not count it as a sign of life either (`guest_stalled`).

It says `false` when

- the body is not an object with a whole number `t` and a list `f`, or `f` is empty or not eight numbers a frame;
- a guest tick is not a whole number from 0 to 10<sup>12</sup>, or is 256 or more behind the newest one;
- the frames come faster than a page makes them. Each new frame counts 1, a gap in the ticks counts as many as are
  missing, but 40 at most, and 2.2 are taken off per hub tick. An INPUT that would bring the count above 120 is
  refused.

A page makes two frames per hub tick. In 310 bot duels, most of them over uneven lines with stalls of up to 9 s, none
of 1.3 million INPUTs was refused, and the count never went above 100. A refusal does not last: whoever sends at a
page's pace again is taken again within a second.

In a match that is not recorded nothing changes: every INPUT is passed on as before.

### The guest's frames as text

An INPUT's `f` holds eight numbers per frame: guest tick, move x, move z, facing, aim x, y, z, buttons
(`src/net/intent.ts`). As JSON they would be about four times as long as this.

- A **number** from 0 up is written in digits of 5 bits, lowest first, with the 64 letters of base64
  (`A` is 0, `/` is 63). Every digit but the last has 32 added.
- A **signed** number `v` is written as `2v`, a negative one as `-2v - 1`.
- A **header** stands before the new frames of a message: `8 * (hub ticks since the last header) + number of frames`.
  It covers 1 to 7 frames; more get another header.
- A **frame** is a mask and then the signed difference to the frame before for every bit that is set, in this order:
  1 aim x, 2 aim y, 4 aim z, 8 facing, 16 move x, 32 move z, 64 buttons, 128 guest tick. The guest tick's difference
  counts from the next tick, so it is normally 0 and has no bit. The frame before the first one has guest tick -1 and
  zeros.
- Clamp the aim to 50,000 either way first, and move and facing to their ranges, as the page does.

| Hub tick | `f` | New text |
|---|---|---|
| 2 | `[3619,0,0,32784,-3,116,-976,0, 3620,0,0,32758,2,125,-976,0]` | `SvEFoH/8BghgCmiHLKSzB` |
| 3 | the same two frames, then `3621,0,127,32758,2,125,-976,1, 3622,0,127,32758,2,125,-976,5` | `KgD+HCgCI` |

### Example

The first second of a duel; a real record has a piece for every second and some 100 KB of `frames`.

```json
{
  "format": 1,
  "sim": "74916ea3f019da06",
  "seed": 7,
  "staffs": ["duel_staff_nobu", "duel_staff_moonward"],
  "hostSeat": 0,
  "frames": "SvEFoH/8BghgCmiHLKSzBKLJR0BLQS7CKLNPuCLDGcKJOzCLCBFKLNI0CLEDbKJGlBJCFKLPH+CLKChCKLIBvBLBCUKLNMyCLSPpDKLROsDLCDPKLDBcJQjDKLJF+BLGBfKLLE8BLIBtBKLKCxBLLGiCKLKH5BJBIKLGBhBLDIYKLPFkDLIQtBKLDTOLGObKKCDJBMKLMPhCJLgCKLDOeLEGVKLFDcLGEbKLHPqBLMIlCKLDDaLHHsBKLUO3DLFEoBKLDCQLKL1BKLTD6DLGQrBKLIPnBLFKcKLIDrBJH0BKLEGhBLGFhB",
  "pieces": [
    { "t": 31, "n": 0, "i": ["AQAAAXP6MAAA", "AA=="], "g": [-1, 5, 3619, 55], "h": "f9fff88dda9f2711" }
  ],
  "broken": [],
  "results": [
    { "winnerSeat": 0, "wins": [2, 1], "rounds": 3 },
    { "winnerSeat": 0, "wins": [2, 1], "rounds": 3 }
  ]
}
```

## Limits

An honest match has to pass, so the check leaves room for bad connections. The numbers are `LIMITS` in
`src/check/server.ts`. They come from bots over simulated connections, not from people: look at the reasons that the
first live matches give before anything depends on them, and change them there.

The guest's input has to be in the match soon after the hub passed it on:

| Limit | Refused as |
|---|---|
| A frame that waits more than 3 s in a fight | `late` |
| More than 10 % of the fight's ticks with a frame that has waited over 1 s, unless the page is catching up at full speed | `input not used` |
| More than 3 presses, plus 3 % of the guest's, that did not get a tick of their own after the page had held with input waiting for 0.4 s | `input not used` |

A duel passes with jitter of 0.2 s, a third of the guest's messages lost, a guest whose line stalls for up to 3 s or
who drops out and returns, a host at 8 frames a second, and a host whose line is 0.35 s slow each way. It is not
confirmed when

- the host's page stands still for more than about three seconds during a fight, for example in a hidden tab;
- the host's connection breaks, even for a moment. What is sent into a dying connection is not known to the hub;
- the host's line stalls long and often. Bot duels that passed, of 60 each:

| The host's line stands still for | Passed |
|---|---|
| up to 1 s, once in 10 s | 60 |
| up to 1.5 s, once in 10 s | 59 |
| up to 1.5 s, once in 6 s | 58 |
| up to 2 s, once in 10 s | 40 |
| up to 1.5 s, once in 6 s, both players, with jitter of 0.2 s and a tenth of the guest's messages lost | 35 |

The check sees when the hub passed a frame on and when the match used it, but not why that took time. A host's line
that is slow and steady, up to about 0.8 s there and back, is confirmed, and so are short waits in which no press was
lost.

## Size and time

Measured with 15 bot duels of 146 to 248 s. The bots aim anew in every frame, which makes the text long; people have
not been measured.

| | Even line | Uneven lines |
|---|---|---|
| One message 26 | 185 bytes, longest 315 | 200 to 270 bytes, longest 545 |
| Message 26 per minute | 11 KB | 12 to 16 KB |
| Record per minute | 38 KB | 39 to 42 KB |

- The longest piece there can be is about 2.1 KB, below the 4,096 bytes of a socket message.
- The longest match the rules allow (514 s) makes a record of about 360 KB at 42 KB a minute. With every number
  new in every frame of the guest it was 110 KB a minute. Count how often the limit of 512 KB is reached.
- One check of such a duel took 22 to 66 ms, the first one in a new process 126 ms with loading the file. That was
  Node 22 on a development Mac, in the child process of the hub's worker with its limits.
- What the recorder costs in the hub's own JavaScript engine (goja) is not measured. Its state is plain numbers,
  strings, lists and one object used as a set.

## Building and testing

```bash
node scripts/build-check.mjs [folder]       # writes <folder>/check/<sim version>.js (default dist/, not committed)
npx vitest run src/check                    # whole duels through the stand-in hub, then the check
DUELS=200 npx vitest run src/check -t shaky # more of them, over uneven lines
```

`npm run build` puts the file into every web build. The duels are played by the sim's test bots
(`src/check/testing/duel.ts`) with the real host controller and both real sessions; the guest's drawing is left out.
