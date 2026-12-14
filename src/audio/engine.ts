/**
 * The audio engine (SOUND_ARCHITECTURE.md §2–§6): one native AudioContext, the bus graph with a
 * limiter, keyed ducks, sliders, mute, tab-hidden and pause handling, voice start/stop with limits,
 * variants and jitter, 3D voices, and the frame loop. Implements the `AudioEngine` contract.
 *
 * Graph (§2.3):
 *   voice: source → voiceGain → [air LPF → Panner | StereoPanner] → group/bus input
 *   sfx groups (player/enemy/boss/world) → sfx.in → sfx.duck → sfx.out ┐  (focus skips sfx.duck)
 *   ambience, ui, voice: in → duck → out ───────────────────────────────┤
 *   musicTrack: in → duck → duckLPF → LPF → highShelf → out ┐            │
 *   musicSting: in → duck → out ────────────────────────────┴→ music ───┤
 *   master: in → out (Master slider) → muteGain → hiddenGain → DynamicsCompressor → destination
 *
 * Every bus is `in` (BusControl gain) → `duck` (engine ducks) → `out` (trim × slider).
 */
import { AUDIO_CONFIG, audioDebug, dbToGain } from './audioConfig';
import { fallbackLevel } from './legacy';
import type { AudioLoader } from './loader';
import type { Manifest, SoundEntry } from './manifest';
import { Spatializer, type ListenerState, type SpatialChain } from './spatial';
import { VoicePool, type PooledVoice } from './voices';
import type {
  AudioEngine, BusControl, BusId, DuckSpec, MusicMeta, PlayOpts, ScopeId, SoundId, SpatialPreset, TrackHandle, TrackOpts,
  Vec3Like, VoiceGroup, VoiceHandle,
} from './types';

/** The one AudioContext of the page (§2.1). Never closed. */
let sharedCtx: AudioContext | null = null;

/** The page's AudioContext, or null before the first gesture. */
export const audioContext = (): AudioContext | null => sharedCtx;

/** Tests only: forget the shared context. */
export function resetSharedAudioContext(): void {
  sharedCtx = null;
}

function createContext(): AudioContext {
  if (sharedCtx) return sharedCtx;
  const Ctor = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error('Web Audio is not available');
  sharedCtx = new Ctor({ latencyHint: 'interactive' });
  return sharedCtx;
}

interface BusNodes {
  id: BusId;
  in: GainNode;
  duck: GainNode;
  out: GainNode;
  /** musicTrack only. */
  duckLpf?: BiquadFilterNode;
  lpf?: BiquadFilterNode;
  shelf?: BiquadFilterNode;
  /** sfx only: the focus group's entry, after the duck. */
  focusIn?: GainNode;
  /** Current duck target (dB) and lowpass (Hz, null = open). */
  duckDb: number;
  duckHz: number | null;
}

interface ActiveDuck {
  spec: DuckSpec;
  until: number;
}

const DUCKABLE: readonly BusId[] = ['music', 'musicTrack', 'musicSting', 'ambience', 'sfx', 'voice'];
const SFX_GROUPS: readonly VoiceGroup[] = ['player', 'enemy', 'boss', 'world', 'focus'];
const OPEN_HZ = 22000;

export interface EngineOptions {
  /** Context factory (default: the shared page context). */
  createContext?: () => AudioContext;
  /** Visibility source (default: `document`). Null: no tab-hidden handling. */
  doc?: Pick<Document, 'hidden' | 'addEventListener'> | null;
  /** Gesture listener target for iOS resume (default: `window`). */
  gestures?: Pick<Window, 'addEventListener'> | null;
  rand?: () => number;
  hrtfBudget?: number;
}

export class WebAudioEngine implements AudioEngine {
  ctx: AudioContext | null = null;
  gameplayMuted = false;
  paused = false;
  muted = false;
  hidden = false;

