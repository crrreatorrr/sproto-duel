/**
 * Whole online duels (testing/duel.ts), written down by the stand-in hub and played again by the check.
 * `DUELS=200 npx vitest run src/check -t shaky` plays more of them than the suite does.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { packFrames, unpackFrames, type IntentFrame } from '../net/intent';
import { ARENA } from '../net/FakeArenaServer';
import { DEFAULT_STAFF, OP, type ResultMsg } from '../net/protocol';
import { seededRandom } from '../net/transport';
import { STAFF_IDS } from '../staff/catalog';
import { SimWorld } from '../sim-core';
import { SeatReader, SeatWriter, fromBase64 } from '../sim-core/log';
import { BUSY, CALM, DUMMY, type BotStyle } from '../sim-core/testing/bot';
import { PieceWriter, type PieceMsg } from './pieces';
import type { DuelRecord } from './record';
import type { DuelOptions, PlayedDuel } from './testing/duel';

// The guest's pictures are not part of these tests, only the match phase in them.
vi.mock('../net/snapshot', () => ({
  captureSnapshot: (g: { sim: { world: import('../sim-core').SimWorld } }, _m: unknown, tick: number) => {
    const m = g.sim.world.match;
    return { tick, match: { phase: m.phase, wins: m.wins, rounds: m.roundWinners.length, winner: m.winner } };
  },
  applySnapshot: () => {},
  applyProjectiles: () => {},
}));
vi.mock('../net/state', async (real) => ({ ...(await real<object>()), encodeSnapshot: (s: unknown) => JSON.stringify(s) }));

const { playDuel } = await import('./testing/duel');
const { check } = await import('./server');

/** Over JSON, as the hub stores it. */
const again = (r: unknown) => check(JSON.parse(JSON.stringify(r)));
const copy = (r: DuelRecord): DuelRecord => JSON.parse(JSON.stringify(r)) as DuelRecord;
const message = (frames: IntentFrame[]) => JSON.stringify({ t: frames[0].tick, f: packFrames(frames) });
/** The other seat's result: the match is disputed, and its record decides. */
const other = (r: ResultMsg): ResultMsg => ({ ...r, winnerSeat: r.winnerSeat === 0 ? 1 : 0, wins: [r.wins[1], r.wins[0]] });
/** Hardly fights: many of its rounds go to the clock. */
const LAZY: BotStyle = { ...CALM, fire: 0.02, blast: 0.0004, stun: 0 };

function expectPassed(d: PlayedDuel, matches = 1): void {
  expect(d.matches).toHaveLength(matches);
  expect(d.records).toHaveLength(matches);
  d.matches.forEach((m, k) => {
    const winner = m.world.match.winner;
    const winnerSeat = winner === 0 || winner === 1 ? winner : null;
    expect(m.outcome).toMatchObject({ status: winnerSeat === null ? 'draw' : 'verified', winnerSeat });
    expect(again(d.records[k])).toEqual({ passed: true, winnerSeat, ticks: m.world.tick, reason: null });
  });
}

/** A line that is as bad as this seed makes it, in ways that happen together. */
function shaky(seed: number): DuelOptions {
  const r = seededRandom(seed * 104729);
  const line = () => ({ latencyMs: 20 + r() * 130, jitterMs: r() * 120, stallEveryMs: 8000 + r() * 12000, stallMs: r() * 1200 });
  return {
    seed, hostSeat: (seed % 2) as 0 | 1, host: line(), guest: line(), inputLoss: r() * 0.2, hostFps: r() < 0.3 ? 20 + r() * 40 : 60,
    guestBreaks: r() < 0.3 ? [[10_000 + r() * 60_000, 500 + r() * 7000]] : [],
    styles: [[BUSY, CALM, BUSY], r() < 0.5 ? BUSY : CALM],
  };
}

