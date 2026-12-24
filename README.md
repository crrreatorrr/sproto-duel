# Sproto Duel

A third-person wizard duel. Pick a staff, face the boss gauntlet, and earn your spells one fight at a time.

Arena wizard duels in the browser. Quick Duel: best of three rounds against an AI wizard, 60–90
seconds a round. Boss Gauntlet: five long single-life boss fights, each boss with three stages and
a cinematic transformation between them, and every boss you beat teaches you its spell for good.
Three.js + TypeScript + Vite, Rapier for physics, Howler for audio. Everything is code.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:5173 and choose a sigil for **Quick Duel**, **Boss Gauntlet**, **Local Versus**, **Online Duel** or **Practice**. Each selection shows its setup and launch action. Use Left and Right to change the sigil, Tab to reach setup, and Enter to activate the focused control.

Open **Loadout** for a live preview of Wizard Sproto holding the equipped staff.
Picking a different staff in the rack changes the preview with a flash and a pop. The preview pauses
while hidden and is freed when a fight starts (`src/ui/TitleStaffPreview.ts`).

**Alien Ray Staff.** Beat Bront, Sproto Arcade's first boss: the hub grants the Breakwater Coin,
which unlocks this staff here (`src/staff/loadout.ts`). Its bolt, the Alien Ray, deals 3x damage
(12 instead of 4) at the stock fire rate, and flies as a big green ray (looks only; the hitbox is
the stock bolt's). On the staff the saucer spins, the cow turns in the tractor beam and the six rim
aliens hop in a stadium wave; the dome, beam and shaft lights glow and flare on each cast. Tuning:
`CONFIG.staffs.alien_ray`. The model is built from the Tripo source with Blender:
`tools/blender/alien_ray_staff.py` then `tools/blender/finish-staff.mjs` (usage at the top of the script).

**Character skins.** The Loadout screen's **Character** rack picks your look, next to the **Staff** rack.
Wizard Sproto is always there. Beating a boss in the Boss Gauntlet (a saved win) unlocks that boss's
first-stage look for every mode: Quick Duel, the Gauntlet, Local Versus (player 1) and online. The
double fight unlocks both Bitcoin Obama and The Midget. A skin is cosmetic only: your hitbox,
health, speed, spells and staff stats don't change, and the look is scaled to Sproto's height. A
boss look keeps its own props (phone, vape, gun), so the equipped staff isn't shown on it; its
stats still apply. Locked skins name the boss that unlocks them. God mode unlocks all of them for
the session. Online, your opponent still sees the default rival look: the protocol carries no
skin. The choice is saved in `localStorage` (`arcane-duel-skin`; `arcane-duel-skin@<playerId>` for a
hub account, which starts from the browser's choice, and the equipped staff likewise under
`arcane-duel-loadout@<playerId>`), and the beaten bosses are saved in
the campaign save's `defeated` list. Older saves fill it in from their progress. See
`src/campaign/skins.ts`.

**Items from the other games.** **Loadout > Items** lists what the hub account can wear here, and how to
get the rest: the Marina Anchor or The Gavel (18+, listed only for an account that said yes to that) in
place of the staff's model, and The Remote as TV static on your bolts (one still picture under reduced motion). The Duelist title, chosen in the
plaza, shows with your name on the health plate. All of them are looks, on in every mode: the staff keeps
its stats, bolt size and muzzles, and nothing of it reaches the fight's sim, its log, an online message or
a save. Only this screen draws them. The staff itself shows while a model loads or when it fails, and boss
skins hold no staff. The button is there when the hub has items (`items.v1`). The hub
side is `src/hub/sharedItems.ts`, the drawing `src/staff/itemLooks.ts` and `src/spells/boltLook.ts`;
`__duel.qa.runAll('items.')` plays the same fight with and without them in every mode and compares it.

```bash
npm run build      # typecheck + production build into dist/
npm run gen:audio  # regenerate the synthesized placeholder sounds
```

Open **More** for the Ticket balance and **Exchange Tickets**. The chip refreshes through the hub SDK
at most every 30 seconds and after wins or exchanges. It reads `--` without a hub session.

**Menu options.** Settings groups audio, controls, display and progress. Open **Controls** to change
bindings or dead zones, and **Display** for full screen. The main menu links directly to the Hub.
More holds the system shortcuts on the selection and pause screens. Boss cards, results, online
and Local Versus screens retain their system options bar.
Mid-fight, Main Menu and Hub ask first (online, leaving is a forfeit); elsewhere they leave at once.
Hub closes an online search first, then leaves through the hub SDK, or to the hub's URL when the
game was opened on its own. Full Screen uses the browser Fullscreen API (hidden where the browser
has none); Esc in full screen only leaves full screen, and the next Esc backs out or pauses as usual.
A tall menu scrolls inside itself, never the page.

**Controls** (Settings, Controls, Key & button bindings) shows every action's keys (a main and an alternate key) and controller
button, and remaps them: pick a slot, then press the new key or button (Esc or B cancels, Backspace
clears an alternate key). A key or button another action already uses swaps with it; Esc, N, 9, F9,
Enter and Tab keep their fixed jobs. It also has vibration, the left-stick dead zone and **Reset to
Defaults**. Changes apply at once and are saved in `localStorage` under `sproto-duel-controls`
(vibration stays in the Settings save). Remapping happens at the input layer
([src/input/controlPrefs.ts](src/input/controlPrefs.ts)): it rewrites the live key and button
lists the local seat reads, so the sim, replays and online play only ever see the same intents.

## Controls

| Input | Action |
|---|---|
| W A S D / arrows | Move |
| Mouse | Look and aim (click the game to capture the mouse) |
| Shift | Sprint (drains mana; runs dry, then needs to recover) |
| Space / F | Jump: hop the Ultimate's shockwave (feet clear at the wavefront) or onto crumbled pillar stumps. Cast freely in the air; no rolling until you land |
| C | Dodge roll, with brief invulnerability (1.2 s cooldown; a press up to 0.15 s early still rolls) |
| Left click / 1 | **Bolt**: fast, cheap, no cooldown, hold to fire (see Mana below) |
| Right click / 2 | **Blast**: slow big orb, area damage, 3 s cooldown |
| Q / 3 | **Shield**: blocks for 0.8 s. Raise it in the last 0.2 s before a hit to reflect the spell back, faster and stronger |
| E / 4 | **Stun**: beam that freezes the target for 1 s, 8 s cooldown. A stunned wizard takes 50% more damage, and its own hits that land while it is stunned deal 50% more |
| R / 5 | **Ultimate**: charged by dealing and taking damage. An arena-wide shockwave. Roll through it, hide behind a pillar, or shield to reduce it |
| Z X V G T | **Boss spells** once learned: Magic Carpet, Pump It, Vape Cloud, Lock-On, Hellfire Breath (see [Boss spells](#boss-spells)) |
| Esc / P | Pause |
| N twice | Send feedback: the game pauses and a small window takes a note and a screenshot (hub accounts only; an online fight keeps running). Also on the pause menu |
| Arrows / W S, Enter / Space, Esc | Menus: move, select, back (Esc on the pause menu resumes) |

**Practice.** The main menu's Practice is a playable tutorial against a training dummy: eight
short lessons (Bolt, mana, letting it refill, Blast, the roll, the Shield, the perfect reflect and
Golden Tickets), each finished by doing it. Nobody can be knocked out and there is no clock; Enter
skips a lesson, and the last one leads into a Quick Duel. It runs on the same sim as a real match
(Local Versus rules, the dummy's seat scripted by `src/tutorial`), and nothing is reported to the hub.

**Mana.** You have 160 and it comes back at 16 a second, without pausing when you spend. Holding
fire spends faster than that: a full bar is down to less than a Blast in about 12 seconds, and from
then on bolts leave at the regen rate (about three a second). Let go of fire for two seconds and
you can afford a Blast again. Sprinting spends mana and stops regen while you run. Tuning:
`CONFIG.wizard` (`maxMana`, `manaRegen`, `manaRegenDelay`).

The keyboard follows the layout every Sproto game and the hub share: WASD or the arrows move, Space
jumps, Shift runs, Esc pauses and backs out of menus. Space used to roll and F / C to jump; the roll
moved to C, the key right under the movement fingers, and F still jumps. The spells keep their keys
(and 1-5); the boss spells stay off the number row because 9 twice is the god-mode cheat.

### Touch

On a phone or tablet the game shows its own controls. Several fingers work at once: move, aim, fire
and cast another spell together.

| Touch | Action |
|---|---|
| Left thumb, anywhere on the left side | Move. The stick appears where the thumb lands; push past its edge to sprint |
| Drag on the right side | Camera |
| Hold the big Bolt button | **Bolt**. Drag the same finger to aim while firing |
| Blast, Shield, Stun, Ultimate buttons | The spells, with their cooldowns on the buttons |
| Jump, Roll buttons | Jump, dodge roll |
| Boss spell buttons | Shown once learned |
| Pause, at the top | Pause |
| Skip step (Practice) | Skips the lesson |

Settings has the look sensitivity, the button size and a left-handed layout. Touch only fills in the
same intents a keyboard or a pad does ([src/input/touch](src/input/touch)), so the sim, replays and
online play never know the difference. A finger is let go when the browser cancels it, and all of
them when the page loses focus or is hidden, the screen turns, or a menu opens. A solo fight pauses
when the page is hidden. On a touch laptop, going back to the mouse mid-fight shows "Click to resume":
a solo fight waits for the click, an online one runs on.
Landscape is roomier, but portrait works too.

**Graphics** (Settings, Display) is Auto, Low, Medium or High. High is the desktop look. Auto picks
High on a computer (a device whose main pointer is a mouse or trackpad, touch laptops included) and
stays there: only you can pick less. On a phone it picks a lighter level, drops another one for the
rest of the visit when a fight keeps running slowly, and goes back if that made it no faster
([src/render/quality.ts](src/render/quality.ts)).

### Controller

Any pad the browser reports in the "standard" mapping works (Xbox, PlayStation, Switch Pro), wired or
Bluetooth; press a button once so the browser exposes it. Keyboard and mouse keep working alongside it,
and the HUD and menu prompts switch to whichever device you used last (PlayStation glyphs for
DualShock/DualSense). With a controller the game never needs to capture the mouse.

| Xbox | PlayStation | Action |
|---|---|---|
| Left stick | Left stick | Move (analog) |
| Right stick | Right stick | Camera (with turn acceleration at the edge of the stick) |
| LS click (hold) | L3 (hold) | Sprint |
| RT (hold) | R2 (hold) | **Bolt** |
| LT | L2 | **Blast** |
| LB | L1 | **Shield** |
| RB | R1 | **Stun** |
| Y | △ | **Ultimate** |
| A | ✕ | Jump |
| B | ○ | Dodge roll |
| D-pad ← ↑ → ↓ | D-pad ← ↑ → ↓ | Boss spells: Magic Carpet, Pump It, Vape Cloud, Lock-On |
| X | □ | Boss spell: Hellfire Breath |
| Menu | Options | Pause / resume |
| D-pad or left stick, A, B | D-pad or left stick, ✕, ○ | Menus: move focus, select, back; left/right adjusts sliders |
| View, Home | Create, PS | Unused (Home belongs to the system) |

Why this layout: it is a third-person shooter, so the right thumb stays on the camera while the
fingers fire (RT bolt, LT blast) and defend (LB shield, RB stun); the thumb only leaves the stick for
the moves you make between shots (A jump, B roll, Y Ultimate). The D-pad holds the boss spells,
which you cast while the left stick keeps moving.

- **Hub to game and back without the keyboard.** Buttons held when a controller first appears (page
  load, coming from the hub, a reconnect, a seat taking over a pad in Local Versus) are ignored until
  released, so the A that picked the portal in the hub never presses anything here. Browsers hide a
  pad on a new page until it is pressed once; that first press is swallowed the same way. Hub is on
  every menu (mid-fight it asks first).
- **Menus.** The D-pad and the left stick move (auto-repeat after 0.35 s, then every 0.12 s), A
  selects, B goes back (Resume on the pause menu; nothing on the main menu and the results screens,
  so a roll mashed at the KO cannot skip them). On Online Duel's room code field, A starts typing
  with the pad: up/down picks the letter, left/right moves, X deletes, A finishes and moves on to
  Join Room, B stops typing.
- **Local Versus join screen.** A on a controller joins it as P2; with two or more controllers,
  Controller 1 is P1's and another one joins. A again (either side) starts; B unjoins P2, and B with
  nobody joined goes back to the main menu.
- Sticks use radial deadzones of 0.2 (left) and 0.15 (right), rescaled so motion starts smoothly
  from 0 (the shared Sproto convention, the same in the hub).

Settings has controller look sensitivity, a separate invert Y, aim assist strength and vibration.
Aim assist with a pad uses a wider cone than the mouse plus a gentle pull toward the opponent while
you move or aim near them. Deadzones, response curves, bindings, aim assist and rumble strengths are
in `CONFIG.gamepad` ([src/config.ts](src/config.ts)). Unplugging the pad mid-duel pauses the game.

Spells that collide in mid-air clash; the bigger spell survives, weakened by what it beat. The
ring of fire at the edge burns, and in the last 30 seconds it closes in. Pillars crumble after
enough hits.

The HUD shows each wizard's health, mana and Ultimate charge at the top (yours on the left), the
round timer and won rounds in the middle, and your spells with their cooldowns at the bottom (a
second row above them holds the boss spells you have learned). A golden mana bar with a countdown
chip means that wizard has a Golden Tickets boost. The plates, the clock and the spell rows sit on a
translucent, blurred dark backing so they read over any sky; the HUD steps aside behind menus.

## Local Versus

Two players on one screen, split side by side (P1 left, P2 right), best of three in the moonlit
arena. Main menu → **Local Versus** → Player 2 presses A on a controller → **Fight** (or A again).

- Devices: with one controller, P1 plays keyboard + mouse and P2 the controller. With two or more,
  P1 also gets the first controller and P2 takes another one that pressed A (Controller 1's A never
  takes P2's seat). A controller is required.
- Even rules: both staffs are looks only (starter stats), no boss reward spells, no life packs, no
  god mode (F9, "99" and `?god` are ignored mid-match). Golden tickets still spawn.
- Nothing is reported to the hub (no Tickets, no board): one screen could farm it.
- A round that runs out the clock with both players on equal health is a draw and is played
  again. A second drawn round in a row ends the match: whoever is ahead on rounds wins it, and
  with the rounds level the results say **Draw** (`world.nextRound`). Online Duel follows the same
  rule, so an online match never outgrows the replay's `MAX_TICKS`; Quick Duel is unchanged.
- Both players knocked out on the same tick (say, both burning out in the fire ring) is a drawn
  round, whichever seat fell first in the tick (`SimWorld.koWindow`; also online and Quick Duel).
- Two Stun beams that go off on the same tick both land: each player is hit and stunned, whichever
  seat the tick processed first. A beam that lands earlier still cancels a Stun being cast.
- Pause works from either side (Esc, or Start on any controller in play).
- Rendering: each half has its own camera and composer, a slightly wider field of view
  (`CONFIG.versus.fov`), bloom at half strength and quarter resolution, and the shadow map drops to
  1024 (`CONFIG.versus`); the sun's shadow map is drawn once for both halves. The see-through fade of
  a wizard between the camera and you is off in split-screen, because material fade is shared by both
  halves (both wizards are normal size, so nothing is hidden).
- Seats: `Game.controllers[]` holds one `IntentSource` per wizard (`src/input/IntentSource.ts`):
  local humans (`LocalHumanSource`, ex-PlayerController) with a device binding, the AI, a remote
  player or a scripted replay. `MatchRules` (`src/core/rules.ts`) says what a mode allows.

## Hub account

Without a hub session the game plays as it always has, and progress stays in this browser. With one,
the account has its own progress, saved here and in the hub's cloud.

- **Sign in** on the main menu (**Create account** for a guest of the plaza) goes to the hub and comes
  back to the same address. With a gauntlet run in progress on this device it asks first. A page that
  the browser's Back brings out of its cache is loaded again when it began with a hub visit, had left for the
  hub, or the tab has a visit by now: it would not know who has signed in since. Any other page comes back as
  it was.
- **This browser's progress** goes into an account only when the player says yes to the question on
  the main menu, once per account. `importProgress` (`src/campaign/progress.ts`) adds spells, beaten
  characters, the higher number of clears and Practice; a browser that has only the finished Practice asks
  nothing. The screen says "Adding…" until the result is known. It never uses the store's `merge`: that takes
  the higher count of "Forget learned spells", so a browser that forgot once more would wipe the
  account's spells. The place in an unfinished gauntlet, the story, staff, skin and settings stay on
  the device, and Tickets, Relics and items are never added.
- **When the session ends** (6 hours, a game opened elsewhere, a sign-out) a notice says so between
  fights, over a menu as a bar at the top with the menu below it. **Items** and **Exchange** say it
  themselves and offer Sign in. It says "saved" only when the cloud has the last win, and "kept on this
  device" only when the browser stores something. Progress stays the account's: after a sign-out it waits
  on this device until the player signs in again. Boss wins and the item below wait for that too. A new
  exchange does not: nothing was exchanged. One that got no answer before the end is not confirmed, and can
  still go through at the next sign-in. The SDK knows which of the two it is (`rewardWaits`).
- **The item for a full clear** (`sproto.gauntlet_complete`) comes for a clear that was saved, so not
  for God mode, a skipped fight, Local Versus or Online Duel. "You earned" shows only when the hub's
  answer or the player's inventory has the item. With no answer the report waits, and the next visit
  says it, once (`sproto-duel-robe@<player>` in this browser). It is worn in other games, not here.

The notice box (`src/ui/HubNotice.ts`) also says when a sign-in did not work, since wins then stay on this
browser. When the hub refused it, the box offers Sign in. When the hub did not answer, it offers Reload,
which tries the same ticket again, or Back to hub when the game stopped waiting for the answer. Keys and a
controller reach its buttons from the open menu, and it lets go of the focus when that menu changes or
closes. "Back to hub" and "Reload" ask first during a fight, like the pause menu.

`src/hub/AccountDesk.ts` shows all of it, and `src/hub/robe.ts` asks for the item. The tests in
`src/hub/oneLogin.test.ts` and `src/hub/sharedItems.test.ts` play it on the SDK's mock hub, so the SDK is
vendored with `--with-mock-module`. Without the mock they fail. The game never imports it, so no build has it.

## Online Duel

On the main menu in every build. Anyone can play, including a guest and a visit that did not come
from the hub portal. There is no qualifying step, no wager, and no Ticket hold. The stake stays
**0 Tickets**. There is no `VITE_ONLINE` gate.

A portal visit uses the game session from its ticket. A visit without one signs in with this
browser's device id (a hub guest) and asks the hub for `sproto.standalone_session` with
`{app:"sproto-duel"}`. The server mints the session (`scope=game`, `game=sproto`, `ranked=0`).
The client never chooses scope, game, or ranked, and it never sends a secret.

- **Quick Match** puts you in a queue and pairs you with whoever is searching (same protocol
  version). When a match is found, both players have **10 seconds** to accept. Decline, leave, or
  a timeout follows the server: one seat can re-queue, the other returns to the online menu.
  **Create Room** shows a 6-character code to share; **Join Room** takes one. Private rooms skip
  the accept window. Esc on the search screen leaves the queue. Esc in a fight opens Resume /
  Forfeit: the fight never pauses. After a finished match both players can rematch. The HUD shows
  a ping chip. There is no MMR.
- Rules: the Versus rules above, never paused. The stake is **0 Tickets**. There is no wager and no
  Ticket hold. The client does not call `earnTickets` for an online win, or for any other win,
  and it does not show a payout. `paid` on the outcome is ignored. The hub can still record the
  match on `sproto_wins`.
- **Netcode.** One client, the **host** (random each match), runs the fight's deterministic sim
  (`src/sim-core`, see [docs/SERVER-SIM.md](docs/SERVER-SIM.md)) and the other is a **replica**.
  After RESULT (or a forfeit) the host sends the match's input log (`OP.LOG` chunks, opcode 25) so
  a referee could replay it with `dist/duel-sim.server.js`. **The hub does not do that yet:** it
  does not vendor the Duel sim and `sproto_arena` ignores opcode 25, so online results are decided
  by the host and the guest agreeing, not by a server replay (see [docs/SERVER-SIM.md](docs/SERVER-SIM.md)).
  The guest sends its intent frames (`src/net/intent.ts`, 30 messages/s, recent frames repeated);
  the host plays them through a jitter buffer (`RemoteInputBuffer`, 2 ticks) and streams snapshots
  at 30 Hz (`src/net/state.ts`, about 1 KB) with the fight's events. The guest interpolates both
  wizards 100 ms back and extrapolates projectiles, and re-emits the events so HUD, audio and
  effects behave as offline. The server match (`sproto_arena` in metaverse-hub) relays and referees.
  The guest predicts its own wizard's movement (`GuestPredictor`, sim-core movement on each local
  frame, reconciled against each snapshot's `ack`, corrections eased away; `PREDICTION` in
  `src/net/OnlineController.ts`). It is visual only: the host's sim still decides the fight.
- **Honest limits.** "Both results agree" catches a modified guest and quick-quit farming, not a
  modified host. The host is random (a cheater hosts about half the time). There is no Ticket
  payout to farm while the stake is 0. Play stays on the existing Nakama relay. This build does
  not add a TURN server.
- Tuning: `CONFIG.net` (`inputDelayTicks`, `interpDelayMs`, `extrapolateMaxMs`, `snapEveryTicks`, ...).
  Opcodes and `NET_VERSION` are in `src/net/protocol.ts` and must match the server's.
- Dev without a server: `npm run dev` and open `/?netsim=80`. You host against a scripted guest over an
  in-page fake referee with 80 ms one-way latency.
- **Two-tab local test** (real server): run the hub's Nakama with the `sproto_arena` module (see
  metaverse-hub `docs/games/sproto-arena.md`), build or run the game with
  `VITE_NAKAMA_URL=http://127.0.0.1:7350`, and open it in two browser profiles. A portal visit uses
  its ticket. A direct visit signs in as a guest. Quick Match in both. The result says 0 Tickets.

### Friends and party trips

Only for a player with an account who came from the hub, and only when the hub has friends and parties
(`friends.v1`, `party.v1`). A guest, a page opened directly and a page without a connection load none of
it and wait for nothing.

- **Friends** see "in Sproto Duel": the SDK sends its heartbeat every 45 s, over HTTP. No socket is open
  for it.
- **Two friends who travel here together** get a duel of their own. In place of the title a short line
  waits for the hub's word, with **Play alone** when it takes longer than half a second. Then comes a room
  for the two with **Ready** and **Leave**. The duel starts when both have pressed Ready. Both have 2 minutes
  to come and then 2 to be ready, or the hub closes the room. Until then it keeps the place of whoever
  leaves: a reload leads back into the room. A rematch works as after any other duel.
- Ready is the match's HELLO, so in this room HELLO is not sent on joining. It is sent again after a lost
  connection. A START that comes before it means that the duel ran before this page was opened: the guest
  plays on from the next snapshot, the host cannot, because the sim went with its old page.
- The hub gives a player's place to their newest page and does not tell the older one. A page whose PINGs
  stay without an answer for 9 s asks the hub something else on the same socket, twice, a second apart. When
  both are answered and no PING is, it says so and ends. After a pause of the link the PINGs are answered too,
  and the page stays.
- **When the party goes to another game**, a card says where: **Go** or **Stay here**. It shows on menus
  and pauses, never in an online fight or search, takes no focus, and can be reached by touch, keys and
  controller like the notice about the session. Go leaves the way Back to hub does. The card comes with
  the next heartbeat, so up to 45 s late.
- On a hub that has not listed parties the title is there at once, and the question goes on behind it.

`src/hub/partyStart.ts` decides who gets this, `src/hub/party.ts` (a chunk of its own) is the arrival and
the card, `App.joinParty` the room's screens and `OnlineSession.joinParty` its protocol.
`src/hub/party.test.ts` plays it on the SDK's mock hub.

## Golden Tickets

During every round's fight (Quick Duel and the Boss Gauntlet), a Golden Tickets pickup appears
every 6–12 seconds at a random open spot inside the fire ring, at most 3 at a time; look for the
gold light beams. Touch one (walking or mid-jump) to collect it: for **15 seconds** your max mana
rises from 160 to **240** and refills at once, so you can chain far more spells. Tickets and life
packs glow hard to be seen: a tall beam in their colour, a bright halo, and a ring pulsing out
along the floor every 1.3 s (`CONFIG.pickupHighlight`). Another ticket during the boost resets it to 15 seconds (it doesn't
stack). When the boost ends, mana drops back to at most 160. A ticket left alone blinks and fades
after 20 seconds, and the closing fire burns any it reaches. Rivals go for tickets too, when one
is near, closer to them than to you (or their mana is low), and nothing is flying at them; a gold
aura shows who is boosted.

While boosted, your mana bar turns gold and stretches to the bigger pool (a notch marks the old
100), with a chip counting down the seconds left. Tuning: `CONFIG.tickets` in
[src/config.ts](src/config.ts); code: [src/arena/GoldenTickets.ts](src/arena/GoldenTickets.ts). The
ticket face is `textures/golden_ticket.png` (a canvas-drawn face is used without it).

## Boss Gauntlet

Five fights in a row, each in the boss's own arena: Sahil, the RugMaster (The Grand Bazaar);
**Bitcoin Obama & The Midget** (The Blockchain Void, a double fight); Broccoli Head (Los Angeles);
Glowie (Government Office); and Tinubu (Hellfire Caldera). Fight 1 is very easy and every fight
after it is a clear step up; Tinubu is close to impossible. This ladder is the gauntlet's
difficulty (Quick Duel has its own pick on the main menu: Apprentice, Adept or Archmage, best of
three, Apprentice by default). A card introduces each fight;
win to unlock the next, lose and you retry the same one. Progress is saved in the browser, so
**Continue** on the main menu resumes at the next fight. Beating Tinubu clears the gauntlet.
A gauntlet win against Sahil, Bitcoin Obama, Broccoli Head, Glowie, or Tinubu posts
`sproto.boss_defeated` with `boss` set to `sahil`, `obama`, `broccoli`, `agent`, or `tinubu`.
The hub pays 20 Tickets once per player per boss per UTC day. The Midget is not a separate boss.
Quick Duel pays nothing. The client does not call `earnTickets`.

**New Gauntlet** only replaces a saved run once you press **Begin** on fight 1's card (the button
says so); backing out to the main menu keeps Continue.

**One life.** A boss fight is a single round and you have one life: if you fall, it's a defeat and
**Retry** starts that boss again from stage 1 at full health. There is no round timer; the HUD's
clock counts the fight up and there are no round pips. Your health does not refill between the
boss's stages.

**Checkpoints.** Fall in a boss's second or third stage and that stage starts over instead, once
per stage: you are back on your mark at full health, the boss has that stage's full bar again, one
spent life pack returns, and a countdown resumes the fight (the clock keeps running). The HUD says
"checkpoint ready" while one is left for the current stage. Fall again in the same stage and it is
a defeat. Stage 1 has no checkpoint. Tuning: `CONFIG.campaign.checkpoint`.

**Three stages, three health bars.** Every boss has three stages and each stage has its own,
bigger health bar (`stageHealth` in levels.ts). Empty it and the boss doesn't fall: it transforms
and comes back with the next stage's full bar (the hit that emptied the bar loses its overflow,
and the boss is immune while it transforms). Only emptying the last stage's bar knocks it out.
Each stage hits harder (`stageDamage`), thinks faster and sharper (`stageAI`), and unlocks more
attacks (Blast, Stun, the Ultimate, a signature volley). Stages are sized to last about five
minutes each for a player with a person's aim and a mid staff (about eight with the stock staff,
two to three with the strongest reward staves, four to five for the soak's reference AI), so a
fight runs roughly 6 to 25 minutes. Sahil's bars are smaller than that rule gives (1400 / 1450 /
1500, about three quarters): he is the beginner's fight. The boss plate shows
the current stage's bar, its stage pips and name; the bar sweeps up as the boss transforms.

