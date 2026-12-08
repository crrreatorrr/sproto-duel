import { describe, expect, it } from 'vitest';
import type { MatchHandle } from '@metaverse/hub-sdk';
import { OP } from './protocol';
import { HubRealtimeTransport } from './transport';

/** A MatchHandle that records each send and the options it was given. */
function fakeHandle(): { handle: MatchHandle; sends: { op: number; queue: boolean }[] } {
  const sends: { op: number; queue: boolean }[] = [];
  const handle = {
    send(op: number, _data: unknown, opts?: { queue?: boolean }) {
      sends.push({ op, queue: opts?.queue === true });
      return true;
    },
  } as unknown as MatchHandle;
  return { handle, sends };
}

describe('HubRealtimeTransport over a reconnect', () => {
  it('queues the messages that settle a match, so a reconnect cannot drop them', () => {
    const { handle, sends } = fakeHandle();
    const t = new HubRealtimeTransport(handle);
    // ROUND is settlement data too: the referee checks the RESULT against the ROUNDs (DUEL-003).
    for (const op of [OP.ROUND, OP.RESULT, OP.FORFEIT, OP.LOG, OP.ACCEPT, OP.DECLINE, OP.REMATCH]) t.send(op, '{}');
    expect(sends.every((s) => s.queue)).toBe(true);
  });

  it('does not queue live traffic that would be stale after a reconnect', () => {
    const { handle, sends } = fakeHandle();
    const t = new HubRealtimeTransport(handle);
    for (const op of [OP.INPUT, OP.SNAPSHOT, OP.PING, OP.SIGNAL, OP.HELLO]) t.send(op, '{}');
    expect(sends.some((s) => s.queue)).toBe(false);
  });
});
