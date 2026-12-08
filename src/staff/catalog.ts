import type { ProjectileSkin } from '../campaign/levels';
import { CONFIG } from '../config';
import { ONE } from '../sim-core/fixed';
import { staffStats } from '../sim-core/staffs';

/**
 * Sproto Duel staffs (M3). Gameplay numbers live in `CONFIG.staffs` (the dev console exposes
 * CONFIG). Colours are the 3D delivery (`staffs.json` vfx).
 *
 * The character attaches the LOD1 mesh (`staff_<name>-lod1.glb`). This game has no distance LOD;
 * LOD1 is the mesh the socketed wizard was authored with, and together with the empty rig it stays
 * under the 10k triangle budget. The full `staff_<name>.glb` files sit beside it for a later close-up.
 */
export type StaffId =
  | 'duel_staff_sproto'
  | 'duel_staff_momentum'
  | 'duel_staff_moonward'
  | 'duel_staff_nobu'
  | 'duel_staff_fighters_might'
  | 'duel_staff_alien_ray'
  | 'duel_staff_shooter'
  | 'duel_staff_fighter';

export const STAFF_IDS: readonly StaffId[] = [
  'duel_staff_sproto',
  'duel_staff_momentum',
  'duel_staff_moonward',
  'duel_staff_nobu',
  'duel_staff_fighters_might',
  'duel_staff_alien_ray',
  'duel_staff_shooter',
  'duel_staff_fighter',
];

export const SPROTO_STAFF = 'duel_staff_sproto';

const SLUG: Record<StaffId, keyof typeof CONFIG.staffs> = {
  duel_staff_sproto: 'sproto',
  duel_staff_momentum: 'momentum',
  duel_staff_moonward: 'moonward',
  duel_staff_nobu: 'nobu',
  duel_staff_fighters_might: 'fighters_might',
  duel_staff_alien_ray: 'alien_ray',
  duel_staff_shooter: 'shooter',
  duel_staff_fighter: 'fighter',
};

export interface StaffPulse {
  material: string;
  min: number;
  max: number;
  hz: number;
  onCast: number;
  onBlink?: number;
}

export interface StaffBlink {
  dist: number;
  travel: number;
  iframes: number;
  cooldown: number;
  trailDps: number;
  trailTime: number;
  trailWidth: number;
}

/** What the player is holding. Gameplay fields are the starter values while ranked. */
export interface EquippedStaff {
  id: StaffId;
  cosmeticOnly: boolean;
  name: string;
  /** One line under the name on the Staff Rack. */
  line: string;
  slug: string;
  clip: string;
  boltDamageMult: number;
  /** Seconds between bolts: the sim's interval for this staff (stock while ranked). The HUD's bolt sweep. */
  boltInterval: number;
  boltManaCost: number;
  boltSkin: ProjectileSkin | null;
  /** Null: use CONFIG.spells.bolt.knockback. */
  boltKnockback: number | null;
  boltLabel: string;
  /** Bolt look only (the hitbox is unchanged): orb and glow size ×, and the core's extra length ×. 1 = stock. */
  boltScale: number;
  rayStretch: number;
  blink: StaffBlink | null;
  boltColor: number;
  trailColor: number;
  accent: string;
  boltCss: string;
  pulse: StaffPulse | null;
}

export interface StaffCard {
  id: StaffId;
  name: string;
  line: string;
  accent: string;
  bolt: string;
}

export const cssHex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

export function isStaffId(id: string): id is StaffId {
  return (STAFF_IDS as readonly string[]).includes(id);
}

export function staffSlug(id: StaffId): string {
  return SLUG[id];
}

/** LOD1 prop, relative to `public/assets/`. Loaded through `import.meta.env.BASE_URL`. */
export function staffModelPath(id: StaffId): string {
  return `models/staffs/staff_${SLUG[id]}-lod1.glb`;
}

export function staffName(id: StaffId): string {
  return CONFIG.staffs[SLUG[id]].name;
}