**Life packs.** Up to three health pickups per fight (a red potion with a light beam): one comes
in each stage, a minute or more in, sooner when you're below 40% health. Only you can collect
them; each heals half your max health. An uncollected pack vanishes after 40 s and still counts.
The hearts under your bars show how many are left. Quick Duel has none. Tuning: `CONFIG.lifePacks`.

**Heal potion.** Every time a boss transforms (one phase ends), you drink a heal potion: +33% of
your max health, never above full. Tuning: `CONFIG.campaign.phasePotionHeal`.

**Transformation cinematics.** Every transformation is a short cinematic. The fight freezes (no
one moves, casts, burns or takes damage, and your input is ignored), letterbox bars slide in and
the camera swoops in to orbit the boss. He rises off the ground spinning and shuddering, glows
brighter and brighter and cracks with light while an energy vortex spirals into him, the floor
cracks under him and the sky and fog tint toward his colours. Then the old form bursts into light
(bloom, a roar, the stage's title card with its concept art and the refilling bar), the new form
grows out of the light with an overshoot squash and stretch, and he slams down: an arena-wide
shockwave ring, debris and a big shake. The camera returns to your shoulder, a quick "3 2 1"
plays, and the fight resumes (the boss stays frozen and immune for a moment). Stage 3 is longer
and bigger (higher rise, more spins, a wider orbit, more debris, a false burst first, a bigger
card). In the double fight the card names whose transformation it is. Press Space, Enter, click or the pad's A to play the
rest of a cinematic faster. Pausing pauses it. Before the shot the camera picks the side of its
orbit with the most clearance (sphere casts at every beat; a lift over the cover only if every
side is blocked), so stalls, cubicles, cars and rocks never push it into the boss. The light show
is in the boss's colours rather than white, and bright arenas (desert, volcano) turn their bloom,
flashes and sparks down for the shot so the new form reads. Headless runs (QA, soaks) transform
instantly on sim time instead. Tuning: `CONFIG.campaign.cinematic`; code: `src/campaign/BossCinematic.ts`.

**Every boss transforms his own way.** On top of that shared shot, each boss has his own
transformation (`BossFighter.transform`, `src/campaign/transformStyles.ts`): the cinematic poses his
rig with his own clips (he reels from the blow that broke the bar, charges, bursts out of the
light as the new form and lands), bends his motion, brings his own props (his own projectile
looks, pooled) and effects, and plays his own sound cues. His title card is styled to match.

| Boss | Transformation |
|---|---|
| Sahil | Raises his staff while his stock takes flight: flying carpets and rolled rugs whirl round him in a sand devil and he lifts off on a carpet. At the burst the carpets scatter and gold coins rain down; he lands in a ring of sand. |
| Bitcoin Obama | Hypes the crowd, arms up, with phones circling him and pigs flying overhead while a ring of green candles pumps up round him, each a step higher. At the burst the candles turn red and crash (the dump), and the phones and pigs are flung out. |
| The Midget | Throws a tantrum: hops higher and higher in a dust devil, turning in quarter snaps, then leaps, spins like a top and ground-pounds. |
| Broccoli Head | Takes one enormous drag on the vape: vapour is sucked into it, he puffs up and floats on a cushion of cloud, swaying. Then the exhale: a cloud blown out all round, a smoke ring rolling across the arena, florets flying. |
| Glowie | Glitches in place: he skips between nearby spots and headings, dropping pixels, under a scanner ring with red laser sights sweeping the room and lock-on beeps speeding up. At the burst the screen glitches and he empties a magazine into the sky; the casings rain down as he lands. |
| Tinubu | A summoning circle opens under him and a column of hellfire rises while burning skulls circle him and he breathes fire, arms raised and wings beating. At the burst the column erupts and the skulls are flung out; fire bursts up all round the circle as he lands. |

Shots last 3.2 s into stage 2 and 4.4 s into stage 3 (still skippable).
Tuning: `CONFIG.campaign.cinematic.styles`.

**Aggressive bosses.** Bosses press you with their ordinary spells: half the pause between bursts,
an extra bolt per burst, two to two and a half times the blasts, stuns and punishes, and they close
in. To keep the ladder's steps, each boss's spells are re-weighted (`spellDamage`): the early
bosses' hit for about half what they did (Sahil 45%, the double fight 50%), Broccoli Head's about
the same (97%), Glowie's harder (115%) and Tinubu's 80%. The fights are busier to dodge rather
than much deadlier. Tuning: `CONFIG.campaign.aggression` and each boss's `spellDamage`.

**Special powers.** Every boss has three or four special powers on top of his spells, each a
different mechanic with its own way out. A power unlocks at its stage (stage 1 has one, each
stage adds more), recharges on its own cooldown (faster in later stages) and is called out over
the boss's head as it starts. Every power is telegraphed on the floor first, darkened and in a
warning red, and gives you at least ~0.9 s. Rolling through any of them at the right moment
(i-frames) evades it. The boss plate lists his powers: locked ones dimmed, a used one filling up
as it recharges, a ready one lit. A double fight's bosses take turns (a short gap between any two
powers), and nothing hurts its own side.

