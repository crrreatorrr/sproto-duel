/**
 * Spatial model (SOUND_ARCHITECTURE.md §6): listener from the camera, panner presets, HRTF budget,
 * distance cull, air absorption and Doppler.
 *
 * - 3D presets (`combat`, `projectile`, `boss`, `world`, `emitter`): PannerNode with the inverse
 *   distance model. HRTF for nearby combat and boss voices (budgeted), equalpower otherwise. The
 *   panning model is chosen at voice start and never switched.
 * - `own`: the local player's own sounds. A StereoPannerNode, pan = clamp(listener-local x / d) ×
 *   0.25, no distance attenuation.
 * - `none`: plain 2D.
 */
import { AUDIO_CONFIG, gainToDb, type PannerPreset } from './audioConfig';
import type { SpatialPreset, Vec3Like } from './types';

export interface Vec3 { x: number; y: number; z: number }
export interface ListenerState { pos: Vec3; forward: Vec3; up: Vec3 }

export type Preset3D = Exclude<SpatialPreset, 'own' | 'none'>;

export const is3D = (p: SpatialPreset): p is Preset3D => p !== 'own' && p !== 'none';

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};

/**
 * Listener vectors from a camera's `matrixWorld.elements` (column-major): position is the
 * translation column, forward the −Z column, up the Y column.
 */
export function listenerFromMatrix(e: ArrayLike<number>): ListenerState {
  return {
    pos: { x: e[12], y: e[13], z: e[14] },
    forward: norm({ x: -e[8], y: -e[9], z: -e[10] }),
    up: norm({ x: e[4], y: e[5], z: e[6] }),
  };
}

export function distance(a: Vec3Like, b: Vec3Like): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** WebAudio's inverse model: ref / (ref + rolloff·(max(d, ref) − ref)). */
export function inverseGain(p: Pick<PannerPreset, 'refDistance' | 'rolloff'>, d: number): number {
  const ref = p.refDistance;
  return ref / (ref + p.rolloff * (Math.max(d, ref) - ref));
}

/** Gain of a preset at `d` metres, in dB. */
export const presetGainDb = (preset: Preset3D, d: number): number => gainToDb(inverseGain(AUDIO_CONFIG.spatial[preset], d));

/** Air-absorption lowpass cutoff: 18 kHz up to 10 m, falling exponentially to 5 kHz at 50 m. */
export function airCutoff(d: number): number {
  const a = AUDIO_CONFIG.air;
  if (d <= a.near) return a.nearHz;
  const f = Math.min(1, (d - a.near) / (a.far - a.near));
  return a.nearHz * Math.pow(a.farHz / a.nearHz, f);
}

/** Doppler rate factor for a radial speed (m/s, positive = receding): 1 + clamp(−v/c × scale, ±max). */
export function dopplerFactor(vRadial: number): number {
  const d = AUDIO_CONFIG.doppler;
  const x = (-vRadial / d.speedOfSound) * d.scale;
  return 1 + Math.max(-d.max, Math.min(d.max, x));
}

/** Pan of an `own` voice at `p`: listener-local x over distance × ownPanWidth. */
export function ownPan(l: ListenerState, p: Vec3Like): number {
  const dx = p.x - l.pos.x, dy = p.y - l.pos.y, dz = p.z - l.pos.z;
  const d = Math.hypot(dx, dy, dz);
  if (d < 1e-3) return 0;
  // right = forward × up
  const f = l.forward, u = l.up;
  const rx = f.y * u.z - f.z * u.y, ry = f.z * u.x - f.x * u.z, rz = f.x * u.y - f.y * u.x;
  const x = (dx * rx + dy * ry + dz * rz) / d;
  return Math.max(-1, Math.min(1, x)) * AUDIO_CONFIG.ownPanWidth;
}

