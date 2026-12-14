/**
 * The audio facade and composition root (SOUND_ARCHITECTURE.md §2.4, §8.3). Keeps the public API
 * App.ts, main.ts, Menus.ts and the QA harness use (`play` with legacy keys, `setVolumes`,
 * `setListener`, `playMusic`, `setAmbient`, `setPaused`, `loadAll`, `bind`, `gameplayMuted`) on top
 * of the WebAudio engine, and wires the binding modules (director, boss, combat, projectile, UI,
 * ambience) in `bind(game)`.
 *
 * Every binding plays through `this.play` via a late-bound `SfxPort`, so the QA harness's
 * monkey-patch of `audio.play` still sees every play.
 *
 * Audio never throws into gameplay: every public method, every event-bus handler the bindings
 * subscribe through, and each module's frame update is wrapped; a failure is logged once per call
 * site (console.warn), and at most `WARN_BURST` warnings go out per `WARN_WINDOW_MS`. Without Web
 * Audio every method is a no-op and nothing is fetched.
 *
 * Lifecycle (AUDIO_SPEC §9):
 * - **Unlock:** `pointerdown`, `keydown`, `touchend` and `click` listeners (capture, passive), never
 *   removed, call `unlock()` on every gesture; the engine creates the context on the first and
 *   resumes it whenever its state is not `running` (iOS reports `interrupted` after a call or a
 *   Bluetooth switch, and may need several gestures). Gamepad-only players: App polls the pad and
 *   calls `unlock()` on a button press (`gamepadGesture`).
 * - **Tab hidden:** `visibilitychange` → `engine.setHidden`. **bfcache / back from the hub:**
 *   `pageshow` with `persisted` re-syncs hidden and resumes the context.
 * - **Pause:** App calls `setPaused` from its own pause and resume (local fights only: an online
 *   match runs on, so its overlay leaves audio alone).
 *
 * Volumes: Settings sliders are positions 0..1; `sliderGain(v) = v²` turns them into linear gain
 * before the engine sees them (0.5 → −12 dB, 0.25 → −24 dB, 0.1 → −40 dB), so equal slider steps
 * sound roughly equal. Mute is a separate gain: the sliders keep their values.
 */
import type { Camera } from 'three';
import assetIndex from 'virtual:asset-index';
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
import { isLegacyKey, resolveAlias, type SoundKey } from './legacy';
import { AudioLoader, type LoaderDeps } from './loader';
import { MANIFEST, type Manifest } from './manifest';
import { ProjectileVoices } from './projectileSounds';
import { listenerFromMatrix, type ListenerState } from './spatial';
import { matchScopeIds, skinScopeIds } from './staffSounds';
import type {
  AmbienceMode, BusOn, DirectorHost, Disposer, MatchInfo, MatchView, MusicDirector, PlayOpts, Screen, ScopeId, SfxPort,
  SoundId, UserVolumeBus, Vec3Like, VoiceHandle,
} from './types';
import { bindUiSounds, UI_IDS, type MenuCue, type MenuUiSounds } from './uiSounds';

export { skinSound } from './staffSounds';

/** `play` options: the engine's, plus the legacy linear `volume`. */
export interface LegacyPlayOpts extends PlayOpts {
  /** Linear volume multiplier (legacy); becomes `gainDb`. */
  volume?: number;
}

/** The audio part of Settings: slider positions 0..1 and the mute toggle. */
export interface AudioSettings {
  master: number;
  music: number;
  sfx: number;
  /** Ambience and Interface scale within Effects (the engine multiplies them by the sfx volume). */
  ambience?: number;
  ui?: number;
  mute: boolean;
}

/**
 * Slider position (0..1) → linear gain: v² (AUDIO_SPEC §9). Linear sliders put most of the audible
 * change in the bottom quarter; squared spreads it out (half way = −12 dB). Non-finite → 1.
 */
export function sliderGain(v: number): number {
  const x = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
  return x * x;
}

/** The inverse of `sliderGain`: the slider position that gives linear gain `g`. */
export const sliderForGain = (g: number): number => Math.sqrt(Math.max(0, Math.min(1, g)));

