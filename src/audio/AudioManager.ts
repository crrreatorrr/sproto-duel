/**
 * The audio facade and composition root (SOUND_ARCHITECTURE.md §2.4, §8.3). Keeps the public API
 * App.ts, main.ts, Menus.ts and the QA harness use (`play` with legacy keys, `setVolumes`,
 * `setListener`, `playMusic`, `setAmbient`, `setPaused`, `loadAll`, `bind`, `gameplayMuted`) on top
 * of the WebAudio engine, and wires the binding modules (director, boss, combat, projectile, UI,
 * ambience) in `bind(game)`.
 *
 * Every binding plays through `this.play` via a late-bound `SfxPort`, so the QA harness's
 * monkey-patch of `audio.play` still sees every play. Audio never throws into gameplay: binders,
 * event handlers and frame updates are each guarded.
 */
import type { Camera } from 'three';
import assetIndex from 'virtual:asset-index';
import type { SoundKey } from '../assets/manifest';
import type { BossDef } from '../campaign/levels';
import { events, type GameEvents } from '../core/events';
import { feel } from '../core/feel';
import type { Game } from '../core/Game';
import type { RewardSpellId } from '../spells/rewardCatalog';
import { peekSavedStaff } from '../staff/loadout';
import type { StaffId } from '../staff/catalog';
import { Ambience } from './ambience';
import { audioDebug, gainToDb } from './audioConfig';
import { bindBossSounds, bossScopeIds } from './bossSounds';
import { bindCombatSounds, COMBAT_IDS } from './combatSounds';
import { bossMusicId, createMusicDirector, GAUNTLET_IDS, getDirectorLog, STING_IDS } from './director';
import { WebAudioEngine, type EngineOptions } from './engine';
import { isLegacyKey, resolveAlias } from './legacy';
import { AudioLoader, type LoaderDeps } from './loader';
import { MANIFEST, type Manifest } from './manifest';
import { ProjectileVoices } from './projectileSounds';
import { listenerFromMatrix } from './spatial';
import { matchScopeIds, skinScopeIds } from './staffSounds';
import type {
  AmbienceMode, BusOn, DirectorHost, Disposer, MatchInfo, MatchView, MusicDirector, PlayOpts, Screen, ScopeId, SfxPort,
  SoundId, Vec3Like, VoiceHandle,
} from './types';
import { bindUiSounds, UI_IDS, type MenuCue, type MenuUiSounds } from './uiSounds';

export { skinSound } from './staffSounds';

/** `play` options: the engine's, plus the legacy linear `volume`. */
export interface LegacyPlayOpts extends PlayOpts {
  /** Linear volume multiplier (legacy); becomes `gainDb`. */
  volume?: number;
}

/** Director screen → ambience level (§7.4). */
const SCREEN_AMBIENCE: Record<Screen, AmbienceMode> = {
  menu: 'menu',
  story: 'off',
  prefight: 'prefight',
  results: 'results',
  reward: 'results',
  complete: 'results',
};

const available = new Set<string>(assetIndex);
const BASE = `${import.meta.env.BASE_URL}assets/`;

/** Loader dependencies for the browser: `virtual:asset-index`, fetch and `canPlayType`. */
export function browserLoaderDeps(): LoaderDeps {
  let probe: HTMLAudioElement | null = null;
  return {
    exists: (p) => available.has(p),
    url: (p) => BASE + p,
    fetch: async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    },
    canPlayType: (mime) => {
      try {
        probe ??= document.createElement('audio');
        return probe.canPlayType(mime);
      } catch {
        return '';
      }
    },
  };
}

export class AudioManager {
  readonly manifest: Manifest;
  readonly loader: AudioLoader;
  readonly engine: WebAudioEngine;
  director: MusicDirector | null = null;
  ambience: Ambience | null = null;
  uiSounds: MenuUiSounds | null = null;
  projectiles: ProjectileVoices | null = null;
  /** The late-bound port every binding plays through: patching `audio.play` intercepts them all. */
  readonly sfx: SfxPort = { play: (id, o) => this.play(id, o) };
  private game: Game | null = null;
  private readonly disposers: Disposer[] = [];
  private mode: MatchInfo['mode'] = 'quick';
  private bossScope: ScopeId | null = null;
  private readonly logged = new Set<string>();

