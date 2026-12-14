/**
 * The legacy sound keys (SOUND_ARCHITECTURE.md §2.5, SOUND_MAP.md "Legacy keys").
 *
 * - `LEGACY_VOLUME`: the 54 camelCase `SoundKey`s and the linear volume each synth placeholder plays
 *   at. This was the `volume` column of the old `SOUNDS` table in src/assets/manifest.ts, whose
 *   `audio/*.mp3` paths nothing loads any more; the placeholders live at `placeholderPath(key)`.
 * - `ALIASES`: each `SoundKey` → the first new id SOUND_MAP lists for it, so
 *   `audio.play('gunshot')` keeps working (the QA harness and old call sites).
 * - Fallbacks run the other way: a manifest entry's `fallback` names the legacy key whose synth
 *   placeholder (`public/assets/audio/placeholder/<key>.mp3`) plays until the new file exists.
 *   `FALLBACK_TWEAKS` carries the rate and volume today's AudioManager used for each reuse.
 */
import { gainToDb } from './audioConfig';
import type { SoundId } from './types';

/** Linear volume of each legacy key's placeholder (the old `SOUNDS[key].volume`). */
export const LEGACY_VOLUME = {
  boltCast: 0.35,
  boltHit: 0.5,
  fizzle: 0.3,
  blastCharge: 0.45,
  blastCast: 0.6,
  blastExplode: 0.85,
  shieldUp: 0.55,
  shieldBlock: 0.6,
  shieldPerfect: 0.8,
  stunCharge: 0.5,
  stunBeam: 0.65,
  stunHit: 0.7,
  ultReady: 0.6,
  ultCharge: 0.8,
  ultWave: 1.0,
  clash: 0.75,
  dodge: 0.45,
  hurt: 0.6,
  noMana: 0.35,
  pillarHit: 0.45,
  pillarCrumble: 0.9,
  fireBurn: 0.5,
  fireLoop: 0.18,
  countdown: 0.5,
  roundStart: 0.8,
  roundWin: 0.7,
  roundLose: 0.7,
  victory: 0.8,
  defeat: 0.8,
  uiHover: 0.25,
  uiClick: 0.45,
  // Boss objects leaving the hand (ProjectileSkins), in place of the bolt/blast cast sound.
  gunshot: 0.5,
  grenadeThump: 0.6,
  rugWhoosh: 0.5,
  phoneBlip: 0.35,
  pigOink: 0.55,
  veggieCrunch: 0.5,
  fireRoar: 0.5,
  ticketSpawn: 0.4,
  ticketPickup: 0.75,
  ticketExpire: 0.45,
  // Boss transformation cinematics (BossCinematic) and life packs.
  bossRise: 0.75,
  bossRoar: 0.9,
  bossSlam: 0.95,
  lifePackSpawn: 0.5,
  lifePackPickup: 0.8,
  // Boss reward spells (src/spells/RewardSpells.ts) and the "new spell learned" reveal.
  carpetWhoosh: 0.6,
  pumpCoin: 0.65,
  vapePuff: 0.6,
  lockBeep: 0.5,
  breathRoar: 0.7,
  spellLearned: 0.8,
  musicMenu: 0.6,
  musicBattle: 0.55,
} as const satisfies Record<string, number>;

/** A legacy camelCase sound key (`gen:audio` writes one placeholder per key). */
export type SoundKey = keyof typeof LEGACY_VOLUME;

