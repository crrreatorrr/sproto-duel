/**
 * A minimal fake WebAudio for engine unit tests (WP1, phase 0; SOUND_ARCHITECTURE.md §10).
 *
 * - `FakeAudioContext` has a manual clock: `advance(seconds)` moves `currentTime` and ends sources.
 * - Every node records its `connect`/`disconnect` targets; every `FakeAudioParam` records each
 *   automation call and can evaluate its timeline with `valueAt(t)`.
 * - `decodeAudioData` returns fake buffers whose duration comes from `fakeAudioBytes(seconds)`,
 *   `ctx.decodeDuration`, or 1 s. `fakeAudioBytes(0, { corrupt: true })` (or `ctx.failDecode`) rejects.
 * - `FakeAudioContext.created` counts constructions (the one-context test).
 * - `statechange` reaches `onstatechange` and `addEventListener('statechange')` listeners.
 *   `resumeFails` makes `resume()` reject (iOS while interrupted); `strict` makes params throw on
 *   non-finite values like real browsers.
 *
 * `installFakeAudio()` puts it on `globalThis.AudioContext` (and `webkitAudioContext`) for code
 * that does `new AudioContext()`. Only the surface the engine uses is faked; cast where a real DOM
 * type is needed.
 */

export interface ParamCall {
  method: 'value' | 'setValueAtTime' | 'linearRampToValueAtTime' | 'exponentialRampToValueAtTime' | 'setTargetAtTime'
    | 'setValueCurveAtTime' | 'cancelScheduledValues' | 'cancelAndHoldAtTime';
  args: readonly unknown[];
  /** ctx time when the call was made. */
  at: number;
}

type ParamEvent =
  | { kind: 'set'; time: number; value: number }
  | { kind: 'linear'; time: number; value: number }
  | { kind: 'exp'; time: number; value: number }
  | { kind: 'target'; time: number; value: number; tau: number }
  | { kind: 'curve'; time: number; values: readonly number[]; duration: number };

export class FakeAudioParam {
  readonly calls: ParamCall[] = [];
  readonly defaultValue: number;
  readonly minValue = -3.4028234663852886e38;
  readonly maxValue = 3.4028234663852886e38;
  private events: ParamEvent[] = [];
  private base: number;

  constructor(private readonly ctx: FakeAudioContext, defaultValue: number, readonly name = '') {
    this.defaultValue = defaultValue;
    this.base = defaultValue;
  }

  get value(): number {
    return this.valueAt(this.ctx.currentTime);
  }

  /** Like the real thing: setting `value` acts as `setValueAtTime(v, now)`. */
  set value(v: number) {
    this.calls.push({ method: 'value', args: [v], at: this.ctx.currentTime });
    if (this.events.length === 0) this.base = v;
    else this.insert({ kind: 'set', time: this.ctx.currentTime, value: v });
  }

  setValueAtTime(value: number, time: number): this {
    this.check(value, time);
    this.record('setValueAtTime', [value, time]);
    this.insert({ kind: 'set', time, value });
    return this;
  }

  linearRampToValueAtTime(value: number, time: number): this {
    this.check(value, time);
    this.record('linearRampToValueAtTime', [value, time]);
    this.insert({ kind: 'linear', time, value });
    return this;
  }

  exponentialRampToValueAtTime(value: number, time: number): this {
    this.record('exponentialRampToValueAtTime', [value, time]);
    if (value === 0) throw new RangeError('exponentialRampToValueAtTime: value must be non-zero');
    this.insert({ kind: 'exp', time, value });
    return this;
  }

  setTargetAtTime(value: number, time: number, timeConstant: number): this {
    this.check(value, time, timeConstant);
    this.record('setTargetAtTime', [value, time, timeConstant]);
    this.insert({ kind: 'target', time, value, tau: Math.max(timeConstant, 1e-6) });
    return this;
  }

  setValueCurveAtTime(values: Iterable<number>, time: number, duration: number): this {
    const arr = Array.from(values);
    this.record('setValueCurveAtTime', [arr, time, duration]);
    this.insert({ kind: 'curve', time, values: arr, duration });
    return this;
  }

  cancelScheduledValues(time: number): this {
    this.record('cancelScheduledValues', [time]);
    this.events = this.events.filter((e) => e.time < time);
    return this;
  }

  cancelAndHoldAtTime(time: number): this {
    this.record('cancelAndHoldAtTime', [time]);
    const held = this.valueAt(time);
    this.events = this.events.filter((e) => e.time < time);
    this.insert({ kind: 'set', time, value: held });
    return this;
  }

