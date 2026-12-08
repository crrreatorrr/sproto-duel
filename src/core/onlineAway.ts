/**
 * Online Duel and a hidden tab (DUEL-011). A background tab gets no animation frames, so the game
 * loop stops: the host sends no snapshots and the guest no input. The referee forfeits the side
 * whose stream stopped once it has been quiet for STALL_S (`host_stalled` / `guest_stalled`). The
 * game can't keep playing in a background tab, so it tells the player instead: before the fight,
 * when they come back, and in the outcome text.
 */
import type { OutcomeMsg } from '../net/protocol';

/** The referee's stall limit in seconds (hub `sproto_arena` STALL_S; FakeArenaServer ARENA.STALL_S). */
export const ONLINE_STALL_S = 10;

export interface Notice {
  title: string;
  sub: string;
}

/** Shown as an online fight starts. */
export const STAY_HINT: Notice = {
  title: 'Keep this tab in front',
  sub: `Online duel: ${ONLINE_STALL_S} s away from it forfeits the match`,
};

/** Shown when the player comes back to the tab during an online match that is still running. */
export function awayNotice(awayS: number): Notice {
  const s = Math.max(1, Math.round(awayS));
  return {
    title: `Away from the duel for ${s} s`,
    sub: awayS < ONLINE_STALL_S
      ? `The duel stops while this tab is hidden. ${ONLINE_STALL_S} s away forfeits it`
      : `${ONLINE_STALL_S} s away from this tab forfeits the duel`,
  };
}

/** Shown when the player comes back after the referee forfeited this seat for a stall. */
export const STALL_FORFEIT: Notice = {
  title: 'You forfeited the duel',
  sub: `This tab was in the background for ${ONLINE_STALL_S} s`,
};

/**
 * Why this seat lost, when the referee forfeited it for a stalled stream (its tab was hidden or its
 * game stopped), else null. `isHost`: this seat ran the sim (it streams snapshots; a guest streams input).
 */
export function stallForfeit(o: OutcomeMsg | null, seat: number, isHost: boolean): string | null {
  if (!o || o.status !== 'forfeit' || o.winnerSeat === null || o.winnerSeat === seat) return null;
  if (o.reason !== (isHost ? 'host_stalled' : 'guest_stalled')) return null;
  return `You forfeited: this tab was in the background for ${ONLINE_STALL_S} s`;
}

/** The part of `document` the watch reads. */
export interface VisibilityDoc {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/**
 * Calls `onBack(seconds hidden)` when the page becomes visible again after a hide that began while
 * `watching()` was true (an online match was running). Returns the function that stops watching.
 */
export function watchAway(doc: VisibilityDoc, now: () => number, watching: () => boolean, onBack: (awayS: number) => void): () => void {
  let hiddenAt: number | null = null;
  const onChange = () => {
    if (doc.visibilityState === 'hidden') {
      hiddenAt = watching() ? now() : null;
      return;
    }
    if (hiddenAt === null) return;
    const awayS = Math.round(now() - hiddenAt) / 1000;
    hiddenAt = null;
    onBack(awayS);
  };
  doc.addEventListener('visibilitychange', onChange);
  return () => doc.removeEventListener('visibilitychange', onChange);
}
