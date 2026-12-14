/**
 * Music tuning and boss sound tables (SOUND_ARCHITECTURE.md §7.1, §7.6). Owned by WP2. Client-only:
 * nothing here may be imported by the sim. Ids follow `src/audio/sound_manifest.json` (authoritative).
 *
 * Shared by `director.ts` and `bossSounds.ts`, so neither imports the other's runtime.
 */
import type { BossId, PowerKind } from '../campaign/levels';
import type { CineCue, TransformStyleId } from '../campaign/transformStyles';
import type { RewardSpellId } from '../spells/rewardCatalog';
import type { BossMusicId, MusicMeta, SoundId } from './types';

const meta = (bpm: number, bars: number, beatsPerBar = 4): MusicMeta => ({
  bpm, beatsPerBar, loopBars: bars, loopSeconds: (bars * beatsPerBar * 60) / bpm,
});

/** Fallback grid per music id when the manifest has no tempo metadata (values from the manifest's `music`). */
export const MUSIC_META: Readonly<Record<SoundId, MusicMeta>> = {
  mus_menu: meta(96, 28),
  mus_duel_moonlit: meta(132, 40),
  mus_boss_sahil_base: meta(120, 36),
  mus_boss_sahil_intense: meta(120, 36),
  mus_boss_pumpdump_base: meta(128, 36),
  mus_boss_pumpdump_intense: meta(128, 36),
  mus_boss_broccoli_base: meta(140, 36),
  mus_boss_broccoli_intense: meta(140, 40),
  mus_boss_agent_base: meta(120, 28),
  mus_boss_agent_intense: meta(120, 36),
  mus_boss_tinubu_base: meta(100, 24),
  mus_boss_tinubu_intense: meta(100, 30),
};

export const BOSS_MUSIC_IDS: readonly BossMusicId[] = ['sahil', 'pumpdump', 'broccoli', 'agent', 'tinubu'];

/** Boss music family of one fighter: obama and his partner midget share `pumpdump`. */
export function fighterMusicId(id: BossId): BossMusicId {
  return id === 'obama' || id === 'midget' ? 'pumpdump' : id;
}

// ------------------------------------------------------------------ director timings

/** Every timing and level the director uses (seconds, ms, dB, Hz). */
export const DIRECTOR = {
  /** Crossfade when the outgoing track has no grid (AUDIO_SPEC §5). */
  crossfadeMs: 1500,
  /** Fade of the outgoing track on a quantised switch (the new one starts on the line). */
  quantisedFadeMs: 300,
  menuFadeInMs: 1500,
  menuOutMs: 1500,
  story: { lowpassHz: 2500, db: -6, rampMs: 1000 },
  prefight: { db: -10, lowpassHz: 700, fadeMs: 2000 },
  intro: { dipDb: -18, dipMs: 500, stingDelay: 0.1, hitDb: -6 },
  /** The stripped prefight track stops this fast when the theme takes over on "Duel!". */
  handoffStopMs: 60,
  /** A new phase/round track starts with this tiny fade on its downbeat (click guard). */
  downbeatFadeMs: 30,
  results: { db: -6, fadeInMs: 2500 },
  reward: { db: -14, lowpassHz: 2000, rampMs: 300, tagDelay: 1.2, returnDb: -4, returnAfter: 0.2 },
  checkpointFadeMs: 400,
  roundEndDuckDb: -9,
  matchEndStopMs: 150,
  sting: { db: -9, attackMs: 50, releaseMs: 600, tailMs: 300, fallbackLen: 2 },
  /** §7.5: track stops at +stopAt, the death and sting follow; per-boss extra silence adds to both. */
  finalBlow: { trackDb: -30, sfxDb: -18, ambDb: -12, attackMs: 30, holdMs: 200, releaseMs: 400, stopAt: 0.2, stingAt: 0.6, stopFadeMs: 80 },
  transform: {
    /** Near-silence under the cinematic, with a low-pass (§7.3; the task's "dips to near-silence"). */
    db: -22, lowpassHz: 1200, ambDb: -6, attackMs: 250, restoreMs: 400, enterMs: 80,
    /** Shared cinematic timeline (config.ts campaign.cinematic): burst at burstAt × duration[stage]. */
    burstAt: 0.46, duration: [0, 3.2, 4.4] as readonly number[],
    riserPreburstDipDb: -3, riserPreburstDipMs: 150, riserStopMs: 40, oldTrackStopMs: 150,
    stutterWindow: 0.5, stutterGates: 4,
  },
  /** Headless evolve: crossfade length on the next bar. */
  headlessFadeMs: 300,
  /** Low-health modifier (§7.2): enter below, exit above (hysteresis). */
  lowHealth: { enter: 0.3, exit: 0.4, db: -3, lowpassHz: 1200, lowpassP3Hz: 1600, attackMs: 150, releaseMs: 400, loopFadeInMs: 300, loopFadeOutMs: 400 },
  pause: { db: -8, lowpassHz: 900, attackMs: 80, releaseMs: 120 },
  /** Pulse scheduler lookahead (s). */
  lookahead: 0.1,
  /** A roundIntro this recent (s) before matchBegin is handled by matchBegin (App calls it after startMatch). */
  introGrace: 0.5,
  /** Ramp of the processing (gain, shelf) when it changes. */
  processRampMs: 400,
  logSize: 200,
} as const;