  constructor(deps: { loader?: LoaderDeps; engine?: EngineOptions; manifest?: Manifest } = {}) {
    this.manifest = deps.manifest ?? MANIFEST;
    this.loader = new AudioLoader(this.manifest, deps.loader ?? browserLoaderDeps());
    this.engine = new WebAudioEngine(this.manifest, this.loader, deps.engine);
    this.exposeDebug();
  }

  /** When true, sounds triggered by gameplay events are skipped (menu attract mode). */
  get gameplayMuted(): boolean {
    return this.engine.gameplayMuted;
  }

  set gameplayMuted(m: boolean) {
    this.engine.gameplayMuted = m;
  }

  // ---------------------------------------------------------------- lifecycle

  /** First user gesture: create/resume the context and start decoding what was fetched. */
  unlock(): void {
    const first = !this.engine.ready;
    this.engine.unlock();
    if (!first || !this.engine.ready) return;
    // The menu screen was entered before anything could decode, so the director found no track.
    // Once the boot scope is in, enter it again so mus_menu fades in (§4: "starts when decoded").
    const boot = this.bootLoad ?? this.loadBoot();
    void boot.then(() => {
      const d = this.director;
      if (d && d.state === 'menu') {
        this.guard('director.stop', () => d.stop(0), undefined);
        this.screen('menu');
      }
    });
  }

  /** Fetch the boot scope (UI, menu music) and the menu arena's bed. Bytes only until `unlock`. */
  prefetchBoot(): void {
    void this.loadBoot();
    this.theme('moonlit');
  }

  private bootLoad: Promise<void> | null = null;

  private loadBoot(): Promise<void> {
    return (this.bootLoad ??= this.engine.loadScope('boot', union(this.manifest.idsInScope('boot'), UI_IDS)));
  }

  /**
   * Fight sounds, stingers and the saved staff's set (`match` scope). Cheap to repeat; `matchBegin`
   * calls it again with the real staffs.
   */
  loadAll(staffs?: readonly (StaffId | null)[]): void {
    const ids = union(this.manifest.idsInScope('match'), COMBAT_IDS, STING_IDS, this.guard('matchScopeIds', () => matchScopeIds(staffs ?? [peekSavedStaff()]), []));
    void this.engine.loadScope('match', ids);
  }

  // ---------------------------------------------------------------- legacy API

  /**
   * Plays a sound: a manifest id, or a legacy camelCase key (resolved through `ALIASES`; its `pos`
   * becomes the `combat` preset). `volume` becomes `gainDb`.
   */
  play(key: SoundKey | SoundId, opts: LegacyPlayOpts = {}): VoiceHandle | null {
    try {
      const legacy = isLegacyKey(key);
      const id = resolveAlias(key);
      const { volume, ...rest } = opts;
      const o: PlayOpts = rest;
      if (volume !== undefined) o.gainDb = (o.gainDb ?? 0) + gainToDb(Math.max(volume, 1e-4));
      if (legacy && o.pos && !o.spatial) o.spatial = 'combat';
      return this.engine.play(id, o);
    } catch (err) {
      this.logOnce(`play:${key}`, `play(${key}) failed: ${String(err)}`);
      return null;
    }
  }

  /** Legacy: 'musicMenu' → the menu screen; null → stop. Battle music is the director's now. */
  playMusic(key: SoundKey | null, fadeMs?: number): void {
    if (key === null) this.director?.stop(fadeMs);
    else if (key === 'musicMenu') this.screen('menu');
    else this.logOnce(`playMusic:${key}`, `playMusic(${key}) is a no-op: the music director picks match music`);
  }

  setAmbient(on: boolean): void {
    this.guard('ambience.setEnabled', () => this.ambience?.setEnabled(on), undefined);
  }

  setVolumes(master: number, sfx: number, music: number): void {
    this.engine.setVolumes(master, sfx, music);
  }

  /** The mute toggle (Settings and the pause sheet). Slider values are kept. */
  setMuted(muted: boolean): void {
    this.engine.setMuted(muted);
  }

  /** Legacy listener setter (position and right vector). `frame()` supersedes it. */
  setListener(pos: Vec3Like, right: Vec3Like): void {
    // forward = up × right with up = +Y.
    const fwd = { x: -right.z, y: 0, z: right.x };
    this.engine.setListener({ pos: { x: pos.x, y: pos.y, z: pos.z }, forward: fwd, up: { x: 0, y: 1, z: 0 } });
  }