| Kind | What it does | Way out |
|---|---|---|
| Strike | A reticle follows you, locks, then it's hit from above | Walk out after it locks |
| Barrage | Circles land round you one after another | Keep moving between them |
| March | A line of eruptions runs from the boss toward where you stood | Sidestep the line |
| Rings | Shockwaves roll out along the floor | Jump each one |
| Sweep | A low beam turns round the boss | Jump it as it passes |
| Cone | A cone toward you locks, then blasts and knocks back | Step out of it, or get behind cover |
| Seekers | Slow homing objects chase you | Roll through one (it loses its lock), shield, or break line of sight |
| Flashbang | A grenade lands and pops: if you look at it you're blinded (stunned) | Look away |
| Toxic cloud | A cloud forms where you stand and hurts every second | Get out |

| Boss | Stage 1 | Stage 2 adds | Stage 3 adds |
|---|---|---|---|
| Sahil | Carpet Sweep (sweep) | Bazaar Rain (barrage of rugs) | Magic Carpet Drop (strike) |
| Bitcoin Obama | Green Candles (march) | Shill Calls (homing phones) | Liquidation (rings) |
| The Midget | Tantrum Stomp (rings) | To the Moon (strike) | Pig Rain (barrage) |
| Broccoli Head | Floret Mortar (barrage) | Hotbox (toxic cloud) | Big Exhale (cone) |
| Glowie | Drone Strike (strike) | Flashbang | Suppressing Fire (sweep) |
| Tinubu | Hellfire Pillars (march) | Infection (homing skulls that drain mana and end a golden-ticket boost) | Inferno Rings (rings), Meteor Rain (barrage) |

