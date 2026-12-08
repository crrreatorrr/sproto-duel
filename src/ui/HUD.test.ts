// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { equipStaff } from '../staff/catalog';
import { slotCooldownFraction } from './HUD';

const B = CONFIG.spells.bolt;

describe('HUD bolt sweep (QA DUEL-010)', () => {
  it("runs over the equipped staff's own fire interval, so Fighter's Might never reads over 100%", () => {
    const staff = equipStaff('duel_staff_fighters_might', false);
    // Just after a Fist Bolt: the full (longer) interval is left, a full sweep.
    expect(slotCooldownFraction('bolt', staff.boltInterval, staff)).toBeCloseTo(1, 5);
    // Halfway through it: half a sweep (the stock interval made this read about 93%).
    expect(slotCooldownFraction('bolt', staff.boltInterval / 2, staff)).toBeCloseTo(0.5, 5);
  });

  it('uses the stock interval with no staff or a ranked (look-only) staff, and stays within 0..1', () => {
    expect(slotCooldownFraction('bolt', B.fireInterval / 2, null)).toBeCloseTo(0.5, 5);
    expect(slotCooldownFraction('bolt', B.fireInterval / 2, equipStaff('duel_staff_fighters_might', true))).toBeCloseTo(0.5, 5);
    // A dry cast locks the bolt for two intervals: the sweep is full, not 200%.
    expect(slotCooldownFraction('bolt', B.fireInterval * 2, null)).toBe(1);
    expect(slotCooldownFraction('blast', 0, null)).toBe(0);
    expect(slotCooldownFraction('blast', CONFIG.spells.blast.cooldown / 4, null)).toBeCloseTo(0.25, 5);
  });
});