describe('an honest duel passes the check', () => {
  it('over an even line, whoever hosts and whoever wins', async () => {
    const winners = new Set<string>();
    for (const [seed, hostSeat] of [[2, 0], [1, 0], [5, 1], [2, 1]] as const) {
      const d = await playDuel({ seed, hostSeat });
      expectPassed(d);
      expect(d.records[0].hostSeat).toBe(hostSeat);
      winners.add(`host ${hostSeat} winner ${d.matches[0].outcome!.winnerSeat}`);
    }
    expect([...winners].sort()).toEqual(['host 0 winner 0', 'host 0 winner 1', 'host 1 winner 0', 'host 1 winner 1']);
  }, 60_000);

  it('over a shaky line: jitter, stalls, lost input, slow screens, a guest who drops out and returns', async () => {
    const count = Number(process.env.DUELS ?? 8), wins = [0, 0];
    for (let seed = 1; seed <= count; seed++) {
      const d = await playDuel(shaky(seed));
      expect({ seed, answer: again(d.records[0]) }).toMatchObject({ seed, answer: { passed: true, reason: null, winnerSeat: d.matches[0].world.match.winner } });
      // On such a line the host's RESULT is sometimes lost to the four messages a tick, on an older hub too.
      expect(['agreed', 'no_result']).toContain(d.matches[0].outcome?.reason);
      wins[d.matches[0].world.match.winner]++;
    }
    expect(Math.min(...wins)).toBeGreaterThan(0);
    if (process.env.DUELS) console.log(`${count} duels, wins per seat ${wins.join(' and ')}`);
  }, 60_000 + Number(process.env.DUELS ?? 0) * 5000);

  it('with a third of the guest\'s messages lost', async () => {
    expectPassed(await playDuel({ seed: 3, inputLoss: 0.33 }));
  }, 30_000);

  it('with the guest\'s messages up to two seconds late', async () => {
    expectPassed(await playDuel({ seed: 4, guest: { latencyMs: 60, jitterMs: 60, stallEveryMs: 6000, stallMs: 2000 } }));
  }, 30_000);

  it('when the guest\'s connection breaks and comes back', async () => {
    const d = await playDuel({ seed: 5, hostSeat: 1, guestBreaks: [[15_000, 4000], [40_000, 1500]] });
    expect(d.records[0].broken.map(([seat]) => seat)).toEqual([0, 0, 0, 0]);
    expectPassed(d);
  }, 30_000);

  it('when that happens just after some of the guest\'s input was lost', async () => {
    // The host's page then has frames after a gap while the guest is away.
    for (const seed of [44, 48]) {
      const d = await playDuel(shaky(seed));
      expect({ seed, answer: again(d.records[0]) }).toMatchObject({ seed, answer: { passed: true, reason: null, winnerSeat: d.matches[0].world.match.winner } });
    }
  }, 30_000);

  it('when that happens again and again, and the hub hears of it later than of the silence', async () => {
    const breaks = Array.from({ length: 60 }, (_, k): [number, number] => [8000 + k * 1500, 300]);
    const d = await playDuel({ seed: 5, guestBreaks: breaks, guestSends: (op, data, ms) => (op === OP.INPUT && breaks.some(([from]) => ms >= from - 300 && ms < from) ? null : data) });
    expect(d.records[0].broken.length).toBeGreaterThan(110);
    // The page then holds an idle guest (-2 in `g`).
    expect(d.records[0].pieces.some((p) => p.g.includes(-2))).toBe(true);
    expectPassed(d);
  }, 30_000);

  it('when everything reaches the host a third of a second late', async () => {
    expectPassed(await playDuel({ seed: 6, host: { latencyMs: 350, jitterMs: 100 } }));
  }, 30_000);

  it('when the host\'s line stands still for up to 1.5 s every six seconds', async () => {
    for (const seed of [6, 10, 11]) {
      const d = await playDuel({ seed, host: { latencyMs: 60, jitterMs: 60, stallEveryMs: 6000, stallMs: 1500 } });
      expect({ seed, answer: again(d.records[0]) }).toMatchObject({ seed, answer: { passed: true, reason: null, winnerSeat: d.matches[0].world.match.winner } });
    }
  }, 30_000);

  it('in a rematch, with the other page as host', async () => {
    const d = await playDuel({ seed: 6, matches: 2, swapHosts: true });
    expectPassed(d, 2);
    expect(d.records.map((r) => r.hostSeat)).toEqual([0, 1]);
    expect(d.records[1].pieces[0].n).toBe(0);
  }, 30_000);

  it('when the clock decides the rounds, for either seat', async () => {
    for (const [styles, winner] of [[[LAZY, DUMMY], 1], [[DUMMY, LAZY], 0]] as const) {
      const d = await playDuel({ seed: 2, styles: [...styles] as [BotStyle, BotStyle] });
      expect(d.matches[0].world.match).toMatchObject({ winner, lastReason: 'time' });
      expectPassed(d);
    }
  }, 30_000);

  it('when nobody wins', async () => {
    const d = await playDuel({ seed: 1, styles: [DUMMY, DUMMY] });
    expect(d.matches[0].outcome).toMatchObject({ status: 'draw', winnerSeat: null });
    expectPassed(d);
  }, 30_000);

  it('when the guest disagrees with the host: the check says who won', async () => {
    const d = await playDuel({ seed: 5, guestResult: other });
    expect(d.matches[0].outcome).toMatchObject({ status: 'disputed', winnerSeat: null, checking: true });
    expect(again(d.records[0])).toMatchObject({ passed: true, winnerSeat: d.matches[0].world.match.winner });
  }, 30_000);
});