/** "While" hold for keyed ducks that are released explicitly. */
export const HOLD_WHILE_MS = 1e7;

/**
 * Runtime intensity steps (§7.3 "p3 processing"; the intense-file fallback). Applied to the playing
 * track's gain, the musicTrack high shelf, and a pulse sample on the track's grid.
 * - `p2fallback`: stage 2 with no intense file: the base theme brighter and louder, a pulse every bar.
 * - `p3`: stage 3 on the intense file (§7.3), and the duel's final round / sudden death.
 * - `p3fallback`: stage 3 with no intense file: a further step, a pulse on every beat (downbeats accented).
 */
export interface Processing { gainDb: number; shelfDb: number; pulse: 'none' | 'bar' | 'beat'; pulseDb: number; accentDb: number }
export const PROCESSING = {
  none: { gainDb: 0, shelfDb: 0, pulse: 'none', pulseDb: -12, accentDb: -12 },
  p2fallback: { gainDb: 1.5, shelfDb: 2, pulse: 'bar', pulseDb: -14, accentDb: -14 },
  p3: { gainDb: 1.5, shelfDb: 2.5, pulse: 'bar', pulseDb: -12, accentDb: -12 },
  p3fallback: { gainDb: 2, shelfDb: 3.5, pulse: 'beat', pulseDb: -15, accentDb: -10 },
} as const satisfies Record<string, Processing>;
export type ProcessingId = keyof typeof PROCESSING;

/** Per-boss tension values (§7.6). */
export interface BossTension {
  /** Bar the intense theme starts from when stage 3 begins (default 0). */
  p3StartBar: number;
  /** What the old track does on the burst into stage 3. */
  exitEffect: 'tapeStop' | 'pitchDive' | 'lowpassSlam' | 'stutter' | 'none';
  /** Exit effect ramp (ms) for tapeStop / pitchDive. */
  exitMs: number;
  pulseId: SoundId;
  introTag: SoundId;
  /** Extra final-blow silence before the death and the sting (ms). */
  extraSilenceMs: number;
  /** Transform duck low-pass during `start` (any stage), when deeper than the default. */
  transformLowpassHz?: number;
}

