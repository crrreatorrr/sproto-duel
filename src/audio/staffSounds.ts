/**
 * Per-staff and per-skin sound id tables (SOUND_ARCHITECTURE.md §2.4, §4, §11.3). Owned by WP3.
 *
 * Ids follow `src/audio/sound_manifest.json` (authoritative): a staff's bolt is
 * `sfx_staff_<slug>_cast` / `_travel_loop` / `_impact` (only some staffs have their own impact), a
 * boss skin is `sfx_skin_<skin>_launch` / `_travel_loop`. The Shooter's `missile` skin is the
 * Shooter staff's own set. Pure tables: no engine, no game state.
 */
import type { BossDef, ProjectileSkin } from '../campaign/levels';
import type { StaffId } from '../staff/catalog';
import type { SoundId } from './types';

export type ObjectSkin = Exclude<ProjectileSkin, 'orb'>;

/** Staff ids in catalog order (kept here so this module has no runtime import of the catalog). */
const STAFFS = [
  'duel_staff_sproto',
  'duel_staff_momentum',
  'duel_staff_moonward',
  'duel_staff_nobu',
  'duel_staff_fighters_might',
  'duel_staff_alien_ray',
  'duel_staff_shooter',
  'duel_staff_fighter',
] as const satisfies readonly StaffId[];

/** Compile-time check that STAFFS lists every StaffId. */
type MissingStaff = Exclude<StaffId, (typeof STAFFS)[number]>;
const staffsComplete: MissingStaff extends never ? true : never = true;
void staffsComplete;

/** Every object skin, with whether it uses a boss skin set (`sfx_skin_*`) or a staff's set. */
const SKINS: Record<ObjectSkin, true> = {
  rugRoll: true, carpet: true, phone: true, pig: true, floret: true, broccoli: true,
  bullet: true, grenade: true, hellfire: true, skull: true, missile: true,
};
export const OBJECT_SKIN_LIST = Object.keys(SKINS) as readonly ObjectSkin[];

/** Staffs with their own bolt-on-wizard impact; the rest use `sfx_bolt_impact_wizard`. */
const OWN_IMPACT: ReadonlySet<string> = new Set(['moonward', 'nobu', 'fighters_might', 'alien_ray', 'shooter']);

export const DEFAULT_STAFF: StaffId = 'duel_staff_sproto';
const BOLT_IMPACT_WIZARD = 'sfx_bolt_impact_wizard';

/** `duel_staff_alien_ray` → `alien_ray`. */
export function staffSlugOf(id: StaffId | null | undefined): string {
  return (id ?? DEFAULT_STAFF).replace(/^duel_staff_/, '');
}

/** Bolt cast id for a staff (null: the default staff). */
export function boltCastId(staff: { id: StaffId } | null | undefined): SoundId {
  return `sfx_staff_${staffSlugOf(staff?.id)}_cast`;
}

/** Travel loop of a staff's plain (orb) bolt. */
export function boltTravelId(staff: { id: StaffId } | null | undefined): SoundId {
  return `sfx_staff_${staffSlugOf(staff?.id)}_travel_loop`;
}

/** Bolt-on-wizard impact for a staff: its own when it has one, else the shared one. */
export function boltImpactId(staff: { id: StaffId } | null | undefined): SoundId {
  const slug = staffSlugOf(staff?.id);
  return OWN_IMPACT.has(slug) ? `sfx_staff_${slug}_impact` : BOLT_IMPACT_WIZARD;
}

/** Launch sound of a projectile skin (re-exported by AudioManager for skinScenarios). */
export function skinSound(skin: ObjectSkin): SoundId {
  if (skin === 'missile') return 'sfx_staff_shooter_cast';
  return `sfx_skin_${skin.toLowerCase()}_launch`;
}

/** Travel loop of a projectile skin. */
export function skinTravelId(skin: ObjectSkin): SoundId {
  if (skin === 'missile') return 'sfx_staff_shooter_travel_loop';
  return `sfx_skin_${skin.toLowerCase()}_travel_loop`;
}

/** Bolt-on-wizard impact of a skinned bolt (the missile has the Shooter's; other skins the shared one). */
export function skinImpactId(skin: ObjectSkin): SoundId {
  return skin === 'missile' ? 'sfx_staff_shooter_impact' : BOLT_IMPACT_WIZARD;
}

/** Extra layer when a skinned blast bursts (only the pig has one). */
export function skinBurstId(skin: ProjectileSkin | null | undefined): SoundId | null {
  return skin === 'pig' ? 'sfx_skin_pig_impact' : null;
}

/** Every id one staff can request. */
function staffIds(id: StaffId): SoundId[] {
  const staff = { id };
  const out = [boltCastId(staff), boltTravelId(staff), boltImpactId(staff)];
  if (id === 'duel_staff_momentum') out.push('sfx_staff_momentum_blink', 'sfx_staff_momentum_trail_loop');
  if (id === 'duel_staff_shooter') out.push(skinSound('missile'), skinTravelId('missile'), skinImpactId('missile'));
  return out;
}

function skinIds(skin: ObjectSkin): SoundId[] {
  const out = [skinSound(skin), skinTravelId(skin), skinImpactId(skin)];
  const burst = skinBurstId(skin);
  if (burst) out.push(burst);
  return out;
}

const uniq = (ids: Iterable<SoundId>): SoundId[] => [...new Set(ids)];

/** Ids of the `match` scope for these equipped staffs (§4). A null seat gets the default staff. */
export function matchScopeIds(staffs: readonly (StaffId | null)[]): SoundId[] {
  const list = staffs.length ? staffs : [null];
  return uniq(list.flatMap((s) => staffIds(s ?? DEFAULT_STAFF)));
}

/** Launch and travel ids for a boss's bolt and blast skins, partner included (§4). */
export function skinScopeIds(boss: BossDef): SoundId[] {
  const fighters: { skins: { bolt: ProjectileSkin; blast: ProjectileSkin } }[] = [boss];
  if (boss.partner) fighters.push(boss.partner);
  const out: SoundId[] = [];
  for (const f of fighters) {
    for (const skin of [f.skins.bolt, f.skins.blast]) if (skin !== 'orb') out.push(...skinIds(skin));
  }
  return uniq(out);
}

/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = uniq([
  ...STAFFS.flatMap(staffIds),
  ...OBJECT_SKIN_LIST.flatMap(skinIds),
]);