  private readonly buses = new Map<BusId, BusNodes>();
  private readonly groupIn = new Map<VoiceGroup, GainNode>();
  private muteGain: GainNode | null = null;
  private hiddenGain: GainNode | null = null;
  limiter: DynamicsCompressorNode | null = null;
  spatial: Spatializer | null = null;
  readonly pool: VoicePool;
  private readonly live = new Set<EngineVoice>();
  private readonly ducks = new Map<string, ActiveDuck>();
  private frameFns: ((dt: number) => void)[] = [];
  private sliders = { master: 1, sfx: 1, music: 1 };
  private readonly listenerState: ListenerState = {
    pos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 },
  };
  private readonly controls = new Map<BusId, BusControl>();

  constructor(
    readonly manifest: Manifest,
    readonly loader: AudioLoader,
    private readonly opts: EngineOptions = {},
  ) {
    this.pool = new VoicePool(AUDIO_CONFIG.voices, opts.rand ?? Math.random);
  }

  // ---------------------------------------------------------------- lifecycle

  get ready(): boolean {
    return this.ctx !== null;
  }

  /**
   * Creates (once) and resumes the context, builds the graph and starts decoding. Call from a user
   * gesture. Safe to repeat.
   */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state !== 'running' && !this.hidden) void this.ctx.resume().catch(() => undefined);
      return;
    }
    let ctx: AudioContext;
    try {
      ctx = (this.opts.createContext ?? createContext)();
    } catch (err) {
      this.loader.logOnce('noctx', `no AudioContext: ${String(err)}`);
      return;
    }
    this.ctx = ctx;
    this.build(ctx);
    this.loader.attach(ctx);
    // iOS: let WebAudio play with the ringer switch off.
    const nav = (typeof navigator !== 'undefined' ? navigator : null) as { audioSession?: { type: string } } | null;
    if (nav?.audioSession) {
      try {
        nav.audioSession.type = 'playback';
      } catch {
        /* read-only in some versions */
      }
    }
    void ctx.resume().catch(() => undefined);
    const g = this.opts.gestures === undefined ? (typeof window !== 'undefined' ? window : null) : this.opts.gestures;
    if (g) {
      const kick = () => {
        if (this.ctx && this.ctx.state !== 'running' && !this.hidden) void this.ctx.resume().catch(() => undefined);
      };
      for (const t of ['pointerdown', 'keydown', 'touchend']) g.addEventListener(t, kick, { passive: true });
    }
    const doc = this.opts.doc === undefined ? (typeof document !== 'undefined' ? document : null) : this.opts.doc;
    if (doc) {
      doc.addEventListener('visibilitychange', () => this.setHidden(doc.hidden));
      if (doc.hidden) this.setHidden(true);
    }
  }

  private build(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const lim = ctx.createDynamicsCompressor();
    const L = AUDIO_CONFIG.limiter;
    lim.threshold.setValueAtTime(L.threshold, now);
    lim.knee.setValueAtTime(L.knee, now);
    lim.ratio.setValueAtTime(L.ratio, now);
    lim.attack.setValueAtTime(L.attack, now);
    lim.release.setValueAtTime(L.release, now);
    lim.connect(ctx.destination);
    this.limiter = lim;
    this.hiddenGain = ctx.createGain();
    this.hiddenGain.connect(lim);
    this.muteGain = ctx.createGain();
    this.muteGain.gain.setValueAtTime(this.muted ? 0 : 1, now);
    this.muteGain.connect(this.hiddenGain);

    const mk = (id: BusId, dest: AudioNode): BusNodes => {
      const b: BusNodes = { id, in: ctx.createGain(), duck: ctx.createGain(), out: ctx.createGain(), duckDb: 0, duckHz: null };
      b.in.connect(b.duck);
      if (id === 'musicTrack') {
        b.duckLpf = ctx.createBiquadFilter();
        b.duckLpf.type = 'lowpass';
        b.duckLpf.frequency.setValueAtTime(OPEN_HZ, now);
        b.lpf = ctx.createBiquadFilter();
        b.lpf.type = 'lowpass';
        b.lpf.frequency.setValueAtTime(OPEN_HZ, now);
        b.shelf = ctx.createBiquadFilter();
        b.shelf.type = 'highshelf';
        b.shelf.frequency.setValueAtTime(5000, now);
        b.shelf.gain.setValueAtTime(0, now);
        b.duck.connect(b.duckLpf);
        b.duckLpf.connect(b.lpf);
        b.lpf.connect(b.shelf);
        b.shelf.connect(b.out);
      } else b.duck.connect(b.out);
      if (id === 'sfx') {
        b.focusIn = ctx.createGain();
        b.focusIn.connect(b.out);
      }
      b.out.connect(dest);
      this.buses.set(id, b);
      return b;
    };
    const master = mk('master', this.muteGain);
    const music = mk('music', master.in);
    mk('musicTrack', music.in);
    mk('musicSting', music.in);
    const sfx = mk('sfx', master.in);
    mk('ambience', master.in);
    mk('ui', master.in);
    mk('voice', master.in);
    for (const g of SFX_GROUPS) {
      const n = ctx.createGain();
      n.gain.setValueAtTime(dbToGain(AUDIO_CONFIG.groupTrim[g] ?? 0), now);
      n.connect(g === 'focus' ? sfx.focusIn! : sfx.in);
      this.groupIn.set(g, n);
    }
    this.applySliders(true);
    this.spatial = new Spatializer(ctx, this.opts.hrtfBudget);
    this.spatial.setListener(this.listenerState, true);
  }

  /** Bus nodes (tests and the dev log). */
  busNodes(id: BusId): BusNodes | undefined {
    return this.buses.get(id);
  }

  // ---------------------------------------------------------------- mix

  setVolumes(master: number, sfx: number, music: number): void {
    this.sliders = { master: clamp01(master), sfx: clamp01(sfx), music: clamp01(music) };
    this.applySliders(false);
  }

  private applySliders(immediate: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const t = AUDIO_CONFIG.buses;
    const s = this.sliders;
    const level: Record<BusId, number> = {
      master: dbToGain(t.master) * s.master,
      music: dbToGain(t.music) * s.music,
      musicTrack: dbToGain(t.musicTrack),
      musicSting: dbToGain(t.musicSting),
      sfx: dbToGain(t.sfx) * s.sfx,
      ambience: dbToGain(t.ambience) * s.sfx,
      ui: dbToGain(t.ui) * s.sfx,
      voice: dbToGain(t.voice),
    };
    for (const [id, b] of this.buses) setGain(b.out.gain, level[id], now, immediate ? 0 : 0.02);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.muteGain && this.ctx) setGain(this.muteGain.gain, m ? 0 : 1, this.ctx.currentTime, AUDIO_CONFIG.muteRampMs / 3000);
  }

  /** Tab hidden: fade out, then suspend; visible: resume, then fade in (§3). */
  setHidden(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    const ctx = this.ctx;
    if (!ctx || !this.hiddenGain) return;
    const g = this.hiddenGain.gain;
    if (hidden) {
      setGain(g, 0, ctx.currentTime, AUDIO_CONFIG.hiddenFadeOutMs / 3000);
      setTimeout(() => {
        if (this.hidden) void ctx.suspend().catch(() => undefined);
      }, AUDIO_CONFIG.hiddenFadeOutMs + 10);
    } else {
      void ctx.resume().then(
        () => {
          if (!this.hidden) setGain(g, 1, ctx.currentTime, AUDIO_CONFIG.visibleFadeInMs / 3000);
        },
        () => undefined,
      );
    }
  }

  /**
   * Pause (§3): the sfx bus fades to silence and every one-shot sfx voice stops (80 ms); loops keep
   * running silently; music is ducked −8 dB with a 900 Hz lowpass; ambience −10 dB. UI is untouched.
   * `onFrame` callbacks are skipped while paused. Resume fades back in over 120 ms.
   */
  setPaused(p: boolean): void {
    if (p === this.paused) return;
    this.paused = p;
    const D = AUDIO_CONFIG.ducks;
    if (p) {
      this.duck('pause:track', D.pauseTrack);
      this.duck('pause:sfx', D.pauseSfx);
      this.duck('pause:amb', D.pauseAmb);
      for (const v of [...this.live]) if (v.bus === 'sfx' && !v.loop) v.stop(D.pauseSfx.attackMs);
    } else {
      this.unduck('pause:track', D.pauseTrack.releaseMs);
      this.unduck('pause:sfx', D.pauseSfx.releaseMs);
      this.unduck('pause:amb', D.pauseAmb.releaseMs);
    }
  }

  bus(id: BusId): BusControl {
    let c = this.controls.get(id);
    if (!c) {
      const node = () => this.buses.get(id);
      const at = (t?: number) => Math.max(t ?? 0, this.now());
      c = {
        setGainDb: (db, rampMs = 0, t) => {
          const b = node();
          if (b && this.ctx) setGain(b.in.gain, dbToGain(db), at(t), rampMs / 3000);
        },
        setLowpass: (hz, rampMs = 0, t) => {
          const b = node();
          if (b?.lpf && this.ctx) setGain(b.lpf.frequency, hz ?? OPEN_HZ, at(t), rampMs / 3000);
        },
        setHighShelf: (db, rampMs = 0, t) => {
          const b = node();
          if (b?.shelf && this.ctx) setGain(b.shelf.gain, db, at(t), rampMs / 3000);
        },
      };
      this.controls.set(id, c);
    }
    return c;
  }

  /**
   * Keyed ducks (§3): per bus the deepest active duck wins (they do not add up); re-triggering a key
   * extends its hold. `holdMs: Infinity` holds until `unduck`.
   */
  duck(key: string, spec: DuckSpec): void {
    const now = this.now();
    const until = spec.holdMs === Infinity ? Infinity : now + (spec.attackMs + spec.holdMs) / 1000;
    const prev = this.ducks.get(key);
    this.ducks.set(key, { spec, until: prev ? Math.max(prev.until, until) : until });
    this.applyDucks(spec.attackMs);
  }

  unduck(key: string, releaseMs?: number): void {
    const d = this.ducks.get(key);
    if (!d) return;
    this.ducks.delete(key);
    this.applyDucks(releaseMs ?? d.spec.releaseMs);
  }

  /** Active duck keys (tests, dev log). */
  duckKeys(): string[] {
    return [...this.ducks.keys()];
  }

  private expireDucks(): void {
    const now = this.now();
    for (const [k, d] of this.ducks) if (d.until <= now) this.unduck(k, d.spec.releaseMs);
  }

  private applyDucks(tauMs: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const id of DUCKABLE) {
      const b = this.buses.get(id);
      if (!b) continue;
      let db = 0;
      let hz: number | null = null;
      for (const { spec } of this.ducks.values()) {
        const targets = Array.isArray(spec.bus) ? spec.bus : [spec.bus];
        if (!targets.includes(id)) continue;
        db = Math.min(db, spec.db);
        if (spec.lowpassHz) hz = hz === null ? spec.lowpassHz : Math.min(hz, spec.lowpassHz);
      }
      if (db !== b.duckDb) {
        b.duckDb = db;
        setGain(b.duck.gain, dbToGain(db), now, tauMs / 3000);
      }
      if (b.duckLpf && hz !== b.duckHz) {
        b.duckHz = hz;
        setGain(b.duckLpf.frequency, hz ?? OPEN_HZ, now, tauMs / 3000);
      }
    }
  }

  // ---------------------------------------------------------------- queries

  now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  /**
   * In the manifest and able to sound (real files or a placeholder). Music tracks count only with
   * their real file: a placeholder (e.g. musicBattle) must never pass for a boss's intense theme.
   */
  has(id: SoundId): boolean {
    if (!this.manifest.has(id)) return false;
    return id.startsWith('mus_') ? this.loader.hasRealFiles(id) : this.loader.available(id);
  }

  firstOf(...ids: SoundId[]): SoundId | null {
    for (const id of ids) if (this.has(id)) return id;
    return null;
  }

  isLoaded(id: SoundId): boolean {
    return this.loader.isLoaded(id);
  }

  /** Length of the decoded buffer; null when not loaded, or for a music track playing its placeholder. */
  duration(id: SoundId): number | null {
    const l = this.loader.get(id);
    if (!l || l.buffers.length === 0 || (l.fallback && id.startsWith('mus_'))) return null;
    return l.buffers[0].duration;
  }

  /** Tempo of a music id, or null when it plays its placeholder (no grid: crossfade instead). */
  meta(id: SoundId): MusicMeta | null {
    const e = this.manifest.get(id);
    if (!e?.music) return null;
    const l = this.loader.get(id);
    if (l) return l.fallback ? null : e.music;
    return this.loader.hasRealFiles(id) ? e.music : null;
  }

  listener(): { pos: Vec3Like; forward: Vec3Like; up: Vec3Like } {
    return this.listenerState;
  }

  setListener(l: ListenerState): void {
    this.listenerState.pos = { ...l.pos };
    this.listenerState.forward = { ...l.forward };
    this.listenerState.up = { ...l.up };
    this.spatial?.setListener(l);
  }

  /** Live voices (tests, dev log). */
  voices(): readonly EngineVoice[] {
    return [...this.live];
  }

  loadScope(scope: ScopeId, ids: readonly SoundId[]): Promise<void> {
    return this.loader.loadScope(scope, ids);
  }

  unloadScope(scope: ScopeId): void {
    this.loader.unloadScope(scope);
  }

  onFrame(fn: (dt: number) => void): () => void {
    this.frameFns.push(fn);
    return () => {
      this.frameFns = this.frameFns.filter((f) => f !== fn);
    };
  }

  /** Per frame, after the listener update: moving voices, duck expiry, then `onFrame` (not while paused). */
  frame(dt: number): void {
    if (this.ctx) {
      this.expireDucks();
      for (const v of [...this.live]) v.frame(dt);
    }
    if (this.paused) return;
    for (const fn of this.frameFns.slice()) fn(dt);
  }

  // ---------------------------------------------------------------- play

  /** Bus a manifest entry plays on: music entries split into the track and stinger buses. */
  busFor(e: SoundEntry): BusId {
    if (e.bus === 'music') return e.id.startsWith('mus_') ? 'musicTrack' : 'musicSting';
    return e.bus;
  }

  private groupFor(e: SoundEntry, bus: BusId): VoiceGroup {
    if (e.group) return e.group;
    switch (bus) {
      case 'ui': return 'ui';
      case 'ambience': return 'ambience';
      case 'musicSting':
      case 'musicTrack':
      case 'music': return 'sting';
      case 'voice': return 'voice';
      default: return 'world';
    }
  }

  private presetFor(e: SoundEntry, opts: PlayOpts, group: VoiceGroup): SpatialPreset {
    if (opts.spatial) return opts.spatial;
    if (!opts.pos && !opts.follow) return 'none';
    if (e.spatial === '2d') return 'none';
    switch (group) {
      case 'boss': return 'boss';
      case 'world': return 'world';
      case 'ambience': return 'emitter';
      default: return 'combat';
    }
  }

  play(id: SoundId, opts: PlayOpts = {}): VoiceHandle | null {
    const ctx = this.ctx;
    const e = this.manifest.get(id);
    if (!e) {
      this.loader.logOnce(`unknown:${id}`, `play: unknown sound id ${id}`);
      return null;
    }
    if (!ctx || !this.spatial) return null;
    const loaded = this.loader.get(id);
    if (!loaded || loaded.buffers.length === 0) {
      // Not in yet: start the load and skip this one (a late effect would be out of step).
      this.loader.ensure(id);
      return null;
    }
    const bus = opts.bus ?? this.busFor(e);
    const group = opts.group ?? this.groupFor(e, bus);
    if (this.paused && bus === 'sfx' && !(opts.loop ?? e.loop)) return null;
    const preset = this.presetFor(e, opts, group);
    let pos: Vec3Like | null = opts.pos ?? null;
    if (opts.follow) {
      pos = opts.follow();
      if (!pos) return null;
    }
    if (this.spatial.culled(preset, pos)) return null;
    const loop = opts.loop ?? e.loop;
    const dist = pos ? Math.hypot(pos.x - this.listenerState.pos.x, pos.y - this.listenerState.pos.y, pos.z - this.listenerState.pos.z) : 0;
    const adm = this.pool.admit(
      { id, group, bus, priority: opts.priority ?? e.priority, maxInstances: e.maxInstances, loop, distance: dist },
      this.now(),
    );
    if (!adm.ok) return null;
    this.pool.evict(adm.victims);

    const vi = opts.variant !== undefined
      ? Math.max(0, Math.min(loaded.buffers.length - 1, opts.variant))
      : this.pool.pickVariant(id, loaded.buffers.length);
    const buffer = loaded.buffers[vi];
    const fb = loaded.fallback ? fallbackLevel(id, loaded.fallback) : null;
    const baseDb = (fb ? fb.gainDb : e.gainDb) + (opts.gainDb ?? 0) + (opts.noGainJitter || e.pitchJitter === 0 ? 0 : this.pool.gainJitter());
    const baseRate = (fb ? fb.rate : 1) * (opts.exactPitch ? 1 : this.pool.pitchJitter(e.pitchJitter)) * (opts.rate ?? 1);
    const when = Math.max(opts.when ?? ctx.currentTime, ctx.currentTime);
    const chain = this.spatial.create(preset, pos, opts.hrtf ?? false);
    const dest = this.destination(bus, group);
    const v = new EngineVoice(this, ctx, {
      id, group, bus, priority: opts.priority ?? e.priority, loop, buffer, gain: dbToGain(baseDb), rate: baseRate, when,
      offset: opts.offset ?? 0, fadeInMs: opts.fadeInMs ?? 0, chain, dest, follow: opts.follow ?? null, pos, meta: null,
    });
    v.distance = dist;
    this.live.add(v);
    this.pool.add(v);
    if (opts.duck === 'impact') this.duck('impact', AUDIO_CONFIG.ducks.impact);
    if (bus === 'musicSting') {
      const s = AUDIO_CONFIG.ducks.sting;
      this.duck('sting', { ...s, holdMs: Math.max(0, (buffer.duration / baseRate) * 1000 - 300) });
    } else if (bus === 'voice') {
      const s = AUDIO_CONFIG.ducks.voice;
      this.duck('voice', { ...s, holdMs: Math.max(0, (buffer.duration / baseRate) * 1000) });
    }
    return v;
  }

  playTrack(id: SoundId, opts: TrackOpts = {}): TrackHandle | null {
    const ctx = this.ctx;
    const e = this.manifest.get(id);
    if (!e) {
      this.loader.logOnce(`unknown:${id}`, `playTrack: unknown sound id ${id}`);
      return null;
    }
    if (!ctx || !this.spatial) return null;
    const loaded = this.loader.get(id);
    if (!loaded || loaded.buffers.length === 0) {
      this.loader.ensure(id);
      return null;
    }
    const buffer = loaded.buffers[0];
    const fb = loaded.fallback ? fallbackLevel(id, loaded.fallback) : null;
    const meta = loaded.fallback ? null : e.music;
    const when = Math.max(opts.when ?? ctx.currentTime, ctx.currentTime);
    const v = new EngineVoice(this, ctx, {
      id, group: 'sting', bus: 'musicTrack', priority: 100, loop: true, buffer,
      gain: dbToGain((fb ? fb.gainDb : e.gainDb) + (opts.gainDb ?? 0)), rate: fb ? fb.rate : 1, when, offset: opts.offset ?? 0,
      fadeInMs: opts.fadeInMs ?? 0, chain: null, dest: this.destination('musicTrack', 'sting'), follow: null, pos: null, meta,
    });
    this.live.add(v);
    return v;
  }

  private destination(bus: BusId, group: VoiceGroup): AudioNode {
    if (bus === 'sfx') {
      const g = this.groupIn.get(group);
      if (g) return g;
    }
    return this.buses.get(bus)!.in;
  }

  /** Called by a voice when it ends. */
  released(v: EngineVoice): void {
    this.live.delete(v);
    this.pool.remove(v);
  }

  /** Dev summary for `window.__audio`. */
  debugState(): Record<string, unknown> {
    return {
      state: this.ctx?.state ?? 'none',
      time: this.now(),
      paused: this.paused,
      muted: this.muted,
      hidden: this.hidden,
      voices: this.live.size,
      byBus: countBy([...this.live], (v) => v.bus),
      ducks: this.duckKeys(),
      hrtf: this.spatial ? this.spatial.hrtfUsed + this.spatial.hrtfBossUsed : 0,
      scopes: this.loader.scopes(),
      buffers: this.loader.bufferCount(),
      ogg: this.loader.preferred(),
    };
  }
}

