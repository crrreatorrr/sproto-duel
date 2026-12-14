import { describe, expect, it } from 'vitest';
import { ALL_GAME_EVENTS, HANDLED, IGNORED, coverageProblems } from './eventCoverage';

describe('audio event coverage', () => {
  it('HANDLED ∪ IGNORED is every GameEvents key, with no overlap', () => {
    expect(coverageProblems()).toEqual([]);
    const union = new Set<string>([...HANDLED, ...Object.keys(IGNORED)]);
    expect([...union].sort()).toEqual([...ALL_GAME_EVENTS].sort());
  });

  it('callout and bossStage are ignored with reasons', () => {
    const ignored = IGNORED as Readonly<Record<string, string>>;
    expect(ignored.callout).toMatch(/\w/);
    expect(ignored.bossStage).toMatch(/\w/);
  });
});
