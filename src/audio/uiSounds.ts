/**
 * Menu, HUD, countdown, clock tick, pause, online and loadout cues (SOUND_ARCHITECTURE.md §11.3).
 * Owned by WP4. Phase-0 stub: exact exported signatures, no-ops.
 */
import type { Game } from '../core/Game';
import type { AudioEngine, BusOn, SfxPort, SoundId, UiCue } from './types';

/** The `boot` scope's UI ids (§4). */
export const UI_IDS: readonly SoundId[] = [];
/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = [];

export interface UiSounds { cue(kind: UiCue): void; frame(dt: number): void; dispose(): void }

export function bindUiSounds(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn): UiSounds {
  return { cue() {}, frame() {}, dispose() {} };
}
