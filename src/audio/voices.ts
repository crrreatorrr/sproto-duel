/**
 * Voice limits, priorities, stealing and variation (SOUND_ARCHITECTURE.md §5, AUDIO_SPEC §4).
 * Pure bookkeeping: the engine asks `admit` before it starts a voice and kills the victims it returns.
 *
 * - Caps: per id (manifest `maxInstances`), per group (`AUDIO_CONFIG.voices.groups`), the whole
 *   sfx bus (`sfxCap`) and every pooled voice (`globalCap`). Music tracks are never counted or stolen.
 * - Stealing: the victim is the lowest priority, then (loops) the farthest, then the oldest. A
 *   newcomer below every candidate is dropped instead. Victims fade out over `stealFadeMs`.
 * - Spam protection: the same id retriggered within its repeat gap (`minGapMs`, default 25 ms) is
 *   dropped, so a burst of identical casts in one frame starts one voice, never a stack that clips.
 * - Variants: a shuffle bag per id with no immediate repeat. Pitch and gain jitter.
 *
 * `admit` picks its victims first and changes nothing unless the new voice is accepted; the caller
 * stops them (`evict`) only then. It is allocation-free: one copy of the live voices into a reused
 * scratch array, victims swap-removed from it, and a reused result object.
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

const RATE: Admission = Object.freeze({ ok: false, reason: 'rate' }) as Admission;
const CAP: Admission = Object.freeze({ ok: false, reason: 'cap' }) as Admission;

/** Bits of the caps a voice counts toward, relative to one request. */
const ID = 1, GROUP = 2, SFX = 4, ALL = 8;

function scopes(v: PooledVoice, req: AdmitRequest): number {
  return (v.id === req.id ? ID : 0) | (v.group === req.group ? GROUP : 0) | (v.bus === 'sfx' ? SFX : 0) | ALL;
}

export class VoicePool {
  private readonly voices: PooledVoice[] = [];
  private readonly lastStart = new Map<SoundId, number>();
  private readonly bags = new Map<SoundId, { bag: number[]; last: number }>();
  /** Scratch for `admit`: candidates still unclaimed. */
  private readonly work: PooledVoice[] = [];
  /** Scratch for `admit`: the victims of the last accepted request (valid until the next call). */
  private readonly victims: PooledVoice[] = [];
  private readonly accepted: { ok: true; victims: PooledVoice[] } = { ok: true, victims: this.victims };
  /** Starts dropped by the repeat gap and by caps (dev log). */
  dropped = { rate: 0, cap: 0 };
  /** Every pooled voice together (AUDIO_CONFIG.voices.globalCap on desktop). */
  readonly globalCap: number;

  constructor(
    private readonly cfg: VoicesConfig = AUDIO_CONFIG.voices,
    private readonly rand: () => number = Math.random,
    globalCap?: number,
  ) {
    this.globalCap = globalCap ?? cfg.globalCap;
  }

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

  /** Repeat gap of `id` in ms: per-id override, prefix rule, else `minGapMs`. */
  minGapMs(id: SoundId): number {
    const exact = this.cfg.minGapMsById[id];
    if (exact !== undefined) return exact;
    for (const [re, ms] of this.cfg.minGapPrefix) if (re.test(id)) return ms;
    return this.cfg.minGapMs;
  }

  /** @deprecated Old name of `minGapMs`. */
  minIntervalMs(id: SoundId): number {
    return this.minGapMs(id);
  }

  /**
   * May a voice start now (`now` in seconds)? On success, returns the voices to steal (the caller
   * stops them with `evict`) and records the start for the repeat gap. A refusal changes nothing.
   * The returned victims array is reused: consume it before the next `admit`.
   */
  admit(req: AdmitRequest, now: number): Admission {
    const last = this.lastStart.get(req.id);
    if (last !== undefined && (now - last) * 1000 < this.minGapMs(req.id) - 1e-6) {
      this.dropped.rate++;
      return RATE;
    }
    const work = this.work;
    const victims = this.victims;
    victims.length = 0;
    // One pass: copy the candidates and count each cap's live voices.
    let nId = 0, nGroup = 0, nSfx = 0;
    const n = this.voices.length;
    for (let i = 0; i < n; i++) {
      const v = this.voices[i];
      work[i] = v;
      const s = scopes(v, req);
      if (s & ID) nId++;
      if (s & GROUP) nGroup++;
      if (s & SFX) nSfx++;
    }
    work.length = n;
    const g = this.cfg.groups[req.group];
    // Voices each cap must lose to make room for one more.
    let needId = nId - Math.max(0, req.maxInstances) + 1;
    let needGroup = g ? nGroup - g.cap + 1 : 0;
    let needSfx = req.bus === 'sfx' ? nSfx - this.cfg.sfxCap + 1 : 0;
    let needAll = n - this.globalCap + 1;
    let ok = true;
    while (ok && (needId > 0 || needGroup > 0 || needSfx > 0 || needAll > 0)) {
      // Serve the narrowest cap first: a per-id victim also frees its group, bus and global slot.
      const want = needId > 0 ? ID : needGroup > 0 ? GROUP : needSfx > 0 ? SFX : ALL;
      let best = -1;
      for (let i = 0; i < work.length; i++) {
        if (!(scopes(work[i], req) & want)) continue;
        if (best < 0 || worse(work[best], work[i]) === work[i]) best = i;
      }
      if (best < 0 || work[best].priority > req.priority) {
        ok = false;
        break;
      }
      const victim = work[best];
      work[best] = work[work.length - 1];
      work.length--;
      victims.push(victim);
      const s = scopes(victim, req);
      if (s & ID) needId--;
      if (s & GROUP) needGroup--;
      if (s & SFX) needSfx--;
      needAll--;
    }
    work.length = 0;
    if (!ok) {
      victims.length = 0;
      this.dropped.cap++;
      return CAP;
    }
    this.lastStart.set(req.id, now);
    return this.accepted;
  }

  /** Steals `victims` (fade) and forgets them. Call only after `admit` accepted the new voice. */
  evict(victims: readonly PooledVoice[]): void {
    for (let i = 0; i < victims.length; i++) {
      const v = victims[i];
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
  for (const v of cands) best = worse(best, v);
  return best;
}

/** The better victim of `best` (may be null) and `v`. */
function worse(best: PooledVoice | null, v: PooledVoice): PooledVoice {
  if (!best) return v;
  if (v.priority !== best.priority) return v.priority < best.priority ? v : best;
  if (v.loop && best.loop && v.distance !== best.distance) return v.distance > best.distance ? v : best;
  return v.started < best.started ? v : best;
}
