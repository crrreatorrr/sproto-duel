/** A forfeit OUTCOME reaches the host's log no matter which outcome listener runs first. */
import { describe, expect, it, vi } from 'vitest';
import type { Game } from '../core/Game';
import type { Match } from '../core/Match';
import { joinChunks } from '../sim-core';
import { OnlineController } from './OnlineController';
import type { OnlineSession } from './OnlineSession';
import type { Scheduler } from './transport';

function host() {
  let over = false;
  const sim = {
    get over() { return over; },
    forfeit: vi.fn(() => { over = true; }),
    log: () => ({ schema: 1, forfeit: { tick: 10, seat: 1 } }),
  };
  const game = { sim, simSeed: 77 } as unknown as Game;
  const sent: string[][] = [];
  const session = { isHost: true, seat: 0, sendLog: (chunks: string[]) => sent.push(chunks) } as unknown as OnlineSession;
  const ctl = new OnlineController(game, {} as Match, session, {} as Scheduler);
  ctl.active = true;
  return { ctl, sim, sent, game };
}

describe('OnlineController.settleOutcome', () => {
  it('records the forfeit and sends the log once, under the match seed, before stop()', () => {
    const { ctl, sim, sent, game } = host();
    const o = { status: 'forfeit', winnerSeat: 0 as const };
    ctl.settleOutcome(o); // App, first
    // What stop() does to the game: the seed is gone after it.
    (game as unknown as { simSeed: number | null }).simSeed = null;
    ctl.active = false;
    ctl.settleOutcome(o); // the controller's own listener, from the session's listener copy
    expect(sim.forfeit).toHaveBeenCalledTimes(1);
    expect(sim.forfeit).toHaveBeenCalledWith(1);
    expect(sent).toHaveLength(1);
    expect(sent[0][0].startsWith('m77:')).toBe(true);
    expect(JSON.parse(joinChunks(sent[0])!).forfeit).toEqual({ tick: 10, seat: 1 });
  });

  it('ignores outcomes that are not forfeits', () => {
    const { ctl, sim, sent } = host();
    ctl.settleOutcome({ status: 'verified', winnerSeat: 0 });
    expect(sim.forfeit).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
  });
});
