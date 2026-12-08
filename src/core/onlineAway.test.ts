/**
 * DUEL-011: a hidden tab gets no animation frames, so an online host stops sending snapshots (and a
 * guest its input) and the referee forfeits it after STALL_S. The game can't keep a background tab
 * playing, but it tells the player: before the fight, on return, and in the outcome text.
 */
import { describe, expect, it } from 'vitest';
import type { OutcomeMsg } from '../net/protocol';
import { awayNotice, ONLINE_STALL_S, stallForfeit, STAY_HINT, watchAway, type VisibilityDoc } from './onlineAway';

function fakeDoc() {
  const target = new EventTarget();
  let state: DocumentVisibilityState = 'visible';
  const doc: VisibilityDoc & { set(v: DocumentVisibilityState): void } = {
    get visibilityState() {
      return state;
    },
    addEventListener: (t, f) => target.addEventListener(t, f),
    removeEventListener: (t, f) => target.removeEventListener(t, f),
    set(v) {
      state = v;
      target.dispatchEvent(new Event('visibilitychange'));
    },
  };
  return doc;
}

const outcome = (o: Partial<OutcomeMsg>): OutcomeMsg => ({ status: 'forfeit', winnerSeat: 1, reason: 'host_stalled', paid: {}, ...o });

describe('online away watch', () => {
  it('reports how long the tab was hidden, for a hide that began during an online match', () => {
    const doc = fakeDoc();
    let now = 1000;
    let inMatch = true;
    const back: number[] = [];
    const stop = watchAway(doc, () => now, () => inMatch, (s) => back.push(s));
    doc.set('hidden');
    now += 4200;
    doc.set('visible');
    expect(back).toEqual([4.2]);

    // A hide that began outside a match is not reported, even if a match is running on return.
    inMatch = false;
    doc.set('hidden');
    inMatch = true;
    now += 12_000;
    doc.set('visible');
    expect(back).toEqual([4.2]);

    // A visible event with no hide before it reports nothing.
    doc.set('visible');
    expect(back).toEqual([4.2]);

    stop();
    doc.set('hidden');
    now += 11_000;
    doc.set('visible');
    expect(back).toEqual([4.2]);
  });

  it('warns before the fight and on return, naming the referee stall time', () => {
    expect(ONLINE_STALL_S).toBe(10);
    expect(`${STAY_HINT.title} ${STAY_HINT.sub}`).toMatch(/tab/i);
    expect(STAY_HINT.sub).toContain('10 s');
    const short = awayNotice(3.4);
    expect(short.title).toContain('3 s');
    expect(short.sub).toContain('10 s');
    const long = awayNotice(11.6);
    expect(long.title).toContain('12 s');
    expect(long.sub).toMatch(/forfeit/i);
  });

  it('recognises a stall forfeit against this seat, host or guest', () => {
    // Host on seat 0 hidden: the guest (seat 1) wins by host_stalled.
    expect(stallForfeit(outcome({}), 0, true)).toMatch(/tab.*10 s/i);
    // Guest on seat 1 hidden: the host wins by guest_stalled.
    expect(stallForfeit(outcome({ winnerSeat: 0, reason: 'guest_stalled' }), 1, false)).toMatch(/tab.*10 s/i);
    // The other side stalled: this seat won, nothing to explain.
    expect(stallForfeit(outcome({ winnerSeat: 0 }), 0, true)).toBeNull();
    expect(stallForfeit(outcome({ winnerSeat: 1, reason: 'guest_stalled' }), 1, false)).toBeNull();
    // Another forfeit reason, or no outcome.
    expect(stallForfeit(outcome({ reason: 'left' }), 0, true)).toBeNull();
    expect(stallForfeit(outcome({ status: 'verified', reason: 'agreed' }), 0, true)).toBeNull();
    expect(stallForfeit(null, 0, true)).toBeNull();
  });
});
