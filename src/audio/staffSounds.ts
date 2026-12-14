/**
 * Per-staff and per-skin sound id tables (SOUND_ARCHITECTURE.md §2.4, §4, §11.3). Owned by WP3.
 * Phase-0 stub: exact exported signatures, placeholder returns.
 */
import type { BossDef, ProjectileSkin } from '../campaign/levels';
import type { StaffId } from '../staff/catalog';
import type { SoundId } from './types';

/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = [];

/** Launch sound of a projectile skin (re-exported by AudioManager for skinScenarios). */
export function skinSound(skin: Exclude<ProjectileSkin, 'orb'>): SoundId {
  return `sfx_skin_${skin.toLowerCase()}_launch`;
}

/** Bolt cast id for a staff (null: the default staff). */
export function boltCastId(staff: { id: StaffId } | null | undefined): SoundId {
  return 'sfx_bolt_cast_sproto';
}

/** Ids of the `match` scope for these equipped staffs (§4). */
export function matchScopeIds(staffs: readonly (StaffId | null)[]): SoundId[] {
  return [];
}

/** Launch and travel ids for a boss's bolt and blast skins (§4). */
export function skinScopeIds(boss: BossDef): SoundId[] {
  return [];
}