export const ALIASES: Readonly<Record<SoundKey, SoundId>> = {
  countdown: 'sting_countdown_tick',
  roundStart: 'sting_countdown_go',
  roundWin: 'sting_round_won',
  roundLose: 'sting_round_lost',
  victory: 'sting_victory',
  defeat: 'sting_defeat',
  uiHover: 'ui_hover',
  uiClick: 'ui_click',
  spellLearned: 'sting_spell_learned',
  boltCast: 'sfx_staff_sproto_cast',
  boltHit: 'sfx_bolt_impact_wizard',
  fizzle: 'sfx_bolt_fizzle',
  blastCharge: 'sfx_blast_windup',
  blastCast: 'sfx_blast_cast',
  blastExplode: 'sfx_blast_explode',
  shieldUp: 'sfx_shield_up',
  shieldBlock: 'sfx_shield_block',
  shieldPerfect: 'sfx_shield_perfect',
  stunCharge: 'sfx_stun_windup',
  stunBeam: 'sfx_stun_beam',
  stunHit: 'sfx_stun_hit',
  ultReady: 'sfx_ult_ready',
  ultCharge: 'sfx_ult_windup',
  ultWave: 'sfx_ult_release',
  clash: 'sfx_spell_clash',
  dodge: 'sfx_dodge_roll',
  gunshot: 'sfx_skin_bullet_launch',
  grenadeThump: 'sfx_skin_grenade_launch',
  rugWhoosh: 'sfx_skin_rugroll_launch',
  phoneBlip: 'sfx_skin_phone_launch',
  pigOink: 'sfx_skin_pig_launch',
  veggieCrunch: 'sfx_skin_floret_launch',
  fireRoar: 'sfx_skin_hellfire_launch',
  hurt: 'sfx_wizard_hurt',
  noMana: 'sfx_wizard_no_mana',
  pillarHit: 'sfx_cover_hit',
  pillarCrumble: 'sfx_cover_crumble',
  fireBurn: 'sfx_wizard_burn',
  fireLoop: 'sfx_fire_ring_loop',
  ticketSpawn: 'sfx_ticket_spawn',
  ticketPickup: 'sfx_ticket_pickup',
  ticketExpire: 'sfx_ticket_expire',
  lifePackSpawn: 'sfx_lifepack_spawn',
  lifePackPickup: 'sfx_lifepack_pickup',
  carpetWhoosh: 'sfx_reward_carpet_summon',
  pumpCoin: 'sfx_reward_pump_start',
  vapePuff: 'sfx_reward_vape_drop',
  lockBeep: 'sfx_reward_lockon_on',
  breathRoar: 'sfx_reward_breath_start',
  musicMenu: 'mus_menu',
  musicBattle: 'mus_duel_moonlit',
  bossRise: 'sfx_boss_transform_riser',
  bossRoar: 'sfx_boss_transform_burst',
  bossSlam: 'sfx_boss_transform_slam',
};

export const LEGACY_KEYS = Object.keys(LEGACY_VOLUME) as SoundKey[];

export function isLegacyKey(key: string): key is SoundKey {
  return Object.prototype.hasOwnProperty.call(LEGACY_VOLUME, key);
}

/** A legacy key → its new id; any other string passes through. */
export function resolveAlias(key: string): SoundId {
  return isLegacyKey(key) ? ALIASES[key] : key;
}

/** Path under public/assets of a legacy key's synth placeholder. */
export const placeholderPath = (key: string): string => `audio/placeholder/${key}.mp3`;

export interface FallbackTweak {
  rate?: number;
  /** Linear volume multiplier, as today's AudioManager tables give it. */
  volume?: number;
}

/**
 * Rate/volume of a placeholder when it stands in for a new id (from today's SKIN_SOUNDS, CINE_CUES,
 * POWER_CAST/POWER_FIRE and inline tweaks in AudioManager.ts). Ids not listed play the placeholder as is.
 */