  /** Calls of one method, newest last. */
  callsOf(method: ParamCall['method']): ParamCall[] {
    return this.calls.filter((c) => c.method === method);
  }

  /** The param's value at ctx time `t`, evaluating the recorded automation timeline. */
  valueAt(t: number): number {
    let v = this.base;
    let prevTime = 0;
    for (let i = 0; i < this.events.length; i++) {
      const e = this.events[i];
      if (e.kind === 'linear' || e.kind === 'exp') {
        // A ramp runs from the previous event's end to its own time.
        if (t >= e.time) {
          v = e.value;
          prevTime = e.time;
          continue;
        }
        if (t <= prevTime) return v;
        const f = (t - prevTime) / (e.time - prevTime);
        if (e.kind === 'linear') return v + (e.value - v) * f;
        if (v === 0 || Math.sign(v) !== Math.sign(e.value)) return v;
        return v * Math.pow(e.value / v, f);
      }
      if (t < e.time) return v;
      if (e.kind === 'set') {
        v = e.value;
        prevTime = e.time;
      } else if (e.kind === 'target') {
        const next = this.events[i + 1];
        const end = next && next.kind !== 'linear' && next.kind !== 'exp' ? Math.min(t, next.time) : t;
        v = e.value + (v - e.value) * Math.exp(-(end - e.time) / e.tau);
        prevTime = end;
        if (end === t) return v;
      } else {
        const end = e.time + e.duration;
        if (t >= end) {
          v = e.values[e.values.length - 1] ?? v;
          prevTime = end;
        } else {
          const n = e.values.length;
          if (n === 0) return v;
          const pos = ((t - e.time) / e.duration) * (n - 1);
          const k = Math.floor(pos);
          const a = e.values[k];
          const b = e.values[Math.min(k + 1, n - 1)];
          return a + (b - a) * (pos - k);
        }
      }
    }
    return v;
  }

  /** With `ctx.strict`, non-finite arguments throw a TypeError, as in browsers. */
  private check(...xs: number[]): void {
    if (this.ctx.strict && xs.some((x) => !Number.isFinite(x))) throw new TypeError(`${this.name}: non-finite value`);
  }

  private record(method: ParamCall['method'], args: unknown[]): void {
    this.calls.push({ method, args, at: this.ctx.currentTime });
  }

  private insert(e: ParamEvent): void {
    // Keep time order; an event at the same time as an existing one goes after it.
    let i = this.events.length;
    while (i > 0 && this.events[i - 1].time > e.time) i--;
    this.events.splice(i, 0, e);
  }
}

type Destination = FakeAudioNode | FakeAudioParam;

export class FakeAudioNode {
  readonly connections: Destination[] = [];
  readonly calls: { method: 'connect' | 'disconnect'; target: Destination | null; at: number }[] = [];
  readonly numberOfInputs: number = 1;
  readonly numberOfOutputs: number = 1;
  channelCount = 2;

  constructor(readonly context: FakeAudioContext, readonly kind: string) {
    context.nodes.push(this);
  }

  connect<T extends Destination>(dest: T): T {
    this.connections.push(dest);
    this.calls.push({ method: 'connect', target: dest, at: this.context.currentTime });
    return dest;
  }

  disconnect(dest?: Destination): void {
    this.calls.push({ method: 'disconnect', target: dest ?? null, at: this.context.currentTime });
    if (!dest) this.connections.length = 0;
    else {
      const i = this.connections.indexOf(dest);
      if (i >= 0) this.connections.splice(i, 1);
    }
  }

  isConnectedTo(dest: Destination): boolean {
    return this.connections.includes(dest);
  }
}

export class FakeGainNode extends FakeAudioNode {
  readonly gain: FakeAudioParam;
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'gain');
    this.gain = new FakeAudioParam(ctx, 1, 'gain');
  }
}

export class FakeBiquadFilterNode extends FakeAudioNode {
  type: BiquadFilterType = 'lowpass';
  readonly frequency: FakeAudioParam;
  readonly Q: FakeAudioParam;
  readonly gain: FakeAudioParam;
  readonly detune: FakeAudioParam;
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'biquad');
    this.frequency = new FakeAudioParam(ctx, 350, 'frequency');
    this.Q = new FakeAudioParam(ctx, 1, 'Q');
    this.gain = new FakeAudioParam(ctx, 0, 'gain');
    this.detune = new FakeAudioParam(ctx, 0, 'detune');
  }
}

export class FakeStereoPannerNode extends FakeAudioNode {
  readonly pan: FakeAudioParam;
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'stereoPanner');
    this.pan = new FakeAudioParam(ctx, 0, 'pan');
  }
}

