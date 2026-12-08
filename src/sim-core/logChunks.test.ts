/**
 * OP.LOG assembly (QA DUEL-015): the host uploads its input log as chunkLog() parts and the server
 * puts them back with DuelSim.joinChunks before replaying. A boss-length log takes several parts;
 * any order must work, and anything incomplete or mixed must come back null, in the source and
 * in the committed server bundle alike.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { CHUNK_BYTES, chunkLog, joinChunks } from './index';

const ROOT = path.resolve(__dirname, '../..');
const golden = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/golden/versus-busy-mirror.json'), 'utf8'));

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'dist/duel-sim.server.js'), 'utf8'), ctx);
const version = vm.runInContext('DUEL_SIM_VERSION', ctx) as string;
const bundleJoin = (chunks: unknown): string | null => {
  ctx.CHUNKS = chunks;
  return vm.runInContext('DuelSim.joinChunks(CHUNKS)', ctx);
};
const joins: [string, (c: string[]) => string | null][] = [
  ['source', (c) => joinChunks(c)],
  ['bundle', (c) => bundleJoin(c)],
];

/** Deterministic shuffle (the order parts arrive in is up to the network). */
function shuffled<T>(list: T[], seed: number): T[] {
  const out = list.slice();
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

describe('log chunks', () => {
  const json = JSON.stringify({ ...golden.log, simVersion: version });
  const chunks = chunkLog(json, 'm77');

  it('splits a busy match log into headed parts of at most CHUNK_BYTES', () => {
    expect(json.length).toBeGreaterThan(2 * CHUNK_BYTES);
    expect(chunks.length).toBe(Math.ceil(json.length / (CHUNK_BYTES - `m77:${chunks.length - 1}:${chunks.length}:`.length)));
    chunks.forEach((c, i) => {
      expect(c.length).toBeLessThanOrEqual(CHUNK_BYTES);
      expect(c.startsWith(`m77:${i}:${chunks.length}:`)).toBe(true);
    });
    // The bundle splits the same way.
    ctx.JSON_TEXT = json;
    expect(vm.runInContext('DuelSim.chunkLog(JSON_TEXT, "m77")', ctx)).toEqual(chunks);
  });

  it('the joined log replays on the server bundle to the golden result', () => {
    ctx.LOG = bundleJoin(shuffled(chunks, 9));
    const r = JSON.parse(vm.runInContext('JSON.stringify(DuelSim.replay(LOG))', ctx));
    for (const k of Object.keys(golden.expect)) expect(r[k], k).toEqual(golden.expect[k]);
  });

  for (const [name, join] of joins) {
    it(`${name}: joins the parts in any order`, () => {
      for (const seed of [1, 2, 3, 4, 5]) expect(join(shuffled(chunks, seed))).toBe(json);
      expect(join(chunks.slice().reverse())).toBe(json);
    });

    it(`${name}: anything incomplete, mixed or malformed is null`, () => {
      const other = chunkLog(json, 'm78');
      const longer = chunkLog(json + ' '.repeat(CHUNK_BYTES), 'm77');
      const bad: unknown[][] = [
        [],
        chunks.slice(1), // first part missing
        chunks.slice(0, -1), // last part missing
        [other[0], ...chunks.slice(1)], // a part of another log
        [longer[0], ...chunks.slice(1)], // a part counting a different total
        [...chunks.slice(0, -1), `m77:${chunks.length}:${chunks.length}:x`], // index past the total
        [...chunks.slice(0, -1), chunks[chunks.length - 1] + 'x'.repeat(CHUNK_BYTES)], // oversized
        [...chunks.slice(0, -1), 42], // not a string
        ['no header at all'],
        ['m77:-1:1:{}'],
        ['m77:0:0:{}'],
      ];
      for (const list of bad) expect(join(list as string[]), JSON.stringify(list).slice(0, 80)).toBeNull();
      expect(join(null as unknown as string[])).toBeNull();
    });
  }
});