export const BOSS_TENSION: Readonly<Record<BossMusicId, BossTension>> = {
  sahil: { p3StartBar: 0, exitEffect: 'tapeStop', exitMs: 400, pulseId: 'sfx_pulse_sahil', introTag: 'sting_boss_sahil_intro', extraSilenceMs: 0 },
  pumpdump: { p3StartBar: 0, exitEffect: 'pitchDive', exitMs: 600, pulseId: 'sfx_pulse_pumpdump', introTag: 'sting_boss_pumpdump_intro', extraSilenceMs: 0 },
  broccoli: { p3StartBar: 0, exitEffect: 'lowpassSlam', exitMs: 0, pulseId: 'sfx_pulse_broccoli', introTag: 'sting_boss_broccoli_intro', extraSilenceMs: 0, transformLowpassHz: 300 },
  agent: { p3StartBar: 0, exitEffect: 'stutter', exitMs: 0, pulseId: 'sfx_pulse_agent', introTag: 'sting_boss_agent_intro', extraSilenceMs: 0 },
  tinubu: { p3StartBar: 0, exitEffect: 'none', exitMs: 0, pulseId: 'sfx_pulse_tinubu', introTag: 'sting_boss_tinubu_intro', extraSilenceMs: 400, transformLowpassHz: 300 },
};

// ------------------------------------------------------------------ ids

export const MUSIC = {
  menu: 'mus_menu',
  duel: 'mus_duel_moonlit',
  base: (b: BossMusicId): SoundId => `mus_boss_${b}_base`,
  intense: (b: BossMusicId): SoundId => `mus_boss_${b}_intense`,
} as const;

export const STING = {
  roundIntro: 'sting_round_intro',
  matchPoint: 'sting_match_point',
  finalRound: 'sting_final_round',
  go: 'sting_countdown_go',
  tick: 'sting_countdown_tick',
  roundWon: 'sting_round_won',
  roundLost: 'sting_round_lost',
  draw: 'sting_draw',
  timeUp: 'sting_time_up',
  victory: 'sting_victory',
  defeat: 'sting_defeat',
  suddenDeath: 'sting_sudden_death',
  fightCap: 'sting_fight_cap',
  checkpoint: 'sting_checkpoint',
  spellLearned: 'sting_spell_learned',
  complete: 'sting_gauntlet_complete',
} as const;

export const GENERIC = {
  riser: 'sfx_boss_transform_riser',
  burst: 'sfx_boss_transform_burst',
  slam: 'sfx_boss_transform_slam',
  death: 'sfx_boss_death',
  volley: 'sfx_boss_volley_tell',
  pulse: 'sfx_pulse_hit',
  lowHealthLoop: 'sfx_wizard_low_health_loop',
} as const;

export const BOSS_IDS = {
  intro: (b: BossMusicId): SoundId => `sting_boss_${b}_intro`,
  riser: (b: BossMusicId): SoundId => `sfx_boss_${b}_transform_riser`,
  burst: (b: BossMusicId): SoundId => `sfx_boss_${b}_transform_burst`,
  slam: (b: BossMusicId): SoundId => `sfx_boss_${b}_transform_slam`,
  death: (b: BossMusicId): SoundId => `sfx_boss_${b}_death`,
  pulse: (b: BossMusicId): SoundId => `sfx_pulse_${b}`,
  partnerDown: 'sfx_boss_pumpdump_partner_down',
  infectionDrain: 'sfx_boss_tinubu_infection_drain',
} as const;

/** The reward spell's own sound, played as a 2D tag on the reveal screen (§7.3). */
export const REWARD_TAG: Readonly<Record<RewardSpellId, SoundId>> = {
  carpet: 'sfx_reward_carpet_summon',
  pump: 'sfx_reward_pump_start',
  vape: 'sfx_reward_vape_drop',
  lockon: 'sfx_reward_lockon_on',
  breath: 'sfx_reward_breath_start',
};

/** One boss power's own sounds (`fire` is per piece: an impact for zones). */
export interface PowerIds { tell?: SoundId; lock?: SoundId; fire?: SoundId; end?: SoundId; loop?: SoundId }

