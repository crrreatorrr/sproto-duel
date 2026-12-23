/**
 * Entry of the server bundle (dist/duel-sim.server.js). The build wraps this in
 * `var DuelSim = (function () { ... })();` after a first line `var DUEL_SIM_VERSION = '...';`.
 */
import { replay as run, startReplay as start, stepReplay, type ReplayResult, type ReplayRun } from './replay';
import { chunkLog, joinChunks, type DuelLog } from './log';
import { simVersion } from './version';

/** A log as its object or its JSON (null, which every entry point rejects, when that doesn't parse). */
function parsed(log: DuelLog | string): DuelLog {
  if (typeof log !== 'string') return log;
  try {
    return JSON.parse(log);
  } catch (e) {
    return null as unknown as DuelLog;
  }
}

/** `DuelSim.replay(log)`: never throws (see docs/SERVER-SIM.md). Accepts the log object or its JSON. */
export function replay(log: DuelLog | string): ReplayResult {
  return run(parsed(log));
}

/** `DuelSim.startReplay(log)`: the same replay in slices, moved on by `DuelSim.stepReplay(run, maxTicks)`. */
export function startReplay(log: DuelLog | string): ReplayRun {
  return start(parsed(log));
}

export const DUEL_SIM_VERSION = simVersion();
export { chunkLog, joinChunks, stepReplay };