export class FakePannerNode extends FakeAudioNode {
  panningModel: PanningModelType = 'equalpower';
  distanceModel: DistanceModelType = 'inverse';
  refDistance = 1;
  maxDistance = 10000;
  rolloffFactor = 1;
  coneInnerAngle = 360;
  coneOuterAngle = 360;
  coneOuterGain = 0;
  readonly positionX: FakeAudioParam;
  readonly positionY: FakeAudioParam;
  readonly positionZ: FakeAudioParam;
  readonly orientationX: FakeAudioParam;
  readonly orientationY: FakeAudioParam;
  readonly orientationZ: FakeAudioParam;
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'panner');
    this.positionX = new FakeAudioParam(ctx, 0, 'positionX');
    this.positionY = new FakeAudioParam(ctx, 0, 'positionY');
    this.positionZ = new FakeAudioParam(ctx, 0, 'positionZ');
    this.orientationX = new FakeAudioParam(ctx, 1, 'orientationX');
    this.orientationY = new FakeAudioParam(ctx, 0, 'orientationY');
    this.orientationZ = new FakeAudioParam(ctx, 0, 'orientationZ');
  }
  /** Legacy API (Safari < 14.1 fallback). Writes the param values directly. */
  setPosition(x: number, y: number, z: number): void {
    this.positionX.value = x;
    this.positionY.value = y;
    this.positionZ.value = z;
  }
  setOrientation(x: number, y: number, z: number): void {
    this.orientationX.value = x;
    this.orientationY.value = y;
    this.orientationZ.value = z;
  }
}

export class FakeDynamicsCompressorNode extends FakeAudioNode {
  readonly threshold: FakeAudioParam;
  readonly knee: FakeAudioParam;
  readonly ratio: FakeAudioParam;
  readonly attack: FakeAudioParam;
  readonly release: FakeAudioParam;
  readonly reduction = 0;
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'compressor');
    this.threshold = new FakeAudioParam(ctx, -24, 'threshold');
    this.knee = new FakeAudioParam(ctx, 30, 'knee');
    this.ratio = new FakeAudioParam(ctx, 12, 'ratio');
    this.attack = new FakeAudioParam(ctx, 0.003, 'attack');
    this.release = new FakeAudioParam(ctx, 0.25, 'release');
  }
}

export class FakeAudioBuffer {
  readonly length: number;
  readonly duration: number;
  private channels: Float32Array[] | null = null;
  constructor(readonly numberOfChannels: number, length: number, readonly sampleRate: number) {
    this.length = length;
    this.duration = length / sampleRate;
  }
  getChannelData(ch: number): Float32Array {
    this.channels ??= Array.from({ length: this.numberOfChannels }, () => new Float32Array(this.length));
    return this.channels[ch];
  }
}

export class FakeAudioBufferSourceNode extends FakeAudioNode {
  override readonly numberOfInputs = 0;
  buffer: FakeAudioBuffer | null = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  readonly playbackRate: FakeAudioParam;
  readonly detune: FakeAudioParam;
  onended: ((ev: Event) => void) | null = null;
  /** `start(when, offset, duration)` arguments, or null before start. */
  started: { when: number; offset: number; duration: number | undefined } | null = null;
  /** `stop(when)` time, or null. */
  stopAt: number | null = null;
  ended = false;
  private listeners: (() => void)[] = [];

  constructor(ctx: FakeAudioContext) {
    super(ctx, 'bufferSource');
    this.playbackRate = new FakeAudioParam(ctx, 1, 'playbackRate');
    this.detune = new FakeAudioParam(ctx, 0, 'detune');
  }

  start(when = 0, offset = 0, duration?: number): void {
    if (this.started) throw new Error('InvalidStateError: start() called twice');
    this.started = { when, offset, duration };
    this.context.sources.push(this);
  }

  stop(when = 0): void {
    if (!this.started) throw new Error('InvalidStateError: stop() before start()');
    this.stopAt = when;
  }

  addEventListener(type: string, fn: () => void): void {
    if (type === 'ended') this.listeners.push(fn);
  }

  removeEventListener(type: string, fn: () => void): void {
    if (type === 'ended') this.listeners = this.listeners.filter((l) => l !== fn);
  }

  /** ctx time the source ends on its own (Infinity while it loops with no stop). Playback rate is taken as constant. */
  naturalEnd(): number {
    if (!this.started) return Infinity;
    const { when, offset, duration } = this.started;
    const begin = Math.max(when, 0);
    let end = Infinity;
    if (duration !== undefined) end = begin + duration;
    else if (!this.loop && this.buffer) end = begin + Math.max(0, this.buffer.duration - offset) / Math.max(this.playbackRate.value, 1e-6);
    if (this.stopAt !== null) end = Math.min(end, Math.max(this.stopAt, begin));
    return end;
  }

