/** A replay cut into slices ends exactly as the same replay in one go, whatever the slices. */
import { describe, expect, it } from 'vitest';
import { LogRecorder, SimWorld, fromBase64, replay, startReplay, stepReplay, toBase64, type DuelLog, type ReplayRun } from './index';
import { BUSY, Bot } from './testing/bot';
import { PLANS, plansFor, readGoldens, runSliced, type SliceApi } from './testing/slices';

const any = { anyVersion: true };
const api: SliceApi = { startReplay: (log) => startReplay(log, any), stepReplay };
const goldens = readGoldens();
const golden = (name: string) => goldens.filter((g) => g.name === name)[0];
const copy = (log: DuelLog): DuelLog => JSON.parse(JSON.stringify(log));

/** 60 ticks: seat 0 leaves during the intro. */
const intro = golden('online-forfeit-seat0-intro');
/** 1463 ticks, one seat, god mode from the start. */
const quick = golden('quick-god-mode');

/** Step a run to its end, `budget` at a time. */
function finish(run: ReplayRun, budget: number) {
  for (;;) {
    const s = stepReplay(run, budget);
    if (s.done) return s.result;
  }
}

describe('sliced replay of the goldens (source)', () => {
  goldens.forEach((g, i) => {
    for (const [name, plan] of plansFor(g, i, 0)) {
      it(`${g.name} in ${name}`, () => {
        expect(runSliced(api, g.log, plan()).result).toEqual({ ...g.expect, simVersion: 'dev' });
      }, 300000);
    }
  });
});

describe('sliced replay of bad logs', () => {
  const [seat0, seat1] = intro.log.inputs;
  const bytes = fromBase64(quick.log.inputs[0])!;
  const cases: [string, DuelLog, string][] = [
    ['null', null as unknown as DuelLog, 'log is not an object'],
    ['another schema', { ...quick.log, schema: 2 }, 'unsupported schema'],
    ['no ticks', { ...quick.log, ticks: 0 }, 'bad ticks'],
    ['a missing stream', { ...intro.log, inputs: [seat0] }, 'inputs must list 2 seat streams'],
    ['a stream that is not text', { ...intro.log, inputs: [seat0, 7 as unknown as string] }, 'bad base64 in seat 1'],
    ['a bad character at the end', { ...quick.log, inputs: [quick.log.inputs[0].slice(0, -4) + 'AA-A'] }, 'bad base64 in seat 0'],
    ['padding inside a stream', { ...intro.log, inputs: [seat0, 'AA==' + seat1] }, 'bad base64 in seat 1'],
    ['bad base64 and a bad forfeit', { ...intro.log, inputs: [seat0, 'x'], forfeit: { tick: -1, seat: 0 } }, 'bad base64 in seat 1'],
    ['a forfeit past the end', { ...intro.log, forfeit: { tick: 61, seat: 0 } }, 'bad forfeit'],
    ['a CPU forfeit', { ...quick.log, forfeit: { tick: 60, seat: 1 } }, 'a CPU seat cannot forfeit'],
    ['toggles out of order', { ...quick.log, godToggles: [{ tick: 9, on: true }, { tick: 8, on: false }] }, 'bad godToggles'],
    ['an empty stream', { ...intro.log, inputs: [seat0, ''] }, 'seat 1: truncated input stream at tick 0'],
    ['a stream cut short', { ...quick.log, inputs: [toBase64(bytes.slice(0, bytes.length >> 1))] }, 'seat 0: '],
    ['one tick too few', { ...quick.log, ticks: quick.log.ticks - 1 }, 'match did not finish'],
    ['one tick too many', { ...quick.log, ticks: quick.log.ticks + 1 }, 'log continues after the match ended'],
    ['a lie about the winner', { ...quick.log, claimed: { winnerSeat: 1 } }, 'claimed winnerSeat differs'],
    ['a lie about the ticks', { ...quick.log, claimed: { ticks: 5 } }, 'claimed ticks differ'],
  ];
  for (const [name, log, error] of cases) {
    it(name, () => {
      const whole = replay(log, any);
      expect(whole.ok).toBe(false);
      expect(whole.error!.indexOf(error), whole.error).toBe(0);
      expect(whole.endHash).toMatch(/^[0-9a-f]{16}$/);
      for (const plan of [() => () => 1, ...Object.values(PLANS)]) expect(runSliced(api, log, plan()).result).toEqual(whole);
    }, 60000);
  }

  it('another sim version', () => {
    const run = startReplay({ ...quick.log, simVersion: 'nope' });
    const s = stepReplay(run, 60);
    expect(s.done && s.result.error).toBe('simVersion mismatch');
  });
});