Tuning: each boss's `powers` in [src/campaign/levels.ts](src/campaign/levels.ts) and
`CONFIG.powers`; rules: `src/spells/BossPowers.ts`; looks: `src/fx/PowerFx.ts`. The soak's
reference AI reads the telegraphs too (`CONFIG.powers.ai`).

**Arena shifts.** The arena changes with the fight. When the fight reaches stage 2, the floor opens
hazard pools and a healing spring wells up; at stage 3, vents start erupting. The fire ring pulls
in a little each stage (27.8 → 26.8 → 25.5 m) and the light and fog turn toward the boss's colour.
Each change waits for the transformation to finish, is announced ("The Arena Shifts"), fades in
harmless for 1.8 s, and stays until the round ends. Everything sits on open floor (never on the
spawn lane, under cover or on someone) and affects the bosses just as much as you.

- **Pools** burn anyone standing in them (feet on the floor: jumping over, the Magic Carpet and
  a flyer are spared). Sahil's quicksand barely burns but halves your speed.
- **The spring** heals whoever stands in it (14 HP/s) until it has given 60 HP; then it is dry
  until stage 3 fills it again. It does not save you from a knockout: a lethal hit in the spring
  takes the stage checkpoint like anywhere else.
- **Vents** glow and fill red for 1.3 s, then erupt: damage and a shove that throws you clear.
  Rolling through the eruption evades it.