interface VoiceInit {
  id: SoundId;
  group: VoiceGroup;
  bus: BusId;
  priority: number;
  loop: boolean;
  buffer: AudioBuffer;
  gain: number;
  rate: number;
  when: number;
  offset: number;
  fadeInMs: number;
  chain: SpatialChain | null;
  dest: AudioNode;
  follow: (() => Vec3Like | null) | null;
  pos: Vec3Like | null;
  meta: MusicMeta | null;
}

/** A playing buffer. Tracks (`playTrack`) are voices with a tempo grid. */
export class EngineVoice implements VoiceHandle, PooledVoice, TrackHandle {
  readonly id: SoundId;
  readonly group: VoiceGroup;
  readonly bus: BusId;
  readonly priority: number;
  readonly loop: boolean;
  readonly started: number;
  readonly meta: MusicMeta | null;
  readonly t0: number;
  readonly source: AudioBufferSourceNode;
  readonly gainNode: GainNode;
  readonly chain: SpatialChain | null;
  distance = 0;
  endTime: number;
  private ended = false;
  private readonly baseGain: number;
  private readonly baseRate: number;
  private rateMul = 1;
  private readonly follow: (() => Vec3Like | null) | null;
  private pos: Vec3Like | null;
  private appliedDoppler = 1;

