import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

type Known = { always: Record<string, string>; sometimes: Record<string, string> };
type Verdict = { ok: boolean; fresh: string[]; expected: string[]; fixed: string[]; gone: string[] };

const script = (name: string) => path.join(process.cwd(), 'scripts', name);
const { verdict } = (await import(/* @vite-ignore */ script('qa-verdict.mjs'))) as {
  verdict(run: { results: { name: string; pass: boolean }[]; known: Known; all: string[] }): Verdict;
};

const known: Known = { always: { old: 'why' }, sometimes: { flaky: 'why' } };
const all = ['a', 'b', 'old', 'flaky'];
const run = (r: Record<string, boolean>, k = known) => verdict({ results: Object.entries(r).map(([name, pass]) => ({ name, pass })), known: k, all });

describe('nightly harness verdict (SD-17)', () => {
  it('is green with only known failures', () => {
    expect(run({ a: true, b: true, old: false, flaky: false })).toMatchObject({ ok: true, expected: ['old', 'flaky'] });
    expect(run({ a: true, b: true, old: false, flaky: true }).ok).toBe(true);
    // A shard without the listed scenarios.
    expect(run({ a: true }).ok).toBe(true);
  });

  it('is red on a new failure', () => {
    expect(run({ a: false, old: false })).toMatchObject({ ok: false, fresh: ['a'] });
  });

  it('is red when a known failure starts to pass, or its scenario is gone', () => {
    expect(run({ a: true, old: true })).toMatchObject({ ok: false, fixed: ['old'] });
    expect(run({ a: true }, { always: { renamed: 'why' }, sometimes: {} })).toMatchObject({ ok: false, gone: ['renamed'] });
  });

  it('is red when nothing ran', () => {
    expect(run({}).ok).toBe(false);
  });

  it('every entry in the real list says why', () => {
    const real = JSON.parse(readFileSync(script('qa-known-failures.json'), 'utf8')) as Known;
    for (const why of [...Object.values(real.always), ...Object.values(real.sometimes)]) expect(why.length).toBeGreaterThan(20);
    expect(Object.keys(real.always).filter((n) => n in real.sometimes)).toEqual([]);
  });
});
