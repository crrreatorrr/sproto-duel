import { describe, expect, it } from 'vitest';
import { LockRefusals } from './LockRefusals';

describe('pointer lock refusals (SD-22)', () => {
  it('a second refusal in a row is explained, a single one is not', () => {
    const r = new LockRefusals();
    expect(r.refused(1000)).toBe(false);
    expect(r.refused(1500)).toBe(true);
    // Still refused at the next match: no need to ask for a click first.
    expect(r.refused(90_000)).toBe(true);
  });
  it('clicks inside the cooldown after Esc never count, however many', () => {
    const r = new LockRefusals();
    r.granted();
    r.released(10_000);
    for (const t of [10_100, 10_500, 11_000, 11_900]) expect(r.refused(t)).toBe(false);
    expect(r.refused(12_100)).toBe(false);
    expect(r.refused(12_600)).toBe(true);
  });
  it('a capture in between starts over', () => {
    const r = new LockRefusals();
    r.refused(1000);
    r.granted();
    expect(r.refused(20_000)).toBe(false);
  });
});
