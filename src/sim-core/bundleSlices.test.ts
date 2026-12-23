/** The committed server bundle replays the goldens in slices to their frozen results (bare Node context). */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { plansFor, readGoldens, runSliced, type SliceApi } from './testing/slices';

const source = fs.readFileSync(path.resolve(__dirname, '../../dist/duel-sim.server.js'), 'utf8');
const ctx = vm.createContext({});
vm.runInContext(source, ctx);
const version = vm.runInContext('DUEL_SIM_VERSION', ctx) as string;
const sim = vm.runInContext('DuelSim', ctx) as SliceApi & { replay(log: unknown): unknown };

describe('sliced replay of the goldens (server bundle)', () => {
  readGoldens().forEach((g, i) => {
    for (const [name, plan] of plansFor(g, i, 2)) {
      it(`${g.name} in ${name}`, () => {
        expect(runSliced(sim, { ...g.log, simVersion: version }, plan()).result).toEqual({ ...g.expect, simVersion: version });
      }, 300000);
    }
  });

  it('a step the host cut off ends the run: its half-played tick never makes a result', () => {
    const g = readGoldens().filter((x) => x.name === 'gauntlet-sahil-god-win')[0];
    const box = vm.createContext({ run: null, json: JSON.stringify({ ...g.log, simVersion: version }) });
    vm.runInContext(source, box);
    vm.runInContext('run = DuelSim.startReplay(json); DuelSim.stepReplay(run, 100)', box);
    expect(() => vm.runInContext('DuelSim.stepReplay(run, 1e9)', box, { timeout: 2 })).toThrow(/timed out/);
    for (let i = 0; i < 2; i++) {
      expect(vm.runInContext('DuelSim.stepReplay(run, 1e9)', box)).toMatchObject({ done: true, result: { ok: false, error: 'replay was interrupted', winnerSeat: null } });
    }
  });

  it('takes the log as JSON, and never another version', () => {
    const g = readGoldens().filter((x) => x.name === 'online-forfeit-seat0-intro')[0];
    const start = sim.startReplay as (log: unknown, opts?: unknown) => ReturnType<SliceApi['startReplay']>;
    const s = sim.stepReplay(start(JSON.stringify({ ...g.log, simVersion: version })), 1000);
    expect(s).toEqual({ done: true, result: { ...g.expect, simVersion: version } });
    for (const [log, error] of [[g.log, 'simVersion mismatch'], ['{ not json', 'log is not an object'], [undefined, 'log is not an object']]) {
      expect(sim.stepReplay(start(log, { anyVersion: true }), 1)).toMatchObject({ done: true, result: { ok: false, error } });
    }
  });
});