/** Gestures that unlock and resume audio (AUDIO_SPEC §9). Never removed. */
export const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchend', 'click'] as const;
/** Warning rate limit: at most this many per window (each call site warns once anyway). */
const WARN_BURST = 8;
const WARN_WINDOW_MS = 10_000;

/** True when the page has Web Audio (`AudioContext` or `webkitAudioContext`). */
export function hasWebAudio(): boolean {
  const g = globalThis as { AudioContext?: unknown; webkitAudioContext?: unknown };
  return typeof g.AudioContext === 'function' || typeof g.webkitAudioContext === 'function';
}

type EventSource = Pick<EventTarget, 'addEventListener'>;

export interface AudioManagerDeps {
  loader?: LoaderDeps;
  engine?: EngineOptions;
  manifest?: Manifest;
  /** Gesture listener target (default: `engine.gestures` if given, else `window`). Null: none. */
  gestures?: EventSource | null;
  /** `visibilitychange` source (default: `engine.doc` if given, else `document`). Null: none. */
  doc?: (EventSource & { readonly hidden: boolean }) | null;
  /** `pageshow` source (default: `window`, or null when `gestures` is null). */
  page?: EventSource | null;
  /** Warning sink (default `console.warn`). */
  warn?: (msg: string) => void;
  /** Wall clock (ms) for the warning rate limit (default `Date.now`). */
  clock?: () => number;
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
    fetch: async (url, signal) => {
      const res = await fetch(url, signal ? { signal } : undefined);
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
  private readonly warned = new Set<string>();
  private warnWindowStart = 0;
  private warnCount = 0;
  private warnDropped = 0;
  private readonly warnSink: (msg: string) => void;
  private readonly clock: () => number;
  /** A context factory was injected (tests): Web Audio counts as present. */
  private readonly injectedCtx: boolean;
  /** Slider positions (0..1) for the buses beyond the engine's `setVolumes` three. */
  private readonly busSliders: Record<'ambience' | 'ui', number> = { ambience: 1, ui: 1 };
  /** Reused every frame: the listener from the camera (no per-frame allocation). */
  private readonly listenerScratch: ListenerState = {
    pos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 },
  };

  constructor(deps: AudioManagerDeps = {}) {
    this.warnSink = deps.warn ?? ((m) => console.warn(m));
    this.clock = deps.clock ?? Date.now;
    this.injectedCtx = typeof deps.engine?.createContext === 'function';
    this.manifest = deps.manifest ?? MANIFEST;
    this.loader = new AudioLoader(this.manifest, deps.loader ?? browserLoaderDeps());
    this.engine = new WebAudioEngine(this.manifest, this.loader, deps.engine);
    const win = typeof window !== 'undefined' ? window : null;
    const gestures = deps.gestures !== undefined ? deps.gestures : deps.engine?.gestures !== undefined ? deps.engine.gestures : win;
    const doc = deps.doc !== undefined ? deps.doc : deps.engine?.doc !== undefined ? deps.engine.doc : typeof document !== 'undefined' ? document : null;
    const page = deps.page !== undefined ? deps.page : gestures === null ? null : win;
    this.guard('listen', () => this.listen(gestures, doc ?? null, page), undefined);
    this.exposeDebug();
  }

  /** Web Audio is (still) possible on this page. False: every method is a no-op. */
  get available(): boolean {
    return !this.engine.unavailable && (this.engine.ctx !== null || this.injectedCtx || hasWebAudio());
  }

  /** The context exists and is running (sound can be heard, mute aside). */
  get running(): boolean {
    return (this.engine.ctx?.state as string | undefined) === 'running';
  }

  /** When true, sounds triggered by gameplay events are skipped (menu attract mode). */
  get gameplayMuted(): boolean {
    return this.engine.gameplayMuted;
  }

  set gameplayMuted(m: boolean) {
    this.engine.gameplayMuted = m;
  }

  // ---------------------------------------------------------------- lifecycle