| Boss | Pools (stage 2) | Spring (stage 2) | Vents (stage 3) |
|---|---|---|---|
| Sahil | Quicksand (6/s, half speed) | Oasis | Sand Geysers (14) |
| Bitcoin Obama & The Midget | Liquidation Pits (16/s) | Airdrop | Gas Fees (15) |
| Broccoli Head | Toxic Runoff (18/s) | Fire Hydrant | Sewer Steam (15) |
| Glowie | Live Wires (20/s) | Water Cooler | Server Meltdown (17) |
| Tinubu | Magma Fissures (24/s) | Hot Spring | Eruptions (20) |

In the double fight the arena follows whichever boss is furthest along. The AI keeps out of pools
and vents, and the soak's reference AI drinks from the spring when hurt. Tuning: each boss's
`shift` in [src/campaign/levels.ts](src/campaign/levels.ts) and `CONFIG.arenaShifts`; rules and
looks: `src/arena/ArenaShifts.ts`.

**Safety caps.** A stage still going after 9 minutes pulls the fire ring in to close quarters
(it opens again when the stage ends); after 35 minutes of fighting the ring closes completely,
so a stalemate always ends. Golden tickets come less often in boss fights
(`CONFIG.tickets.bossSpawnInterval`). Tuning: `CONFIG.campaign.fight`.

**God mode** wins don't save progress or count clears; the results say so. They still move you on
in that session, but the save never skips a fight: a win is saved only if every earlier fight of
the run is (`Campaign.continuesSave`), so a fair win after god-mode wins saves nothing either, and
teaches no spell, until you start over (New Gauntlet) or pick your saved run back up (Continue).
While god mode is on, the boss card's reward line reads "God mode: progress not saved" (or "Not
saved" after god-mode wins). Turning god mode on at any point in a fight, even for a moment,
makes that fight's win unsaved. A fight's result is settled the moment it ends: toggling god mode
before the results show changes nothing.