/**
 * The bolt the sim plays for a staff (src/sim-core/staffs.ts): damage and interval multipliers.
 * Read from there, not CONFIG, because some staffs (Fighter's Might) keep their numbers in the sim
 * only, and the card and HUD must show what the fight does.
 */
function simBolt(id: StaffId): { damageMult: number; intervalMult: number } {
  const s = staffStats(id);
  return s ? { damageMult: s.boltDamage / ONE, intervalMult: s.boltInterval / ONE } : { damageMult: 1, intervalMult: 1 };
}

export function staffLine(id: StaffId): string {
  const s = CONFIG.staffs;
  const damage = CONFIG.spells.bolt.damage;
  switch (id) {
    case 'duel_staff_shooter':
      return `Missile · damage ${damage * s.shooter.boltDamageMult} · ${CONFIG.spells.bolt.manaCost * s.shooter.boltManaMult} mana`;
    case 'duel_staff_fighter':
      return `Bolt · damage ${damage * s.fighter.boltDamageMult} · ${CONFIG.spells.bolt.manaCost * s.fighter.boltManaMult} mana`;
    case 'duel_staff_sproto':
      return 'Stock bolt';
    case 'duel_staff_momentum':
      return `Blink Dash ${s.momentum.blink.dist} m`;
    case 'duel_staff_moonward':
      return `COOM Bolt · damage ${damage * s.moonward.boltDamageMult}`;
    case 'duel_staff_nobu':
      return `Bark Bolt · knockback ${s.nobu.boltKnockback}`;
    case 'duel_staff_fighters_might': {
      const bolt = simBolt(id);
      return `Fist Bolt · damage ${Math.round(damage * bolt.damageMult)} · fires every ${(CONFIG.spells.bolt.fireInterval * bolt.intervalMult).toFixed(2)} s`;
    }
    case 'duel_staff_alien_ray':
      return `Alien Ray · damage ${damage * s.alien_ray.boltDamageMult}`;
  }
}

export function staffCard(id: StaffId): StaffCard {
  const def = CONFIG.staffs[SLUG[id]];
  return { id, name: def.name, line: staffLine(id), accent: cssHex(def.accent), bolt: cssHex(def.bolt) };
}

/**
 * Resolve the equipped staff. `ranked` strips gameplay (starter bolt, no blink) and keeps the mesh
 * and the bolt, trail and accent colours.
 */
export function equipStaff(id: StaffId, ranked: boolean): EquippedStaff {
  const slug = SLUG[id];
  const def = CONFIG.staffs[slug];
  const blink = !ranked && 'blink' in def ? def.blink : null;
  const bolt = simBolt(id);
  // CONFIG's multiplier where the staff has one (the sim reads the same value), else the sim's own.
  const mult = ranked ? 1 : 'boltDamageMult' in def ? def.boltDamageMult : bolt.damageMult;
  const knock = !ranked && 'boltKnockback' in def ? def.boltKnockback : null;
  const label = ranked ? 'Bolt' : 'boltLabel' in def ? def.boltLabel : 'Bolt';
  return {
    id,
    cosmeticOnly: ranked,
    name: def.name,
    line: staffLine(id),
    slug,
    clip: `staff_${slug}_idle`,
    boltDamageMult: mult,
    boltInterval: CONFIG.spells.bolt.fireInterval * (ranked ? 1 : bolt.intervalMult),
    boltManaCost: CONFIG.spells.bolt.manaCost * (!ranked && 'boltManaMult' in def ? def.boltManaMult : 1),
    boltSkin: 'boltSkin' in def ? def.boltSkin : null,
    boltKnockback: knock,
    boltLabel: label,
    boltScale: 'boltScale' in def ? def.boltScale : 1,
    rayStretch: 'rayStretch' in def ? def.rayStretch : 1,
    blink,
    boltColor: def.bolt,
    trailColor: def.trail,
    accent: cssHex(def.accent),
    boltCss: cssHex(def.bolt),
    pulse: def.pulse,
  };
}