  constructor(private readonly engine: WebAudioEngine, private readonly ctx: BaseAudioContext, o: VoiceInit) {
    this.id = o.id;
    this.group = o.group;
    this.bus = o.bus;
    this.priority = o.priority;
    this.loop = o.loop;
    this.started = o.when;
    this.meta = o.meta;
    this.chain = o.chain;
    this.follow = o.follow;
    this.pos = o.pos;
    this.baseGain = o.gain;
    this.baseRate = o.rate;

    const src = ctx.createBufferSource();
    src.buffer = o.buffer;
    src.playbackRate.setValueAtTime(o.rate, o.when);
    let offset = o.offset;
    if (o.loop) {
      src.loop = true;
      if (o.meta && o.meta.loopSeconds > 0 && o.meta.loopSeconds <= o.buffer.duration + 1e-3) {
        src.loopStart = 0;
        src.loopEnd = o.meta.loopSeconds;
        offset = offset % o.meta.loopSeconds;
      } else if (o.buffer.duration > 0) offset = offset % o.buffer.duration;
    }
    this.t0 = o.when - o.offset;
    const g = ctx.createGain();
    if (o.fadeInMs > 0) {
      g.gain.setValueAtTime(0, o.when);
      g.gain.linearRampToValueAtTime(o.gain, o.when + o.fadeInMs / 1000);
    } else g.gain.setValueAtTime(o.gain, o.when);
    src.connect(g);
    if (this.chain) {
      g.connect(this.chain.input);
      this.chain.output.connect(o.dest);
    } else g.connect(o.dest);
    src.onended = () => this.finish();
    src.start(o.when, Math.max(0, offset));
    this.source = src;
    this.gainNode = g;
    this.endTime = o.loop ? Infinity : o.when + Math.max(0, o.buffer.duration - o.offset) / Math.max(o.rate, 1e-3);
  }

