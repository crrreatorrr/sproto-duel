import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { packFrames, type IntentFrame } from '../net/intent';
import { OP } from '../net/protocol';
import { seededRandom } from '../net/transport';
import { maxPayloadBytes } from '../net/wire';
import { SimWorld, simVersion } from '../sim-core';
import { PIECE_TICKS, PieceWriter, type PieceMsg } from './pieces';
import { MAX_PIECE_BYTES, MAX_RECORD_BYTES, MatchRecorder, RECORD_FORMAT, readFrames, type DuelRecord } from './record';
import { check } from './server';

const HEAD = { sim: 'dev', seed: 7, staffs: ['duel_staff_nobu', 'duel_staff_sproto'] as [string, string], hostSeat: 0 as const };
const PIECE: PieceMsg = { n: 0, i: ['', ''], g: [-1, 60], h: '0' };
const random = seededRandom(11);
const n = (below: number) => Math.floor(random() * below);
const frame = (tick: number): IntentFrame => ({ tick, mx: n(255) - 127, mz: n(255) - 127, facing: n(65536), aim: [n(9000) - 4500, n(1200), n(9000) - 4500], held: n(4), press: random() < 0.1 ? 1 + n(4095) : 0 });
const framesOf = (r: MatchRecorder) => readFrames(r.finish([null, null])!.frames);

describe('the hub\'s record', () => {
  it('keeps every frame once, the first copy, with the hub tick it came at', () => {
    const r = new MatchRecorder(HEAD), sent = Array.from({ length: 400 }, (_, k) => frame(5000 + k));
    r.piece(0, PIECE, 40);
    const at: number[] = [];
    let t = 3;
    for (let k = 0; k + 4 <= sent.length; k += 2) {
      r.input(t, packFrames(sent.slice(k, k + 4)));
      for (const i of k ? [2, 3] : [0, 1, 2, 3]) at[k + i] = t;
      t += random() < 0.1 ? 40 : 1;
    }
    // A second copy that says something else, and frames from long ago.
    r.input(t, packFrames([{ ...frame(5000), tick: sent[399].tick }, frame(5001), frame(12)]));
    expect(framesOf(r)).toEqual(sent.map((f, k) => ({ frame: f, t: at[k] })));
  });

  it('keeps frames that came out of order, after a jump, or many at once', () => {
    const r = new MatchRecorder(HEAD), sent = [900, 901, 899, 902, 5_000_000, 4_999_990, 5_000_001, ...Array.from({ length: 30 }, (_, k) => 5_000_010 + k)].map(frame);
    r.piece(0, PIECE, 40);
    r.input(1, packFrames(sent));
    expect(framesOf(r)).toEqual(sent.map((f) => ({ frame: f, t: 1 })));
  });

  it('copes with input that no page sends', () => {
    const r = new MatchRecorder(HEAD);
    r.piece(0, PIECE, 40);
    for (const f of [undefined, null, 'x', {}, [1, 2], [NaN, 0, 0, 0, 0, 0, 0, 0], [1e300, 0, 0, 0, 0, 0, 0, 0], [-5, 0, 0, 0, 0, 0, 0, 0], ['a', 0, 0, 0, 0, 0, 0, 0]]) r.input(1, f);
    r.input(2, [8, 1e300, -1e300, 1e9, 1e300, -1e300, 0.5, 1e9]);
    const kept = framesOf(r)!;
    expect(kept.map((k) => k.frame.tick)).toEqual([8]);
    expect(kept[0].frame.aim.every((v) => Math.abs(v) <= 50_000)).toBe(true);
    for (const text of ['!', '/', 'A', 'B', 'BB', 'J/////////////']) expect(readFrames(text)).toBeNull();
    expect(readFrames('')).toEqual([]);
  });

  it('keeps pieces in order, the first copy of each, and none that is too long', () => {
    const r = new MatchRecorder(HEAD);
    expect(r.finish([null, null])).toBeNull(); // an older page: nothing to check
    r.piece(60, { ...PIECE, h: 'a', extra: 'not kept' }, 50);
    r.piece(61, { ...PIECE, h: 'b' }, 50);
    r.piece(120, { ...PIECE, n: 1 }, MAX_PIECE_BYTES + 1);
    r.piece(180, { ...PIECE, n: 2 }, 50);
    r.piece(181, { ...PIECE, n: 1 }, 50);
    for (const x of [null, 'x', [], {}, { n: '3' }]) r.piece(200, x, 50);
    r.broke(1, 90);
    const result = { winnerSeat: 0 as const, wins: [2, 0] as [number, number], rounds: 2 };
    expect(r.finish([{ ...result, inputs: {} } as typeof result, null])).toEqual({
      format: RECORD_FORMAT, ...HEAD, frames: '', broken: [[1, 90]], results: [result, null],
      pieces: [{ t: 60, ...PIECE, h: 'a' }, { t: 180, ...PIECE, n: 2 }],
    });
  });

  it('gives up on a match that grows past the limit', () => {
    const r = new MatchRecorder(HEAD);
    for (let k = 0; k * MAX_PIECE_BYTES < MAX_RECORD_BYTES; k++) r.piece(k, { ...PIECE, n: k }, MAX_PIECE_BYTES);
    expect(r.finish([null, null])).toBeNull();
  });
});