describe('forfeits and god mode on a slice boundary', () => {
  it('a forfeit before the first tick, on a boundary and after the last logged tick', () => {
    for (const [ticks, tick] of [[60, 0], [60, 30], [60, 60]]) {
      const log: DuelLog = { ...intro.log, ticks, forfeit: { tick, seat: 1 }, inputs: ['AA==', 'AA=='], claimed: undefined };
      const whole = replay(log, any);
      expect(whole).toMatchObject({ ok: true, winnerSeat: 0, endReason: 'forfeit', ticks: tick });
      for (const size of [1, 10, 30, 31, 60]) expect(runSliced(api, log, () => size).result).toEqual(whole);
    }
  });

  it('toggles apply once each, before their tick', () => {
    // God mode decides this fight, so a toggle lost, repeated or late ends it another way.
    const setup = { seed: 211, rules: 'quick' as const, arena: 'moonlit' as const, staffs: [null, null] };
    const world = new SimWorld(setup), rec = new LogRecorder(world), bot = new Bot(31, 0, BUSY);
    const at: Record<number, boolean> = { 0: true, 300: false, 600: true, 601: false, 660: true };
    while (!world.over) {
      if (rec.ticks in at) {
        rec.markGodMode(at[rec.ticks]);
        world.setGodMode(at[rec.ticks]);
      }
      const f = bot.input(world);
      rec.frame(0, f);
      world.step([f]);
      rec.after();
    }
    const whole = replay(rec.log(), any);
    expect(whole).toMatchObject({ ok: true, endHash: world.hash() });
    for (const size of [1, 60, 300]) expect(runSliced(api, rec.log(), () => size).result).toEqual(whole);
  }, 60000);
});

describe('step budgets', () => {
  it('a budget that is not a finite number of at least 1 moves one tick', () => {
    for (const bad of [0, -5, 0.5, NaN, Infinity, -Infinity, undefined, null, '60', {}]) {
      const run = startReplay(intro.log, any);
      const seen: number[] = [];
      let calls = 0;
      for (;;) {
        const s = stepReplay(run, bad as number);
        calls++;
        if (s.done) {
          expect(s.result, String(bad)).toEqual({ ...intro.expect, simVersion: 'dev' });
          break;
        }
        expect(s.ticks).toBe(60);
        if (s.tick) seen.push(s.tick);
      }
      // Tick by tick, plus a step or two to decode the two short streams.
      expect(seen).toEqual(Array.from({ length: 60 }, (_, i) => i + 1).slice(0, seen.length));
      expect(seen.length).toBeGreaterThanOrEqual(59);
      expect(calls).toBeLessThan(65);
    }
  });

  it('rounds a fraction down', () => {
    const run = startReplay(quick.log, any);
    let last = 0;
    for (let i = 0; i < 40; i++) {
      const s = stepReplay(run, 2.9);
      if (s.done) throw new Error('ended early');
      expect(s.tick - last).toBeLessThanOrEqual(2);
      last = s.tick;
    }
    expect(last).toBeGreaterThan(60);
  });

  it('spends the budget on decoding first, so a long stream cannot make one step slow', () => {
    // 40 000 valid characters: more than a step of 60 decodes.
    const run = startReplay({ ...quick.log, inputs: ['AAAA'.repeat(10000)] }, any);
    for (let i = 0; i < 5; i++) expect(stepReplay(run, 60)).toEqual({ done: false, tick: 0, ticks: quick.log.ticks });
    expect(finish(run, 60)).toEqual(replay({ ...quick.log, inputs: ['AAAA'.repeat(10000)] }, any));
  });
});

