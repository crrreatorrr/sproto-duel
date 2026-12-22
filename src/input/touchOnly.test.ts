import { describe, expect, it } from 'vitest';
import { touchOnly } from './touchOnly';

const device = (...matching: string[]) => (q: string) => matching.includes(q);

describe('touch-only devices (SD-23)', () => {
  it('a phone is; a desktop, a touch laptop and a tablet with a mouse are not', () => {
    expect(touchOnly(device('(pointer: coarse)'))).toBe(true);
    expect(touchOnly(device('(any-pointer: fine)'))).toBe(false);
    expect(touchOnly(device('(pointer: coarse)', '(any-pointer: fine)'))).toBe(false);
    expect(touchOnly(device())).toBe(false);
  });
});
