/**
 * Casts, charges, impacts, blocks, hurt, KO, movement, footsteps, pickups and reward spells
 * (SOUND_ARCHITECTURE.md §9, §11.3). Owned by WP3. Phase-0 stub: exact exported signatures, no-ops.
 */
import type { Game } from '../core/Game';
import type { AudioEngine, BusOn, Disposer, SfxPort, SoundId } from './types';

/** The `combat` scope's ids from this module (§4). */
export const COMBAT_IDS: readonly SoundId[] = [];
/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = [];

export function bindCombatSounds(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn): Disposer {
  return () => {};
}