describe('whatever the guest\'s page sends, the record holds what the host\'s page played', () => {
  /** Every INPUT changed or left out; `ms` since START. */
  const sends = (change: (frames: IntentFrame[], ms: number, m: { t: number; f: number[] }) => string | null): DuelOptions['guestSends'] => (op, data, ms) => {
    if (op !== OP.INPUT) return data;
    const m = JSON.parse(data) as { t: number; f: number[] };
    return change(unpackFrames(m.f), ms, m);
  };
  const last = (frames: IntentFrame[]) => frames[frames.length - 1];
  const during = (ms: number) => ms > 20_000 && ms < 35_000;

  const cases: [string, () => DuelOptions['guestSends']][] = [
    ['one INPUT without its t', () => {
      let done = false;
      return sends((f, ms, m) => (done || ms < 20_000 ? JSON.stringify(m) : ((done = true), JSON.stringify({ f: packFrames(f.map((x) => ({ ...x, facing: (x.facing + 20_000) & 0xffff, press: 1 }))) }))));
    }],
    ['three times as many frames', () => {
      let tick = 1000;
      return sends((f) => message(f.slice(-2).flatMap((x) => [x, x, x]).map((x) => ({ ...x, tick: tick++ }))));
    }],
    ['now and then one frame', () => {
      let n = 0;
      return sends((f, ms) => (!during(ms) ? message(f) : ++n % 20 ? null : message([last(f)])));
    }],
    ['one frame, and then that one again', () => {
      let first: IntentFrame | null = null;
      return sends((f) => message([(first ??= f[0])]));
    }],
    ['many at once, the last one far ahead of the others', () => {
      let kept: IntentFrame[] = [], n = 0;
      return sends((f, ms) => {
        if (!during(ms)) return message(f);
        kept.push(...f.slice(-2));
        if (++n % 45) return null;
        const out = [...kept.slice(0, 40).map((x) => ({ ...x, press: 1 })), last(kept)];
        kept = [];
        return message(out);
      });
    }],
    ['ticks that jump ahead and go on from there', () => sends((f, ms) => message(ms < 20_000 ? f : f.map((x) => ({ ...x, tick: x.tick + 5000 }))))],
    ['a press in every frame', () => sends((f) => message(f.map((x) => ({ ...x, press: 1 + (x.tick % 4095) }))))],
  ];
  it.each(cases)('%s', async (_name, plan) => {
    for (const seed of [2, 5]) {
      const d = await playDuel({ seed, guestResult: other, guestSends: plan(), host: { latencyMs: 60, jitterMs: 60, stallEveryMs: 10_000, stallMs: 1000 } });
      expect(d.matches[0].outcome).toMatchObject({ status: 'disputed', checking: true });
      expect({ seed, answer: again(d.records[0]) }).toMatchObject({ seed, answer: { passed: true, reason: null, winnerSeat: d.matches[0].world.match.winner } });
    }
  }, 60_000);

  it('frames the hub does not take do not count as input: a guest who sends no others has left', async () => {
    const d = await playDuel({ seed: 5, guestResult: other, guestSends: sends((f, ms) => message(ms < 20_000 ? f : f.map((x) => ({ ...x, tick: x.tick + 2e12 })))) });
    expect(d.matches[0].outcome).toMatchObject({ status: 'forfeit', reason: 'guest_stalled', winnerSeat: d.matches[0].start.hostSeat });
  }, 30_000);
});