/** Sets a param now, or glides it with `tau` (s). */
function setParam(param: AudioParam, v: number, now: number, tau: number): void {
  if (tau > 0) param.setTargetAtTime(v, now, tau);
  else param.setValueAtTime(v, now);
}

/** One voice's spatial nodes: input ← voice gain, output → bus. */
export class SpatialChain {
  readonly input: AudioNode;
  readonly output: AudioNode;
  private readonly panner: PannerNode | null;
  private readonly stereo: StereoPannerNode | null;
  private readonly air: BiquadFilterNode | null;
  private lastDistance: number;
  private released = false;
  /** Smoothed Doppler factor (1 = none). */
  doppler = 1;

  constructor(
    private readonly sp: Spatializer,
    readonly preset: SpatialPreset,
    readonly hrtf: boolean,
    private readonly hrtfPool: 'budget' | 'boss' | null,
    pos: Vec3Like | null,
  ) {
    const ctx = sp.ctx;
    const now = ctx.currentTime;
    this.lastDistance = pos ? distance(pos, sp.listener.pos) : 0;
    if (is3D(preset)) {
      const cfg = AUDIO_CONFIG.spatial[preset];
      const p = ctx.createPanner();
      p.panningModel = hrtf ? 'HRTF' : 'equalpower';
      p.distanceModel = 'inverse';
      p.refDistance = cfg.refDistance;
      p.rolloffFactor = cfg.rolloff;
      p.maxDistance = cfg.cull;
      this.panner = p;
      this.stereo = null;
      if (cfg.air) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.setValueAtTime(airCutoff(this.lastDistance), now);
        f.connect(p);
        this.air = f;
        this.input = f;
      } else {
        this.air = null;
        this.input = p;
      }
      this.output = p;
      if (pos) this.place(pos, 0);
    } else {
      const s = ctx.createStereoPanner();
      s.pan.setValueAtTime(pos ? ownPan(sp.listener, pos) : 0, now);
      this.stereo = s;
      this.panner = null;
      this.air = null;
      this.input = this.output = s;
    }
  }

  get distance(): number {
    return this.lastDistance;
  }

  /** Moves the source to `pos` (`dt` > 0: a frame update, which also feeds Doppler). */
  place(pos: Vec3Like, dt: number): void {
    if (this.released) return;
    const ctx = this.sp.ctx;
    const now = ctx.currentTime;
    const d = distance(pos, this.sp.listener.pos);
    if (this.panner) {
      const p = this.panner;
      if (p.positionX) {
        const tau = dt > 0 ? AUDIO_CONFIG.listenerTau : 0;
        setParam(p.positionX, pos.x, now, tau);
        setParam(p.positionY, pos.y, now, tau);
        setParam(p.positionZ, pos.z, now, tau);
      } else {
        (p as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(pos.x, pos.y, pos.z);
      }
      if (this.air) setParam(this.air.frequency, airCutoff(d), now, dt > 0 ? 0.03 : 0);
      if (dt > 0 && is3D(this.preset) && AUDIO_CONFIG.spatial[this.preset].doppler) {
        const target = dopplerFactor((d - this.lastDistance) / dt);
        const k = 1 - Math.exp(-dt / (AUDIO_CONFIG.doppler.tauMs / 1000));
        this.doppler += (target - this.doppler) * k;
      }
    } else if (this.stereo) {
      setParam(this.stereo.pan, ownPan(this.sp.listener, pos), now, dt > 0 ? AUDIO_CONFIG.listenerTau : 0);
    }
    this.lastDistance = d;
  }

  /** Frees the HRTF slot and disconnects. Safe to call twice. */
  release(): void {
    if (this.released) return;
    this.released = true;
    this.sp.releaseHrtf(this.hrtfPool);
    try {
      this.output.disconnect();
      if (this.input !== this.output) this.input.disconnect();
    } catch {
      /* already disconnected */
    }
  }
}