  get alive(): boolean {
    return !this.ended && this.ctx.currentTime < this.endTime;
  }

  stop(fadeMs = 0, at?: number): void {
    if (this.ended) return;
    const now = this.ctx.currentTime;
    const t = Math.max(at ?? now, now);
    const end = t + Math.max(0, fadeMs) / 1000;
    if (end >= this.endTime) return;
    if (fadeMs > 0) setGain(this.gainNode.gain, 0, t, fadeMs / 3000);
    try {
      this.source.stop(end + (fadeMs > 0 ? 0.01 : 0));
    } catch {
      /* not started */
    }
    this.endTime = end;
    this.engine.pool.remove(this);
  }

  steal(fadeMs: number): void {
    this.stop(fadeMs);
  }

  /** Gain relative to the voice's start level (0 dB = as started). */
  setGainDb(db: number, rampMs = 0, at?: number): void {
    if (this.ended) return;
    const t = Math.max(at ?? 0, this.ctx.currentTime);
    setGain(this.gainNode.gain, this.baseGain * dbToGain(db), t, rampMs / 3000);
  }

  /** Playback rate relative to the start rate (1 = as started), ramped linearly over `rampMs`. */
  setRate(rate: number, rampMs = 0, at?: number): void {
    if (this.ended) return;
    this.rateMul = rate;
    const t = Math.max(at ?? 0, this.ctx.currentTime);
    const p = this.source.playbackRate;
    const target = this.baseRate * rate * this.appliedDoppler;
    if (rampMs > 0) {
      p.setValueAtTime(p.value, t);
      p.linearRampToValueAtTime(target, t + rampMs / 1000);
    } else p.setValueAtTime(target, t);
  }