describe('a record that does not hold together is refused', () => {
  let duel: PlayedDuel, record: DuelRecord;
  beforeAll(async () => {
    duel = await playDuel({ seed: 5, host: { latencyMs: 40, jitterMs: 40 }, guest: { latencyMs: 40, jitterMs: 40 } });
    record = duel.records[0];
    expectPassed(duel);
  }, 30_000);

  /** The guest's frames on the host's page, changed; null: the page does without. */
  const played = async (change: (f: IntentFrame, sinceStartMs: number) => IntentFrame | null, options: DuelOptions = {}) => {
    const d = await playDuel({
      ...options, seed: 5,
      hostGets: (op, data, ms) => {
        if (op !== OP.INPUT) return data;
        const frames = unpackFrames((JSON.parse(data) as { f: number[] }).f).map((f) => change(f, ms));
        return frames.includes(null) ? null : JSON.stringify({ t: 0, f: packFrames(frames as IntentFrame[]) });
      },
    });
    return again(d.records[0]);
  };

  it('when the match was not played with the input that was passed on', async () => {
    expect(await played((f) => ({ ...f, mx: 0, mz: 0, held: 0, press: 0 }))).toMatchObject({ passed: false, winnerSeat: null, reason: 'inputs differ' });
    // Only the shots are gone, only the aim is off, or one press in the match is new.
    expect(await played((f) => ({ ...f, held: 0 }))).toMatchObject({ reason: 'inputs differ' });
    expect(await played((f) => ({ ...f, facing: (f.facing + 400) & 0xffff }))).toMatchObject({ reason: 'inputs differ' });
    let one = 0; // the newest frame of a message: its first copy is the one that is played
    expect(await played((f, ms) => (ms > 20_000 && (one ||= f.tick + 3) === f.tick ? { ...f, press: f.press ^ 1 } : f))).toMatchObject({ reason: 'inputs differ' });
  }, 60_000);

  it('when input that came was not used', async () => {
    expect(await played(() => null)).toMatchObject({ passed: false, reason: 'late' });
    // For long stretches, by a guest who presses nothing and by one who does.
    const some = (f: IntentFrame, ms: number) => (ms % 3000 < 1500 ? f : null);
    expect(await played(some, { styles: [BUSY, DUMMY] })).toMatchObject({ passed: false, reason: 'input not used' });
    expect(await played(some)).toMatchObject({ passed: false, reason: 'inputs differ' });
  }, 60_000);

  /** The guest's frames reach the host's page all the same, but `open(ms, waiting)` says when. */
  const heldBack = async (open: (ms: number, waiting: IntentFrame[]) => boolean) => {
    const answers: string[] = [];
    for (const seed of [2, 5, 6, 7]) {
      let waiting: IntentFrame[] = [];
      const d = await playDuel({
        seed, hostSeat: (seed % 2) as 0 | 1,
        hostGets: (op, data, ms) => {
          if (op !== OP.INPUT) return data;
          waiting.push(...unpackFrames((JSON.parse(data) as { f: number[] }).f));
          if (ms > 3000 && !open(ms, waiting)) return null;
          const out = message(waiting);
          waiting = [];
          return out;
        },
      });
      answers.push(again(d.records[0]).reason ?? 'passed');
    }
    return answers;
  };
  const NOT_USED = Array(4).fill('input not used') as string[];

  it('when it was used, but again and again too late to matter', async () => {
    for (const [every, held] of [[9000, 2500], [9000, 1300], [4000, 1300], [1000, 700]]) {
      expect({ every, held, answers: await heldBack((ms) => ms % every >= held) }).toEqual({ every, held, answers: NOT_USED });
    }
  }, 60_000);

  it('when it waited each time the guest pressed something', async () => {
    let since = 0;
    expect(await heldBack((ms, waiting) => {
      const open = !waiting.some((f) => f.press) || ms - since > 700;
      if (open) since = ms;
      return open;
    })).toEqual(NOT_USED);
  }, 30_000);

  it('when the pieces came late, or sooner than the match can run', () => {
    const last = record.pieces[record.pieces.length - 1].t;
    expect(again({ ...record, pieces: record.pieces.map((p) => ({ ...p, t: last })) })).toMatchObject({ passed: false, reason: 'late' });
    expect(again({ ...record, pieces: record.pieces.map((p) => ({ ...p, t: p.t + 4 * 30 })) })).toMatchObject({ passed: false, reason: 'late' });
    // Played before the input was passed on.
    expect(again({ ...record, pieces: record.pieces.map((p) => ({ ...p, t: Math.max(0, p.t - 60) })) })).toMatchObject({ passed: false, reason: 'inputs differ' });
    // A match in which nobody does anything, at its own speed and at twice that.
    const world = new SimWorld({ seed: 3, rules: 'online', arena: 'moonlit', staffs: record.staffs }), pieces: PieceMsg[] = [];
    const writer = new PieceWriter((p) => pieces.push(p)), idle = { move: 0, held: 0, press: 0, facing: 0, aimYaw: 0, aimPitch: 0, aimDist: 0 };
    while (!world.over) {
      world.step([idle, idle, null]);
      writer.tick(world, [idle, idle, null], -1);
    }
    const quiet = (hubTicks: number) => again({ ...record, seed: 3, frames: '', results: [null, null], pieces: pieces.map((p) => ({ ...p, t: (p.n + 1) * hubTicks })) });
    expect(quiet(30)).toEqual({ passed: true, winnerSeat: null, ticks: world.tick, reason: null });
    expect(quiet(15)).toMatchObject({ passed: false, reason: 'too early' });
  });

  it('when the host\'s inputs do not lead to its fingerprints', () => {
    const r = copy(record), p = r.pieces[40];
    const seat = r.hostSeat, from = new SeatReader(fromBase64(p.i[seat])!), to = new SeatWriter();
    for (let k = 0; k < 60; k++) to.push({ ...from.next()!, move: 1 + (k % 128), noFacing: false, noAim: false }, true, true);
    p.i[seat] = to.encode();
    expect(again(r)).toMatchObject({ passed: false, reason: 'fingerprint differs' });
  });

  it('when the host\'s result is another one', () => {
    const r = copy(record), mine = r.results[r.hostSeat]!, winner = mine.winnerSeat === 0 ? 1 : 0;
    r.results[r.hostSeat] = { ...mine, winnerSeat: winner };
    expect(again(r)).toMatchObject({ passed: false, winnerSeat: null, reason: 'other winner' });
    r.results[r.hostSeat] = { ...mine, rounds: mine.rounds + 1 };
    expect(again(r)).toMatchObject({ passed: false, reason: 'result differs' });
  });

  it('with other staffs, another seed or another host seat', () => {
    const [a, b] = record.staffs;
    expect(again({ ...record, staffs: [b, a] })).toMatchObject({ passed: false, reason: 'fingerprint differs' });
    expect(again({ ...record, staffs: [a, STAFF_IDS.find((s) => s !== b)] })).toMatchObject({ passed: false, reason: 'fingerprint differs' });
    expect(again({ ...record, seed: record.seed + 1 })).toMatchObject({ passed: false, reason: 'fingerprint differs' });
    expect(again({ ...record, hostSeat: 1 - record.hostSeat })).toMatchObject({ passed: false });
  });

  it('with a gap in the pieces, or a host who was away', async () => {
    expect(again({ ...record, pieces: record.pieces.filter((_, k) => k !== 30) })).toMatchObject({ passed: false, reason: 'player rejoined' });
    expect(again({ ...record, pieces: record.pieces.slice(1) })).toMatchObject({ passed: false, reason: 'player rejoined' });
    // Also when no piece fell into the time the host was away.
    expect(again({ ...record, broken: [[record.hostSeat, 610], [record.hostSeat, 615]] })).toMatchObject({ passed: false, reason: 'player rejoined' });
    const d = await playDuel({ seed: 5, hostBreaks: [[20_000, 1500]] });
    expect(d.matches[0].outcome).toMatchObject({ status: 'verified' });
    expect(again(d.records[0])).toMatchObject({ passed: false, reason: 'player rejoined' });
  }, 30_000);

  it('when it ends before the match does', () => {
    expect(again({ ...record, pieces: record.pieces.slice(0, 100) })).toMatchObject({ passed: false, ticks: 6000, reason: 'not finished' });
    expect(again({ ...record, pieces: [] })).toMatchObject({ passed: false, ticks: 0, reason: 'not finished' });
  });

  it('from another version of the sim', () => {
    expect(again({ ...record, sim: '0123456789abcdef' })).toEqual({ passed: false, winnerSeat: null, ticks: 0, reason: 'version' });
  });

  it('and whatever it is given, it answers and does not throw', () => {
    const bad: unknown[] = [undefined, null, 0, 'x', [], {}, { ...record, format: 2 }, { ...record, frames: 7 }, { ...record, frames: '!' }, { ...record, frames: record.frames.slice(0, -1) + '/' }];
    for (const key of Object.keys(record)) for (const v of [undefined, null, -1, 1e300, 'x', [], [null], [[null, null]], {}]) {
      // A page that sent no RESULT leaves null there, and nothing broken is the usual case.
      if (key === 'results' || (key === 'broken' && Array.isArray(v) && !v.length)) continue;
      bad.push({ ...record, [key]: v });
    }
    for (const key of ['n', 'i', 'g', 'h', 't']) for (const v of [undefined, null, -1, NaN, 'x', [], [null, null], [[], []], [1e13, 60], [5, 61], [-3, 60]]) {
      bad.push({ ...record, pieces: record.pieces.map((p, k) => (k === 3 ? { ...p, [key]: v } : p)) });
    }
    for (const x of bad) {
      const a = check(x);
      expect({ a, passed: a.passed, keys: Object.keys(a) }).toMatchObject({ passed: false, keys: ['passed', 'winnerSeat', 'ticks', 'reason'] });
      expect(a.reason).toMatch(/^[a-z ]{4,40}$/);
      expect(a.reason).not.toBe('error');
    }
    // One answer does not depend on the ones before it.
    expect(again(record)).toEqual(again(record));
    expect(again(record).passed).toBe(true);
  }, 60_000);
});

