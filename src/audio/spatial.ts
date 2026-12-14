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
 *
 * Per-voice nodes (voice gain, air lowpass, PannerNode, StereoPannerNode) come from a `NodePool` and
 * go back to it, disconnected and reset, when the voice ends: only the AudioBufferSourceNode is
 * single-use. Nothing here allocates per frame.
 */
import { AUDIO_CONFIG, gainToDb, type PannerPreset } from './audioConfig';
import type { SpatialPreset, Vec3Like } from './types';

export interface Vec3 { x: number; y: number; z: number }
export interface ListenerState { pos: Vec3; forward: Vec3; up: Vec3 }

export type Preset3D = Exclude<SpatialPreset, 'own' | 'none'>;

export const is3D = (p: SpatialPreset): p is Preset3D => p !== 'own' && p !== 'none';

function setNorm(out: Vec3, x: number, y: number, z: number): void {
  const l = Math.hypot(x, y, z) || 1;
  out.x = x / l;
  out.y = y / l;
  out.z = z / l;
}

/**
 * Listener vectors from a camera's `matrixWorld.elements` (column-major): position is the
 * translation column, forward the −Z column, up the Y column. Pass `out` to write into an existing
 * state instead of allocating (per-frame callers).
 */
export function listenerFromMatrix(e: ArrayLike<number>, out?: ListenerState): ListenerState {
  const l = out ?? { pos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } };
  l.pos.x = e[12];
  l.pos.y = e[13];
  l.pos.z = e[14];
  setNorm(l.forward, -e[8], -e[9], -e[10]);
  setNorm(l.up, e[4], e[5], e[6]);
  return l;
}

/** Copies `src` into `dst` field by field (no allocation). Non-finite components are ignored. */
export function copyListener(dst: ListenerState, src: ListenerState): void {
  copyVec(dst.pos, src.pos);
  copyVec(dst.forward, src.forward);
  copyVec(dst.up, src.up);
}