export class Spatializer {
  readonly listener: ListenerState = { pos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } };
  hrtfUsed = 0;
  hrtfBossUsed = 0;
  readonly budget: number;

  constructor(readonly ctx: BaseAudioContext, budget?: number) {
    this.budget = budget ?? defaultHrtfBudget();
  }

  /** Sets the listener (params glide with τ 15 ms; legacy setPosition/setOrientation where positionX is missing). */
  setListener(l: ListenerState, immediate = false): void {
    this.listener.pos = { ...l.pos };
    this.listener.forward = { ...l.forward };
    this.listener.up = { ...l.up };
    const L = this.ctx.listener;
    const now = this.ctx.currentTime;
    const tau = immediate ? 0 : AUDIO_CONFIG.listenerTau;
    if (L.positionX) {
      setParam(L.positionX, l.pos.x, now, tau);
      setParam(L.positionY, l.pos.y, now, tau);
      setParam(L.positionZ, l.pos.z, now, tau);
      setParam(L.forwardX, l.forward.x, now, tau);
      setParam(L.forwardY, l.forward.y, now, tau);
      setParam(L.forwardZ, l.forward.z, now, tau);
      setParam(L.upX, l.up.x, now, tau);
      setParam(L.upY, l.up.y, now, tau);
      setParam(L.upZ, l.up.z, now, tau);
    } else {
      const legacy = L as unknown as {
        setPosition(x: number, y: number, z: number): void;
        setOrientation(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void;
      };
      legacy.setPosition(l.pos.x, l.pos.y, l.pos.z);
      legacy.setOrientation(l.forward.x, l.forward.y, l.forward.z, l.up.x, l.up.y, l.up.z);
    }
  }

  /** True when a `preset` voice at `pos` would be culled (too far or below the cull level). */
  culled(preset: SpatialPreset, pos: Vec3Like | null): boolean {
    if (!pos || !is3D(preset)) return false;
    const cfg = AUDIO_CONFIG.spatial[preset];
    const d = distance(pos, this.listener.pos);
    return d > cfg.cull || gainToDb(inverseGain(cfg, d)) < AUDIO_CONFIG.voices.cullDb;
  }

  /** Builds the chain for a voice, or null for `none`. Call `culled` first. */
  create(preset: SpatialPreset, pos: Vec3Like | null, wantHrtf = false): SpatialChain | null {
    if (preset === 'none') return null;
    let hrtf = false;
    let pool: 'budget' | 'boss' | null = null;
    if (is3D(preset) && pos) {
      const cfg = AUDIO_CONFIG.spatial[preset];
      const d = distance(pos, this.listener.pos);
      if (cfg.hrtf === 'always' && this.hrtfBossUsed < AUDIO_CONFIG.hrtfBossMax) {
        hrtf = true;
        pool = 'boss';
        this.hrtfBossUsed++;
      } else if ((cfg.hrtf !== 'never' || wantHrtf) && (wantHrtf || cfg.hrtf === 'always' || d < cfg.hrtfWithin) && this.hrtfUsed < this.budget) {
        hrtf = true;
        pool = 'budget';
        this.hrtfUsed++;
      }
    }
    return new SpatialChain(this, preset, hrtf, pool, pos);
  }

  releaseHrtf(pool: 'budget' | 'boss' | null): void {
    if (pool === 'boss') this.hrtfBossUsed = Math.max(0, this.hrtfBossUsed - 1);
    else if (pool === 'budget') this.hrtfUsed = Math.max(0, this.hrtfUsed - 1);
  }
}

/** 12 HRTF voices, or 4 on mobile and machines with ≤ 4 cores. */
export function defaultHrtfBudget(): number {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  const low = !!nav && ((nav.hardwareConcurrency ?? 8) <= 4 || /Mobi|Android|iPhone|iPad/i.test(nav.userAgent ?? ''));
  return low ? AUDIO_CONFIG.hrtfBudgetLow : AUDIO_CONFIG.hrtfBudget;
}