describe('older hubs and pages', () => {
  it('a hub that does not ask for it gets no pieces, and the match goes as before', async () => {
    const d = await playDuel({ seed: 5, oldHub: true });
    const [m] = d.matches;
    expect(m.start.record).toBeUndefined();
    expect(m.hostOps.map(([op]) => op)).not.toContain(OP.PIECE);
    expect(m.outcome).toMatchObject({ status: 'verified', winnerSeat: m.world.match.winner });
    expect(m.outcome!.checking).toBeUndefined();
    expect(d.dropped).toBe(0);
    // The same match as on a hub that asks: nothing but the pieces is different.
    const asked = await playDuel({ seed: 5 });
    expect(asked.matches[0].hostOps.filter(([op]) => op !== OP.PIECE)).toEqual(m.hostOps);
    expect(asked.matches[0].world.hash()).toBe(m.world.hash());
  }, 30_000);

  const withoutSim = (op: number, data: string) => {
    if (op !== OP.HELLO) return data;
    const { sim, ...old } = JSON.parse(data) as { sim: string };
    expect(sim).toBe('dev');
    return JSON.stringify(old);
  };
  it('an older page as host: not recorded', async () => {
    const d = await playDuel({ seed: 5, hostSends: withoutSim });
    expect(d.records).toEqual([]);
    expect(d.matches[0].outcome).toMatchObject({ status: 'verified' });
    expect(d.matches[0].hostOps.map(([op]) => op)).not.toContain(OP.PIECE);
  }, 30_000);
  it('an older page as guest: recorded, and it passes', async () => {
    expectPassed(await playDuel({ seed: 5, guestSends: withoutSim }));
  }, 30_000);

  it('the pieces do not push the result out where only four messages a tick are taken', async () => {
    const d = await playDuel({ seed: 7, hostFps: 15, host: { latencyMs: 60, stallEveryMs: 5000, stallMs: 900 } });
    expect(d.matches[0].outcome).toMatchObject({ status: 'verified' });
    expect(d.matches[0].hostOps.filter(([op]) => op === OP.RESULT)).toHaveLength(1);
    expect(d.records[0].pieces.map((p) => p.n)).toEqual(d.records[0].pieces.map((_, k) => k));
  }, 30_000);
});

it('the staffs in these duels are the ones the pages asked for', async () => {
  const d = await playDuel({ seed: 9, oldHub: true });
  expect(d.matches[0].start.staffs).not.toContain(DEFAULT_STAFF);
  expect(ARENA.TICK_RATE).toBe(30);
}, 30_000);