  /**
   * A user gesture (or a gamepad press): creates the context the first time, resumes it whenever it
   * is not running. Safe to call on every gesture.
   */
  unlock(): void {
    try {
      if (!this.available) return;
      const first = !this.engine.ready;
      this.engine.unlock();
      if (!this.engine.ready) {
        // No context could be made: stop fetching what can never decode.
        if (this.engine.unavailable || !hasWebAudio()) this.loader.noContext();
        return;
      }
      if (!first) return;
      // Bus volumes set before the context existed only reach the graph now.
      this.applyBusVolumes();
      // The menu screen was entered before anything could decode, so the director found no track.
      // Once the boot scope is in, enter it again so mus_menu fades in (§4: "starts when decoded").
      this.settle(this.loadBoot().then(() => {
        const d = this.director;
        if (d && d.state === 'menu') {
          this.guard('director.stop', () => d.stop(0), undefined);
          this.screen('menu');
        }
      }), 'unlock.boot');
    } catch (err) {
      this.report('unlock', err);
    }
  }

  /**
   * A gamepad button went down (App polls the pad: browsers fire no event for it). Counts as a
   * gesture attempt; returns true when audio still needs a click, tap or key (show a hint).
   */
  gamepadGesture(): boolean {
    if (!this.available || this.running) return false;
    this.unlock();
    return this.available && !this.running;
  }

  /** Fetch the boot scope (UI, menu music) and the menu arena's bed. Bytes only until `unlock`. */
  prefetchBoot(): void {
    try {
      if (!this.available) return;
      void this.loadBoot();
      this.theme('moonlit');
    } catch (err) {
      this.report('prefetchBoot', err);
    }
  }

  private bootLoad: Promise<void> | null = null;

  private loadBoot(): Promise<void> {
    return (this.bootLoad ??= this.settle(this.engine.loadScope('boot', union(this.manifest.idsInScope('boot'), UI_IDS)), 'loadScope boot'));
  }

