/**
 * A recording `AudioEngine` with a controllable clock, for WP2–4 binding and director tests
 * (WP1, phase 0; SOUND_ARCHITECTURE.md §10). No WebAudio is touched.
 *
 * - `engine.time` is the ctx clock; `advance(dt)` moves it, ends voices whose `endTime` passed and
 *   runs `onFrame` callbacks (skipped while `paused`, like the real engine).
 * - Every call is in `calls`; every `play`/`playTrack` is also in `plays` with its handle, and
 *   handles record their own operations in `ops`.
 * - `has` is true for every id unless `ids` is given; durations and music meta are configurable.
 */
import type { GameEvents, Emitter } from '../../core/events';
import type {
  AudioEngine, BusControl, BusId, BusOn, DuckSpec, MusicMeta, PlayOpts, ScopeId, SfxPort, SoundId, TrackHandle,
  TrackOpts, UserVolumeBus, Vec3Like, VoiceHandle,
} from '../types';

export interface EngineCall {
  method: string;
  args: readonly unknown[];
  /** Engine clock when the call was made. */
  t: number;
}

export interface HandleOp {
  method: 'stop' | 'setGainDb' | 'setRate' | 'setPosition';
  args: readonly unknown[];
  t: number;
}

export class FakeVoice implements VoiceHandle {
  readonly ops: HandleOp[] = [];
  /** ctx time the voice was asked to start. */
  readonly startTime: number;
  stoppedAt: number | null = null;
  endTime: number;

  constructor(protected readonly engine: FakeEngine, readonly id: SoundId, readonly opts: PlayOpts, length: number | null) {
    this.startTime = opts.when ?? engine.time;
    const offset = opts.offset ?? 0;
    this.endTime = opts.loop || length === null ? Infinity : this.startTime + Math.max(0, length - offset);
  }

  get alive(): boolean {
    return this.stoppedAt === null && this.engine.time < this.endTime;
  }

  stop(fadeMs = 0, at?: number): void {
    this.ops.push({ method: 'stop', args: [fadeMs, at], t: this.engine.time });
    if (this.stoppedAt !== null) return;
    const when = Math.max(at ?? this.engine.time, this.engine.time) + fadeMs / 1000;
    this.endTime = Math.min(this.endTime, when);
    if (when <= this.engine.time) this.stoppedAt = this.engine.time;
  }

  setGainDb(db: number, rampMs?: number, at?: number): void {
    this.ops.push({ method: 'setGainDb', args: [db, rampMs, at], t: this.engine.time });
  }

  setRate(rate: number, rampMs?: number, at?: number): void {
    this.ops.push({ method: 'setRate', args: [rate, rampMs, at], t: this.engine.time });
  }

  setPosition(p: Vec3Like): void {
    this.ops.push({ method: 'setPosition', args: [{ x: p.x, y: p.y, z: p.z }], t: this.engine.time });
  }

  opsOf(method: HandleOp['method']): HandleOp[] {
    return this.ops.filter((o) => o.method === method);
  }

  /** Called by `FakeEngine.advance` when the clock passes `endTime`. */
  settle(): void {
    if (this.stoppedAt === null && this.engine.time >= this.endTime) this.stoppedAt = this.endTime;
  }
}

export class FakeTrack extends FakeVoice implements TrackHandle {
  readonly meta: MusicMeta | null;
  readonly t0: number;

  constructor(engine: FakeEngine, id: SoundId, readonly trackOpts: TrackOpts, meta: MusicMeta | null, length: number | null) {
    // Music tracks loop until stopped.
    super(engine, id, { when: trackOpts.when, offset: trackOpts.offset, gainDb: trackOpts.gainDb, fadeInMs: trackOpts.fadeInMs, loop: true }, length);
    this.meta = meta;
    this.t0 = this.startTime - (trackOpts.offset ?? 0);
  }

  /**
   * §7.1: `t0 + ceil((after + 0.05 − t0) / unit) · unit`, unit a bar or a beat; a bar longer than
   * 2.5 s falls back to the beat. No meta: `after` itself (no grid).
   */
  nextBoundary(grid: 'bar' | 'beat', after: number = this.engine.time): number {
    if (!this.meta) return after;
    const beat = 60 / this.meta.bpm;
    const bar = beat * this.meta.beatsPerBar;
    const unit = grid === 'bar' && bar <= 2.5 ? bar : beat;
    return this.t0 + Math.ceil((after + 0.05 - this.t0) / unit) * unit;
  }
}

