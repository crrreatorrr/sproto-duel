import { describe, expect, it } from 'vitest';
import { isqrt, len2, len3 } from './fixed';

/** The correction loops as they were before SD-01, for values where they ended. */
function reference(n: number): number {
  if (n <= 0) return 0;
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

describe('isqrt', () => {
  // A regression here is an endless loop, not a failed expect: vitest reports it as a hung worker.
  it('returns for any number (a hostile snapshot once hung the guest, SD-01)', () => {
    for (const n of [2 ** 53, 2 ** 53 + 2, 2 ** 80, 2 ** 105, 2 ** 106, 2 ** 107, 1e30, 4.3e33, 1e60, 1e300, Number.MAX_VALUE]) {
      const r = isqrt(n);
      expect(Math.abs(r / Math.sqrt(n) - 1)).toBeLessThan(1e-7);
    }
    expect(isqrt(Infinity)).toBe(Infinity);
    expect(isqrt(NaN)).toBe(0);
    expect(isqrt(-Infinity)).toBe(0);
    expect(isqrt(-1)).toBe(0);
    expect(len2(1e30, 1e30)).toBeGreaterThan(1e30);
    expect(len3(Infinity, 0, NaN)).toBe(0);
  });

  it('is the exact floor below 2^53, the same as before', () => {
    const check = (n: number) => {
      const r = isqrt(n);
      if (r !== reference(n) || BigInt(r) * BigInt(r) > BigInt(n) || BigInt(r + 1) * BigInt(r + 1) <= BigInt(n)) throw new Error(`isqrt(${n}) = ${r}`);
    };
    for (let n = 0; n < 20000; n++) check(n);
    // Around perfect squares, where a rounded root goes wrong, up to 2^53.
    for (let r = 3; r < 94906265; r += 9973) for (const d of [-1, 0, 1]) check(r * r + d);
    for (let d = 0; d < 1000; d++) check(Number.MAX_SAFE_INTEGER - d);
  });
});