describe('runs are independent', () => {
  it('of each other and of a live world, stepped in turn', () => {
    const picks = ['gauntlet-sahil-god-win', 'gauntlet-obama-god-win', 'gauntlet-broccoli-god-win', 'quick-momentum', 'online-forfeit-seat1'].map(golden);
    const runs = picks.map((g) => startReplay(g.log, any));
    const play = (world: SimWorld, bot: Bot, ticks: number) => {
      for (let i = 0; i < ticks && !world.over; i++) world.step([bot.input(world)]);
    };
    const setup = { seed: 77, rules: 'gauntlet' as const, arena: 'moonlit' as const, staffs: ['duel_staff_momentum', null], bossId: 'agent', learned: ['carpet', 'breath'], godMode: true };
    const live = new SimWorld(setup), liveBot = new Bot(5, 0, BUSY);
    const results: unknown[] = picks.map(() => null);
    for (let turn = 0; results.indexOf(null) >= 0; turn++) {
      runs.forEach((run, i) => {
        const s = stepReplay(run, 1 + ((turn * 7 + i * 13) % 23));
        if (s.done) results[i] = s.result;
        play(live, liveBot, 1);
      });
    }
    picks.forEach((g, i) => expect(results[i], g.name).toEqual({ ...g.expect, simVersion: 'dev' }));
    // The live world went its own way too: the same fight played alone.
    const alone = new SimWorld(setup), aloneBot = new Bot(5, 0, BUSY);
    while (alone.tick < live.tick) play(alone, aloneBot, 1);
    expect(live.tick).toBeGreaterThan(1000);
    expect(live.hash()).toBe(alone.hash());
  }, 120000);

  it('of the log once started', () => {
    const log = copy(golden('online-forfeit-seat1').log);
    log.godToggles = [{ tick: 5, on: true }];
    const whole = replay(copy(log), any);
    expect(whole.ok).toBe(true);
    const run = startReplay(log, any);
    stepReplay(run, 100);
    log.seed = 1;
    log.ticks = 200;
    log.staffs[0] = 'duel_staff_nobu';
    log.inputs[0] = log.inputs[1] = 'AA==';
    log.forfeit!.seat = 0;
    log.forfeit!.tick = 150;
    log.godToggles[0].tick = 120;
    log.godToggles.push({ tick: 130, on: true });
    log.claimed!.winnerSeat = 1;
    log.claimed!.wins![0] = 2;
    expect(finish(run, 100)).toEqual(whole);
  });
});

describe('ended and foreign runs', () => {
  it('a finished run gives its result again', () => {
    for (const log of [intro.log, { ...intro.log, claimed: { rounds: 9 } }]) {
      const run = startReplay(log, any);
      const result = finish(run, 60);
      for (const budget of [1, 0, 1e9]) expect(stepReplay(run, budget)).toEqual({ done: true, result });
      expect(result).toEqual(replay(log, any));
    }
  });

  it('something that is not a run is refused, a copy of one included', () => {
    const run = startReplay(quick.log, any);
    stepReplay(run, 60);
    for (const x of [null, undefined, 5, {}, { ...run }]) {
      const s = stepReplay(x as ReplayRun, 60);
      expect(s).toMatchObject({ done: true, result: { ok: false, error: 'not a replay run', winnerSeat: null } });
    }
    expect(finish(run, 60)).toEqual({ ...quick.expect, simVersion: 'dev' });
  });
});