it('the longest piece there can be fits a socket message and the record', () => {
  let longest = 0, sent = 0;
  const world = new SimWorld({ seed: 1, rules: 'online', arena: 'moonlit', staffs: ['a', 'b'] });
  const w = new PieceWriter((p) => {
    sent++;
    longest = Math.max(longest, JSON.stringify(p).length);
  });
  for (let k = 0; k < 100 * PIECE_TICKS; k++) {
    // Everything changes in every tick, the sim reads all of it, and every guest frame starts a new run.
    for (const z of world.wizards) z.facingRead = z.aimRead = true;
    const input = () => ({ move: n(129), held: n(4), press: 1 + n(4095), facing: n(1024), aimYaw: n(1024), aimPitch: n(513) - 256, aimDist: n(32) });
    w.tick(world, [input(), input(), null], k % 2 ? -1 : 10_000_000 + n(1_000_000));
  }
  expect(sent).toBe(100);
  expect(longest).toBeGreaterThan(1500);
  expect(longest).toBeLessThanOrEqual(MAX_PIECE_BYTES);
  expect(MAX_PIECE_BYTES).toBeLessThanOrEqual(maxPayloadBytes(OP.PIECE));
});

describe('docs/DUEL-CHECK.md', () => {
  const doc = fs.readFileSync(path.resolve('docs/DUEL-CHECK.md'), 'utf8');
  const example = JSON.parse(/```json\n(\{\n  "format"[\s\S]*?)```/.exec(doc)![1]) as DuelRecord;

  it('shows a record in this format, and explains every field', () => {
    const r = new MatchRecorder(HEAD);
    r.piece(1, PIECE, 40);
    const real = r.finish([null, null])!;
    expect(Object.keys(example)).toEqual(Object.keys(real));
    expect(Object.keys(example.pieces[0])).toEqual(Object.keys(real.pieces[0]));
    for (const key of [...Object.keys(real), 'n', 'i', 'g', 'h', 't']) expect(doc, key).toContain(`\`${key}\``);
    expect(readFrames(example.frames)!.length).toBeGreaterThan(0);
    // It is the start of a match. (After a change to the sim its fingerprint is another one.)
    expect(['not finished', 'fingerprint differs']).toContain(check({ ...example, sim: simVersion() }).reason);
  });

  it('shows how frames become text', () => {
    const rows = [...doc.matchAll(/^\| (\d+) \| .*?`\[?([\d,\s-]+)\]?` \| `(\S+)` \|$/gm)].map((m) => ({ t: Number(m[1]), f: JSON.parse(`[${m[2]}]`) as number[], text: m[3] }));
    expect(rows.map((r) => r.t)).toEqual([2, 3]);
    const r = new MatchRecorder(HEAD);
    r.piece(0, PIECE, 40);
    r.input(2, rows[0].f);
    r.input(3, [...rows[0].f, ...rows[1].f]);
    expect(r.finish([null, null])!.frames).toBe(rows[0].text + rows[1].text);
  });

  it('names every reason the check gives', () => {
    const source = fs.readFileSync(path.resolve('src/check/server.ts'), 'utf8');
    const reasons = new Set([...source.matchAll(/(?:refuse|answer)\((?:[^()']*\? e\.message : )?'([a-z ]+)'/g)].map((m) => m[1]));
    expect(reasons.size).toBeGreaterThan(9);
    for (const reason of reasons) expect(doc, reason).toContain(`| \`${reason}\` |`);
  });
});

describe('check/<sim version>.js', () => {
  // Outside the repository: this package is "type": "module", the hub's folder is not.
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'duel-check-'));
  afterAll(() => fs.rmSync(folder, { recursive: true, force: true }));

  it('is one CommonJS file that require() and import() both find check in, named after the sim', () => {
    fs.mkdirSync(path.join(folder, 'check'));
    fs.writeFileSync(path.join(folder, 'check', 'older.js'), '');
    const make = `import { writeCheck } from ${JSON.stringify(path.resolve('scripts/build-check.mjs'))}; console.log(await writeCheck(${JSON.stringify(folder)}, '0123456789abcdef'));`;
    expect(execFileSync(process.execPath, ['--input-type=module', '-e', make], { encoding: 'utf8' }).trim()).toBe('check/0123456789abcdef.js');
    expect(fs.readdirSync(path.join(folder, 'check'))).toEqual(['0123456789abcdef.js']);
    // As the hub's worker loads it: import() in a process of its own, without an environment.
    const file = path.join(folder, 'check', '0123456789abcdef.js');
    expect(fs.readFileSync(file, 'utf8')).toMatch(/^module\.exports = /m);
    const use = `const file = ${JSON.stringify(file)}, a = require(file).check; import(file).then((m) => {
      const record = { ...${JSON.stringify({ format: RECORD_FORMAT, ...HEAD, frames: '', pieces: [], broken: [], results: [null, null] })} };
      console.log(JSON.stringify([m.check === a, a({ ...record, sim: '0123456789abcdef' }), m.check(record), m.check(null)]));
    });`;
    expect(JSON.parse(execFileSync(process.execPath, ['-e', use], { encoding: 'utf8', env: {} }))).toEqual([
      true, { passed: false, winnerSeat: null, ticks: 0, reason: 'not finished' },
      { passed: false, winnerSeat: null, ticks: 0, reason: 'version' }, { passed: false, winnerSeat: null, ticks: 0, reason: 'bad record' },
    ]);
  }, 60_000);

  it('is not part of the page', () => {
    for (const entry of fs.readdirSync('src', { recursive: true, encoding: 'utf8' })) {
      if (!entry.endsWith('.ts') || entry.endsWith('.test.ts') || entry.startsWith('check')) continue;
      expect(fs.readFileSync(path.join('src', entry), 'utf8'), entry).not.toMatch(/check\/server|check\/['"`$]/);
    }
  });
});