  setPosition(p: Vec3Like): void {
    this.pos = { x: p.x, y: p.y, z: p.z };
    this.chain?.place(this.pos, 0);
  }

  nextBoundary(grid: 'bar' | 'beat', after: number = this.ctx.currentTime): number {
    if (!this.meta) return after;
    const beat = 60 / this.meta.bpm;
    const bar = beat * this.meta.beatsPerBar;
    const unit = grid === 'bar' && bar <= 2.5 ? bar : beat;
    return this.t0 + Math.ceil((after + 0.05 - this.t0) / unit) * unit;
  }

  /** Frame update: follow, listener-relative placement, Doppler. */
  frame(dt: number): void {
    if (this.ended || !this.chain) return;
    if (this.follow) {
      const p = this.follow();
      if (!p) {
        this.stop(AUDIO_CONFIG.followEndFadeMs);
        return;
      }
      this.pos = p;
    } else if (!this.pos) return;
    this.chain.place(this.pos!, dt > 0 ? dt : 1 / 60);
    this.distance = this.chain.distance;
    const dop = this.chain.doppler;
    if (Math.abs(dop - this.appliedDoppler) > 1e-4) {
      this.appliedDoppler = dop;
      this.source.playbackRate.setTargetAtTime(this.baseRate * this.rateMul * dop, this.ctx.currentTime, AUDIO_CONFIG.doppler.tauMs / 1000);
    }
  }

  private finish(): void {
    if (this.ended) return;
    this.ended = true;
    this.endTime = Math.min(this.endTime, this.ctx.currentTime);
    try {
      this.gainNode.disconnect();
      this.source.disconnect();
    } catch {
      /* already */
    }
    this.chain?.release();
    this.engine.released(this);
  }
}

function setGain(param: AudioParam, v: number, t: number, tau: number): void {
  // Hold the value reached at `t` (cancelScheduledValues alone would jump back mid-ramp).
  if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(t);
  else param.cancelScheduledValues(t);
  if (tau > 0) param.setTargetAtTime(v, t, tau);
  else param.setValueAtTime(v, t);
}

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 1);

function countBy<T>(xs: readonly T[], key: (x: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of xs) out[key(x)] = (out[key(x)] ?? 0) + 1;
  return out;
}

/** Debug logging on? (Re-exported for the facade.) */
export { audioDebug };