/** Signature power sounds per fighter and power kind (a fighter has at most one power of each kind). */
export const POWER_IDS: Readonly<Record<BossId, Partial<Record<PowerKind, PowerIds>>>> = {
  sahil: {
    sweep: { tell: 'sfx_boss_sahil_carpet_sweep_tell', fire: 'sfx_boss_sahil_carpet_sweep_fire' },
    barrage: { tell: 'sfx_boss_sahil_bazaar_rain_tell', fire: 'sfx_boss_sahil_bazaar_rain_impact' },
    strike: { tell: 'sfx_boss_sahil_carpet_drop_tell', lock: 'sfx_boss_sahil_carpet_drop_lock', fire: 'sfx_boss_sahil_carpet_drop_impact' },
  },
  obama: {
    march: { tell: 'sfx_boss_pumpdump_green_candles_tell', fire: 'sfx_boss_pumpdump_green_candles_fire' },
    seekers: { tell: 'sfx_boss_pumpdump_shill_calls_tell', end: 'sfx_boss_pumpdump_shill_calls_end' },
    rings: { tell: 'sfx_boss_pumpdump_liquidation_tell', fire: 'sfx_boss_pumpdump_liquidation_fire' },
  },
  midget: {
    rings: { tell: 'sfx_boss_pumpdump_tantrum_stomp_tell', fire: 'sfx_boss_pumpdump_tantrum_stomp_fire' },
    strike: { tell: 'sfx_boss_pumpdump_to_the_moon_tell', lock: 'sfx_boss_pumpdump_to_the_moon_lock', fire: 'sfx_boss_pumpdump_to_the_moon_impact' },
    barrage: { tell: 'sfx_boss_pumpdump_pig_rain_tell', fire: 'sfx_boss_pumpdump_pig_rain_impact' },
  },
  broccoli: {
    barrage: { tell: 'sfx_boss_broccoli_floret_mortar_tell', fire: 'sfx_boss_broccoli_floret_mortar_impact' },
    cloud: { tell: 'sfx_boss_broccoli_hotbox_tell', fire: 'sfx_boss_broccoli_hotbox_fire', loop: 'sfx_boss_broccoli_hotbox_loop' },
    cone: { tell: 'sfx_boss_broccoli_big_exhale_tell', fire: 'sfx_boss_broccoli_big_exhale_fire' },
  },
  agent: {
    strike: { tell: 'sfx_boss_agent_drone_strike_tell', lock: 'sfx_boss_agent_drone_strike_lock', fire: 'sfx_boss_agent_drone_strike_impact' },
    flash: { tell: 'sfx_boss_agent_flashbang_tell', fire: 'sfx_boss_agent_flashbang_fire' },
    sweep: { tell: 'sfx_boss_agent_suppressing_fire_tell', fire: 'sfx_boss_agent_suppressing_fire_fire' },
  },
  tinubu: {
    march: { tell: 'sfx_boss_tinubu_hellfire_pillars_tell', fire: 'sfx_boss_tinubu_hellfire_pillars_fire' },
    seekers: { tell: 'sfx_boss_tinubu_infection_tell', end: 'sfx_boss_tinubu_infection_end' },
    rings: { tell: 'sfx_boss_tinubu_inferno_rings_tell', fire: 'sfx_boss_tinubu_inferno_rings_fire' },
    barrage: { tell: 'sfx_boss_tinubu_meteor_rain_tell', fire: 'sfx_boss_tinubu_meteor_rain_impact' },
  },
};

export const POWER_KINDS: readonly PowerKind[] = ['strike', 'barrage', 'march', 'rings', 'sweep', 'cone', 'seekers', 'flash', 'cloud'];

/** Per-kind fallbacks (`boss_generic` in the sound map): every kind has tell and fire; lock and end where they exist. */
export function genericPowerIds(kind: PowerKind): PowerIds {
  return {
    tell: `sfx_power_${kind}_tell`,
    fire: `sfx_power_${kind}_fire`,
    lock: kind === 'strike' ? 'sfx_power_strike_lock' : undefined,
    end: kind === 'seekers' ? 'sfx_power_seekers_end' : undefined,
  };
}