export interface FakeBus extends BusControl {
  readonly id: BusId;
  readonly calls: EngineCall[];
}

export interface FakeEngineOptions {
  /** Ids `has()` knows. Default: every id. */
  ids?: Iterable<SoundId>;
  /** Buffer lengths in seconds. Ids not listed: `defaultDuration`. */
  durations?: Record<SoundId, number>;
  /** Length of ids not in `durations` (default 1 s); null means unknown (voices never end on their own). */
  defaultDuration?: number | null;
  /** Music metadata by id. */
  meta?: Record<SoundId, MusicMeta>;
  /** Start time of the clock (default 0). */
  time?: number;
  /** Every known id counts as loaded (default true); otherwise only ids of loaded scopes. */
  allLoaded?: boolean;
}

export class FakeEngine implements AudioEngine {
  time: number;
  ready = true;
  gameplayMuted = false;
  paused = false;

  readonly calls: EngineCall[] = [];
  readonly plays: { id: SoundId; opts: PlayOpts; t: number; handle: FakeVoice | null }[] = [];
  readonly tracks: FakeTrack[] = [];
  readonly ducks = new Map<string, DuckSpec>();
  readonly scopes = new Map<ScopeId, readonly SoundId[]>();
  readonly buses = new Map<BusId, FakeBus>();
  listenerState = {
    pos: { x: 0, y: 0, z: 0 } as Vec3Like,
    forward: { x: 0, y: 0, z: -1 } as Vec3Like,
    up: { x: 0, y: 1, z: 0 } as Vec3Like,
  };
  /** When set, `play` returns null for these ids (as if culled, rate-limited or stolen). */
  readonly refuse = new Set<SoundId>();

  private readonly known: Set<SoundId> | null;
  private readonly durations: Record<SoundId, number>;
  private readonly defaultDuration: number | null;
  private readonly metas: Record<SoundId, MusicMeta>;
  private readonly allLoaded: boolean;
  private readonly voices: FakeVoice[] = [];
  private frameFns: ((dt: number) => void)[] = [];

  constructor(opts: FakeEngineOptions = {}) {
    this.time = opts.time ?? 0;
    this.known = opts.ids ? new Set(opts.ids) : null;
    this.durations = { ...opts.durations };
    this.defaultDuration = opts.defaultDuration === undefined ? 1 : opts.defaultDuration;
    this.metas = { ...opts.meta };
    this.allLoaded = opts.allLoaded ?? true;
  }

  /** A late-bound `SfxPort` onto `play`, like the facade's. */
  readonly sfx: SfxPort = { play: (id, opts) => this.play(id, opts) };

  now(): number {
    return this.time;
  }

  has(id: SoundId): boolean {
    return this.known ? this.known.has(id) : true;
  }

  firstOf(...ids: SoundId[]): SoundId | null {
    for (const id of ids) if (this.has(id)) return id;
    return null;
  }

  isLoaded(id: SoundId): boolean {
    if (!this.has(id)) return false;
    if (this.allLoaded) return true;
    for (const ids of this.scopes.values()) if (ids.includes(id)) return true;
    return false;
  }

  duration(id: SoundId): number | null {
    if (!this.has(id)) return null;
    return this.durations[id] ?? this.defaultDuration;
  }

  meta(id: SoundId): MusicMeta | null {
    return this.metas[id] ?? null;
  }

  play(id: SoundId, opts: PlayOpts = {}): VoiceHandle | null {
    this.record('play', [id, opts]);
    const handle = this.has(id) && !this.refuse.has(id) ? new FakeVoice(this, id, opts, this.duration(id)) : null;
    if (handle) this.voices.push(handle);
    this.plays.push({ id, opts, t: this.time, handle });
    return handle;
  }

