/**
 * Voice limits, priorities, stealing and variation (SOUND_ARCHITECTURE.md §5, AUDIO_SPEC §4).
 * Pure bookkeeping: the engine asks `admit` before it starts a voice and kills the victims it returns.
 *
 * - Caps: per id (manifest `maxInstances`), per group (`AUDIO_CONFIG.voices.groups`) and the whole
 *   sfx bus (`sfxCap`). Music tracks are never counted or stolen.
 * - Stealing: the victim is the lowest priority, then (loops) the farthest, then the oldest. A
 *   newcomer below every candidate is dropped instead.
 * - Rate limits: `minIntervalMs` per id (default 25 ms).
 * - Variants: a shuffle bag per id with no immediate repeat. Pitch and gain jitter.
 */
import { AUDIO_CONFIG } from './audioConfig';
import type { BusId, SoundId, VoiceGroup } from './types';

export interface PooledVoice {
  readonly id: SoundId;
  readonly group: VoiceGroup;
  readonly bus: BusId;
  readonly priority: number;
  /** ctx time it started. */
  readonly started: number;
  readonly loop: boolean;
  /** Metres from the listener (0 for 2D). */
  distance: number;
  /** Fade out and end (the engine's voice). */
  steal(fadeMs: number): void;
}

export interface AdmitRequest {
  id: SoundId;
  group: VoiceGroup;
  bus: BusId;
  priority: number;
  maxInstances: number;
  loop: boolean;
  distance: number;
}

export type Admission = { ok: true; victims: PooledVoice[] } | { ok: false; reason: 'rate' | 'cap' };

type VoicesConfig = typeof AUDIO_CONFIG.voices;

export class VoicePool {
  private readonly voices: PooledVoice[] = [];
  private readonly lastStart = new Map<SoundId, number>();
  private readonly bags = new Map<SoundId, { bag: number[]; last: number }>();

  constructor(private readonly cfg: VoicesConfig = AUDIO_CONFIG.voices, private readonly rand: () => number = Math.random) {}

  get size(): number {
    return this.voices.length;
  }

  all(): readonly PooledVoice[] {
    return this.voices;
  }

  add(v: PooledVoice): void {
    this.voices.push(v);
  }

  remove(v: PooledVoice): void {
    const i = this.voices.indexOf(v);
    if (i >= 0) this.voices.splice(i, 1);
  }

  count(pred: (v: PooledVoice) => boolean): number {
    let n = 0;
    for (const v of this.voices) if (pred(v)) n++;
    return n;
  }

  minIntervalMs(id: SoundId): number {
    const exact = this.cfg.minIntervalMs[id];
    if (exact !== undefined) return exact;
    for (const [re, ms] of this.cfg.minIntervalPrefix) if (re.test(id)) return ms;
    return this.cfg.defaultMinIntervalMs;
  }

  /**
   * May a voice start now (`now` in seconds)? On success, returns the voices to steal (the caller
   * stops them) and records the start for rate limiting.
   */
  admit(req: AdmitRequest, now: number): Admission {
    const last = this.lastStart.get(req.id);
    if (last !== undefined && (now - last) * 1000 < this.minIntervalMs(req.id) - 1e-6) return { ok: false, reason: 'rate' };
    const victims: PooledVoice[] = [];
    const caps: [number, (v: PooledVoice) => boolean][] = [[req.maxInstances, (v) => v.id === req.id]];
    const g = this.cfg.groups[req.group];
    if (g) caps.push([g.cap, (v) => v.group === req.group]);
    if (req.bus === 'sfx') caps.push([this.cfg.sfxCap, (v) => v.bus === 'sfx']);
    for (const [cap, match] of caps) {
      const live = this.voices.filter((v) => match(v) && !victims.includes(v));
      let over = live.length - cap + 1;
      while (over > 0) {
        const victim = pickVictim(live.filter((v) => !victims.includes(v)));
        if (!victim || victim.priority > req.priority) return { ok: false, reason: 'cap' };
        victims.push(victim);
        over--;
      }
    }
    this.lastStart.set(req.id, now);
    return { ok: true, victims };
  }

  /** Steals `victims` (fade) and forgets them. */
  evict(victims: readonly PooledVoice[]): void {
    for (const v of victims) {
      this.remove(v);
      v.steal(this.cfg.stealFadeMs);
    }
  }

  /** Next variant index of `n` for `id`: a shuffle bag, never the same twice in a row. */
  pickVariant(id: SoundId, n: number): number {
    if (n <= 1) return 0;
    let s = this.bags.get(id);
    if (!s) this.bags.set(id, (s = { bag: [], last: -1 }));
    if (s.bag.length === 0) {
      const bag = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      // The bag is used from the end: keep the previous pick off the first draw.
      if (bag[n - 1] === s.last) [bag[0], bag[n - 1]] = [bag[n - 1], bag[0]];
      s.bag = bag;
    }
    const pick = s.bag.pop()!;
    s.last = pick;
    return pick;
  }

  /** Playback-rate multiplier within ±`range` (0: exactly 1). */
  pitchJitter(range: number): number {
    return range > 0 ? 1 + (this.rand() * 2 - 1) * range : 1;
  }

  /** Gain offset in dB within ±`gainJitterDb`. */
  gainJitter(): number {
    return (this.rand() * 2 - 1) * this.cfg.gainJitterDb;
  }
}

/** Lowest priority; among equals, loops farthest first, then the oldest. */
export function pickVictim(cands: readonly PooledVoice[]): PooledVoice | null {
  let best: PooledVoice | null = null;
  for (const v of cands) {
    if (!best) {
      best = v;
      continue;
    }
    if (v.priority !== best.priority) {
      if (v.priority < best.priority) best = v;
      continue;
    }
    if (v.loop && best.loop && v.distance !== best.distance) {
      if (v.distance > best.distance) best = v;
      continue;
    }
    if (v.started < best.started) best = v;
  }
  return best;
}
