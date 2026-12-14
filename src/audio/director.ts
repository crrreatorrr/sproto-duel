/**
 * Music director (SOUND_ARCHITECTURE.md §7). Owned by WP2. Phase-0 stub: exact exported
 * signatures from §11.2, no-op behaviour.
 */
import type { GameEvents } from '../core/events';
import type { BossDef } from '../campaign/levels';
import type {
  AudioEngine, BossMusicId, BusOn, DirectorHost, DirectorState, MatchView, MusicDirector, SoundId,
} from './types';

export const STING_IDS: readonly SoundId[] = [];
export const GAUNTLET_IDS: readonly SoundId[] = [];
/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = [];

export function createMusicDirector(engine: AudioEngine, host: DirectorHost, on: BusOn): MusicDirector {
  return {
    state: 'silent' as DirectorState,
    modifiers: new Set<'low_health' | 'urgency' | 'paused'>(),
    screen() {},
    matchBegin() {},
    setPaused() {},
    stop() {},
    update() {},
    dispose() {},
  };
}

/** `'win'`/`'loss'`/`'draw'` when this `roundEnd` decides the match on a KO (§7.5), else null. */
export function isFinalBlow(e: GameEvents['roundEnd'], m: MatchView): 'win' | 'loss' | 'draw' | null {
  return null;
}

/** Boss music family (§4): sahil, obama(+midget) → pumpdump, broccoli, agent, tinubu. */
export function bossMusicId(boss: BossDef): BossMusicId {
  return 'sahil';
}
