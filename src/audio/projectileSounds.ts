/**
 * Projectile travel loops keyed by `netId`, flybys, Doppler and the ult wave emitter
 * (SOUND_ARCHITECTURE.md §6, §11.3). Owned by WP3. Phase-0 stub: exact exported signatures, no-ops.
 */
import type { Game } from '../core/Game';
import type { AudioEngine, SfxPort, SoundId } from './types';

/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = [];

export class ProjectileVoices {
  constructor(engine: AudioEngine, sfx: SfxPort, game: Game) {}

  frame(dt: number): void {}

  stopAll(): void {}
}
