/**
 * Vitest setup file (vite.config.ts `test.setupFiles`), run in every test file before its tests.
 *
 * A worker reports progress to the main process over RPC calls (onTaskUpdate) that time out after
 * 60 s, and it only reads the replies when its event loop turns. Vitest goes from one test to the
 * next on microtasks alone, so a file of long synchronous tests never lets the loop turn: the golden
 * replays in bundle.test.ts block a worker for 13 s on an idle machine and 85 s under load, the
 * reply sits unread, and the run exits 1 with "Timeout calling onTaskUpdate" though every test
 * passed (DUEL-014). Yielding one macrotask before each test lets the worker read its replies, so
 * only a single test longer than 60 s could starve it.
 *
 * `setImmediate` is captured here, before any test can swap it for a fake timer.
 */
import { beforeEach } from 'vitest';

const realSetImmediate = globalThis.setImmediate;

beforeEach(() => new Promise<void>((resolve) => realSetImmediate(resolve)));