  /** Fired by the context clock. */
  fireEnded(): void {
    if (this.ended) return;
    this.ended = true;
    const ev = { type: 'ended', target: this } as unknown as Event;
    this.onended?.(ev);
    for (const l of this.listeners.slice()) l();
  }
}

export class FakeAudioListener {
  readonly positionX: FakeAudioParam;
  readonly positionY: FakeAudioParam;
  readonly positionZ: FakeAudioParam;
  readonly forwardX: FakeAudioParam;
  readonly forwardY: FakeAudioParam;
  readonly forwardZ: FakeAudioParam;
  readonly upX: FakeAudioParam;
  readonly upY: FakeAudioParam;
  readonly upZ: FakeAudioParam;
  constructor(ctx: FakeAudioContext) {
    this.positionX = new FakeAudioParam(ctx, 0, 'positionX');
    this.positionY = new FakeAudioParam(ctx, 0, 'positionY');
    this.positionZ = new FakeAudioParam(ctx, 0, 'positionZ');
    this.forwardX = new FakeAudioParam(ctx, 0, 'forwardX');
    this.forwardY = new FakeAudioParam(ctx, 0, 'forwardY');
    this.forwardZ = new FakeAudioParam(ctx, -1, 'forwardZ');
    this.upX = new FakeAudioParam(ctx, 0, 'upX');
    this.upY = new FakeAudioParam(ctx, 1, 'upY');
    this.upZ = new FakeAudioParam(ctx, 0, 'upZ');
  }
  setPosition(x: number, y: number, z: number): void {
    this.positionX.value = x;
    this.positionY.value = y;
    this.positionZ.value = z;
  }
  setOrientation(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void {
    this.forwardX.value = fx;
    this.forwardY.value = fy;
    this.forwardZ.value = fz;
    this.upX.value = ux;
    this.upY.value = uy;
    this.upZ.value = uz;
  }
}

const MAGIC = 0x46414b45; // 'FAKE'
const CORRUPT = 0x42414421; // 'BAD!'

/**
 * Bytes `FakeAudioContext.decodeAudioData` understands: a buffer of `seconds` (mono at the
 * context rate unless `channels` is set). `corrupt: true` makes decoding reject.
 */
export function fakeAudioBytes(seconds: number, opts: { channels?: number; corrupt?: boolean } = {}): ArrayBuffer {
  const buf = new ArrayBuffer(16);
  const v = new DataView(buf);
  v.setUint32(0, opts.corrupt ? CORRUPT : MAGIC);
  v.setUint32(4, opts.channels ?? 1);
  v.setFloat64(8, seconds);
  return buf;
}

export interface FakeAudioContextOptions {
  latencyHint?: AudioContextLatencyCategory | number;
  sampleRate?: number;
}

export class FakeAudioContext {
  /** Constructions since the last `resetFakeAudio()`. */
  static created = 0;
  static instances: FakeAudioContext[] = [];

  currentTime = 0;
  state: AudioContextState = 'suspended';
  readonly sampleRate: number;
  readonly baseLatency = 0.005;
  readonly options: FakeAudioContextOptions | undefined;
  readonly destination: FakeAudioNode;
  readonly listener: FakeAudioListener;
  onstatechange: ((ev: Event) => void) | null = null;
  /** Every node created on this context, in order. */
  readonly nodes: FakeAudioNode[] = [];
  /** Every source started on this context, in order. */
  readonly sources: FakeAudioBufferSourceNode[] = [];
  /** Duration (s) for bytes that are not `fakeAudioBytes`; return an Error to reject. */
  decodeDuration: (data: ArrayBuffer) => number | Error = () => 1;
  /** When true, every decode rejects. */
  failDecode = false;
  readonly decodeCalls: ArrayBuffer[] = [];
  readonly stateCalls: ('resume' | 'suspend' | 'close')[] = [];
  /** When true, `resume()` rejects and the state does not change (iOS while interrupted). */
  resumeFails = false;
  /** When true, AudioParam methods throw on non-finite values (like real browsers). */
  strict = false;
  private stateListeners: ((ev: Event) => void)[] = [];

  constructor(options?: FakeAudioContextOptions) {
    FakeAudioContext.created++;
    FakeAudioContext.instances.push(this);
    this.options = options;
    this.sampleRate = options?.sampleRate ?? 48000;
    this.destination = new FakeAudioNode(this, 'destination');
    this.listener = new FakeAudioListener(this);
  }

