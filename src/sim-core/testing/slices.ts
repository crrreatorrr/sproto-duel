/** Drive a sliced replay (`startReplay` / `stepReplay`, from source or from the server bundle) in tests. */
import fs from 'node:fs';
import path from 'node:path';
import type { DuelLog } from '../log';
import type { ReplayResult, ReplayRun, ReplayStep } from '../replay';
import { Rng } from '../rng';

export interface Golden {
  name: string;
  log: DuelLog;
  expect: Omit<ReplayResult, 'simVersion'>;
}

/** The frozen matches of tests/golden, in file order. */
export function readGoldens(): Golden[] {
  const dir = path.resolve(__dirname, '../../../tests/golden');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

/** Ways to cut a replay up: each makes a function that gives the next step's budget. */
export const PLANS: Record<string, () => () => number> = {
  sevens: () => () => 7,
  sixties: () => () => 60,
  // Sizes that change from call to call, 1 to 200 with a long one now and then.
  mixed: () => {
    const r = new Rng(4242);
    return () => (r.range(0, 40) === 0 ? r.range(1000, 5000) : r.range(1, 200));
  },
  huge: () => () => 1e9,
};

/**
 * The plans a golden is replayed with. The short ones get every plan, and slices of one tick: a cut
 * at every tick there is. A long one gets one plan, by its place in the list (`turn` offsets it, so
 * source and bundle use different ones), which costs the suite one more replay of each. All plans
 * for all of them: `REPLAY_SLICES=all npx vitest run Slices`.
 */
export function plansFor(g: Golden, index: number, turn: number): [string, () => () => number][] {
  const all = Object.entries(PLANS);
  if (g.log.ticks <= 4000) return [['ones', () => () => 1], ...all];
  return process.env.REPLAY_SLICES === 'all' ? all : [all[(index + turn) % all.length]];
}

export interface SliceApi {
  startReplay(log: DuelLog): ReplayRun;
  stepReplay(run: ReplayRun, maxTicks: number): ReplayStep;
}

/** Replay `log` in slices of `next()` ticks. Throws when a step goes over its budget or stands still. */
export function runSliced(api: SliceApi, log: DuelLog, next: () => number): { result: ReplayResult; steps: number } {
  const run = api.startReplay(log);
  let tick = 0, still = 0;
  for (let steps = 1; ; steps++) {
    const budget = next();
    const s = api.stepReplay(run, budget);
    const now = s.done ? s.result.ticks : s.tick;
    if (now < tick || now - tick > budget) throw new Error(`a step of ${budget} went from tick ${tick} to ${now}`);
    if (s.done) return { result: s.result, steps };
    // Decoding the streams takes steps without ticks, before the first one only.
    if (now === tick && (tick > 0 || ++still > 2000)) throw new Error(`a step of ${budget} stood still at tick ${tick}`);
    tick = now;
  }
}
