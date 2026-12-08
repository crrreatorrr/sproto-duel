/**
 * DUEL-ON-002: at match end the host sends the snapshot that carries matchEnd before RESULT and the
 * log. The guest sends its own RESULT only once it has seen matchEnd; when that snapshot came after
 * the log and the log cost the host its socket, the guest never saw the end and every match ended
 * `disputed no_result`.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('./snapshot', () => ({
  captureSnapshot: (_g: unknown, match: { phase: string }, tick: number) => ({ tick, match: { phase: match.phase } }),
  applySnapshot: () => {},
  applyProjectiles: () => {},
}));
vi.mock('./state', () => ({ encodeSnapshot: (s: unknown) => JSON.stringify(s) }));

const { OnlineController } = await import('./OnlineController');
type Ctl = InstanceType<typeof OnlineController>;

function host(simTick: number) {
  const calls: string[] = [];
  const sim = { over: true, forfeit: vi.fn(), log: () => ({ schema: 1 }), world: { tick: 0 } };
  const game = { sim, simSeed: 7, simTick, role: 'host' } as never;
  const session = {
    isHost: true,
    seat: 0,
    state: 'playing',
    remoteInput: { lastApplied: 3 },
    sendSnapshot: (s: string) => calls.push('snapshot ' + JSON.parse(s).match.phase),
    sendResult: () => calls.push('result'),
    sendLog: () => calls.push('log'),
  } as never;
  const match = { phase: 'matchEnd', wins: [2, 0] } as never;
  const ctl = new OnlineController(game, match, session, {} as never) as Ctl;
  ctl.active = true;
  const c = ctl as unknown as { seats: unknown[]; onMatchEnd(w: unknown): void; hostTick(): void };
  c.seats = [{ side: 0 }, { side: 1 }];
  return { c, calls, game: game as { simTick: number } };
}

describe('OnlineController match end (host)', () => {
  it('sends the matchEnd snapshot, then RESULT, then the log', () => {
    const { c, calls } = host(301);
    c.onMatchEnd(null);
    expect(calls).toEqual(['snapshot matchEnd', 'result', 'log']);
  });

  it('does not send a second snapshot for the same tick from the tick hook', () => {
    const { c, calls } = host(300);
    c.onMatchEnd(null);
    c.hostTick();
    expect(calls.filter((x) => x.startsWith('snapshot'))).toHaveLength(1);
  });
});
