/**
 * The audio engine (SOUND_ARCHITECTURE.md §2–§6): one native AudioContext, the bus graph with a
 * limiter, keyed ducks, sliders, mute, tab-hidden and pause handling, voice start/stop with limits,
 * variants and jitter, 3D voices, and the frame loop. Implements the `AudioEngine` contract.
 *
 * Graph (§2.3):
 *   voice: source → voiceGain → [air LPF → Panner | StereoPanner] → group/bus input
 *   sfx groups: group trim → group duck → sfx.in → sfx.duck → sfx.out ┐  (focus skips sfx.duck)
 *   ambience, ui, voice: in → duck → out ───────────────────────────────┤
 *   musicTrack: in → duck → duckLPF → LPF → highShelf → out ┐            │
 *   musicSting: in → duck → out ────────────────────────────┴→ music ───┤
 *   master: in → out (Master slider) → muteGain → hiddenGain → DynamicsCompressor → destination
 *   (the limiter is the only node connected to `ctx.destination`)
 *
 * Every bus is `in` (BusControl gain) → `duck` (engine ducks) → `out` (trim × slider).
 *
 * Robustness (AUDIO_SPEC §1 "never broken"):
 * - No Web Audio, or a context that cannot be created: the engine stays a silent no-op.
 * - No public method throws into the caller; errors are logged at most once per
 *   `errorLogIntervalMs` per call site. Each `onFrame` listener is isolated.
 * - The context is resumed on the next gesture, on visibility and on `statechange` whenever it is
 *   `suspended` or `interrupted` (iOS) while the tab is visible.
 */
import { AUDIO_CONFIG, audioDebug, dbToGain } from './audioConfig';
import { fallbackLevel } from './legacy';
import type { AudioLoader } from './loader';
import type { Manifest, SoundEntry } from './manifest';
import { NodePool, Spatializer, copyListener, defaultVoiceCap, type ListenerState, type SpatialChain } from './spatial';
import { VoicePool, type PooledVoice } from './voices';
import type {
  AudioEngine, BusControl, BusId, DuckSpec, MusicMeta, PlayOpts, ScopeId, SoundId, SpatialPreset, TrackHandle, TrackOpts,
  UserVolumeBus, Vec3Like, VoiceGroup, VoiceHandle,
} from './types';

/** The one AudioContext of the page (§2.1). Never closed. */
let sharedCtx: AudioContext | null = null;

/** The page's AudioContext, or null before the first gesture. */
export const audioContext = (): AudioContext | null => sharedCtx;

/** Tests only: forget the shared context. */
export function resetSharedAudioContext(): void {
  sharedCtx = null;
}

/** Thrown when the page has no Web Audio at all (the engine then stops trying). */
class NoWebAudio extends Error {}

function createContext(): AudioContext {
  if (sharedCtx) return sharedCtx;
  const Ctor = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (typeof Ctor !== 'function') throw new NoWebAudio('Web Audio is not available');
  sharedCtx = new Ctor({ latencyHint: 'interactive' });
  return sharedCtx;
}

/** `ctx.resume()` that never throws or rejects. */
function safeResume(ctx: AudioContext): void {
  try {
    const p = ctx.resume();
    if (p && typeof p.catch === 'function') p.catch(() => undefined);
  } catch {
    /* iOS may throw while interrupted; the next gesture or statechange retries */
  }
}

function safeSuspend(ctx: AudioContext): void {
  try {
    const p = ctx.suspend();
    if (p && typeof p.catch === 'function') p.catch(() => undefined);
  } catch {
    /* ignore */
  }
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
const USER_BUSES: readonly UserVolumeBus[] = ['master', 'music', 'sfx', 'ambience', 'ui', 'voice'];

const targetsBus = (spec: DuckSpec, id: BusId): boolean => spec.bus === id || (Array.isArray(spec.bus) && spec.bus.includes(id));
const finiteMs = (ms: number | undefined, d: number): number => (typeof ms === 'number' && ms >= 0 && Number.isFinite(ms) ? ms : d);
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
  /** Global voice cap (default 32 on desktop, `globalCapLow` on low-end devices). */
  voiceCap?: number;
  /** Error log (default `console.warn`). Rate-limited per call site. */
  log?: (msg: string) => void;
  /** Wall clock in ms for the error rate limit (default `Date.now`). */
  clock?: () => number;
}

export class WebAudioEngine implements AudioEngine {
  ctx: AudioContext | null = null;
  gameplayMuted = false;
  paused = false;
  muted = false;
  hidden = false;

