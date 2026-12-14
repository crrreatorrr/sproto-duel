import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOSSES } from '../campaign/levels';
import { STAFF_IDS } from '../staff/catalog';
import {
  IDS, OBJECT_SKIN_LIST, boltCastId, boltImpactId, boltTravelId, matchScopeIds, skinScopeIds, skinSound, skinTravelId,
} from './staffSounds';

const manifestIds = (): Set<string> => {
  const m = JSON.parse(readFileSync(new URL('./sound_manifest.json', import.meta.url), 'utf8')) as { sounds: { id: string }[] };
  return new Set(m.sounds.map((s) => s.id));
};

describe('staffSounds', () => {
  it('picks the cast, travel and impact set per staff', () => {
    expect(boltCastId({ id: 'duel_staff_alien_ray' })).toBe('sfx_staff_alien_ray_cast');
    expect(boltCastId({ id: 'duel_staff_fighters_might' })).toBe('sfx_staff_fighters_might_cast');
    expect(boltTravelId({ id: 'duel_staff_nobu' })).toBe('sfx_staff_nobu_travel_loop');
    expect(boltImpactId({ id: 'duel_staff_moonward' })).toBe('sfx_staff_moonward_impact');
    // Staffs without their own impact use the shared one.
    expect(boltImpactId({ id: 'duel_staff_fighter' })).toBe('sfx_bolt_impact_wizard');
    // No staff: the starter's set.
    expect(boltCastId(null)).toBe('sfx_staff_sproto_cast');
    expect(boltTravelId(undefined)).toBe('sfx_staff_sproto_travel_loop');
  });

  it('maps skins to launch and travel ids, the missile to the Shooter staff', () => {
    expect(skinSound('rugRoll')).toBe('sfx_skin_rugroll_launch');
    expect(skinSound('bullet')).toBe('sfx_skin_bullet_launch');
    expect(skinTravelId('hellfire')).toBe('sfx_skin_hellfire_travel_loop');
    expect(skinSound('missile')).toBe('sfx_staff_shooter_cast');
    expect(skinTravelId('missile')).toBe('sfx_staff_shooter_travel_loop');
  });

  it('builds match and boss scopes', () => {
    const ids = matchScopeIds(['duel_staff_momentum', null]);
    expect(ids).toEqual(expect.arrayContaining([
      'sfx_staff_momentum_cast', 'sfx_staff_momentum_travel_loop', 'sfx_staff_momentum_blink', 'sfx_staff_momentum_trail_loop',
      'sfx_staff_sproto_cast', 'sfx_bolt_impact_wizard',
    ]));
    expect(new Set(ids).size).toBe(ids.length);
    const obama = BOSSES.find((b) => b.id === 'obama')!;
    expect(skinScopeIds(obama)).toEqual(expect.arrayContaining([
      'sfx_skin_phone_launch', 'sfx_skin_phone_travel_loop', 'sfx_skin_pig_launch', 'sfx_skin_pig_travel_loop', 'sfx_skin_pig_impact',
    ]));
  });

  it('requests only manifest ids', () => {
    const known = manifestIds();
    const all = [
      ...IDS,
      ...STAFF_IDS.flatMap((id) => matchScopeIds([id])),
      ...BOSSES.flatMap((b) => skinScopeIds(b)),
      ...OBJECT_SKIN_LIST.map((s) => skinSound(s)),
    ];
    expect(all.filter((id) => !known.has(id))).toEqual([]);
    for (const id of STAFF_IDS) expect(IDS).toContain(boltCastId({ id }));
  });
});