/** Signature volley per fighter (fallback `sfx_boss_volley_tell`). */
export const VOLLEY_IDS: Readonly<Record<BossId, SoundId>> = {
  sahil: 'sfx_boss_sahil_volley',
  obama: 'sfx_boss_pumpdump_volley_pump',
  midget: 'sfx_boss_pumpdump_volley_moon',
  broccoli: 'sfx_boss_broccoli_volley',
  agent: 'sfx_boss_agent_volley',
  tinubu: 'sfx_boss_tinubu_volley',
};

export const CINE_CUES: readonly CineCue[] = [
  'whoosh', 'coins', 'phone', 'candle', 'crash', 'oink', 'hop', 'thud',
  'inhale', 'exhale', 'crunch', 'beep', 'glitch', 'gunfire', 'casing', 'fire', 'roar',
];

export const cueId = (cue: CineCue): SoundId => `sfx_cine_${cue}`;

/**
 * Per-cue fallback when a cue's own file is missing: the closest shared cue (`whoosh` and `thud`
 * are in the `match` scope, so they are always loaded), else a generic transform beat.
 */
export const CUE_FALLBACK: Readonly<Record<CineCue, readonly SoundId[]>> = {
  whoosh: ['sfx_cine_thud'],
  coins: ['sfx_cine_whoosh'],
  phone: ['sfx_cine_beep', 'sfx_cine_whoosh'],
  candle: ['sfx_cine_beep', 'sfx_cine_whoosh'],
  crash: ['sfx_cine_thud'],
  oink: ['sfx_cine_whoosh'],
  hop: ['sfx_cine_thud'],
  thud: [GENERIC.slam],
  inhale: ['sfx_cine_whoosh'],
  exhale: ['sfx_cine_whoosh'],
  crunch: ['sfx_cine_thud'],
  beep: ['sfx_cine_whoosh'],
  glitch: ['sfx_cine_whoosh'],
  gunfire: ['sfx_cine_thud'],
  casing: ['sfx_cine_thud'],
  fire: ['sfx_cine_whoosh'],
  roar: [GENERIC.burst],
};

/** The cues each transformation style plays (transformStyles.ts), for its boss scope. */
export const STYLE_CUES: Readonly<Record<TransformStyleId, readonly CineCue[]>> = {
  bazaar: ['whoosh', 'coins', 'thud'],
  shill: ['phone', 'candle', 'crash', 'oink', 'thud'],
  tantrum: ['phone', 'hop', 'whoosh', 'thud'],
  vape: ['inhale', 'exhale', 'crunch', 'thud'],
  glitch: ['glitch', 'beep', 'gunfire', 'casing'],
  hellfire: ['fire', 'roar'],
};

/**
 * Arena-shift sounds the manifest scopes per boss (`boss:<id>`). The ambience module (WP4) plays
 * them; they are listed here only so `bossScopeIds` loads them with the boss.
 */
export const SHIFT_IDS: Readonly<Record<BossMusicId, readonly SoundId[]>> = {
  sahil: ['sfx_boss_sahil_quicksand_loop', 'sfx_boss_sahil_geyser_erupt'],
  pumpdump: ['sfx_boss_pumpdump_liquidation_pit_loop', 'sfx_boss_pumpdump_gas_vent_erupt'],
  broccoli: ['sfx_boss_broccoli_toxic_runoff_loop', 'sfx_boss_broccoli_sewer_steam_erupt'],
  agent: ['sfx_boss_agent_live_wires_loop', 'sfx_boss_agent_server_meltdown_erupt'],
  tinubu: ['sfx_boss_tinubu_magma_loop', 'sfx_boss_tinubu_eruption_erupt'],
};

/** Countdown tick rates for 3 / 2 / 1 (sound map runtime notes). */
export const COUNT_RATES: readonly number[] = [1.0, 1.12, 1.26];
