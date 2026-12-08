import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { ONE } from '../sim-core/fixed';
import { staffStats } from '../sim-core/staffs';
import { STAFF_IDS, equipStaff, staffLine } from './catalog';

const B = CONFIG.spells.bolt;

/** What the sim actually plays for a staff: bolt damage and the seconds between bolts. */
function simBolt(id: string): { damage: number; interval: number } {
  const s = staffStats(id)!;
  return { damage: B.damage * (s.boltDamage / ONE), interval: B.fireInterval * (s.boltInterval / ONE) };
}

describe('staff presentation follows the sim (QA DUEL-010)', () => {
  it("Fighter's Might's card states the sim's bolt damage and fire interval", () => {
    const sim = simBolt('duel_staff_fighters_might');
    const line = staffLine('duel_staff_fighters_might');
    expect(line).toContain(`damage ${Math.round(sim.damage)}`);
    expect(line).toContain(`${sim.interval.toFixed(2)} s`);
  });

  it("every equipped staff carries the sim's bolt damage and interval (stock while ranked)", () => {
    for (const id of STAFF_IDS) {
      const sim = simBolt(id);
      const free = equipStaff(id, false);
      expect(free.boltDamageMult * B.damage, id).toBeCloseTo(sim.damage, 3);
      expect(free.boltInterval, id).toBeCloseTo(sim.interval, 4);
      const ranked = equipStaff(id, true);
      expect(ranked.boltDamageMult, id).toBe(1);
      expect(ranked.boltInterval, id).toBe(B.fireInterval);
    }
  });
});