function copyVec(dst: Vec3, src: Vec3Like): void {
  if (Number.isFinite(src.x) && Number.isFinite(src.y) && Number.isFinite(src.z)) {
    dst.x = src.x;
    dst.y = src.y;
    dst.z = src.z;
  }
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

/** Sets a param now, or glides it with `tau` (s). Non-finite values are ignored (they would throw). */
function setParam(param: AudioParam, v: number, now: number, tau: number): void {
  if (!Number.isFinite(v)) return;
  if (tau > 0) param.setTargetAtTime(v, now, tau);
  else param.setValueAtTime(v, now);
}

/** Clears a reused node's automation and pins `v` from `now`. */
function resetParam(param: AudioParam, v: number, now: number): void {
  param.cancelScheduledValues(0);
  param.setValueAtTime(v, now);
}

function disconnectAll(n: AudioNode): void {
  try {
    n.disconnect();
  } catch {
    /* not connected */
  }
}

/**
 * Free lists of the per-voice nodes WebAudio lets us reuse. `get*` returns a node with its params
 * reset and no outputs; `put` disconnects it and keeps it (up to `max` per type).
 */
export class NodePool {
  private readonly gains: GainNode[] = [];
  private readonly panners: PannerNode[] = [];
  private readonly stereos: StereoPannerNode[] = [];
  private readonly filters: BiquadFilterNode[] = [];
  /** Nodes created and nodes handed out again (tests, dev log). */
  created = 0;
  reused = 0;

  constructor(readonly ctx: BaseAudioContext, readonly max: number = AUDIO_CONFIG.nodePoolMax) {}

  gain(): GainNode {
    const g = this.gains.pop();
    if (!g) {
      this.created++;
      return this.ctx.createGain();
    }
    this.reused++;
    resetParam(g.gain, 1, this.ctx.currentTime);
    return g;
  }

  panner(): PannerNode {
    const p = this.panners.pop();
    if (!p) {
      this.created++;
      return this.ctx.createPanner();
    }
    this.reused++;
    const now = this.ctx.currentTime;
    if (p.positionX) {
      resetParam(p.positionX, 0, now);
      resetParam(p.positionY, 0, now);
      resetParam(p.positionZ, 0, now);
    }
    return p;
  }

  stereo(): StereoPannerNode {
    const s = this.stereos.pop();
    if (!s) {
      this.created++;
      return this.ctx.createStereoPanner();
    }
    this.reused++;
    resetParam(s.pan, 0, this.ctx.currentTime);
    return s;
  }

  lowpass(): BiquadFilterNode {
    let f = this.filters.pop();
    if (!f) {
      this.created++;
      f = this.ctx.createBiquadFilter();
    } else {
      this.reused++;
      const now = this.ctx.currentTime;
      resetParam(f.frequency, 18000, now);
      resetParam(f.Q, 1, now);
      resetParam(f.gain, 0, now);
    }
    f.type = 'lowpass';
    return f;
  }

  putGain(n: GainNode | null): void {
    this.keep(this.gains, n);
  }

  putPanner(n: PannerNode | null): void {
    this.keep(this.panners, n);
  }

  putStereo(n: StereoPannerNode | null): void {
    this.keep(this.stereos, n);
  }

  putLowpass(n: BiquadFilterNode | null): void {
    this.keep(this.filters, n);
  }

  private keep<T extends AudioNode>(list: T[], n: T | null): void {
    if (!n) return;
    disconnectAll(n);
    if (list.length < this.max && !list.includes(n)) list.push(n);
  }

  /** Free nodes held (tests). */
  get free(): number {
    return this.gains.length + this.panners.length + this.stereos.length + this.filters.length;
  }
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
    const now = sp.ctx.currentTime;
    const nodes = sp.nodes;
    this.lastDistance = pos ? distance(pos, sp.listener.pos) : 0;
    if (is3D(preset)) {
      const cfg = AUDIO_CONFIG.spatial[preset];
      const p = nodes.panner();
      p.panningModel = hrtf ? 'HRTF' : 'equalpower';
      p.distanceModel = 'inverse';
      p.refDistance = cfg.refDistance;
      p.rolloffFactor = cfg.rolloff;
      p.maxDistance = cfg.cull;
      this.panner = p;
      this.stereo = null;
      if (cfg.air) {
        const f = nodes.lowpass();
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
      const s = nodes.stereo();
      setParam(s.pan, pos ? ownPan(sp.listener, pos) : 0, now, 0);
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
    if (this.released || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) return;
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

  /** Frees the HRTF slot, disconnects and returns the nodes to the pool. Safe to call twice. */
  release(): void {
    if (this.released) return;
    this.released = true;
    this.sp.releaseHrtf(this.hrtfPool);
    this.sp.nodes.putPanner(this.panner);
    this.sp.nodes.putStereo(this.stereo);
    this.sp.nodes.putLowpass(this.air);
  }
}

export class Spatializer {
  readonly listener: ListenerState = { pos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } };
  hrtfUsed = 0;
  hrtfBossUsed = 0;
  readonly budget: number;
  readonly nodes: NodePool;

  constructor(readonly ctx: BaseAudioContext, budget?: number, nodes?: NodePool) {
    this.budget = budget ?? defaultHrtfBudget();
    this.nodes = nodes ?? new NodePool(ctx);
  }

  /**
   * Sets the listener (params glide with τ 15 ms; legacy setPosition/setOrientation where positionX
   * is missing). Copies the vectors: no allocation, and the caller may reuse `l`.
   */
  setListener(l: ListenerState, immediate = false): void {
    copyListener(this.listener, l);
    const L = this.ctx.listener;
    const now = this.ctx.currentTime;
    const tau = immediate ? 0 : AUDIO_CONFIG.listenerTau;
    const { pos, forward, up } = this.listener;
    if (L.positionX) {
      setParam(L.positionX, pos.x, now, tau);
      setParam(L.positionY, pos.y, now, tau);
      setParam(L.positionZ, pos.z, now, tau);
      setParam(L.forwardX, forward.x, now, tau);
      setParam(L.forwardY, forward.y, now, tau);
      setParam(L.forwardZ, forward.z, now, tau);
      setParam(L.upX, up.x, now, tau);
      setParam(L.upY, up.y, now, tau);
      setParam(L.upZ, up.z, now, tau);
    } else {
      const legacy = L as unknown as {
        setPosition(x: number, y: number, z: number): void;
        setOrientation(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void;
      };
      legacy.setPosition(pos.x, pos.y, pos.z);
      legacy.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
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
      // One budget for every HRTF panner (AUDIO_SPEC §9: at most 8). Boss voices may use up to
      // hrtfBossMax of it; other voices leave hrtfBossReserve slots free for them.
      const used = this.hrtfUsed + this.hrtfBossUsed;
      const reserve = Math.max(0, Math.min(AUDIO_CONFIG.hrtfBossReserve, AUDIO_CONFIG.hrtfBossMax - this.hrtfBossUsed));
      const always = cfg.hrtf === 'always';
      if (always && used < this.budget && this.hrtfBossUsed < AUDIO_CONFIG.hrtfBossMax) {
        hrtf = true;
        pool = 'boss';
        this.hrtfBossUsed++;
      } else if ((always || cfg.hrtf === 'auto' || wantHrtf) && (always || wantHrtf || d < cfg.hrtfWithin)
        && used < this.budget - (always ? 0 : reserve)) {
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

/** Mobile, or a machine with ≤ 4 cores. */
export function lowEndDevice(): boolean {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  return !!nav && ((nav.hardwareConcurrency ?? 8) <= 4 || /Mobi|Android|iPhone|iPad/i.test(nav.userAgent ?? ''));
}

/** 8 HRTF panners at once, or 4 on low-end devices. */
export function defaultHrtfBudget(): number {
  return lowEndDevice() ? AUDIO_CONFIG.hrtfBudgetLow : AUDIO_CONFIG.hrtfBudget;
}

/** Global voice cap: 32 on desktop, `globalCapLow` on low-end devices. */
export function defaultVoiceCap(): number {
  return lowEndDevice() ? AUDIO_CONFIG.voices.globalCapLow : AUDIO_CONFIG.voices.globalCap;
}
