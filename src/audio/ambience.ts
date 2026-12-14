/**
 * Per-theme beds and shift layers, fire ring emitter, braziers, pools, springs, vents, ring closing
 * (SOUND_ARCHITECTURE.md §6, §7.4, §11.3). Owned by WP4. Phase-0 stub: exact exported signatures, no-ops.
 */
import type { Game } from '../core/Game';
import type { AmbienceMode, AudioEngine, BusOn, SfxPort, SoundId } from './types';

/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = [];

export class Ambience {
  constructor(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn) {}

  setTheme(theme: string): void {}

  setMode(m: AmbienceMode): void {}

  setEnabled(on: boolean): void {}

  frame(dt: number): void {}

  /** Ids of the `arena:<theme>` scope (§4). */
  scopeIds(theme: string): SoundId[] {
    return [];
  }

  dispose(): void {}
}
