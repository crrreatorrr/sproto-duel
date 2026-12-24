/**
 * Host side: the guest's intent frames, played back one per host sim tick through a small jitter
 * buffer. Pure.
 *
 * - Frames are keyed by the guest's own tick; duplicates (the guest re-sends recent frames for
 *   redundancy) are ignored.
 * - Playback starts at the first frame once `delay` frames are buffered, and adapts by one tick when
 *   the buffer runs dry (underrun: hold the last movement and held buttons, never repeat a press)
 *   or fills past `delay + slack` (overrun: skip a frame, carrying its presses into the next).
 * - A press is never lost: presses of frames that are skipped, or arrive after their tick was
 *   played, are merged into the next frame played (unless older than `maxLag`).
 * - Back from an outage (the buffer ran dry for `outageTicks` ticks in a row, then frames land
 *   `delay + slack + catchUp` or more deep), playback jumps straight to the newest frames instead of
 *   skipping one per tick, which would play the guest back at double speed for as long as the
 *   outage lasted. Presses from the frames jumped over carry over only if within `maxLag`, like
 *   late frames: a tap from seconds ago does not fire.
 * - After an outage the next frame there is gets played. Those missing before it are not waited for.
 * - Frames more than `maxAhead` ticks ahead of playback are dropped (a forged far-future tick), unless the
 *   hub looks after that (`takeAll`).
 */
import type { IntentFrame } from './intent';

export interface RemoteInputOptions {
  /** Target buffer depth (ticks). CONFIG.net.inputDelayTicks. */
  delay: number;
  /** Frames this far behind the playhead are dropped outright. CONFIG.net.maxInputLagTicks. */
  maxLag: number;
  /** Depth above `delay` tolerated before skipping ahead. */
  slack?: number;
  /** Depth above `delay + slack` at which playback, back from an outage, jumps to the newest frames. */
  catchUp?: number;
  /** Underruns in a row that count as an outage (default 10). */
  outageTicks?: number;
  /**
   * Frames more than this many ticks ahead of the playhead (or, before playback, of the last
   * tick played or the batch's earliest frame) are dropped. Default 3600 (a minute at 60 Hz,
   * far past the server's 10 s reconnect grace): a modified guest's far-future tick can't move
   * playback past every honest frame.
   */
  maxAhead?: number;
}

const MAX_AHEAD = 3600;

export class RemoteInputBuffer {
  private readonly frames = new Map<number, IntentFrame>();
  /** Guest tick of the next frame to play; null until the first frame arrives. */
  private playhead: number | null = null;
  private newest = -Infinity;
  private last: IntentFrame | null = null;
  /** Press bits owed to the next played frame (late or skipped frames). */
  private owed = 0;
  /** After reset(keepAck): frames at or before this tick were played already and are ignored. */
  private floor = -Infinity;
  private primed = false;
  /** Current target depth (adapts within delay..delay+4). */
  delay: number;
  underruns = 0;
  overruns = 0;
  /** Jumps to the newest frames (back from an outage). */
  catchUps = 0;
  /** Underruns in a row, up to the latest next(). */
  private starved = 0;
  /** Guest tick of the last frame played (the snapshot `ack`), -1 before any. */
  lastApplied = -1;
  /**
   * What the latest `next()` played: a guest frame tick, -1 (a hold of the last frame, or nothing
   * yet), or -2 (a hold after clearHeld: the peer left, so no movement and no held buttons).
   */
  played = -1;
  /**
   * Take every frame, however far ahead. For a hub that records the match (START `record`): it passes on
   * only what it wrote down (docs/DUEL-CHECK.md), and the record is right only if this page takes all of it.
   */
  takeAll = false;
  /** clearHeld ran since the last frame played: holds are idle. */
  private idleHold = false;

  constructor(private readonly opts: RemoteInputOptions) {
    this.delay = opts.delay;
  }

  /** Frames received but not yet played. */
  get depth(): number {
    return this.playhead === null ? 0 : Math.max(0, this.newest - this.playhead + 1);
  }