export const FALLBACK_TWEAKS: Readonly<Record<SoundId, FallbackTweak>> = {
  // Object skins.
  sfx_skin_rugroll_launch: { rate: 1.15, volume: 0.85 },
  sfx_skin_carpet_launch: { rate: 0.8 },
  sfx_skin_floret_launch: { rate: 1.15, volume: 0.85 },
  sfx_skin_broccoli_launch: { rate: 0.8 },
  sfx_skin_hellfire_launch: { rate: 1.2, volume: 0.8 },
  sfx_skin_skull_launch: { rate: 0.85 },
  sfx_staff_alien_ray_cast: { rate: 0.85 },
  sfx_staff_fighters_might_cast: { rate: 0.8 },
  // Transformation cues.
  sfx_cine_whoosh: { rate: 0.9, volume: 0.9 },
  sfx_cine_coins: { rate: 0.85 },
  sfx_cine_phone: { rate: 0.9, volume: 0.8 },
  sfx_cine_candle: { volume: 0.55 },
  sfx_cine_crash: { rate: 0.7, volume: 0.9 },
  sfx_cine_oink: { rate: 0.9, volume: 0.9 },
  sfx_cine_hop: { rate: 1.1, volume: 0.5 },
  sfx_cine_thud: { rate: 0.6, volume: 0.7 },
  sfx_cine_inhale: { rate: 0.45, volume: 0.9 },
  sfx_cine_exhale: { rate: 0.32 },
  sfx_cine_crunch: { rate: 0.9, volume: 0.8 },
  sfx_cine_beep: { volume: 0.5 },
  sfx_cine_glitch: { rate: 1.9, volume: 0.45 },
  sfx_cine_gunfire: { volume: 0.6 },
  sfx_cine_casing: { rate: 2.6, volume: 0.4 },
  sfx_cine_fire: { rate: 0.8, volume: 0.8 },
  sfx_cine_roar: { rate: 0.72 },
  // Generic boss powers: tells and fires.
  sfx_power_strike_tell: { rate: 0.8, volume: 0.8 },
  sfx_power_strike_lock: { rate: 1.5 },
  sfx_power_barrage_tell: { rate: 1.1, volume: 0.9 },
  sfx_power_march_tell: { rate: 0.7, volume: 0.9 },
  sfx_power_rings_tell: { rate: 1.4, volume: 0.8 },
  sfx_power_sweep_tell: { rate: 1.2, volume: 0.9 },
  sfx_power_cone_tell: { rate: 0.75 },
  sfx_power_seekers_tell: { rate: 0.7, volume: 0.9 },
  sfx_power_cloud_tell: { rate: 0.6, volume: 0.9 },
  sfx_power_strike_fire: { rate: 0.9 },
  sfx_power_barrage_fire: { rate: 1.25, volume: 0.6 },
  sfx_power_march_fire: { rate: 1.45, volume: 0.55 },
  sfx_power_rings_fire: { rate: 1.35, volume: 0.8 },
  sfx_power_sweep_fire: { rate: 0.7 },
  sfx_power_cone_fire: { rate: 0.7 },
  sfx_power_seekers_fire: { rate: 0.8 },
  sfx_power_flash_fire: { rate: 1.6 },
  sfx_power_cloud_fire: { rate: 0.45 },
  // Movement, arena and pickups.
  sfx_wizard_jump: { rate: 1.45, volume: 0.45 },
  sfx_wizard_land_light: { rate: 0.75, volume: 0.25 },
  sfx_wizard_land_heavy: { rate: 0.7, volume: 0.45 },
  sfx_reward_carpet_ram: { rate: 0.7, volume: 0.9 },
  sfx_reward_carpet_land: { rate: 0.8, volume: 0.35 },
  sfx_arena_shift_rumble: { rate: 0.55, volume: 0.9 },
  sfx_vent_warn: { rate: 0.6, volume: 0.7 },
  sfx_vent_erupt: { rate: 0.9 },
  sfx_spring_heal: { rate: 1.5, volume: 0.35 },
  sfx_lifepack_expire: { rate: 0.8, volume: 0.6 },
  sfx_ticket_expire: { volume: 0.6 },
  sfx_mana_boost_end: { volume: 0.9 },
  sfx_cover_glass_shatter: { rate: 2.2, volume: 0.8 },
  sfx_hit_immune: { rate: 1.6, volume: 0.5 },
  sfx_wizard_hurt_dot: { volume: 0.5 },
  sfx_opponent_hurt: { volume: 0.7 },
  sfx_ult_not_charged: { rate: 0.8 },
  sfx_boss_death: { rate: 0.7 },
  sting_checkpoint: { rate: 1 },
};

/**
 * Base gain (dB) and rate of a placeholder standing in for `id`: the legacy key's own volume
 * (`LEGACY_VOLUME`) times the tweak's.
 */
export function fallbackLevel(id: SoundId, key: string): { gainDb: number; rate: number } {
  const base = isLegacyKey(key) ? LEGACY_VOLUME[key] : 0.5;
  const t = FALLBACK_TWEAKS[id] ?? {};
  const vol = base * (t.volume ?? 1);
  return { gainDb: gainToDb(vol), rate: t.rate ?? 1 };
}
