import { describe, expect, it } from 'vitest';
import { HELD_BOLT, SimWorld, emptyInput } from './index';
import { fx } from './fixed';
import type { RulesId } from './rules';

const world = (rules: RulesId) => new SimWorld({ seed: 9, rules, arena: 'moonlit', staffs: [null, null] });
const MINUTES_10 = 60 * 600;

describe('Local Versus: drawn rounds', () => {
  it('two players who never fight get a drawn match after the second drawn round', () => {
    const w = world('versus');
    const ends: number[] = [];
    w.events.on('matchEnd', (e) => ends.push(e.w));
    const idle = [emptyInput(), emptyInput()];
    for (let t = 0; t < MINUTES_10 && !w.over; t++) w.step(idle);
    expect(w.over).toBe(true);
    expect(w.match.roundWinners).toEqual([-1, -1]);
    expect(w.match.wins).toEqual([0, 0]);
    expect(w.match.winner).toBe(-1);
    expect(w.match.lastReason).toBe('time');
    expect(ends).toEqual([-1]);
  });

  it('the side ahead on rounds takes a match that stalls', () => {
    const w = world('versus');
    const fire = emptyInput();
    fire.held = HELD_BOLT;
    fire.aimDist = 15;
    const idle = emptyInput();
    const other = emptyInput();
    other.facing = 512;
    for (let t = 0; t < MINUTES_10 && !w.over; t++) w.step([w.match.wins[0] === 0 ? fire : idle, other]);
    expect(w.over).toBe(true);
    expect(w.match.roundWinners).toEqual([0, -1, -1]);
    expect(w.match.winner).toBe(0);
  });

  it('a single drawn round is replayed', () => {
    const v = world('versus');
    const idle = [emptyInput(), emptyInput()];
    while (v.match.roundWinners.length < 1) v.step(idle);
    for (let t = 0; t < 600; t++) v.step(idle);
    expect(v.over).toBe(false);
    expect(v.match.round).toBe(2);
  });

  it('online: the second drawn round in a row ends the match too (a log stays within MAX_TICKS)', () => {
    const o = world('online');
    const idle = [emptyInput(), emptyInput()];
    const ends: number[] = [];
    o.events.on('matchEnd', (e) => ends.push(e.w));
    for (let t = 0; t < MINUTES_10 && !o.over; t++) o.step(idle);
    expect(o.over).toBe(true);
    expect(o.match.roundWinners).toEqual([-1, -1]);
    expect(o.match.winner).toBe(-1);
    expect(ends).toEqual([-1]);
  });

  it('Quick Duel keeps replaying drawn rounds (the CPU rival always fights)', () => {
    expect(world('quick').rules.even).toBe(false);
  });
});

describe('a double knockout in one tick', () => {
  const fighting = (rules: RulesId) => {
    const w = world(rules);
    const idle = [emptyInput(), emptyInput()];
    while (w.match.phase !== 'fight') w.step(idle);
    return w;
  };
  /** KO seat `seat` now, outside a step (so both calls land in the same tick). */
  const ko = (w: SimWorld, seat: number) =>
    w.spells.dealDamage(w.wizards[seat], w.wizards[1 - seat], w.wizards[seat].health + fx(1000), { x: 0, y: 0, z: 0 }, 'bolt', null, 0);

  for (const order of [[0, 1], [1, 0]]) {
    it(`is a drawn round whichever seat falls first (${order.join(' then ')})`, () => {
      const w = fighting('online');
      const ends: number[] = [];
      w.events.on('roundEnd', (e) => ends.push(e.w));
      ko(w, order[0]);
      ko(w, order[1]);
      expect(w.wizards[0].alive).toBe(false);
      expect(w.wizards[1].alive).toBe(false);
      expect(w.match.roundWinners).toEqual([-1]);
      expect(w.match.wins).toEqual([0, 0]);
      expect(w.match.lastWinner).toBe(-1);
      // The round-end event the game reads says draw too.
      const queued = w.events.list.filter((e) => e.type === 'roundEnd').map((e) => e.w);
      expect(queued).toEqual([-1]);
      expect(ends.length).toBe(1);
    });
  }

  it('both wizards burning out in the fire ring on the same tick draw the round (not a loss for seat 0)', () => {
    for (const rules of ['online', 'versus', 'quick'] as const) {
      const w = fighting(rules);
      const r = w.arena.fireRadius;
      for (const [i, wz] of w.wizards.entries()) {
        wz.health = 1;
        wz.pos.x = i === 0 ? r : -r;
        wz.pos.z = 0;
      }
      const idle = [emptyInput(), emptyInput()];
      for (let t = 0; t < 120 && w.match.phase === 'fight'; t++) w.step(idle);
      expect(w.wizards.map((x) => x.alive)).toEqual([false, false]);
      expect(w.match.roundWinners).toEqual([-1]);
      expect(w.match.wins).toEqual([0, 0]);
    }
  });

  it('a knockout on a later tick is still only a win for the side standing', () => {
    const w = fighting('online');
    ko(w, 1);
    const idle = [emptyInput(), emptyInput()];
    w.step(idle);
    // The next tick: the round is decided, nothing hurts any more.
    expect(ko(w, 0)).toBe(0);
    expect(w.wizards[0].alive).toBe(true);
    expect(w.match.roundWinners).toEqual([0]);
    expect(w.match.wins).toEqual([1, 0]);
  });
});
