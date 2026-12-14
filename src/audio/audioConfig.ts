/**
 * Client-only audio tuning (SOUND_ARCHITECTURE.md §3, §5, §6). Not `CONFIG`: src/config.ts is
 * bundled into the server sim, so audio numbers live here. Nothing in src/sim-core may import this.
 */
import type { BusId, DuckSpec, SpatialPreset, VoiceGroup } from './types';

export interface PannerPreset {
  refDistance: number;
  rolloff: number;
  /** Beyond this the voice is not started (WebAudio ignores maxDistance for the inverse model). */
  cull: number;
  /** 'auto': HRTF when nearer than `hrtfWithin` and the budget allows; 'always': HRTF, exempt from the budget. */
  hrtf: 'never' | 'auto' | 'always';
  hrtfWithin: number;
  /** Per-voice air-absorption lowpass. */
  air: boolean;
  /** Doppler through playbackRate (projectiles). */
  doppler: boolean;
}

export interface GroupLimits {
  priority: number;
  cap: number;
}

export const AUDIO_CONFIG = {
  /** Per-bus trims in dB (§3). Sliders multiply on top. */
  buses: {
    master: 0,
    music: 0,
    musicTrack: 0,
    musicSting: 0,
    ambience: -4,
    sfx: 0,
    ui: -2,
    voice: 0,
  } satisfies Record<BusId, number>,
  /** Extra trim per sfx group (dB). */
  groupTrim: { player: 0, enemy: 0, boss: 0, world: -2, focus: 0 } as Readonly<Record<string, number>>,

  /**
   * Master limiter (AUDIO_SPEC §9): DynamicsCompressorNode, threshold −6 dB, knee 0 (hard), ratio 8,
   * attack 3 ms, release 250 ms. The only node connected to `ctx.destination`.
   * Units: threshold and knee in dB, attack and release in seconds.
   */
  limiter: { threshold: -6, knee: 0, ratio: 8, attack: 0.003, release: 0.25 },

  /**
   * Standard duck presets (AUDIO_SPEC §3, §9). Use them as `engine.duck(key, AUDIO_CONFIG.ducks.<key>)`.
   * Attack and release are exponential glides (`setTargetAtTime`, τ = ms / 3, so the move is ~95 %
   * done after the stated time). Ducks are keyed; per bus (and per sfx group) the deepest active
   * duck wins: they never multiply and never overwrite each other. A finite hold counts from the
   * start of the attack; `holdMs: Infinity` holds until `unduck`.
   * - voice:          musicTrack −6 dB. Attack 30 ms, hold = the line's length (engine), release 300 ms.
   * - impact:         musicTrack −4 dB. Attack 30 ms, hold 250 ms, release 300 ms.
   * - sting:          musicTrack −8 dB. Attack 50 ms, hold = the stinger's length (engine), release 500 ms.
   * - finalBlowMusic: musicTrack and ambience −30 dB. Attack 10 ms, hold 220 ms, release 300 ms.
   * - finalBlowSfx:   enemy, boss and world sfx groups −12 dB (the local player's sounds and focus
   *                   are exempt). Attack 10 ms, hold 220 ms, release 300 ms. Trigger it with
   *                   finalBlowMusic, under keys of its own.
   * - pauseTrack:     musicTrack −8 dB + 900 Hz lowpass. Attack 80 ms, held while paused, release 120 ms.
   * - pauseSfx:       sfx to silence. Attack 80 ms, held while paused, release 120 ms.
   * - pauseAmb:       ambience −10 dB. Attack 80 ms, held while paused, release 120 ms.
   */
  ducks: {
    voice: { bus: 'musicTrack', db: -6, attackMs: 30, holdMs: 0, releaseMs: 300 },
    impact: { bus: 'musicTrack', db: -4, attackMs: 30, holdMs: 250, releaseMs: 300 },
    sting: { bus: 'musicTrack', db: -8, attackMs: 50, holdMs: 0, releaseMs: 500 },
    finalBlowMusic: { bus: ['musicTrack', 'ambience'] as BusId[], db: -30, attackMs: 10, holdMs: 220, releaseMs: 300 },
    finalBlowSfx: { bus: 'sfx', groups: ['enemy', 'boss', 'world'] as VoiceGroup[], db: -12, attackMs: 10, holdMs: 220, releaseMs: 300 },
    pauseTrack: { bus: 'musicTrack', db: -8, attackMs: 80, holdMs: Infinity, releaseMs: 120, lowpassHz: 900 },
    pauseSfx: { bus: 'sfx', db: -Infinity, attackMs: 80, holdMs: Infinity, releaseMs: 120 },
    pauseAmb: { bus: 'ambience', db: -10, attackMs: 80, holdMs: Infinity, releaseMs: 120 },
  } satisfies Record<string, DuckSpec>,
  /** Shortest duck glide (ms): a 0 ms attack or release would step the gain and click. */
  minDuckRampMs: 5,

  /** Voice limits (§5). */
  voices: {
    groups: {
      boss: { priority: 90, cap: 10 },
      player: { priority: 80, cap: 12 },
      enemy: { priority: 70, cap: 14 },
      world: { priority: 50, cap: 10 },
      focus: { priority: 100, cap: 3 },
      ambience: { priority: 40, cap: 13 },
      ui: { priority: 30, cap: 6 },
      sting: { priority: 95, cap: 4 },
      voice: { priority: 85, cap: 4 },
    } satisfies Record<VoiceGroup, GroupLimits>,
    /** Every voice on the sfx bus together. */
    sfxCap: 28,
    /**
     * Every pooled voice on every bus together (AUDIO_SPEC §9: 32 on desktop), lowest priority then
     * oldest stolen. Mobile and ≤ 4-core machines: `globalCapLow`. Music tracks are not pooled.
     */
    globalCap: 32,
    globalCapLow: 24,
    defaultMaxInstances: 4,
    /** Repeat gap (AUDIO_SPEC §9): the same id restarted sooner than this (ms) is dropped. */
    minGapMs: 25,
    /** Per-id repeat gaps (ms) that differ from `minGapMs`. */
    minGapMsById: {
      sfx_wizard_no_mana: 700,
      ui_slider_tick: 50,
      sfx_wizard_hurt_dot: 300,
    } as Readonly<Record<string, number>>,
    /** Prefix rules for `minGapMsById` (skin launches replace CONFIG.audio.skinLaunchGap). */
    minGapPrefix: [[/^sfx_skin_.*_launch$/, 35]] as readonly (readonly [RegExp, number])[],
    /** Stolen voices fade out over this (no clicks). */
    stealFadeMs: 15,
    /**
     * ± dB of random gain per play (AUDIO_SPEC §4). Off for `noGainJitter` and for ids whose
     * manifest `pitchJitter` is 0 (music, beds, UI and cues meant to sound exactly as written).
     */
    gainJitterDb: 1.5,
    /** 3D voices quieter than this at start are never started. */
    cullDb: -40,
  },

  /** Spatial presets (§6.3). 'own' and 'none' are 2D and need no entry. */
  spatial: {
    combat: { refDistance: 6, rolloff: 0.75, cull: 60, hrtf: 'auto', hrtfWithin: 25, air: true, doppler: false },
    projectile: { refDistance: 3, rolloff: 1.2, cull: 45, hrtf: 'auto', hrtfWithin: 25, air: true, doppler: true },
    boss: { refDistance: 8, rolloff: 0.6, cull: 80, hrtf: 'always', hrtfWithin: Infinity, air: true, doppler: false },
    world: { refDistance: 4, rolloff: 1, cull: 50, hrtf: 'never', hrtfWithin: 0, air: false, doppler: false },
    emitter: { refDistance: 2, rolloff: 1.6, cull: 20, hrtf: 'never', hrtfWithin: 0, air: false, doppler: false },
  } satisfies Record<Exclude<SpatialPreset, 'own' | 'none'>, PannerPreset>,
  /**
   * HRTF panners at once, all presets together (AUDIO_SPEC §9: at most 8); the rest are
   * equal-power. Mobile/low-core: `hrtfBudgetLow`. Boss voices may hold up to `hrtfBossMax` of
   * them, and `hrtfBossReserve` slots are kept free of non-boss voices so a boss always gets one.
   */
  hrtfBudget: 8,
  hrtfBudgetLow: 4,
  hrtfBossMax: 4,
  hrtfBossReserve: 2,
  /** 'own' preset: pan = clamp(listener-local x / d) × this. */
  ownPanWidth: 0.25,
  /** Split screen: 'own' voices pan by seat. */
  seatPan: [-0.35, 0.35] as readonly number[],
  /** Air absorption: `airNearHz` up to `airNear` m, falling exponentially to `airFarHz` at `airFar` m. */
  air: { near: 10, far: 50, nearHz: 18000, farHz: 5000 },
  /** Doppler: rate × (1 + clamp(−v_radial / c × scale, ±max)), smoothed with τ. */
  doppler: { speedOfSound: 343, scale: 0.5, max: 0.06, tauMs: 30 },
  /** Listener param smoothing (s). */
  listenerTau: 0.015,
  /** 0 keeps the listener on the camera; 1 moves it to the player's head (§6.1). */
  listenerPull: 0,
  /** A `follow` getter returning null ends the voice with this fade. */
  followEndFadeMs: 50,

  /** Format preference (§4): Opus-in-Ogg where the browser plays it, else AAC in MP4. */
  formats: { ogg: 'audio/ogg; codecs="opus"', m4a: 'audio/mp4; codecs="mp4a.40.2"' },
  /** Fetches in flight at once. */
  fetchConcurrency: 4,

  /** Per-voice GainNode / PannerNode / StereoPannerNode / Biquad kept for reuse, per node type. */
  nodePoolMax: 48,
  /** The same engine error (by call site) is logged at most once per this many ms. */
  errorLogIntervalMs: 10000,

  /** Tab hidden: fade out, then suspend; fade back in when visible. */
  hiddenFadeOutMs: 50,
  visibleFadeInMs: 150,
  muteRampMs: 30,
} as const;

/** True when audio debug logging is on: DEV, `?audiolog`, or `localStorage['sproto.audio.debug'] === '1'`. */
export function audioDebug(): boolean {
  if (import.meta.env?.DEV) return true;
  try {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('audiolog')) return true;
    return typeof localStorage !== 'undefined' && localStorage.getItem('sproto.audio.debug') === '1';
  } catch {
    return false;
  }
}

export const dbToGain = (db: number): number => (db === -Infinity ? 0 : Math.pow(10, db / 20));
export const gainToDb = (g: number): number => (g <= 0 ? -Infinity : 20 * Math.log10(g));
