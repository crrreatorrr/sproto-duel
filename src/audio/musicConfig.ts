/**
 * Music tuning (SOUND_ARCHITECTURE.md §7.1, §7.6). Owned by WP2. Phase-0 stub: empty tables.
 * WP2 fills `MUSIC_META` (fallback for the manifest's bpm/beatsPerBar/loopBars), director timings
 * and `BOSS_TENSION`, and may reshape `BossTension` freely (nothing outside WP2 reads its fields).
 */
import type { BossMusicId, MusicMeta, SoundId } from './types';

/** Fallback grid per music id when the manifest has no tempo metadata. */
export const MUSIC_META: Readonly<Record<SoundId, MusicMeta>> = {};

/** Per-boss tension values (§7.6). */
export interface BossTension {
  p3StartBar: number;
  exitEffect: 'tapeStop' | 'pitchDive' | 'lowpassSlam' | 'stutter' | 'none';
  pulseId: SoundId;
  introTag: SoundId;
  extraSilenceMs: number;
}

export const BOSS_TENSION: Readonly<Partial<Record<BossMusicId, BossTension>>> = {};