  setPaused(paused: boolean): void {
    this.engine.setPaused(paused);
    this.guard('director.setPaused', () => this.director?.setPaused(paused), undefined);
  }

  // ---------------------------------------------------------------- composition

  /** Creates the director and every binding module. Call once. */
  bind(game: Game): void {
    if (this.game) return;
    this.game = game;
    const engine = this.engine;
    const sfx = this.sfx;
    const on: BusOn = (type, fn) => events.on(type, (e) => {
      if (!engine.gameplayMuted) this.safeHandler(type, fn, e);
    });
    const onAll: BusOn = (type, fn) => events.on(type, (e) => this.safeHandler(type, fn, e));
    const host = this.directorHost(game);
    this.director = this.guard('createMusicDirector', () => createMusicDirector(engine, host, onAll), null);
    const d1 = this.guard('bindCombatSounds', () => bindCombatSounds(engine, sfx, game, on), null);
    const d2 = this.guard('bindBossSounds', () => bindBossSounds(engine, sfx, game, on), null);
    if (d1) this.disposers.push(d1);
    if (d2) this.disposers.push(d2);
    this.projectiles = this.guard('ProjectileVoices', () => new ProjectileVoices(engine, sfx, game), null);
    this.uiSounds = this.guard('bindUiSounds', () => bindUiSounds(engine, sfx, game, on), null);
    // The director and ambience hear every event (menus keep music and a quiet bed).
    this.ambience = this.guard('Ambience', () => new Ambience(engine, sfx, game, onAll), null);
    // Projectile loops and ambience emitters freeze while paused (engine.onFrame skips then).
    engine.onFrame((dt) => {
      this.guard('projectiles.frame', () => this.projectiles?.frame(dt), undefined);
      this.guard('ambience.frame', () => this.ambience?.frame(dt), undefined);
    });
  }

  private directorHost(game: Game): DirectorHost {
    return {
      playerHealth: () => {
        if (this.engine.gameplayMuted || !game.match || game.match.phase === 'menu') return null;
        const p = game.player;
        return p.alive ? Math.max(0, p.health / Math.max(1, p.maxHealth)) : 0;
      },
      match: (): MatchView => {
        const m = game.match;
        return {
          wins: m ? [m.wins[0], m.wins[1]] : [0, 0],
          roundsToWin: m ? m.roundsToWin : 1,
          single: m ? m.single : false,
          practice: this.mode === 'practice',
          localSide: 0,
        };
      },
      furthestStage: () => game.furthestStage(),
      bossesAlive: () => game.enemies.filter((w) => w.active && w.alive).length,
      cinematicsLive: () => game.transformCinematics,
      isLocal: (w) => !!w && game.localSeats.some((i) => game.wizards[i] === w),
    };
  }

  // ---------------------------------------------------------------- app entry points (§8.3)

  /** A menu-side screen changed: music state and ambience level. */
  screen(s: Screen, ctx?: { boss?: BossDef; spell?: RewardSpellId }): void {
    this.guard('director.screen', () => this.director?.screen(s, ctx), undefined);
    this.guard('ambience.setMode', () => this.ambience?.setMode(SCREEN_AMBIENCE[s]), undefined);
  }

  /** A match starts (after `Match.startMatch`): load its sounds, start the director's match flow. */
  matchBegin(info: MatchInfo): void {
    this.mode = info.mode;
    this.engine.setPaused(false);
    this.loadAll(info.staffs);
    if (info.boss) this.loadBossScope(info.boss);
    this.guard('director.matchBegin', () => this.director?.matchBegin(info), undefined);
    this.guard('ambience.setMode', () => this.ambience?.setMode('match'), undefined);
    this.guard('ambience.setEnabled', () => this.ambience?.setEnabled(true), undefined);
  }

  /**
   * The arena theme changed (`dressEnemy`). `Ambience.setTheme` loads the `arena:<theme>` scope and
   * unloads the previous one (moonlit stays loaded for the menus).
   */
  theme(theme: string): void {
    this.guard('ambience.setTheme', () => this.ambience?.setTheme(theme), undefined);
  }

