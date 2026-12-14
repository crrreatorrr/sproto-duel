/**
 * Boss power tells, fires, hazard loops, cinematic beats and cues, volleys, deaths and intro tags
 * (SOUND_ARCHITECTURE.md §7, §11.3). Owned by WP2. Phase-0 stub: exact exported signatures, no-ops.
 */
import type { Game } from '../core/Game';
import type { BossDef } from '../campaign/levels';
import type { AudioEngine, BusOn, Disposer, SfxPort, SoundId } from './types';

export const IDS: readonly SoundId[] = [];

export function bindBossSounds(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn): Disposer {
  return () => {};
}

/** Ids of the `boss:<id>` scope for this boss (§4). */
export function bossScopeIds(boss: BossDef): SoundId[] {
  return [];
}