  private readonly buses = new Map<BusId, BusNodes>();
  private readonly groupIn = new Map<VoiceGroup, GainNode>();
  /** Per sfx group duck (DuckSpec.groups), between the group trim and the sfx bus. */
  private readonly groupDuck = new Map<VoiceGroup, { node: GainNode; db: number }>();
  private muteGain: GainNode | null = null;
  private hiddenGain: GainNode | null = null;
  limiter: DynamicsCompressorNode | null = null;
  spatial: Spatializer | null = null;
  readonly pool: VoicePool;
  /** Live voices; each knows its index (`liveIndex`) for O(1) swap-removal. Iterated by index: no iterator per frame. */
  private readonly live: EngineVoice[] = [];
  private readonly ducks = new Map<string, ActiveDuck>();
  /** Copy-on-write: `frame` iterates the array it read, so (un)subscribing mid-frame is safe. */
  private frameFns: ((dt: number) => void)[] = [];
  /** User volumes, linear 0..1. */
  private readonly volumes: Record<UserVolumeBus, number> = { master: 1, sfx: 1, music: 1, ambience: 1, ui: 1, voice: 1 };
  private readonly listenerState: ListenerState = {
    pos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 },
  };
  private readonly controls = new Map<BusId, BusControl>();
  /** No Web Audio on this page: every call is a no-op. */
  unavailable = false;
  private listenersInstalled = false;
  private hideToken = 0;
  private readonly errorAt = new Map<string, number>();
  /** Errors caught (tests, dev log). */
  errors = 0;
  nodes: NodePool | null = null;

  constructor(
    readonly manifest: Manifest,
    readonly loader: AudioLoader,
    private readonly opts: EngineOptions = {},
  ) {
    this.pool = new VoicePool(AUDIO_CONFIG.voices, opts.rand ?? Math.random, opts.voiceCap ?? defaultVoiceCap());
  }

  // ---------------------------------------------------------------- lifecycle

  get ready(): boolean {
    return this.ctx !== null;
  }

  /**
   * Creates (once) and resumes the context, builds the graph and starts decoding. Call from a user
   * gesture. Idempotent, safe before and after creation, and never throws: without Web Audio the
   * engine stays a silent no-op.
   */
  unlock(): void {
    try {
      if (this.ctx) {
        this.tryResume();
        return;
      }
      if (this.unavailable) return;
      let ctx: AudioContext;
      try {
        ctx = (this.opts.createContext ?? createContext)();
        if (!ctx) throw new Error('no context');
      } catch (err) {
        if (err instanceof NoWebAudio) this.unavailable = true;
        this.loader.logOnce('noctx', `no AudioContext: ${String(err)}`);
        return;
      }
      try {
        this.build(ctx);
      } catch (err) {
        // A graph we cannot build is as good as no audio: stay silent rather than half-wired.
        this.ctx = null;
        this.spatial = null;
        this.nodes = null;
        this.buses.clear();
        this.groupIn.clear();
        this.groupDuck.clear();
        this.unavailable = true;
        this.fail('build', err);
        return;
      }
      this.ctx = ctx;
      try {
        this.loader.attach(ctx);
      } catch (err) {
        this.fail('attach', err);
      }
      // The iOS ringer (silent) switch is respected: no `navigator.audioSession.type` override (AUDIO_SPEC §9).
      this.installListeners(ctx);
      if (this.hidden) this.applyHidden();
      else safeResume(ctx);
    } catch (err) {
      this.fail('unlock', err);
    }
  }

  /** Gesture, visibility and `statechange` hooks (once per engine). */
  private installListeners(ctx: AudioContext): void {
    if (this.listenersInstalled) return;
    this.listenersInstalled = true;
    const onState = () => this.onStateChange();
    const target = ctx as unknown as { addEventListener?: (t: string, fn: () => void) => void; onstatechange: unknown };
    try {
      if (typeof target.addEventListener === 'function') target.addEventListener('statechange', onState);
      else if (!target.onstatechange) target.onstatechange = onState;
    } catch {
      /* no statechange: gestures and visibility still resume */
    }
    const g = this.opts.gestures === undefined ? (typeof window !== 'undefined' ? window : null) : this.opts.gestures;
    if (g) {
      const kick = () => this.tryResume();
      // Never removed: iOS can interrupt the context at any time, and the next gesture resumes it.
      for (const t of ['pointerdown', 'keydown', 'touchend', 'click']) {
        try {
          g.addEventListener(t, kick, { passive: true });
        } catch {
          /* ignore */
        }
      }
    }
    const doc = this.opts.doc === undefined ? (typeof document !== 'undefined' ? document : null) : this.opts.doc;
    if (doc) {
      try {
        doc.addEventListener('visibilitychange', () => this.setHidden(!!doc.hidden));
        if (doc.hidden) this.hidden = true;
      } catch {
        /* ignore */
      }
    }
  }

  /** Resumes the context whenever `state !== 'running'` (covers iOS 'interrupted') while the tab is visible. Never throws. */
  private tryResume(): void {
    const ctx = this.ctx;
    if (!ctx || this.hidden) return;
    const st = ctx.state as string;
    if (st === 'running' || st === 'closed') return;
    safeResume(ctx);
  }

  /** `statechange`: iOS interrupts (calls, Siri, other apps) and may suspend on its own. */
  private onStateChange(): void {
    try {
      const ctx = this.ctx;
      if (!ctx) return;
      const st = ctx.state as string;
      if (st === 'running') {
        // Make sure the hidden fade is where visibility says, whatever happened while stopped.
        if (!this.hidden && this.hiddenGain) setGain(this.hiddenGain.gain, 1, ctx.currentTime, AUDIO_CONFIG.visibleFadeInMs / 3000);
      } else if (st === 'suspended' || st === 'interrupted') this.tryResume();
    } catch (err) {
      this.fail('statechange', err);
    }
  }

  /** Logs `err` for `where`, at most once per `errorLogIntervalMs`. */
  fail(where: string, err: unknown): void {
    this.errors++;
    try {
      const now = (this.opts.clock ?? Date.now)();
      const last = this.errorAt.get(where);
      if (last !== undefined && now - last < AUDIO_CONFIG.errorLogIntervalMs) return;
      this.errorAt.set(where, now);
      const msg = `${where} failed: ${err instanceof Error ? err.message : String(err)}`;
      if (this.opts.log) this.opts.log(msg);
      else console.warn(`[audio] ${msg}`);
    } catch {
      /* logging must not throw either */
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
    this.hiddenGain.gain.setValueAtTime(this.hidden ? 0 : 1, now);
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
      const d = ctx.createGain();
      n.connect(d);
      d.connect(g === 'focus' ? sfx.focusIn! : sfx.in);
      this.groupIn.set(g, n);
      this.groupDuck.set(g, { node: d, db: 0 });
    }
    this.ctx = ctx;
    this.applySliders(true);
    this.nodes = new NodePool(ctx);
    this.spatial = new Spatializer(ctx, this.opts.hrtfBudget, this.nodes);
    this.spatial.setListener(this.listenerState, true);
    // Ducks (e.g. pause) set before the context existed.
    for (const b of this.buses.values()) {
      b.duckDb = 0;
      b.duckHz = null;
    }
    for (const gd of this.groupDuck.values()) gd.db = 0;
    this.applyDucks(0, 0);
  }

  /** Bus nodes (tests and the dev log). */
  busNodes(id: BusId): BusNodes | undefined {
    return this.buses.get(id);
  }

  // ---------------------------------------------------------------- mix

  /** The three Settings sliders, linear 0..1 (non-finite values count as 1). */
  setVolumes(master: number, sfx: number, music: number): void {
    try {
      this.volumes.master = clamp01(master);
      this.volumes.sfx = clamp01(sfx);
      this.volumes.music = clamp01(music);
      this.applySliders(false);
    } catch (err) {
      this.fail('setVolumes', err);
    }
  }

  /**
   * One user volume, linear 0..1. `ambience` and `ui` multiply on top of the sfx (Effects) volume,
   * so a future Ambience or UI slider needs no other change; `voice` follows only master.
   */
  setBusVolume(bus: UserVolumeBus, linear: number): void {
    try {
      if (!USER_BUSES.includes(bus)) return;
      this.volumes[bus] = clamp01(linear);
      this.applySliders(false);
    } catch (err) {
      this.fail('setBusVolume', err);
    }
  }

  /** Current user volumes (tests, settings UI). */
  userVolumes(): Readonly<Record<UserVolumeBus, number>> {
    return this.volumes;
  }

  private applySliders(immediate: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const t = AUDIO_CONFIG.buses;
    const s = this.volumes;
    for (const [id, b] of this.buses) {
      let level: number;
      switch (id) {
        case 'master': level = dbToGain(t.master) * s.master; break;
        case 'music': level = dbToGain(t.music) * s.music; break;
        case 'sfx': level = dbToGain(t.sfx) * s.sfx; break;
        case 'ambience': level = dbToGain(t.ambience) * s.sfx * s.ambience; break;
        case 'ui': level = dbToGain(t.ui) * s.sfx * s.ui; break;
        case 'voice': level = dbToGain(t.voice) * s.voice; break;
        default: level = dbToGain(t[id]);
      }
      setGain(b.out.gain, level, now, immediate ? 0 : 0.02);
    }
  }

  setMuted(m: boolean): void {
    try {
      this.muted = !!m;
      if (this.muteGain && this.ctx) setGain(this.muteGain.gain, this.muted ? 0 : 1, this.ctx.currentTime, AUDIO_CONFIG.muteRampMs / 3000);
    } catch (err) {
      this.fail('setMuted', err);
    }
  }

  /** Tab hidden: fade out, then suspend; visible: resume and fade in (§3). Voices and ducks survive. */
  setHidden(hidden: boolean): void {
    try {
      hidden = !!hidden;
      if (hidden === this.hidden) return;
      this.hidden = hidden;
      this.applyHidden();
    } catch (err) {
      this.fail('setHidden', err);
    }
  }

  private applyHidden(): void {
    const ctx = this.ctx;
    if (!ctx || !this.hiddenGain) return;
    const g = this.hiddenGain.gain;
    const token = ++this.hideToken;
    if (this.hidden) {
      setGain(g, 0, ctx.currentTime, AUDIO_CONFIG.hiddenFadeOutMs / 3000);
      const suspend = () => {
        if (this.hidden && token === this.hideToken) safeSuspend(ctx);
      };
      if (typeof setTimeout === 'function') setTimeout(suspend, AUDIO_CONFIG.hiddenFadeOutMs + 10);
      else suspend();
    } else {
      // Fade in from wherever the fade-out got to. While the context is still suspended its clock
      // is frozen, so the glide starts when it runs again. Scheduled even if resume() fails (iOS),
      // so the next successful resume (gesture, statechange) is never left at silence.
      setGain(g, 1, ctx.currentTime, AUDIO_CONFIG.visibleFadeInMs / 3000);
      this.tryResume();
    }
  }

  /**
   * Pause (§3): the sfx bus fades to silence and every one-shot sfx voice stops (80 ms); loops keep
   * running silently; music is ducked −8 dB with a 900 Hz lowpass; ambience −10 dB. UI is untouched.
   * `onFrame` callbacks are skipped while paused. Resume fades back in over 120 ms. Tracks are never
   * stopped, and the pause ducks are keyed, so resume always clears them.
   */
  setPaused(p: boolean): void {
    try {
      p = !!p;
      if (p === this.paused) return;
      this.paused = p;
      const D = AUDIO_CONFIG.ducks;
      if (p) {
        this.duck('pause:track', D.pauseTrack);
        this.duck('pause:sfx', D.pauseSfx);
        this.duck('pause:amb', D.pauseAmb);
        for (const v of this.live.slice()) if (v.bus === 'sfx' && !v.loop) v.stop(D.pauseSfx.attackMs);
      } else {
        this.unduck('pause:track', D.pauseTrack.releaseMs);
        this.unduck('pause:sfx', D.pauseSfx.releaseMs);
        this.unduck('pause:amb', D.pauseAmb.releaseMs);
      }
    } catch (err) {
      this.fail('setPaused', err);
    }
  }

  bus(id: BusId): BusControl {
    let c = this.controls.get(id);
    if (!c) {
      const node = () => this.buses.get(id);
      const at = (t?: number) => Math.max(t ?? 0, this.now());
      c = {
        setGainDb: (db, rampMs = 0, t) => {
          try {
            const b = node();
            if (b && this.ctx) setGain(b.in.gain, dbToGain(db), at(t), finiteMs(rampMs, 0) / 3000);
          } catch (err) {
            this.fail(`bus.${id}.setGainDb`, err);
          }
        },
        setLowpass: (hz, rampMs = 0, t) => {
          try {
            const b = node();
            if (b?.lpf && this.ctx) setGain(b.lpf.frequency, hz ?? OPEN_HZ, at(t), finiteMs(rampMs, 0) / 3000);
          } catch (err) {
            this.fail(`bus.${id}.setLowpass`, err);
          }
        },
        setHighShelf: (db, rampMs = 0, t) => {
          try {
            const b = node();
            if (b?.shelf && this.ctx) setGain(b.shelf.gain, db, at(t), finiteMs(rampMs, 0) / 3000);
          } catch (err) {
            this.fail(`bus.${id}.setHighShelf`, err);
          }
        },
      };
      this.controls.set(id, c);
    }
    return c;
  }

  /**
   * Keyed ducks (§3): per bus the deepest active duck wins (they do not add up); re-triggering a key
   * extends its hold. `holdMs: Infinity` holds until `unduck`. A bus moving deeper glides with the
   * attack of the duck that now wins; a bus coming back up glides with the release of the duck that
   * left. Every move is a `setTargetAtTime` glide from the value reached (cancelAndHoldAtTime, with
   * a fallback), so overlapping ducks never click or zipper.
   */
  duck(key: string, spec: DuckSpec): void {
    try {
      if (!spec || !Number.isFinite(spec.db) && spec.db !== -Infinity) return;
      const now = this.now();
      const attack = finiteMs(spec.attackMs, 0);
      const hold = spec.holdMs === Infinity ? Infinity : finiteMs(spec.holdMs, 0);
      const until = hold === Infinity ? Infinity : now + (attack + hold) / 1000;
      const prev = this.ducks.get(key);
      this.ducks.set(key, { spec, until: prev ? Math.max(prev.until, until) : until });
      this.applyDucks(attack, finiteMs(spec.releaseMs, 0));
    } catch (err) {
      this.fail('duck', err);
    }
  }

  unduck(key: string, releaseMs?: number): void {
    try {
      const d = this.ducks.get(key);
      if (!d) return;
      this.ducks.delete(key);
      this.applyDucks(finiteMs(d.spec.attackMs, 0), finiteMs(releaseMs, finiteMs(d.spec.releaseMs, 0)));
    } catch (err) {
      this.fail('unduck', err);
    }
  }

  /** Active duck keys (tests, dev log). */
  duckKeys(): string[] {
    return [...this.ducks.keys()];
  }

  /** Current duck depth (dB) of a bus (tests, dev log). */
  duckDepth(id: BusId): number {
    return this.buses.get(id)?.duckDb ?? 0;
  }

  /** Current duck depth (dB) of one sfx group (tests, dev log). */
  groupDuckDepth(g: VoiceGroup): number {
    return this.groupDuck.get(g)?.db ?? 0;
  }

  /** The duck gain node of an sfx group (tests). */
  groupDuckNode(g: VoiceGroup): GainNode | undefined {
    return this.groupDuck.get(g)?.node;
  }

  private expireDucks(): void {
    if (this.ducks.size === 0) return;
    this.expireAt = this.now();
    this.ducks.forEach(this.expireOne);
  }

  private expireAt = 0;
  /** Bound once: `forEach` with it allocates nothing per frame. Deleting during forEach is safe. */
  private readonly expireOne = (d: ActiveDuck, k: string): void => {
    if (d.until <= this.expireAt) this.unduck(k, d.spec.releaseMs);
  };

  /** Retargets every duckable bus: deeper → `attackMs` of the winning duck, shallower → `releaseMs`. */
  private applyDucks(attackMs: number, releaseMs: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const minMs = AUDIO_CONFIG.minDuckRampMs;
    for (const id of DUCKABLE) {
      const b = this.buses.get(id);
      if (!b) continue;
      let db = 0;
      let hz: number | null = null;
      let winAttack = attackMs;
      for (const { spec } of this.ducks.values()) {
        if (!targetsBus(spec, id) || (id === 'sfx' && spec.groups)) continue;
        if (spec.db < db) {
          db = spec.db;
          winAttack = finiteMs(spec.attackMs, attackMs);
        }
        if (spec.lowpassHz && spec.lowpassHz > 0) hz = hz === null ? spec.lowpassHz : Math.min(hz, spec.lowpassHz);
      }
      if (db !== b.duckDb) {
        const ms = Math.max(minMs, db < b.duckDb ? winAttack : releaseMs);
        b.duckDb = db;
        setGain(b.duck.gain, dbToGain(db), now, ms / 3000);
      }
      if (b.duckLpf && hz !== b.duckHz) {
        const closing = hz !== null && (b.duckHz === null || hz < b.duckHz);
        const ms = Math.max(minMs, closing ? winAttack : releaseMs);
        b.duckHz = hz;
        setGain(b.duckLpf.frequency, hz ?? OPEN_HZ, now, ms / 3000);
      }
    }
    // sfx ducks limited to some groups (e.g. final blow: every group but the local player's).
    for (const [g, gd] of this.groupDuck) {
      let db = 0;
      let winAttack = attackMs;
      for (const { spec } of this.ducks.values()) {
        if (!spec.groups || !targetsBus(spec, 'sfx') || !spec.groups.includes(g)) continue;
        if (spec.db < db) {
          db = spec.db;
          winAttack = finiteMs(spec.attackMs, attackMs);
        }
      }
      if (db !== gd.db) {
        const ms = Math.max(minMs, db < gd.db ? winAttack : releaseMs);
        gd.db = db;
        setGain(gd.node.gain, dbToGain(db), now, ms / 3000);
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

  /** Per frame. Copies into the engine's own listener state: no allocation. */
  setListener(l: ListenerState): void {
    try {
      copyListener(this.listenerState, l);
      this.spatial?.setListener(this.listenerState);
    } catch (err) {
      this.fail('setListener', err);
    }
  }

  /** Live voices (tests, dev log). */
  voices(): readonly EngineVoice[] {
    return this.live.slice();
  }

  loadScope(scope: ScopeId, ids: readonly SoundId[]): Promise<void> {
    try {
      return this.loader.loadScope(scope, ids).catch((err: unknown) => this.fail(`loadScope ${scope}`, err));
    } catch (err) {
      this.fail(`loadScope ${scope}`, err);
      return Promise.resolve();
    }
  }

  unloadScope(scope: ScopeId): void {
    try {
      this.loader.unloadScope(scope);
    } catch (err) {
      this.fail(`unloadScope ${scope}`, err);
    }
  }

  onFrame(fn: (dt: number) => void): () => void {
    this.frameFns = [...this.frameFns, fn];
    return () => {
      this.frameFns = this.frameFns.filter((f) => f !== fn);
    };
  }

  /**
   * Per frame, after the listener update: duck expiry, moving voices, then `onFrame` (not while
   * paused). Allocation-free. A throwing voice or listener is logged (rate-limited) and skipped;
   * the rest still run.
   */
  frame(dt: number): void {
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    if (this.ctx) {
      try {
        this.expireDucks();
      } catch (err) {
        this.fail('frame.ducks', err);
      }
      // Backwards: a voice that ends mid-loop is swap-removed with one already visited.
      for (let i = this.live.length - 1; i >= 0; i--) {
        const v = this.live[i];
        if (!v) continue;
        try {
          v.frame(dt);
        } catch (err) {
          this.fail(`voice ${v.id}`, err);
        }
      }
    }
    if (this.paused) return;
    const fns = this.frameFns;
    for (let i = 0; i < fns.length; i++) {
      try {
        fns[i](dt);
      } catch (err) {
        this.fail(`onFrame #${i}`, err);
      }
    }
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
    try {
      return this.playInner(id, opts ?? {});
    } catch (err) {
      this.fail(`play ${id}`, err);
      return null;
    }
  }

  private playInner(id: SoundId, opts: PlayOpts): VoiceHandle | null {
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
    // Victims are stopped only once the new voice exists (AUDIO_SPEC §9).
    const victims = adm.victims;

    const vi = opts.variant !== undefined
      ? Math.max(0, Math.min(loaded.buffers.length - 1, opts.variant))
      : this.pool.pickVariant(id, loaded.buffers.length);
    const buffer = loaded.buffers[vi];
    const fb = loaded.fallback ? fallbackLevel(id, loaded.fallback) : null;
    // Jitter (AUDIO_SPEC §4): pitch ± manifest `pitchJitter`, gain ± gainJitterDb. `exactPitch` and
    // `noGainJitter` turn them off; ids with pitchJitter 0 are exact and get no gain jitter either.
    const jitterDb = opts.noGainJitter || e.pitchJitter <= 0 ? 0 : this.pool.gainJitter();
    const jitterRate = opts.exactPitch ? 1 : this.pool.pitchJitter(e.pitchJitter);
    const baseDb = (fb ? fb.gainDb : e.gainDb) + finiteOr(opts.gainDb, 0) + jitterDb;
    const baseRate = (fb ? fb.rate : 1) * jitterRate * positiveOr(opts.rate, 1);
    const when = Math.max(finiteOr(opts.when, ctx.currentTime), ctx.currentTime);
    const chain = this.spatial.create(preset, pos, opts.hrtf ?? false);
    const dest = this.destination(bus, group);
    let v: EngineVoice;
    try {
      v = new EngineVoice(this, ctx, {
        id, group, bus, priority: opts.priority ?? e.priority, loop, buffer, gain: dbToGain(baseDb), rate: baseRate, when,
        offset: Math.max(0, finiteOr(opts.offset, 0)), fadeInMs: finiteMs(opts.fadeInMs, 0), chain, dest, follow: opts.follow ?? null,
        pos, meta: null,
      });
    } catch (err) {
      chain?.release();   // give back the HRTF slot and nodes; the victims keep playing
      throw err;
    }
    v.distance = dist;
    this.pool.evict(victims);
    this.addLive(v);
    this.pool.add(v);
    if (opts.duck === 'impact') this.duck('impact', AUDIO_CONFIG.ducks.impact);
    if (bus === 'musicSting') {
      const s = AUDIO_CONFIG.ducks.sting;
      // Held for the stinger (AUDIO_SPEC §9): the hold counts from the start of the attack, which
      // lands on the stinger's own start time (`when`), not on this call.
      const spec = { ...s, holdMs: Math.max(0, (buffer.duration / baseRate) * 1000 - s.attackMs) };
      const lead = (when - ctx.currentTime) * 1000 - s.attackMs;
      if (lead > 20) {
        setTimeout(() => {
          if (v.alive) this.duck('sting', spec);
        }, lead);
      } else this.duck('sting', spec);
    } else if (bus === 'voice') {
      const s = AUDIO_CONFIG.ducks.voice;
      this.duck('voice', { ...s, holdMs: Math.max(0, (buffer.duration / baseRate) * 1000) });
    }
    return v;
  }

  playTrack(id: SoundId, opts: TrackOpts = {}): TrackHandle | null {
    try {
      return this.playTrackInner(id, opts ?? {});
    } catch (err) {
      this.fail(`playTrack ${id}`, err);
      return null;
    }
  }

  private playTrackInner(id: SoundId, opts: TrackOpts): TrackHandle | null {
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
    const meta = loaded.fallback ? null : decodedMeta(e.music, buffer.duration);
    const when = Math.max(finiteOr(opts.when, ctx.currentTime), ctx.currentTime);
    const v = new EngineVoice(this, ctx, {
      equalPower: true,
      id, group: 'sting', bus: 'musicTrack', priority: 100, loop: true, buffer,
      gain: dbToGain((fb ? fb.gainDb : e.gainDb) + finiteOr(opts.gainDb, 0)), rate: fb ? fb.rate : 1, when,
      offset: Math.max(0, finiteOr(opts.offset, 0)), fadeInMs: finiteMs(opts.fadeInMs, 0), chain: null, dest: this.destination('musicTrack', 'sting'), follow: null, pos: null, meta,
    });
    this.addLive(v);
    return v;
  }

  private destination(bus: BusId, group: VoiceGroup): AudioNode {
    if (bus === 'sfx') {
      const g = this.groupIn.get(group);
      if (g) return g;
    }
    return this.buses.get(bus)!.in;
  }

  private addLive(v: EngineVoice): void {
    v.liveIndex = this.live.length;
    this.live.push(v);
  }

  /** Called by a voice when it ends. */
  released(v: EngineVoice): void {
    const i = v.liveIndex;
    if (i >= 0 && this.live[i] === v) {
      const last = this.live.pop()!;
      if (last !== v) {
        this.live[i] = last;
        last.liveIndex = i;
      }
      v.liveIndex = -1;
    }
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
      voices: this.live.length,
      byBus: countBy(this.live, (v) => v.bus),
      ducks: this.duckKeys(),
      hrtf: this.spatial ? this.spatial.hrtfUsed + this.spatial.hrtfBossUsed : 0,
      nodes: this.nodes ? { created: this.nodes.created, reused: this.nodes.reused, free: this.nodes.free } : null,
      dropped: { ...this.pool.dropped },
      errors: this.errors,
      volumes: { ...this.volumes },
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
  /** Equal-power fade in and out (music tracks, AUDIO_SPEC §9); linear otherwise. */
  equalPower?: boolean;
}

/**
 * The tempo grid a track really plays on (AUDIO_SPEC §9: the decoded length is the source of truth).
 * When the decoded buffer is within 1.5 % of bpm × bars, the loop is the whole buffer and the beat
 * is stretched to fit, so the grid never drifts across wraps; a longer buffer (a tail past the last
 * bar) keeps the nominal grid and loops at the last bar line.
 */
export function decodedMeta(meta: MusicMeta | null, duration: number): MusicMeta | null {
  if (!meta || !(meta.loopSeconds > 0) || !(duration > 0)) return meta;
  if (Math.abs(duration - meta.loopSeconds) / meta.loopSeconds > 0.015) return meta;
  const beats = meta.loopBars * meta.beatsPerBar;
  return { ...meta, bpm: (beats * 60) / duration, loopSeconds: duration };
}

/** An equal-power curve from `from` to `to` (sin/cos law), for setValueCurveAtTime. */
export function equalPowerCurve(from: number, to: number, n = 33): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    out[i] = from * Math.cos((x * Math.PI) / 2) + to * Math.sin((x * Math.PI) / 2);
  }
  return out;
}

/** Ramps `param` to `to` over `dur` from `t` on an equal-power curve; falls back to setGain. */
function equalPowerRamp(param: AudioParam, from: number, to: number, t: number, dur: number): void {
  try {
    param.cancelScheduledValues(t);
    param.setValueCurveAtTime(equalPowerCurve(from, to), t, dur);
  } catch {
    setGain(param, to, t, dur / 3);
  }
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
  /** Slot in the engine's live list (-1 once released). */
  liveIndex = -1;
  private ended = false;
  private equalPower = false;
  private readonly baseGain: number;
  private readonly baseRate: number;
  private rateMul = 1;
  private readonly follow: (() => Vec3Like | null) | null;
  /** Own copy of the position (setPosition writes into it: no per-frame allocation). */
  private readonly pos: { x: number; y: number; z: number } | null;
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
    this.pos = o.pos ? { x: o.pos.x, y: o.pos.y, z: o.pos.z } : o.follow ? { x: 0, y: 0, z: 0 } : null;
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
    const g = engine.nodes ? engine.nodes.gain() : ctx.createGain();
    this.equalPower = o.equalPower === true;
    if (o.fadeInMs > 0) {
      if (this.equalPower) equalPowerRamp(g.gain, 0, o.gain, o.when, o.fadeInMs / 1000);
      else {
        g.gain.setValueAtTime(0, o.when);
        g.gain.linearRampToValueAtTime(o.gain, o.when + o.fadeInMs / 1000);
      }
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
    try {
      if (this.ended) return;
      const now = this.ctx.currentTime;
      const t = Math.max(finiteOr(at, now), now);
      const fade = finiteMs(fadeMs, 0);
      const end = t + fade / 1000;
      if (end >= this.endTime) return;
      if (fade > 0) {
        if (this.equalPower) equalPowerRamp(this.gainNode.gain, this.gainNode.gain.value, 0, t, fade / 1000);
        else setGain(this.gainNode.gain, 0, t, fade / 3000);
      }
      try {
        this.source.stop(end + (fade > 0 ? 0.01 : 0));
      } catch {
        /* not started */
      }
      this.endTime = end;
      this.engine.pool.remove(this);
    } catch (err) {
      this.engine.fail(`stop ${this.id}`, err);
    }
  }

  steal(fadeMs: number): void {
    this.stop(fadeMs);
  }

  /** Gain relative to the voice's start level (0 dB = as started). */
  setGainDb(db: number, rampMs = 0, at?: number): void {
    try {
      if (this.ended) return;
      const t = Math.max(finiteOr(at, 0), this.ctx.currentTime);
      setGain(this.gainNode.gain, this.baseGain * dbToGain(db), t, finiteMs(rampMs, 0) / 3000);
    } catch (err) {
      this.engine.fail(`setGainDb ${this.id}`, err);
    }
  }

  /** Playback rate relative to the start rate (1 = as started), ramped linearly over `rampMs`. */
  setRate(rate: number, rampMs = 0, at?: number): void {
    try {
      if (this.ended || !(rate > 0) || !Number.isFinite(rate)) return;
      this.rateMul = rate;
      const t = Math.max(finiteOr(at, 0), this.ctx.currentTime);
      const p = this.source.playbackRate;
      const target = this.baseRate * rate * this.appliedDoppler;
      const ms = finiteMs(rampMs, 0);
      if (ms > 0) {
        p.setValueAtTime(p.value, t);
        p.linearRampToValueAtTime(target, t + ms / 1000);
      } else p.setValueAtTime(target, t);
    } catch (err) {
      this.engine.fail(`setRate ${this.id}`, err);
    }
  }

  setPosition(p: Vec3Like): void {
    try {
      if (this.ended || !p || !this.pos) return;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return;
      this.pos.x = p.x;
      this.pos.y = p.y;
      this.pos.z = p.z;
      this.chain?.place(this.pos, 0);
    } catch (err) {
      this.engine.fail(`setPosition ${this.id}`, err);
    }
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
    if (!this.pos) return;
    if (this.follow) {
      const p = this.follow();
      if (!p) {
        this.stop(AUDIO_CONFIG.followEndFadeMs);
        return;
      }
      if (Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)) {
        this.pos.x = p.x;
        this.pos.y = p.y;
        this.pos.z = p.z;
      }
    }
    this.chain.place(this.pos, dt > 0 ? dt : 1 / 60);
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
      this.source.onended = null;
      this.source.disconnect();
    } catch {
      /* already */
    }
    // The source is single-use; the gain and spatial nodes go back to the pool.
    if (this.engine.nodes) this.engine.nodes.putGain(this.gainNode);
    else {
      try {
        this.gainNode.disconnect();
      } catch {
        /* already */
      }
    }
    this.chain?.release();
    this.engine.released(this);
  }
}

/**
 * Glides `param` to `v` from time `t` with time constant `tau` (s), or steps it when `tau` is 0.
 * Holds the value reached at `t` first, so a new target never jumps back to an old ramp's start:
 * `cancelAndHoldAtTime` where available, else (Firefox) cancel and re-pin the current value.
 * Non-finite values or times are ignored (AudioParam methods would throw).
 */
export function setGain(param: AudioParam, v: number, t: number, tau: number): void {
  if (!Number.isFinite(v) || !Number.isFinite(t)) return;
  if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(t);
  else {
    const held = param.value;
    param.cancelScheduledValues(t);
    if (Number.isFinite(held)) param.setValueAtTime(held, t);
  }
  if (tau > 0 && Number.isFinite(tau)) param.setTargetAtTime(v, t, tau);
  else param.setValueAtTime(v, t);
}

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 1);
const finiteOr = (x: number | undefined, d: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const positiveOr = (x: number | undefined, d: number): number => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : d);

function countBy<T>(xs: readonly T[], key: (x: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of xs) out[key(x)] = (out[key(x)] ?? 0) + 1;
  return out;
}

/** Debug logging on? (Re-exported for the facade.) */
export { audioDebug };