  /** The gauntlet boss card shows: load the boss and gauntlet scopes, music to prefight. */
  bossCard(boss: BossDef): void {
    this.loadBossScope(boss);
    this.screen('prefight', { boss });
  }

  /** Back to the main menu from the gauntlet: drop the boss and gauntlet scopes. */
  leaveGauntlet(): void {
    if (this.bossScope) this.engine.unloadScope(this.bossScope);
    this.bossScope = null;
    this.engine.unloadScope('gauntlet');
  }

  /** A UI cue (menus, HUD, online). */
  ui(cue: MenuCue): void {
    this.guard('ui.cue', () => this.uiSounds?.cue(cue), undefined);
  }

  /** Per frame from App: listener from the camera, voices, ducks, then the modules. */
  frame(dt: number, camera: Camera): void {
    const l = listenerFromMatrix(camera.matrixWorld.elements);
    // Split screen: the listener sits between the local players (Game.ts), oriented by rig 0.
    if (this.game?.split) l.pos = { x: feel.listener.x, y: feel.listener.y, z: feel.listener.z };
    this.engine.setListener(l);
    this.engine.frame(dt);
    this.guard('director.update', () => this.director?.update(dt), undefined);
    this.guard('ui.frame', () => this.uiSounds?.frame(dt), undefined);
  }

  /** Unbinds every module (tests). */
  dispose(): void {
    for (const d of this.disposers.splice(0)) this.guard('dispose', d, undefined);
    this.guard('director.dispose', () => this.director?.dispose(), undefined);
    this.guard('ui.dispose', () => this.uiSounds?.dispose(), undefined);
    this.guard('ambience.dispose', () => this.ambience?.dispose(), undefined);
    this.guard('projectiles.stopAll', () => this.projectiles?.stopAll(), undefined);
  }

  // ---------------------------------------------------------------- internals

  private loadBossScope(boss: BossDef): void {
    const bid = this.guard('bossMusicId', () => bossMusicId(boss), null);
    if (!bid) return;
    const scope: ScopeId = `boss:${bid}`;
    if (this.bossScope && this.bossScope !== scope) this.engine.unloadScope(this.bossScope);
    this.bossScope = scope;
    const ids = union(
      this.manifest.idsInScope(scope),
      this.guard('bossScopeIds', () => bossScopeIds(boss), []),
      this.guard('skinScopeIds', () => skinScopeIds(boss), []),
    );
    void this.engine.loadScope(scope, ids);
    void this.engine.loadScope('gauntlet', [...GAUNTLET_IDS]);
  }

  private safeHandler<K extends keyof GameEvents>(type: K, fn: (e: GameEvents[K]) => void, e: GameEvents[K]): void {
    try {
      fn(e);
    } catch (err) {
      this.logOnce(`event:${String(type)}`, `${String(type)} handler failed: ${String(err)}`);
    }
  }

  private guard<T>(what: string, fn: () => T, fallback: T): T {
    try {
      return fn();
    } catch (err) {
      this.logOnce(`guard:${what}`, `${what} failed: ${String(err)}`);
      return fallback;
    }
  }

  private logOnce(key: string, msg: string): void {
    if (this.logged.has(key)) return;
    this.logged.add(key);
    if (audioDebug()) console.warn(`[audio] ${msg}`);
  }

  /** `window.__audio` for the browser playtest: engine state, scopes, voices, director state and log. */
  private exposeDebug(): void {
    if (typeof window === 'undefined') return;
    const self = this;
    const view = {
      get engine() {
        return self.engine.debugState();
      },
      get scopes() {
        return self.loader.scopes();
      },
      get voices() {
        return self.engine.voices().map((v) => ({ id: v.id, bus: v.bus, group: v.group, alive: v.alive }));
      },
      get director() {
        const d = self.director;
        return d ? { state: d.state, modifiers: [...d.modifiers] } : null;
      },
      get directorLog() {
        try {
          return getDirectorLog();
        } catch {
          return [];
        }
      },
      play: (id: string, opts?: LegacyPlayOpts) => self.play(id, opts),
    };
    try {
      Object.defineProperty(window, '__audio', { value: view, configurable: true, writable: true });
    } catch {
      /* not writable */
    }
  }
}

function union(...lists: readonly (readonly SoundId[])[]): SoundId[] {
  const s = new Set<SoundId>();
  for (const l of lists) for (const id of l) s.add(id);
  return [...s];
}