  createGain(): FakeGainNode {
    return new FakeGainNode(this);
  }
  createBiquadFilter(): FakeBiquadFilterNode {
    return new FakeBiquadFilterNode(this);
  }
  createPanner(): FakePannerNode {
    return new FakePannerNode(this);
  }
  createStereoPanner(): FakeStereoPannerNode {
    return new FakeStereoPannerNode(this);
  }
  createDynamicsCompressor(): FakeDynamicsCompressorNode {
    return new FakeDynamicsCompressorNode(this);
  }
  createBufferSource(): FakeAudioBufferSourceNode {
    return new FakeAudioBufferSourceNode(this);
  }
  createBuffer(channels: number, length: number, sampleRate: number): FakeAudioBuffer {
    return new FakeAudioBuffer(channels, length, sampleRate);
  }

  decodeAudioData(data: ArrayBuffer): Promise<FakeAudioBuffer> {
    this.decodeCalls.push(data);
    if (this.failDecode) return Promise.reject(new DOMException('fake decode failure', 'EncodingError'));
    let seconds: number | Error;
    let channels = 1;
    const head = data.byteLength === 16 ? new DataView(data).getUint32(0) : 0;
    if (head === CORRUPT) return Promise.reject(new DOMException('fake corrupt bytes', 'EncodingError'));
    if (head === MAGIC) {
      const v = new DataView(data);
      channels = v.getUint32(4);
      seconds = v.getFloat64(8);
    } else seconds = this.decodeDuration(data);
    if (seconds instanceof Error) return Promise.reject(seconds);
    return Promise.resolve(new FakeAudioBuffer(channels, Math.max(1, Math.round(seconds * this.sampleRate)), this.sampleRate));
  }

  resume(): Promise<void> {
    this.stateCalls.push('resume');
    if (this.resumeFails) return Promise.reject(new DOMException('fake resume failure', 'InvalidStateError'));
    if (this.state !== 'closed') this.setState('running');
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.stateCalls.push('suspend');
    if (this.state !== 'closed') this.setState('suspended');
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.stateCalls.push('close');
    this.setState('closed');
    return Promise.resolve();
  }

  /** Test hook: force a state (e.g. iOS `'interrupted'`) and fire `onstatechange` and `statechange` listeners. */
  setState(s: AudioContextState | 'interrupted'): void {
    if (this.state === s) return;
    this.state = s as AudioContextState;
    const ev = { type: 'statechange', target: this } as unknown as Event;
    this.onstatechange?.(ev);
    for (const l of this.stateListeners.slice()) l(ev);
  }

  addEventListener(type: string, fn: (ev: Event) => void): void {
    if (type === 'statechange') this.stateListeners.push(fn);
  }

  removeEventListener(type: string, fn: (ev: Event) => void): void {
    if (type === 'statechange') this.stateListeners = this.stateListeners.filter((l) => l !== fn);
  }

  /**
   * Moves the clock forward (only while `running`, like a real context, unless `force`) and fires
   * `ended` on every source whose end time has passed.
   */
  advance(seconds: number, force = false): void {
    if (this.state !== 'running' && !force) return;
    this.currentTime += seconds;
    for (const s of this.sources) if (!s.ended && s.naturalEnd() <= this.currentTime + 1e-9) s.fireEnded();
  }

  /** Sources started and not yet ended. */
  liveSources(): FakeAudioBufferSourceNode[] {
    return this.sources.filter((s) => !s.ended);
  }

  nodesOf<T extends FakeAudioNode>(kind: string): T[] {
    return this.nodes.filter((n) => n.kind === kind) as T[];
  }

  /** This fake as the DOM type, for code typed against `AudioContext`. */
  asAudioContext(): AudioContext {
    return this as unknown as AudioContext;
  }
}

/** Clears `FakeAudioContext.created`/`instances`. Call in `beforeEach`. */
export function resetFakeAudio(): void {
  FakeAudioContext.created = 0;
  FakeAudioContext.instances = [];
}

/**
 * Installs `FakeAudioContext` as `globalThis.AudioContext` and `webkitAudioContext`, and resets the
 * counters. Returns a function restoring the previous values.
 */
export function installFakeAudio(target: object = globalThis): () => void {
  const g = target as Record<string, unknown>;
  const prev = { AudioContext: g.AudioContext, webkitAudioContext: g.webkitAudioContext };
  resetFakeAudio();
  g.AudioContext = FakeAudioContext;
  g.webkitAudioContext = FakeAudioContext;
  return () => {
    for (const k of ['AudioContext', 'webkitAudioContext'] as const) {
      if (prev[k] === undefined) delete g[k];
      else g[k] = prev[k];
    }
  };
}
