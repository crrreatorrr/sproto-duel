/** Stun beams cast on the same tick (QA DUEL-007): the trade must not depend on seat order. */
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { sec } from './fixed';
import { SimWorld } from './world';
import { A_STUN, CD_STUN, emptyInput, type SimInput } from './wizard';

// Seat 0 spawns on -z and seat 1 on +z: yaw 0 faces +z, 512 (half a turn) faces -z.
const AIM: [Partial<SimInput>, Partial<SimInput>] = [
  { facing: 0, aimYaw: 0, aimPitch: 0, aimDist: 16 },
  { facing: 512, aimYaw: 512, aimPitch: 0, aimDist: 16 },
];

function versus(): SimWorld {
  const w = new SimWorld({ seed: 1, rules: 'versus', arena: 'moonlit', staffs: [null, null] });
  w.arena.obstacles.length = 0;
  while (w.actionsLocked) w.step([null, null]);
  return w;
}

/** Seat s presses Stun on tick `press[s]` (0-based from now); returns each seat's longest stun. */
function exchange(press: [number, number]): { w: SimWorld; stunned: [number, number] } {
  const w = versus();
  const stunned: [number, number] = [0, 0];
  for (let t = 0; t < 120; t++) {
    const input = (s: 0 | 1): SimInput => ({ ...emptyInput(), ...AIM[s], press: t === press[s] ? 1 << A_STUN : 0 });
    w.step([input(0), input(1)]);
    for (const s of [0, 1] as const) stunned[s] = Math.max(stunned[s], w.wizards[s].stunTime);
  }
  return { w, stunned };
}

describe('same-tick stun exchange', () => {
  it('both beams land when both seats release on the same tick', () => {
    const { w, stunned } = exchange([0, 0]);
    expect(stunned[0]).toBeGreaterThan(0);
    expect(stunned[1]).toBeGreaterThan(0);
    expect(stunned[0]).toBe(stunned[1]);
    // Both casts went off: each spent its cooldown and dealt the beam's damage.
    expect(w.wizards[0].cd[CD_STUN]).toBeGreaterThan(0);
    expect(w.wizards[1].cd[CD_STUN]).toBeGreaterThan(0);
    expect(w.wizards[0].health).toBe(w.wizards[1].health);
    expect(w.wizards[0].stats.casts).toBe(w.wizards[1].stats.casts);
  });

  it('the earlier beam still interrupts the later cast, whichever seat casts first', () => {
    const lead = Math.max(2, Math.ceil(sec(CONFIG.spells.stun.castTime) / 100 / 2));
    for (const [first, second] of [[0, 1], [1, 0]] as const) {
      const press: [number, number] = [0, 0];
      press[second] = lead;
      const { w, stunned } = exchange(press);
      expect(stunned[second], `seat ${first} first`).toBeGreaterThan(0);
      expect(stunned[first], `seat ${first} first`).toBe(0);
      // The interrupted cast never went off: no cooldown spent.
      expect(w.wizards[second].cd[CD_STUN], `seat ${first} first`).toBe(0);
    }
  });
});