**The double fight.** In fight 2 you face Bitcoin Obama (tall) and The Midget (short, much faster
than anyone, 1.5× walk and sprint, but a little lighter: less health and softer hits) at the same
time. The Midget's final form flies: he hovers about 1.7 m up (over low cover, fire and lava; your
blasts and spells reach him, and a stun drops him to the floor until it wears off), riding a jet of
sparks. Each has his own stage bars, AI and palette (both throw phones and pigs),
and the two keep apart and try to flank you. Spells never hurt, push, stun, block or clash with
their own side, so their shots pass through each other. You win once both are knocked out (a
fallen boss stays down and doesn't block shots). They are **separate bosses**: each changes stage
only when his own bar empties (his own transformation, his name on the card), and when one falls
the other carries on exactly as he was, same stage, same bar. Aim assist locks onto
whichever standing boss is nearest your crosshair. The Midget's hitbox is 1.25 m tall, so a bolt
aimed high at Obama can fly over his head. Every boss's hurtbox grows with its stage model.

- Bosses, stages, stage bars, AI profiles, damage multipliers, palettes, themes, intro lines and
  the double fight's `partner`: [src/campaign/levels.ts](src/campaign/levels.ts). Stages:
  `src/campaign/BossStages.ts` (one per boss wizard); cinematics: `src/campaign/BossCinematic.ts`
  and each boss's own transformation in `src/campaign/transformStyles.ts`;
  life packs: `src/arena/LifePacks.ts`. The partner is a third wizard (`Game.partner`, side 1)
  that joins `Game.wizards` only during that fight. Flow: `src/App.ts`; rounds and the safety
  caps: `src/core/Match.ts`; progress: `src/campaign/Campaign.ts`. Tuning: `CONFIG.campaign`
  (`fight`, `cinematic`, `stageAI`, `stageDamage`, `hurtbox`, `duo`) and `CONFIG.lifePacks`.
- Stage models load from `models/bosses/<id>/stage1..3.glb` and portraits from
  `ui/bosses/<id>.png` (`<id>_stage2.png`, `<id>_stage3.png` for later stages) when present;
  otherwise the boss is a primitive wizard in its colours and headgear that grows each stage, and
  the portrait is a stylized silhouette. The life pack is `models/pickups/life_pack.glb` (a
  code-built flask without it). See [ASSETS.md](ASSETS.md).
- `await __duel.qa.campaignSoak(20)` plays a reference AI through each fight as the real
  single-life fight (life packs, tickets, the boss's arena; the double fight with both bosses) and
  reports per boss: win rate, fight length, stage reached, minutes per stage, the bosses' damage
  per second per stage, life pack use and wins the packs saved. `{ immortal: true }` measures
  stage lengths and damage without the fight ending; `{ only: [4], seed: 1 }` picks fights and
  repeats runs; `{ spells: 'none' }` (or `'all'`, or a list) changes the boss spells the reference
  AI brings (default: the ones it would have learned on the way, see [Boss spells](#boss-spells)). `__duel.qa.runAll('campaign.')`, `'stages.'`, `'cinematic.'`, `'lifepacks.'` and
  `'duo.'` check the rules. `__duel.config` and `__duel.bosses` are the live tuning tables.

## Boss spells

Every Boss Gauntlet boss you beat teaches you its themed spell **for good**: it's yours in every
later gauntlet fight and in Quick Duel. Beating a boss again teaches nothing new, New Gauntlet keeps
them, and Settings → **Forget learned spells** (it asks first) wipes them (progress stays). Bosses
never cast these.

| Beat | Spell | Key | Pad | Effect |
|---|---|---|---|---|
| Sahil | **Magic Carpet** | Z | D-pad ← | 3.5 s on a flying carpet: a burst of speed at takeoff, then 2.2× speed, hovering 0.45 m up and banking into turns (no lava or fire-ring burn; it glides up over low cover like rug piles, car hoods and carts, and skims over shockwaves and sweeping beams, the bosses' Ultimates included). Fire bolts as you fly (no other spells); fly into an enemy at speed to ram it (14 damage and a big knockback, once per enemy per ride); jump to leap off higher than a jump, keeping the carpet's speed; press it again to hop off. 12 s cooldown, 20 mana |
| Bitcoin Obama & The Midget | **Pump It** | X | D-pad ↑ | 6 s surge: +50% spell damage and 1.5× Ultimate charge. Phones orbit you and a green chart arrow climbs over your head. 20 s cooldown, 25 mana |
| Broccoli Head | **Vape Cloud** | V | D-pad → | A 5 m smoke screen at your feet for 6 s. Enemies inside it or looking through it lose track of you and fire at your last known spot (the arena vape-cloud perception, `Arena.obscured`). You heal 3 HP/s inside. Attacking from inside gives you away: the AI sees you for 0.5 s after each attack (`CONFIG.ai.castRevealTime`), and the healing pauses for 1 s. 22 s cooldown |
| Glowie | **Lock-On** | G | D-pad ↓ | 6 s of homing bolts: each bolt turns gently (2.4 rad/s) toward the nearest enemy in a 70° cone in front of you; a green reticle marks it. Rolls still slip them; shields, reflects and clashes work as usual. 20 s cooldown |
| Tinubu | **Hellfire Breath** | T | X / □ | Channel a 6 m, 35° cone of fire from your staff for 2 s: 16 damage/s in the cone and a 4 s burn (5/s) after; you move at 35% speed. Shields block it, a roll dodges it, and cover stops it, office glass included (the flames crack a pane; three licks shatter it, like three bolts). 18 s cooldown, 30 mana |

- **Unlocking:** a win saves the spell with the progress (`unlockedSpells` in the campaign save;
  a double fight teaches its spell once both bosses are down). Saves from before the spells are
  migrated: every boss before your saved fight counts as beaten, a cleared gauntlet as all five.
  God mode wins teach nothing, but **god mode itself grants all five** for the session (never saved).
- **Learning it:** after the victory results, **Continue** opens a "New spell learned" screen
  with the icon, name, what it does and its key and pad button, then goes on to the next boss's card
  (or the completion screen). The boss card says "Defeat to learn: …"; How to Play lists all five
  with their keys and whether you have them.
- **HUD:** a second row above your spells, one slot per learned spell: icon, key or pad glyph,
  cooldown sweep and seconds, dimmed when you lack the mana, and a ring that runs down while the
  effect lasts. Every cast plays its own sound (whoosh, coin pump, puff, lock beep, fire roar) and
  effect, with the spell's name popping over you.
- **AI and balance:** bosses never get them. The campaign soak's reference AI uses the spells it
  would have learned on the way (fight N gets spells 1..N-1) with simple rules (`CONFIG.ai.rewards`):
  the carpet to escape when low and under fire or under a volley, the vape cloud when low (then it
  stays inside to heal), Pump It before a bolt burst, Lock-On while the target strafes across its
  line of fire, the breath at close range. The later bosses were buffed to match (below).
- Code: [src/spells/RewardSpells.ts](src/spells/RewardSpells.ts) (rules),
  [src/spells/rewardCatalog.ts](src/spells/rewardCatalog.ts) (names, descriptions, icons),
  [src/fx/RewardFx.ts](src/fx/RewardFx.ts) (carpet, phones and chart, flames); the carpet's flight
  is in `Wizard.updateMovement`, the smoke in `Arena.addSmoke`. Tuning: `CONFIG.rewardSpells`; keys:
  `CONFIG.controls` / `CONFIG.gamepad.bindings`. Icons: `ui/spells/spell_<id>.png`.

**Reference ladder** with special powers (`await __duel.qa.campaignSoak(12, { seed: 777, spells: 'ladder' })`,
the reference AI bringing the boss spells it would have learned by then and reading the power
telegraphs; single-life fights):

| Fight | Spells the AI brings | Win rate | Fight length | Stage reached | Minutes per stage | Boss damage/s per stage | Power share of damage |
|---|---|---|---|---|---|---|---|
| Sahil | none | 100% (24/24) | 15.3 min | 3 | 5.4 / 5.1 / 4.7 | 0.20 / 0.56 / 0.99 | - |
| Bitcoin Obama & The Midget | carpet | 69% (25/36) | 13.4 min | 3 / 3 | 6.0 / 4.6 / 2.8 | 0.43 / 1.02 / 1.27 | - |
| Broccoli Head | carpet, pump | 39% (14/36) | 12.3 min | 3 | 4.5 / 4.0 / 4.0 | 0.53 / 1.14 / 2.03 | - |
| Glowie | carpet, pump, vape | 21% (5/24) | 12.6 min | 3 | 4.5 / 4.4 / 4.7 | 0.68 / 0.96 / 2.34 | - |
| Tinubu | carpet, pump, vape, lock-on | 0% (0/24) | 9.2 min | 2 | 4.5 / 4.2 / - | 0.70 / 1.70 / 2.10 | - |

Measured 2026-11-12 (24 or 36 seeded fights a boss), after the balance pass, its follow-up and
the ladder retune. A wizard has 330 health (was 220) and held fire no longer starves for mana.
Stage damage is x1.2 / x1.4 / x1.5 (it was x1 / x1.25 / x1.5 against 220 health), powers deal
`CONFIG.powers.damageScale` (0.6) of their listed damage, and pools, vents, the fire ring and lava
went up by half with the health. The stage bars are sized for a person's aim with a mid staff (see
Three stages above). The reference AI is the Adept profile, which is a softer player than the one
the ladder was first tuned with (100% / 67% / 33% / 25% / 0% then). With the smaller stage bars the
middle of the ladder had become easy (100% / 92% / 83% / 58% / 0%), so the damage of fights 2 to 4
was raised until it is a climb again: about 100 / 70 / 45 / 20 / 0%. The soak runs the legacy
engine, which has no stage checkpoints: a player gets one restart in each of stages 2 and 3 on top
of this.

The fights players meet run on `src/sim-core`, checkpoints included, and are not this gradual. With
the sim's own AI in the player's seat (it never casts learned spells; 48 fights a boss, 2026-12-21)
Adept wins 48 / 48 / 2 / 0 / 0 and Archmage 48 / 48 / 48 / 45 / 25. Measure it with
`npm run probe:sim -- ladder normal 48` (or `hard`).

The soak isn't bit-for-bit repeatable across page sessions (the physics state carries between
fights), so a 12-fight rate moves by roughly ±15 points between runs (Broccoli Head read 29% to
58% across 24-fight runs within 0.03 of this multiplier). Each boss's spell damage is
also scaled on its own (`damageMultiplier`): Sahil ×0.55, Bitcoin Obama ×0.73 and The Midget ×0.53,
Broccoli Head ×0.93, Glowie ×1.0, Tinubu ×0.74 (fights 2 to 4 were ×0.64 and ×0.46, ×0.76, ×0.86
before the retune). A player who stands still takes far more than the reference AI.
Tinubu is almost impossible: the reference AI dies in his second form.

**The beginner's end of both ladders** (2026-11-24, after the table above was measured). Sahil and
the Apprentice were softened for a player who only strafes and holds Bolt. Sahil: stage bars
1870 / 1910 / 1970 to 1400 / 1450 / 1500, `damageMultiplier` 0.77 to 0.55, and a sharper aim in
stage 1 only (`stageAim` 0.2 / 1 / 1 on his `aimError`, still with no lead), so his bolts find a
player who stands still and miss one who keeps moving. On the sim, with scripted players and the
stock staff: the bolt-only player wins about one fight in four (12 of 48; 0 of 6 before, in about 19
minutes either way), a mid-skill player wins every fight in about 9 minutes (12 before), and a
player who stands still falls in about 4 minutes (12 before). The Apprentice: `aimError` 0.17 to
0.2, `dodgeChance` 0.25 to 0.12, `blastChance` 0.25 to 0.2, `stunChance` 0.15 to 0.1 and
`strafeSpeed` 0.65 to 0.45: the bolt-only player wins 22 of 48 matches (2 of 48 before) and a
player who stands still loses every round. Sahil's row in the table above predates this.

## God mode (testing)

No damage taken (hits still flash and show **IMMUNE**), unlimited mana (spells never fail, sprint
never runs dry), no spell cooldowns (Blast, Shield and Stun are ready again at once and the
Ultimate is always charged; bolts keep their normal fire rate), all five boss spells (with no
cooldowns either), 5× damage and 5× clash power. Toggle it any time, mid-fight too (it applies on
the next tick), by typing **9 9** quickly, with **F9**, or in Settings; start with it on via `?god`
in the URL. Turning it off mid-fight takes back the boss spells you haven't earned. A **GOD MODE** badge shows on the
HUD. It is never saved: a reload turns it off. Standing in lava or the fire ring doesn't flash you
white (zero-damage hazard ticks skip the hit flash). The menus' background duel ignores it (stock
stats until a match starts). A god-mode win reports nothing to the hub: no `sproto.boss_defeated`
(so no Tickets), no leaderboard score, and no gauntlet clear (so no item). Neither does a fair win later in a run that got there
through god-mode wins (the same rule that keeps it out of the save, `Campaign.continuesSave`). Tuning: `CONFIG.debug`.

## Balancing

Every tuning number lives in [src/config.ts](src/config.ts): movement, dodge timing, each spell's
damage/speed/cost/cooldown, hit-stop and shake, camera, AI profiles (Quick Duel uses the one picked on the main menu), round length, team
colours. The dev server hot-reloads on save.

## Environments

The arena is 30 m to the wall. Quick Duel uses 14 pillars in two rings; every boss arena has its
own obstacles (see below). Each campaign boss fights in its own environment; Quick Duel and
the menu use `moonlit`:

| Theme | Mood | Boss |
|---|---|---|
| `moonlit` | Moonlit ruins, violet night (the default) | Quick Duel |
| `grove` | Twilight forest glade, green spirit fire, fireflies | (none; `?theme=grove`) |
| `volcano` | Basalt outcrops and lava pools under a red ash sky, embers and ash | Tinubu |
| `glacier` | Ice crystals under an aurora, blue-white fire, snow | (none; `?theme=glacier`) |
| `desert` | A sandstone bazaar at golden dusk: market stalls, rugs, drifting sand | Sahil |
| `void` | Floating arena in a nebula: candlestick charts, chained and sliding blocks, purple fire | Bitcoin Obama |
| `city` | Los Angeles at sunset: an intersection with crosswalks, graffiti freeway columns, palms, storefront neon, smog, a skyline on the horizon, hot-pink fire, drifting pastel vape clouds | Broccoli Head |
| `office` | Government Office: indoors under fluorescent ceiling panels, grey-blue carpet with an eye-in-a-triangle emblem, beige walls with blinds, a sea of cubicles, green screen glow, the office on fire, dust in the light | Glowie |

`game.arena.applyTheme(id)` switches everything: sky, fog, lights, floor, wall, cover layout,
pillars, props, debris, braziers, fire-ring colours and ambient particles. It is synchronous (the
theme is fully visible when it returns, with procedural stand-ins for any missing file) and returns
a promise that resolves once the theme's optional files have loaded and been swapped in. Await it
only if you want to avoid pop-in. Theme looks live in [src/arena/themes.ts](src/arena/themes.ts),
and asset paths in `THEME_ASSETS` in [src/assets/manifest.ts](src/assets/manifest.ts). Files load
on first use and are cached; GPU memory for inactive themes is released.

**Cover layouts.** A theme's `layout` picks its cover. Quick Duel's `moonlit` (and the spare
`grove` and `glacier`) keep the two `rings` of pillars (`CONFIG.arena.pillars`); every boss arena has
its own obstacle kit. Obstacle types (`CONFIG.arena.obstacles`) define their collider (boxes and
cylinders, compound for cars, bus stops, palm planters and rocks, roofs you can walk under), height
class (anything under ~1.3 m can be jumped onto: the apex is 1.4 m), health (0 = indestructible),
the stump they leave, whether the AI may hide behind them, and whether they are see-through. Layouts
(`CONFIG.arena.layouts`, and `CONFIG.arena.cubicles` for the office) place them, mirrored so both
spawns get the same cover, with the spawn line clear and everything well inside the fire.

| Layout | Arena | Cover | Special |
|---|---|---|---|
| `bazaar` | The Grand Bazaar (Sahil) | 16 market stalls (2.6 x 1.8 x 2.4 m, full cover) in rows along a central street, 10 rug piles (1 m, stand on them, never break), carts, clusters of clay pots | |
| `exchange` | The Blockchain Void (Bitcoin Obama) | 16 candlestick-chart bars (red/green, 1-4.5 m: low ones you hop), 8 obsidian blocks joined by glowing chains | **Moving cover:** 4 blocks slide on glowing rails (kinematic colliders; they turn back rather than push into a wizard) |
| `streets` | Los Angeles (Broccoli Head) | 8 parked cars (hood 0.95 m, roof 1.4 m), 2 food trucks, 4 dumpsters, 2 bus-stop shelters, 4 palm planters, 2 freeway columns | **Soft cover:** 3 drifting vape clouds stop no spell but hide wizards from the AI, which fires at your last known position for a few seconds |
| `cubicles` | Government Office (Glowie) | 16 cubicles (2.2 x 2.2 x 1.3 m: bolts and sight blocked, you can stand on top), filing-cabinet banks, copiers, water coolers | **Glass partitions:** 4 see-through panels that stop spells and shatter after 3 bolts |
| `caldera` | Hellfire Caldera (Tinubu) | 8 basalt outcrops (compound colliders, permanent cover), 6 broken columns | **Hazard:** 4 lava pools burn anyone standing in them (`lavaDps`); the AI steers, rolls and picks cover around them |

Destructible cover takes damage from bolts, Blasts and the Ultimate, crumbles (or shatters) into
debris and resets every round. The AI's cover search, line of sight and aiming, the camera's
collision, spells and golden tickets all use the same colliders (tickets also keep out of lava,
clouds and rails). `arena.pillars` lists the current layout's cover.

For testing, add `?theme=volcano` (or any theme id) to the URL (it replaces `moonlit` in the menu
and Quick Duel), or run `__duel.game.arena.applyTheme('office')` in the console.
`await __duel.qa.soak('normal', 6, 'office')` runs AI-vs-AI rounds in a theme.

## Spell visuals

Spells, the bosses' thrown objects and every effect are built in code (no assets). Each spell
leaves its caster from a **muzzle** on the current look (`src/wizard/muzzles.ts`):

- **Where:** `Wizard.castPoint(kind, out)` (bolt, volley, blast, stun, ultimate) puts the look's
  measured point in the world: turned by the facing, scaled by the boss stage's size
  (`visual.root.scale`) and raised with jumps. Points are stored per model in fractions of its
  height (`levels.ts` stages, the player's on its manifest entry); placeholders use their code-built
  prop (a staff, phone, vape pen, pistol, or Tinubu's palm and mouth). An unknown model falls back
  to the old wand offset. Projectiles still aim from the muzzle at the crosshair's point, so what
  the crosshair is on is what gets hit. A muzzle that would be inside or past a wall, pillar, car or
  pane of glass (a caster hugging cover) is pulled back toward the caster first
  (`SpellSystem.muzzleOrigin`).
- **Effects** (`src/fx/MuzzleFx.ts`, plus the glows anchored to the prop in `WizardVisual`), all
  pooled:
  - staff: the orb or gem glows, pulses and swells while a spell charges, and flares with a spark
    ring on release;
  - phone: the screen glows and flashes, and notification bubbles pop off it;
  - vape: a pastel vapour puff (bigger each stage) and a lingering haze wisp; the cannon billows;
  - gun: a hard muzzle star on the barrel every shot (Full Auto strobes) with the gunshot flash and
    a light;
  - hand: a fiery palm glow and a burst of flame;
  - mouth: a jaw glow and a cone of fire breath.
  The spell's charge glow sits at the muzzle it will leave from, and two shared point lights go to
  the brightest charging or flashing muzzles. Cosmetic randomness doesn't touch the gameplay's dice.
- **Big bosses near the camera** are dithered see-through (`Game.updateOcclusionFade`,
  `CONFIG.camera.bossFade`): within 2 m of the camera or standing between the camera and you, and
  gone entirely when the camera is inside one. Wide models lean less and are lifted while leaning
  so their hems never dip into the floor.
- **Backed against cover**, the camera has to pull in toward you: it rises over your shoulder (up
  to 0.6 m, if the space above is clear) and your own character dithers see-through as it gets
  close, so the view never ends up inside your robe (`CONFIG.camera.closeRise`, `playerFade`).

## Character animation

Every character moves, rigged or not (`src/wizard/WizardVisual.ts`, `src/wizard/Animator.ts`):

- **Rigged looks** (skinned GLBs in `public/assets/models/rigged/`, preferred over the static mesh
  when the file exists; see ASSETS.md) play their baked clips through a two-layer state machine:
  - **legs**: idle; locomotion blended by direction relative to facing (run, strafe left/right,
    run back), phase-synced and sped up with the speed; jump, roll, hit, stun, victory, defeat;
  - **upper body**: follows the legs, but casts and hit reactions play here over running, so the
    legs keep running while the arms cast.
  Cross-fades take 0.06-0.25 s with normalized weights. Casts are scrubbed so the staff thrust
  peaks exactly on release (blast and the Ultimate use `cast_big` through the follow-through), hits
  hold ~0.35 s, a stun's ice freezes the pose once formed, and hit-stop freezes everything. Root
  motion is pinned at load so the body stays over its collider; the mocap's turned stances are
  turned back (a constant hips yaw per clip, measured at load) and a look-at keeps the eyes on the
  target. Your long staff is kept out of your body: the mocap was made empty-handed, so after each
  frame's pose the hand turns the staff just enough that its shaft clears the torso, head and coat
  (`rigged.staff` in the manifest, Animator `keepStaffClear`). Missing clips fall back gracefully (no strafe clips: the hips turn toward the travel
  while the chest keeps facing the target); Tinubu's split wings flap procedurally.
  Bitcoin Obama and The Midget have their own idle, run, throws and victory (Obama: open-handed
  talk, a waving jog, a pitch and a crouch-charged throw; The Midget: a boxer's bounce, a leaning
  sprint, an over-shoulder whip and a slam, and a swimming flight in his last stage).
- **Procedural motion** on the hip pivot (all of it for static meshes and placeholders, a lighter
  share on top of clips): breathing and idle sway, a lean into movement, acceleration and turns, a
  footstep bob and waddle paced by the stride, jump squash and stretch, a flinch along the
  knockback, a gather-and-lunge on casts, the roll flip and death topple when there is no clip.
  Boss stages carry themselves heavier each stage (slower idle and stride, bigger landings) and the
  last stage looms with a slow sway and hunch (manifest `motion`).
- **Muzzle sockets**: on a rigged look the staff orb, phone, vape or gun glow, charge glow, muzzle
  light and cast effects ride a bone socket (manifest `rigged.sockets`), so they follow the animated
  prop. Projectiles still spawn from the measured muzzle point (`Wizard.castPoint`).

## Project layout

```
src/
  config.ts             all tuning numbers
  App.ts                menus, match, pause, pointer lock, settings
  main.ts               boot + debug handle (window.__duel)
  assets/               manifest.ts (asset keys -> files), the loader with fallbacks (rigged -> static -> placeholder),
                        rig.ts (skinned models: root motion, body-half clip split)
  core/                 Game loop (fixed 60 Hz sim + interpolation), Match flow, Input, events, feel (hit-stop/shake/flash)
  physics/              Rapier wrapper: character controller, sphere casts, raycasts
  wizard/               shared Wizard entity + its visual (placeholder, static or rigged GLB), clip state machine
                        (Animator.ts), procedural motion, muzzles
  player/               local human seat: keyboard + mouse and/or a pad (input buffering, aim assist)
  input/                IntentSource seats, device assignment for Local Versus, scripted replays
  net/                  online 1v1: protocol, intent frames, snapshots + codec, events, transports,
                        jitter/snapshot buffers, OnlineSession, OnlineController, hub lobby, fake referee
  enemy/                AI state machine (approach / attack / evade / retreat)
  spells/               casting rules, projectiles (pooled), shields, clashes, stun beam, ultimate,
                        boss projectile skins (instanced rugs, phones, pigs, bullets...: ProjectileSkins.ts),
                        boss reward spells (RewardSpells.ts, rewardCatalog.ts)
  fx/                   particle systems, effect recipes, spell shaders, procedural textures
  arena/                floor, sky, wall, destructible pillars, fire ring, debris, environment themes, golden tickets
  camera/               over-the-shoulder rig with collision and trauma shake
  ui/                   HUD, menus, damage numbers, icons
  audio/                Howler audio manager (events -> sounds)
  qa/                   QA harness, scenarios, AI-vs-AI soak
public/assets/          drop generated models, textures and sounds here (see ASSETS.md)
```

Gameplay never calls UI or audio directly: it emits typed events (`src/core/events.ts`), and the HUD,
audio and popups subscribe.

## Assets

The game ships with placeholders: primitive wizards and pillars, procedural textures, and
synthesized sounds. [ASSETS.md](ASSETS.md) lists every asset to generate with Higgsfield, with
prompts and specs. Drop a file at its manifest path and it replaces the placeholder automatically.

## QA

A QA harness runs inside the game (about 280 scenarios, about 1.5 to 2.5 minutes in a real-sized window). Open the browser console:

```js
await __duel.qa.runAll()            // deterministic scenarios over the real simulation
await __duel.qa.runAll('muzzles.')  // spells leave each caster's staff, phones, vape, gun, hand, mouth
await __duel.qa.runAll('anim.')     // rigged files preferred, clip state machine, root pinned, sockets, no leaks
await __duel.qa.runAll('rewards.')  // boss spells: unlocks, save + migration, each effect, cooldowns, keys, HUD, reveal
await __duel.qa.runAll('ui.')       // menus fit a 900x560 window (the menus are a size container), banners
await __duel.qa.runAll('shifts.')   // arena shifts: pools, springs, vents, ring, cleared each round, AI
await __duel.qa.soak('normal', 6)   // headless AI-vs-AI rounds: pacing, damage share, tickets per side
await __duel.qa.perf(8)             // real frame-time stats while you play
```

`?nolock` in the URL runs the game without pointer lock (for automation).

**Which engine a check runs.** A real match runs on the deterministic sim (`src/sim-core`). Most
scenarios, `soak` and `campaignSoak` still drive the legacy engine (the game's own gameplay
classes, which only present a match now), so they say little about balance on the shipping path.
These run the sim:

```js
await __duel.qa.runAll('sim.')              // balance figures on the sim, and real matches started through the app
__duel.qa.sim.balanceReport()               // mana samples, roll survival, spell share and round length by profile, first-boss pace
__duel.qa.sim.scripted('holdFire')          // a scripted player against the rival: holdFire, attacker, attackerPaused, idle, strafe, rollSpam
__duel.qa.sim.simSoak('hard', 12)           // AI against AI at a profile
__duel.qa.sim.bossProbe('sahil', 'attackerPaused', { immortal: true })
```

They are deterministic (seeded) and need no rendering, so the same report comes from Node:
`npm run probe:sim` (`-- soak hard 20`, `-- boss sahil attacker`, `-- holdFire easy`).
`src/qa/simProbe.test.ts` pins the figures the balance pass was tuned to (mana while holding fire,
round lengths, spell share). `sim.live_*` scenarios start a Quick Duel and a boss fight through the
app with a scripted player and tick them as the game does.

Headless, with no extra dependencies (Chrome with SwiftShader, driven over CDP):

```bash
npm run qa:headless              # every scenario, one at a time, failures printed (slow: SwiftShader)
npm run qa:headless -- versus.   # only names containing "versus."
QA_SHARD=0/2 npm run qa:headless # half of the list
QA_PERF=10 npm run qa:headless   # also print __duel.qa.perf(10) and draw calls first
```

`.github/workflows/nightly.yml` runs `qa:headless` (in four shards) and
`scripts/check-game-sim-e2e.mjs` every night. Pull requests run neither, only a short smoke test:
`npm run test:smoke` plays one Quick Duel in Chromium (about half a minute) and replays its log on
the server bundle. The scenarios known to fail are listed, with the reason, in
[scripts/qa-known-failures.json](scripts/qa-known-failures.json). They do not turn a run red. A
failure that is not listed does, and so does a scenario listed under `always` that passes: take it
off the list. `sometimes` is for flaky ones, where either result is accepted.

`npm run lint` (oxlint, `.oxlintrc.json`) finds mistakes, not style; pull requests run it.

Unit tests (`npm test`, vitest) cover the pure parts: intent frames, snapshot codec, net events,
protocol, the jitter and snapshot buffers, the online session against `FakeArenaServer` (the
referee's rules over loopback links), the hub lobby against the SDK's mock server, device
assignment and hub reporting.

There is also a QA subagent definition at `.claude/agents/qa-tester.md`. Ask Claude Code to "run the
qa-tester agent" after a change: it builds an isolated snapshot, runs the harness, playtests with
synthetic input, measures performance, and reports bugs and feel problems by severity.

## Performance notes

- Fixed 60 Hz simulation with render interpolation; hit-stop pauses the sim, not the camera.
- Projectiles, particles, debris, popups, flashes and beams are pooled; nothing is allocated per
  frame in the hot paths.
- Rigged characters: every clip action is created once per look and driven by weights and explicit
  times (no per-frame allocation); skinned meshes skip frustum culling (three at most on screen).
- Pixel ratio capped at 1.5, bloom at half resolution, one shadow-casting light. Bloom and shadows
  can be turned off in Settings.
- No first-use hitches: when a fight is dressed (behind its boss card) `Game.warmUp` draws the
  whole scene once offscreen, hidden pools included (tickets, life pack, projectile skins, muzzle
  and reward-spell effects, the cinematic's shells and rings) plus a hidden copy of every stage
  model of the boss, so every shader is compiled and every texture uploaded before the fight
  (`perf.no_first_use_hitch`).
- The hit flash is a capped glow in the wizard's own colour that settles under rapid hits
  (`CONFIG.wizard.hitGlow`), so bloom never turns a model into a white blob.
- Rapier ships its WebAssembly inlined (about 1.7 MB gzipped) in its own cached chunk.
- The boss stage models (18 rigged GLBs, about 6 MB) are not fetched before the first menu: the
  boss card waits for its boss's models, and the rest load in the background once the menu is up.
- Physics queries allocate nothing: raycast and sphereCast each reuse one result object (valid
  until that method's next call), and line-of-sight checks never touch it.
- Online code (session, hub lobby, the SDK realtime client) is a separate chunk loaded when Online
  Duel starts.
