/**
 * Frozen audio contract (docs/audio/SOUND_ARCHITECTURE.md §11.2). Owned by WP1, written in phase 0.
 * WP2–4 code against these types; changes need every package's agreement.
 */
import type { Camera } from 'three';
import type { GameEvents } from '../core/events';
import type { Wizard } from '../wizard/Wizard';
import type { BossDef } from '../campaign/levels';
import type { StaffId } from '../staff/catalog';
import type { RewardSpellId } from '../spells/rewardCatalog';

export type SoundId = string;
export type BusId = 'master' | 'music' | 'musicTrack' | 'musicSting' | 'ambience' | 'sfx' | 'ui' | 'voice';
export type VoiceGroup = 'player' | 'enemy' | 'boss' | 'world' | 'focus' | 'ambience' | 'ui' | 'sting' | 'voice';
export type SpatialPreset = 'combat' | 'projectile' | 'boss' | 'world' | 'emitter' | 'own' | 'none';
export type BossMusicId = 'sahil' | 'pumpdump' | 'broccoli' | 'agent' | 'tinubu';
export type ScopeId = 'boot' | 'combat' | 'gauntlet' | 'match' | `arena:${string}` | `boss:${BossMusicId}`;
export interface Vec3Like { readonly x: number; readonly y: number; readonly z: number }

export interface PlayOpts {
  pos?: Vec3Like;                         // 3D at this point (preset from group unless `spatial`)
  follow?: () => Vec3Like | null;         // moving emitter; null ends the voice (50 ms fade)
  spatial?: SpatialPreset;
  group?: VoiceGroup;                     // default: manifest group
  bus?: BusId;                            // default: manifest bus (stingers: 'musicSting')
  gainDb?: number;                        // added to manifest gainDb
  rate?: number;                          // multiplies after jitter
  exactPitch?: boolean;
  noGainJitter?: boolean;
  loop?: boolean;
  priority?: number;
  fadeInMs?: number;
  when?: number;                          // ctx time; default now
  offset?: number;                        // seconds into the buffer
  variant?: number;
  hrtf?: boolean;                         // request HRTF (subject to budget unless preset 'boss')
  duck?: 'impact';                        // also trigger the impact duck
}

export interface VoiceHandle {
  readonly id: SoundId;
  readonly alive: boolean;
  readonly endTime: number;               // ctx time; Infinity for loops
  stop(fadeMs?: number, at?: number): void;
  setGainDb(db: number, rampMs?: number, at?: number): void;
  setRate(rate: number, rampMs?: number, at?: number): void;
  setPosition(p: Vec3Like): void;
}

export interface MusicMeta { bpm: number; beatsPerBar: number; loopBars: number; loopSeconds: number }
export interface TrackOpts { when?: number; offset?: number; gainDb?: number; fadeInMs?: number }
export interface TrackHandle extends VoiceHandle {
  readonly meta: MusicMeta | null;
  readonly t0: number;                    // ctx time of bar 0
  nextBoundary(grid: 'bar' | 'beat', after?: number): number;
}

export interface BusControl {
  setGainDb(db: number, rampMs?: number, at?: number): void;
  setLowpass(hz: number | null, rampMs?: number, at?: number): void;   // musicTrack only
  setHighShelf(db: number, rampMs?: number, at?: number): void;        // musicTrack only
}
export interface DuckSpec {
  bus: BusId | BusId[]; db: number; attackMs: number; holdMs: number; releaseMs: number; lowpassHz?: number;
  /** Optional (additive): with bus 'sfx', duck only these sfx groups (e.g. not the local player's). */
  groups?: readonly VoiceGroup[];
}
/** Buses with a user volume (linear 0..1). `ambience` and `ui` also follow the sfx (Effects) volume. */
export type UserVolumeBus = 'master' | 'music' | 'sfx' | 'ambience' | 'ui' | 'voice';

export interface AudioEngine {
  readonly ready: boolean;
  readonly gameplayMuted: boolean;
  readonly paused: boolean;
  now(): number;
  has(id: SoundId): boolean;
  firstOf(...ids: SoundId[]): SoundId | null;
  isLoaded(id: SoundId): boolean;
  duration(id: SoundId): number | null;
  meta(id: SoundId): MusicMeta | null;
  play(id: SoundId, opts?: PlayOpts): VoiceHandle | null;
  playTrack(id: SoundId, opts?: TrackOpts): TrackHandle | null;
  loadScope(scope: ScopeId, ids: readonly SoundId[]): Promise<void>;
  unloadScope(scope: ScopeId): void;
  bus(id: BusId): BusControl;
  duck(key: string, spec: DuckSpec): void;
  unduck(key: string, releaseMs?: number): void;
  listener(): { pos: Vec3Like; forward: Vec3Like; up: Vec3Like };
  onFrame(fn: (dt: number) => void): () => void;   // runs after the listener update, skipped while paused
  /** Optional (additive): one user volume, linear 0..1. `setVolumes` covers master, sfx and music. */
  setBusVolume?(bus: UserVolumeBus, linear: number): void;
}

/** Late-bound facade play, so the QA harness's monkey-patch sees every binding play. */
export interface SfxPort { play(id: SoundId, opts?: PlayOpts): VoiceHandle | null }
/** `events.on` filtered by `gameplayMuted` (bindings) or unfiltered (director); returns an unsubscribe. */
export type BusOn = <K extends keyof GameEvents>(type: K, fn: (e: GameEvents[K]) => void) => () => void;
export type Disposer = () => void;

export type DirectorState = 'silent' | 'menu' | 'story' | 'prefight' | 'duel' | 'duel_final_round' | 'boss_intro'
  | 'boss_p1' | 'boss_p2' | 'boss_p3' | 'transform' | 'victory' | 'defeat' | 'draw' | 'reward' | 'complete';
export type Screen = 'menu' | 'story' | 'prefight' | 'results' | 'reward' | 'complete';
export interface MatchView { wins: readonly [number, number]; roundsToWin: number; single: boolean; practice: boolean; localSide: 0 | 1 }
export interface DirectorHost {
  playerHealth(): number | null;          // fraction, null when no local fighter
  match(): MatchView;
  furthestStage(): number;
  bossesAlive(): number;
  cinematicsLive(): boolean;
  isLocal(w: Wizard | null): boolean;
}
export interface MatchInfo { mode: 'quick' | 'gauntlet' | 'versus' | 'online' | 'practice'; boss: BossDef | null; staffs: readonly (StaffId | null)[] }
export interface MusicDirector {
  readonly state: DirectorState;
  readonly modifiers: ReadonlySet<'low_health' | 'urgency' | 'paused'>;
  screen(s: Screen, ctx?: { boss?: BossDef; spell?: RewardSpellId }): void;
  matchBegin(info: MatchInfo): void;
  setPaused(p: boolean): void;
  stop(fadeMs?: number): void;
  update(dt: number): void;
  dispose(): void;
}

export type UiCue = 'hover' | 'click' | 'back' | 'toggle' | 'slider' | 'tab' | 'error' | 'pause' | 'resume' | 'toast'
  | 'join' | 'matchFound' | 'peerLeft' | 'peerBack' | 'rematch' | 'equip' | 'revealPop' | 'lessonComplete';
export type AmbienceMode = 'off' | 'menu' | 'prefight' | 'match' | 'results';
export type FrameCtx = { dt: number; camera: Camera };
