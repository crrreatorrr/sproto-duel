/**
 * DUEL-014: the worker's RPC calls to the main process (onTaskUpdate and friends) time out after
 * 60 s. Their replies are only read when the worker's event loop turns, and vitest runs one test
 * after the next on microtasks alone, so a file of synchronous tests (the golden replays in
 * bundle.test.ts take 85 s under load) used to starve the reply and fail the run with every test
 * passing. src/testSetup.ts yields a macrotask before each test; this file checks that it does.
 */
import { describe, expect, it } from 'vitest';

describe('test setup', () => {
  let ranAt = -1;
  let tests = 0;

  it('queues a macrotask from a synchronous test', () => {
    tests++;
    setImmediate(() => (ranAt = tests));
  });

  it('sees that macrotask run before the next synchronous test starts', () => {
    tests++;
    expect(ranAt, 'the event loop did not turn between two synchronous tests').toBe(1);
  });
});