  /**
   * Fight sounds, stingers and the saved staff's set (`match` scope). Cheap to repeat; `matchBegin`
   * calls it again with the real staffs.
   */
  loadAll(staffs?: readonly (StaffId | null)[]): void {
    try {
      if (!this.available) return;
      const ids = union(this.manifest.idsInScope('match'), COMBAT_IDS, STING_IDS, this.guard('matchScopeIds', () => matchScopeIds(staffs ?? [peekSavedStaff()]), []));
      this.settle(this.engine.loadScope('match', ids), 'loadScope match');
    } catch (err) {
      this.report('loadAll', err);
    }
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
      this.report(`play:${String(key)}`, err);
      return null;
    }
  }

  /** Legacy: 'musicMenu' → the menu screen; null → stop. Battle music is the director's now. */
  playMusic(key: SoundKey | null, fadeMs?: number): void {
    try {
      if (key === null) this.director?.stop(fadeMs);
      else if (key === 'musicMenu') this.screen('menu');
      else this.logOnce(`playMusic:${key}`, `playMusic(${key}) is a no-op: the music director picks match music`);
    } catch (err) {
      this.report('playMusic', err);
    }
  }

  setAmbient(on: boolean): void {
    this.guard('ambience.setEnabled', () => this.ambience?.setEnabled(on), undefined);
  }

  /**
   * The audio part of Settings: every volume and the mute toggle. App calls it right after
   * construction (before any sound can play) and on every Settings change.
   */
  applySettings(s: AudioSettings): void {
    try {
      this.setVolumes(s.master, s.sfx, s.music);
      this.busSliders.ambience = s.ambience ?? 1;
      this.busSliders.ui = s.ui ?? 1;
      this.applyBusVolumes();
      this.setMuted(s.mute);
    } catch (err) {
      this.report('applySettings', err);
    }
  }

  /** The Master, Effects and Music sliders (positions 0..1; `sliderGain` maps them to gain). */
  setVolumes(master: number, sfx: number, music: number): void {
    try {
      this.engine.setVolumes(sliderGain(master), sliderGain(sfx), sliderGain(music));
    } catch (err) {
      this.report('setVolumes', err);
    }
  }

  /** The mute toggle (Settings and the pause sheet). Slider values are kept. */
  setMuted(muted: boolean): void {
    try {
      this.engine.setMuted(!!muted);
    } catch (err) {
      this.report('setMuted', err);
    }
  }

  /** Legacy listener setter (position and right vector). `frame()` supersedes it. */
  setListener(pos: Vec3Like, right: Vec3Like): void {
    try {
      // forward = up × right with up = +Y.
      const l = this.listenerScratch;
      l.pos.x = pos.x;
      l.pos.y = pos.y;
      l.pos.z = pos.z;
      l.forward.x = -right.z;
      l.forward.y = 0;
      l.forward.z = right.x;
      l.up.x = 0;
      l.up.y = 1;
      l.up.z = 0;
      this.engine.setListener(l);
    } catch (err) {
      this.report('setListener', err);
    }
  }

  setPaused(paused: boolean): void {
    try {
      this.engine.setPaused(paused);
    } catch (err) {
      this.report('setPaused', err);
    }
    this.guard('director.setPaused', () => this.director?.setPaused(paused), undefined);
  }

  // ---------------------------------------------------------------- composition

  /** Creates the director and every binding module. Call once. */
  bind(game: Game): void {
    if (this.game) return;
    this.game = game;
    try {
      this.bindModules(game);
    } catch (err) {
      this.report('bind', err);
    }
  }

  private bindModules(game: Game): void {
    const engine = this.engine;
    const sfx = this.sfx;
    const on: BusOn = (type, fn) => events.on(type, (e) => {
      if (!engine.gameplayMuted) this.safeHandler(type, fn, e);
    });
    const onAll: BusOn = (type, fn) => events.on(type, (e) => this.safeHandler(type, fn, e));
    const host = this.directorHost(game);
    this.director = this.guard('createMusicDirector', () => createMusicDirector(engine, host, onAll, sfx), null);
    const d1 = this.guard('bindCombatSounds', () => bindCombatSounds(engine, sfx, game, on), null);
    const d2 = this.guard('bindBossSounds', () => bindBossSounds(engine, sfx, game, on), null);
    if (d1) this.disposers.push(d1);
    if (d2) this.disposers.push(d2);
    this.projectiles = this.guard('ProjectileVoices', () => new ProjectileVoices(engine, sfx, game), null);
    this.uiSounds = this.guard('bindUiSounds', () => bindUiSounds(engine, sfx, game, on), null);
    // The director and ambience hear every event (menus keep music and a quiet bed).
    this.ambience = this.guard('Ambience', () => new Ambience(engine, sfx, game, onAll), null);
    // Projectile loops and ambience emitters freeze while paused (engine.onFrame skips then).
    engine.onFrame(this.modulesFrame);
  }

  /** Per frame through `engine.onFrame`: no closures or allocations. */
  private readonly modulesFrame = (dt: number): void => {
    const p = this.projectiles;
    if (p) {
      try {
        p.frame(dt);
      } catch (err) {
        this.report('projectiles.frame', err);
      }
    }
    const a = this.ambience;
    if (a) {
      try {
        a.frame(dt);
      } catch (err) {
        this.report('ambience.frame', err);
      }
    }
  };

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
    this.setPaused(false);
    this.loadAll(info.staffs);
    if (info.boss) this.guard('loadBossScope', () => this.loadBossScope(info.boss!), undefined);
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
    this.guard('loadBossScope', () => this.loadBossScope(boss), undefined);
    this.screen('prefight', { boss });
  }

  /** Back to the main menu from the gauntlet: drop the boss and gauntlet scopes. */
  leaveGauntlet(): void {
    try {
      if (this.bossScope) this.engine.unloadScope(this.bossScope);
      this.bossScope = null;
      this.engine.unloadScope('gauntlet');
    } catch (err) {
      this.report('leaveGauntlet', err);
    }
  }

  /** A UI cue (menus, HUD, online). */
  ui(cue: MenuCue): void {
    this.guard('ui.cue', () => this.uiSounds?.cue(cue), undefined);
  }

  /**
   * Per frame from App: listener from the camera, voices, ducks, then the modules. Allocation-free,
   * never throws, and a no-op before the context exists (nothing could sound).
   */
  frame(dt: number, camera: Camera): void {
    if (!this.engine.ready) return;
    try {
      const l = listenerFromMatrix(camera.matrixWorld.elements, this.listenerScratch);
      // Split screen: the listener sits between the local players (Game.ts), oriented by rig 0.
      if (this.game?.split) {
        l.pos.x = feel.listener.x;
        l.pos.y = feel.listener.y;
        l.pos.z = feel.listener.z;
      }
      this.engine.setListener(l);
      this.engine.frame(dt);
    } catch (err) {
      this.report('frame', err);
    }
    const d = this.director;
    if (d) {
      try {
        d.update(dt);
      } catch (err) {
        this.report('director.update', err);
      }
    }
    const u = this.uiSounds;
    if (u) {
      try {
        u.frame(dt);
      } catch (err) {
        this.report('ui.frame', err);
      }
    }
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

  /** Gesture, visibility and bfcache listeners (once, at construction). */
  private listen(gestures: EventSource | null, doc: (EventSource & { readonly hidden: boolean }) | null, page: EventSource | null): void {
    if (gestures && this.available) {
      const onGesture = (): void => this.unlock();
      for (const t of UNLOCK_EVENTS) gestures.addEventListener(t, onGesture, { capture: true, passive: true });
    }
    if (doc) {
      doc.addEventListener('visibilitychange', () => this.guard('setHidden', () => this.engine.setHidden(!!doc.hidden), undefined));
    }
    if (page) {
      page.addEventListener('pageshow', (e) => {
        if (!(e as PageTransitionEvent).persisted) return;
        // Back from the hub, or any bfcache restore: the page never reloaded, the context may be
        // suspended (or interrupted). Re-sync hidden, then resume (needs no gesture on most
        // browsers; where it does, the next gesture resumes it).
        this.guard('pageshow', () => {
          if (doc) this.engine.setHidden(!!doc.hidden);
          if (this.engine.ready) this.engine.unlock();
        }, undefined);
      });
    }
  }

  /** Swallows a rejection (logged once): no audio promise may surface as an unhandled rejection. */
  private settle(p: Promise<void>, what: string): Promise<void> {
    return p.catch((err: unknown) => this.report(what, err));
  }

  private safeHandler<K extends keyof GameEvents>(type: K, fn: (e: GameEvents[K]) => void, e: GameEvents[K]): void {
    try {
      fn(e);
    } catch (err) {
      this.report(`event:${String(type)}`, err);
    }
  }

  private guard<T>(what: string, fn: () => T, fallback: T): T {
    try {
      return fn();
    } catch (err) {
      this.report(what, err);
      return fallback;
    }
  }

  /** Ambience and Interface volumes: the engine's `setBusVolume` where it has one, else the bus gain. */
  private applyBusVolumes(): void {
    const e = this.engine as WebAudioEngine & { setBusVolume?: (bus: UserVolumeBus, linear: number) => void };
    for (const bus of ['ambience', 'ui'] as const) {
      const g = sliderGain(this.busSliders[bus]);
      if (typeof e.setBusVolume === 'function') e.setBusVolume(bus, g);
      else if (this.engine.ready) this.engine.bus(bus).setGainDb(gainToDb(g));
    }
  }

  /**
   * A caught error: one console.warn per call site (`key`), and at most `WARN_BURST` per
   * `WARN_WINDOW_MS` overall (the rest are counted and summarised). Never throws.
   */
  private report(key: string, err: unknown): void {
    try {
      if (this.warned.has(key)) return;
      this.warned.add(key);
      const now = this.clock();
      if (now - this.warnWindowStart >= WARN_WINDOW_MS) {
        if (this.warnDropped > 0) this.warnSink(`[audio] ${this.warnDropped} more audio errors suppressed`);
        this.warnWindowStart = now;
        this.warnCount = 0;
        this.warnDropped = 0;
      }
      if (this.warnCount >= WARN_BURST) {
        this.warnDropped++;
        return;
      }
      this.warnCount++;
      this.warnSink(`[audio] ${key} failed: ${err instanceof Error ? err.message : String(err)}`);
    } catch {
      /* logging must not throw either */
    }
  }

  /** Informational, dev only (`audioDebug()`): once per key. */
  private logOnce(key: string, msg: string): void {
    if (this.logged.has(key)) return;
    this.logged.add(key);
    if (audioDebug()) console.debug(`[audio] ${msg}`);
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
      // `?audiolog=1` (AUDIO_SPEC §9): the director's `{ t, from, to, reason }` log as `window.__audioLog`.
      if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('audiolog') === '1') {
        Object.defineProperty(window, '__audioLog', {
          configurable: true,
          get: () => {
            try {
              return getDirectorLog();
            } catch {
              return [];
            }
          },
        });
      }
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