  push(frames: readonly IntentFrame[]): void {
    const ahead = this.takeAll ? Infinity : this.opts.maxAhead ?? MAX_AHEAD;
    let from = this.playhead ?? (Number.isFinite(this.floor) ? this.floor + 1 : Infinity);
    // The guest's ticks count from its page load, not from the match: its first batch sets the window.
    // (A forged lone first tick shuts out only the forger's own later frames.)
    if (from === Infinity) for (const f of frames) if (f.tick >= 0 && f.tick < from) from = f.tick;
    for (const f of frames) {
      // Guest ticks only count up; one far ahead of playback is forged (or garbage).
      if (f.tick < 0 || f.tick > from + ahead) continue;
      // Played before a keepAck reset (a redundant copy, or one in flight): already applied.
      if (f.tick <= this.floor) continue;
      if (this.playhead !== null && f.tick < this.playhead) {
        // Already played past it: keep its presses (a late tap still happens), unless far too late.
        if (!this.seen.has(f.tick) && this.playhead - f.tick <= this.opts.maxLag) this.owed |= f.press;
        this.seen.add(f.tick);
        continue;
      }
      if (this.frames.has(f.tick) || this.seen.has(f.tick)) continue;
      this.frames.set(f.tick, f);
      this.seen.add(f.tick);
      if (f.tick > this.newest) this.newest = f.tick;
    }
    if (this.playhead === null && this.frames.size) this.playhead = Math.min(...this.frames.keys());
    this.trimSeen();
  }

  /** Ticks whose frame was received (so a re-sent copy, or a late original, counts once). */
  private readonly seen = new Set<number>();

  private trimSeen(): void {
    if (this.playhead === null || this.seen.size < 256) return;
    const floor = this.playhead - this.opts.maxLag * 2;
    for (const t of this.seen) if (t < floor) this.seen.delete(t);
  }

  /**
   * The frame to apply this host tick: the guest's frame for the playhead (presses owed merged
   * in), a hold of the last one (no presses) on underrun, or null before anything arrived.
   */
  next(): IntentFrame | null {
    this.played = -1;
    if (this.playhead === null) return null;
    // Playback starts once `delay` frames are in (the jitter cushion).
    if (!this.primed) {
      if (this.depth < this.delay) return null;
      this.primed = true;
    }
    const slack = this.opts.slack ?? 3;
    if (this.starved >= (this.opts.outageTicks ?? 10) && this.depth > this.delay + slack + (this.opts.catchUp ?? 20)) {
      // Back from an outage, far behind: jump to `delay` frames before the newest. Presses of the
      // frames jumped over carry into the next one played only if recent (as late frames' do).
      const target = this.newest - this.delay + 1;
      // Over the frames held, not every tick in between: a forged far-future tick must not make
      // this loop run for billions of ticks.
      for (const [t, f] of this.frames) {
        if (t >= target) continue;
        if (target - t <= this.opts.maxLag) this.owed |= f.press;
        this.frames.delete(t);
      }
      this.playhead = target;
      this.catchUps++;
    } else if (this.depth > this.delay + slack) {
      // Overrun: too far behind the guest; skip one frame (its presses carry over).
      const skipped = this.frames.get(this.playhead);
      if (skipped) {
        this.owed |= skipped.press;
        this.frames.delete(this.playhead);
      }
      this.playhead++;
      this.overruns++;
    }
    if (this.starved >= (this.opts.outageTicks ?? 10)) while (this.playhead < this.newest && !this.frames.has(this.playhead)) this.playhead++;
    const f = this.frames.get(this.playhead);
    if (!f) {
      // Underrun: hold movement and held buttons, wait a tick (the delay grows by one).
      this.underruns++;
      this.starved++;
      if (this.delay < this.opts.delay + 4) this.delay++;
      if (this.idleHold && this.last) this.played = -2;
      return this.last ? { ...this.last, press: 0 } : null;
    }
    this.starved = 0;
    this.idleHold = false;
    this.frames.delete(this.playhead);
    this.lastApplied = this.played = this.playhead;
    this.playhead++;
    const out: IntentFrame = this.owed ? { ...f, press: f.press | this.owed } : f;
    this.owed = 0;
    this.last = f;
    // A comfortably deep buffer eases the target back toward the configured delay.
    if (this.delay > this.opts.delay && this.depth > this.delay) this.delay--;
    return out;
  }

  /**
   * Forget everything (a new round, a reconnect). `keepAck`: keep `lastApplied`, so the guest's
   * prediction does not see its acknowledgement go backwards while the buffer primes again.
   */
  reset(keepAck = false): void {
    this.frames.clear();
    this.seen.clear();
    this.playhead = null;
    this.newest = -Infinity;
    this.last = null;
    this.owed = 0;
    this.primed = false;
    this.starved = 0;
    this.idleHold = false;
    this.delay = this.opts.delay;
    if (keepAck) this.floor = this.lastApplied;
    else {
      this.lastApplied = -1;
      this.floor = -Infinity;
    }
  }

  /** The peer stopped sending (dropped): hold nothing, so the wizard stops instead of running on. */
  clearHeld(): void {
    if (this.last) this.last = { ...this.last, mx: 0, mz: 0, held: 0, press: 0 };
    this.idleHold = true;
  }
}