  playTrack(id: SoundId, opts: TrackOpts = {}): TrackHandle | null {
    this.record('playTrack', [id, opts]);
    const handle = this.has(id) && !this.refuse.has(id) ? new FakeTrack(this, id, opts, this.meta(id), this.duration(id)) : null;
    if (handle) {
      this.voices.push(handle);
      this.tracks.push(handle);
    }
    this.plays.push({ id, opts, t: this.time, handle });
    return handle;
  }

  loadScope(scope: ScopeId, ids: readonly SoundId[]): Promise<void> {
    this.record('loadScope', [scope, ids]);
    this.scopes.set(scope, [...ids]);
    return Promise.resolve();
  }

  unloadScope(scope: ScopeId): void {
    this.record('unloadScope', [scope]);
    this.scopes.delete(scope);
  }

  bus(id: BusId): FakeBus {
    let b = this.buses.get(id);
    if (!b) {
      const calls: EngineCall[] = [];
      const rec = (method: string, args: unknown[]) => {
        calls.push({ method, args, t: this.time });
        this.record(`bus.${id}.${method}`, args);
      };
      b = {
        id,
        calls,
        setGainDb: (db, rampMs, at) => rec('setGainDb', [db, rampMs, at]),
        setLowpass: (hz, rampMs, at) => rec('setLowpass', [hz, rampMs, at]),
        setHighShelf: (db, rampMs, at) => rec('setHighShelf', [db, rampMs, at]),
      };
      this.buses.set(id, b);
    }
    return b;
  }

  duck(key: string, spec: DuckSpec): void {
    this.record('duck', [key, spec]);
    this.ducks.set(key, spec);
  }

  unduck(key: string, releaseMs?: number): void {
    this.record('unduck', [key, releaseMs]);
    this.ducks.delete(key);
  }

  /** User volumes set through `setBusVolume` (linear 0..1). */
  readonly volumes: Partial<Record<UserVolumeBus, number>> = {};

  setBusVolume(bus: UserVolumeBus, linear: number): void {
    this.record('setBusVolume', [bus, linear]);
    this.volumes[bus] = linear;
  }

  listener(): { pos: Vec3Like; forward: Vec3Like; up: Vec3Like } {
    return this.listenerState;
  }

  onFrame(fn: (dt: number) => void): () => void {
    this.frameFns.push(fn);
    return () => {
      this.frameFns = this.frameFns.filter((f) => f !== fn);
    };
  }

  // ---- test controls ----

  /** Moves the clock by `dt` seconds, settles ended voices, then runs frame callbacks (not while paused). */
  advance(dt: number): void {
    this.time += dt;
    for (const v of this.voices) v.settle();
    if (this.paused) return;
    for (const fn of this.frameFns.slice()) fn(dt);
  }

  /** Advances in `step`-second frames until `seconds` have passed. */
  run(seconds: number, step = 1 / 60): void {
    let left = seconds;
    while (left > 1e-9) {
      const dt = Math.min(step, left);
      this.advance(dt);
      left -= dt;
    }
  }

  /** Ids played (play and playTrack), in order. */
  playedIds(): SoundId[] {
    return this.plays.map((p) => p.id);
  }

  /** Plays of one id. */
  playsOf(id: SoundId): { id: SoundId; opts: PlayOpts; t: number; handle: FakeVoice | null }[] {
    return this.plays.filter((p) => p.id === id);
  }

  /** Voices still alive at the current time. */
  liveVoices(): FakeVoice[] {
    return this.voices.filter((v) => v.alive);
  }

  callsOf(method: string): EngineCall[] {
    return this.calls.filter((c) => c.method === method);
  }

  /** Forgets recorded calls and plays (voices keep running). */
  clearLog(): void {
    this.calls.length = 0;
    this.plays.length = 0;
  }

  private record(method: string, args: unknown[]): void {
    this.calls.push({ method, args, t: this.time });
  }
}

/**
 * A `BusOn` over a private emitter. `muted()` true drops events, like the facade's bindings
 * filter on `gameplayMuted`; leave it out for the director's unfiltered subscription.
 */
export function busOnFrom(emitter: Emitter<GameEvents>, muted?: () => boolean): BusOn {
  return (type, fn) =>
    emitter.on(type, (e) => {
      if (!muted?.()) fn(e);
    });
}
