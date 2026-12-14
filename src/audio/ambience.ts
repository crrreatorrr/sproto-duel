/**
 * Per-theme beds and shift layers, fire ring emitter, braziers, pools, springs, vents, ring closing
 * (SOUND_ARCHITECTURE.md §6, §7.4, §11.3). Owned by WP4.
 *
 * - **Bed:** one `amb_<theme>` loop (themes without one, grove and glacier, are silent), crossfaded
 *   on a theme change and levelled per screen (§7.4). The theme follows `arena.theme` on its own, and
 *   `setTheme` loads the `arena:<theme>` scope and unloads the previous one (moonlit stays: menus).
 * - **Match emitters** (mode `match` only): the fire ring as one loop at the ring point nearest the
 *   listener, louder and brighter as the ring closes, with a swell on `suddenDeath` / `fightCap` /
 *   `arenaShift`; the nearest braziers; arena-shift pools and springs; the void arena's sliding blocks.
 * - **One-shots:** shift rumble, vent warn and erupt (per-theme erupt when the manifest has one),
 *   spring heal for a local wizard, ring close.
 *
 * `frame(dt)` is driven by the facade; it does nothing while the engine is paused.
 */
import type { Vector3 } from 'three';
import type { Game } from '../core/Game';
import { CONFIG } from '../config';
import type { AmbienceMode, AudioEngine, BusOn, Disposer, SfxPort, SoundId, SpatialPreset, Vec3Like, VoiceHandle } from './types';

/** Themes with a bed in the manifest. */
export const BED_THEMES = ['moonlit', 'desert', 'void', 'city', 'office', 'volcano'] as const;

/** Bed level per mode (§7.4); null: no bed. Emitters play in `match` only. */
export const AMBIENCE_LEVELS_DB: Record<AmbienceMode, number | null> = {
  off: null,
  menu: -10,
  prefight: -6,
  match: 0,
  results: -14,
};

export const RING_LOOP = 'sfx_fire_ring_loop';
export const RING_CLOSE = 'sfx_fire_ring_close';
export const BRAZIER_LOOP = 'sfx_brazier_loop';
export const SHIFT_RUMBLE = 'sfx_arena_shift_rumble';
export const VENT_WARN = 'sfx_vent_warn';
export const VENT_ERUPT = 'sfx_vent_erupt';
export const SPRING_HEAL = 'sfx_spring_heal';
export const SPRING_LOOP = 'sfx_spring_loop';
export const POOL_LOOP = 'sfx_hazard_pool_loop';
export const MOVER_LOOP = 'sfx_boss_pumpdump_block_slide_loop';

/** A boss arena's own pool loop and vent eruption (§SOUND_MAP "Arena"), by theme. */
export const THEME_SHIFT: Readonly<Record<string, { pool: SoundId; erupt: SoundId }>> = {
  desert: { pool: 'sfx_boss_sahil_quicksand_loop', erupt: 'sfx_boss_sahil_geyser_erupt' },
  void: { pool: 'sfx_boss_pumpdump_liquidation_pit_loop', erupt: 'sfx_boss_pumpdump_gas_vent_erupt' },
  city: { pool: 'sfx_boss_broccoli_toxic_runoff_loop', erupt: 'sfx_boss_broccoli_sewer_steam_erupt' },
  office: { pool: 'sfx_boss_agent_live_wires_loop', erupt: 'sfx_boss_agent_server_meltdown_erupt' },
  volcano: { pool: 'sfx_boss_tinubu_magma_loop', erupt: 'sfx_boss_tinubu_eruption_erupt' },
};

/** Surface footsteps (played by WP3's combatSounds) that live in a theme's scope. */
const THEME_FOOTSTEPS: Readonly<Record<string, SoundId>> = {
  desert: 'sfx_wizard_footstep_sand',
  office: 'sfx_wizard_footstep_tile',
  void: 'sfx_wizard_footstep_metal',
};

/** Ids every arena scope carries (generic shift layers, ring and braziers). */
const SHARED_IDS: readonly SoundId[] = [
  RING_LOOP, RING_CLOSE, BRAZIER_LOOP, SHIFT_RUMBLE, VENT_WARN, VENT_ERUPT, SPRING_HEAL, SPRING_LOOP, POOL_LOOP,
];

/** Tuning (client only). */
export const AMBIENCE_TUNING = {
  bedFadeInMs: 1500,
  bedFadeOutMs: 1500,
  levelRampMs: 800,
  emitterFadeMs: 400,
  /** Height of the ring emitter (the flames' body). */
  ringHeight: 1,
  /** Ring gain and rate when fully closed (sudden-death minimum radius). */
  ringClosedDb: 6,
  ringClosedRate: 1.06,
  /** Transient swell on a close trigger, decaying linearly. */
  swellDb: 4,
  swellSeconds: 2.5,
  braziers: 4,
  pools: 3,
  springs: 1,
  movers: 4,
  /** Sliding block: moving above this speed (m/s) keeps its loop on. */
  moverSpeed: 0.2,
  /** A refused loop (culled, not decoded yet) is tried again after this long. */
  retrySeconds: 1,
} as const;

/** Every id of the `arena:<theme>` scope (§4). */
function themeScopeIds(theme: string): SoundId[] {
  const ids: SoundId[] = [];
  if ((BED_THEMES as readonly string[]).includes(theme)) ids.push(`amb_${theme}`);
  ids.push(...SHARED_IDS);
  const shift = THEME_SHIFT[theme];
  if (shift) ids.push(shift.pool, shift.erupt);
  const step = THEME_FOOTSTEPS[theme];
  if (step) ids.push(step);
  if (theme === 'void') ids.push(MOVER_LOOP);
  return ids;
}

/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = [...new Set(BED_THEMES.flatMap((t) => themeScopeIds(t)))]
  .filter((id) => !Object.values(THEME_FOOTSTEPS).includes(id));

interface Point { key: unknown; pos: Vec3Like }

const dist2 = (a: Vec3Like, b: Vec3Like) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/**
 * Loops at the nearest `max` of a set of points: started (random offset) when a point enters the
 * set, faded out when it leaves, moved when its point moves. Refused starts are retried.
 */
export class PointLoops {
  private readonly voices = new Map<unknown, { h: VoiceHandle | null; at: { x: number; y: number; z: number }; retryAt: number }>();

  constructor(
    private readonly engine: AudioEngine,
    private readonly sfx: SfxPort,
    private readonly max: number,
    private readonly spatial: SpatialPreset,
  ) {}

  get size(): number {
    return this.voices.size;
  }

  /** Keys with a live voice. */
  liveKeys(): unknown[] {
    return [...this.voices].filter(([, v]) => v.h?.alive).map(([k]) => k);
  }

  sync(points: readonly Point[], listener: Vec3Like, id: SoundId | null): void {
    if (!id) {
      this.clear();
      return;
    }
    const chosen = points.length <= this.max
      ? points
      : [...points].sort((a, b) => dist2(a.pos, listener) - dist2(b.pos, listener)).slice(0, this.max);
    const keep = new Set(chosen.map((p) => p.key));
    for (const [key, v] of this.voices) {
      if (keep.has(key)) continue;
      v.h?.stop(AMBIENCE_TUNING.emitterFadeMs);
      this.voices.delete(key);
    }
    const now = this.engine.now();
    // No file (and no placeholder) yet: nothing can sound, so don't ask again every retry.
    if (!this.engine.has(id)) return;
    for (const p of chosen) {
      const v = this.voices.get(p.key);
      if (v?.h?.alive) {
        if (dist2(v.at, p.pos) > 1e-4) {
          v.h.setPosition(p.pos);
          v.at.x = p.pos.x; v.at.y = p.pos.y; v.at.z = p.pos.z;
        }
        continue;
      }
      if (v && now < v.retryAt) continue;
      const len = this.engine.duration(id);
      const h = this.sfx.play(id, {
        pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z },
        spatial: this.spatial,
        loop: true,
        fadeInMs: AMBIENCE_TUNING.emitterFadeMs,
        offset: len ? Math.random() * len : 0,
      });
      this.voices.set(p.key, { h, at: { x: p.pos.x, y: p.pos.y, z: p.pos.z }, retryAt: now + AMBIENCE_TUNING.retrySeconds });
    }
  }

  clear(fadeMs: number = AMBIENCE_TUNING.emitterFadeMs): void {
    for (const v of this.voices.values()) v.h?.stop(fadeMs);
    this.voices.clear();
  }
}

export class Ambience {
  private theme: string | null = null;
  private mode: AmbienceMode = 'off';
  private enabled = true;
  private bed: VoiceHandle | null = null;
  private bedId: SoundId | null = null;
  private bedRetryAt = 0;
  private ring: VoiceHandle | null = null;
  private ringRetryAt = 0;
  private ringDb = 0;
  private ringRate = 1;
  private swell = 0;
  /** Where the ring emitter is (the ring point nearest the listener). */
  readonly ringPos = { x: 0, y: 0, z: 0 };
  readonly braziers: PointLoops;
  readonly pools: PointLoops;
  readonly springs: PointLoops;
  readonly movers: PointLoops;
  private readonly brazierPos: Vector3[] = [];
  private readonly moverLast = new Map<unknown, { x: number; z: number; still: number }>();
  private readonly offs: Disposer[] = [];

  constructor(private readonly engine: AudioEngine, private readonly sfx: SfxPort, private readonly game: Game, on: BusOn) {
    this.braziers = new PointLoops(engine, sfx, AMBIENCE_TUNING.braziers, 'emitter');
    this.pools = new PointLoops(engine, sfx, AMBIENCE_TUNING.pools, 'world');
    this.springs = new PointLoops(engine, sfx, AMBIENCE_TUNING.springs, 'world');
    this.movers = new PointLoops(engine, sfx, AMBIENCE_TUNING.movers, 'world');
    this.offs.push(
      on('suddenDeath', () => this.closeRing()),
      on('fightCap', () => this.closeRing()),
      on('arenaShift', (e) => {
        if (!this.live()) return;
        if (e.stage > 0) this.sfx.play(SHIFT_RUMBLE);
        this.closeRing();
      }),
      on('ventWarn', (e) => {
        if (this.live()) this.sfx.play(VENT_WARN, { pos: e.pos, spatial: 'world' });
      }),
      on('ventErupt', (e) => {
        if (!this.live()) return;
        const own = this.theme ? THEME_SHIFT[this.theme]?.erupt : undefined;
        const id = (own && this.engine.isLoaded(own) ? own : null) ?? VENT_ERUPT;
        this.sfx.play(id, { pos: e.pos, spatial: 'world' });
      }),
      on('springHeal', (e) => {
        if (this.live() && this.game.localSeats.some((i) => this.game.wizards[i] === e.wizard)) this.sfx.play(SPRING_HEAL);
      }),
    );
  }

  /** The arena theme changed: crossfade the bed and swap the `arena:<theme>` scope. */
  setTheme(theme: string): void {
    if (theme === this.theme) return;
    const prev = this.theme;
    this.theme = theme;
    void this.engine.loadScope(`arena:${theme}`, this.scopeIds(theme));
    if (prev && prev !== 'moonlit') this.engine.unloadScope(`arena:${prev}`);
    // Theme-specific emitters (pool ids, movers) restart with the new theme.
    this.pools.clear();
    this.movers.clear();
    this.moverLast.clear();
    this.applyBed();
  }

  setMode(m: AmbienceMode): void {
    if (m === this.mode) return;
    this.mode = m;
    if (m !== 'match') this.stopEmitters(m === 'results' ? 1000 : AMBIENCE_TUNING.emitterFadeMs);
    this.applyBed();
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    if (!on) this.stopEmitters();
    this.applyBed();
  }

  get currentMode(): AmbienceMode {
    return this.mode;
  }

  get currentTheme(): string | null {
    return this.theme;
  }

  /** The bed voice playing now (tests, QA). */
  get bedVoice(): VoiceHandle | null {
    return this.bed;
  }

  get ringVoice(): VoiceHandle | null {
    return this.ring;
  }

  /** Current ring gain offset (dB): closing plus swell. */
  get ringGainDb(): number {
    return this.ringDb;
  }

  frame(dt: number): void {
    if (this.engine.paused) return;
    const arenaTheme = this.game.arena?.theme;
    if (arenaTheme && arenaTheme !== this.theme) this.setTheme(arenaTheme);
    // A bed that could not start yet (still decoding) is tried again.
    if (this.wantBed() && this.bedId && !this.bed?.alive && this.engine.now() >= this.bedRetryAt) this.startBed();
    if (!this.enabled || this.mode !== 'match') return;
    const listener = this.engine.listener().pos;
    this.updateRing(dt, listener);
    this.updateBraziers(listener);
    this.updateShifts(listener);
    this.updateMovers(dt, listener);
  }

  /** Ids of the `arena:<theme>` scope (§4). */
  scopeIds(theme: string): SoundId[] {
    return themeScopeIds(theme);
  }

  dispose(): void {
    for (const off of this.offs.splice(0)) off();
    this.stopEmitters(0);
    this.bed?.stop(0);
    this.bed = null;
  }

  // ---------------------------------------------------------------- bed

  private wantBed(): boolean {
    return this.enabled && AMBIENCE_LEVELS_DB[this.mode] !== null && this.bedId !== null;
  }

  private applyBed(): void {
    const id = this.theme && (BED_THEMES as readonly string[]).includes(this.theme) && this.engine.has(`amb_${this.theme}`) ? `amb_${this.theme}` : null;
    const level = AMBIENCE_LEVELS_DB[this.mode];
    if (id !== this.bedId || !this.enabled || level === null) {
      this.bed?.stop(AMBIENCE_TUNING.bedFadeOutMs);
      this.bed = null;
    }
    this.bedId = id;
    if (!this.wantBed()) return;
    if (this.bed?.alive) this.bed.setGainDb(level!, AMBIENCE_TUNING.levelRampMs);
    else this.startBed();
  }

  private startBed(): void {
    const id = this.bedId!;
    const len = this.engine.duration(id);
    this.bed = this.sfx.play(id, {
      loop: true,
      gainDb: AMBIENCE_LEVELS_DB[this.mode] ?? 0,
      fadeInMs: AMBIENCE_TUNING.bedFadeInMs,
      offset: len ? Math.random() * len : 0,
      noGainJitter: true,
    });
    this.bedRetryAt = this.engine.now() + AMBIENCE_TUNING.retrySeconds;
  }

  // ---------------------------------------------------------------- emitters

  /** One-shots and swells only sound in a live match (not the menus' attract duel). */
  private live(): boolean {
    return this.enabled && this.mode === 'match' && !this.engine.gameplayMuted;
  }

  private closeRing(): void {
    if (!this.live()) return;
    this.sfx.play(RING_CLOSE);
    this.swell = AMBIENCE_TUNING.swellDb;
  }

  private stopEmitters(fadeMs: number = AMBIENCE_TUNING.emitterFadeMs): void {
    this.ring?.stop(fadeMs);
    this.ring = null;
    this.swell = 0;
    this.braziers.clear(fadeMs);
    this.pools.clear(fadeMs);
    this.springs.clear(fadeMs);
    this.movers.clear(fadeMs);
    this.moverLast.clear();
  }

  private updateRing(dt: number, listener: Vec3Like): void {
    const arena = this.game.arena;
    const r = arena.fireRadius;
    const len = Math.hypot(listener.x, listener.z);
    const dx = len > 1e-3 ? listener.x / len : 0;
    const dz = len > 1e-3 ? listener.z / len : 1;
    this.ringPos.x = dx * r;
    this.ringPos.y = AMBIENCE_TUNING.ringHeight;
    this.ringPos.z = dz * r;
    const base = CONFIG.arena.fireRadius;
    const min = CONFIG.arena.suddenDeathMinRadius;
    const closed = Math.min(1, Math.max(0, (base - r) / Math.max(0.001, base - min)));
    this.swell = Math.max(0, this.swell - (AMBIENCE_TUNING.swellDb / AMBIENCE_TUNING.swellSeconds) * dt);
    const db = AMBIENCE_TUNING.ringClosedDb * closed + this.swell;
    const rate = 1 + (AMBIENCE_TUNING.ringClosedRate - 1) * closed;
    if (!this.ring?.alive) {
      if (this.engine.now() < this.ringRetryAt) return;
      this.ringRetryAt = this.engine.now() + AMBIENCE_TUNING.retrySeconds;
      const length = this.engine.duration(RING_LOOP);
      this.ring = this.sfx.play(RING_LOOP, {
        pos: { ...this.ringPos },
        spatial: 'world',
        loop: true,
        gainDb: db,
        rate,
        fadeInMs: 800,
        offset: length ? Math.random() * length : 0,
      });
      this.ringDb = db;
      this.ringRate = rate;
      return;
    }
    this.ring.setPosition(this.ringPos);
    if (Math.abs(db - this.ringDb) > 0.05) {
      this.ringDb = db;
      this.ring.setGainDb(db, 120);
    }
    if (Math.abs(rate - this.ringRate) > 0.004) {
      this.ringRate = rate;
      this.ring.setRate(rate, 200);
    }
  }

  private updateBraziers(listener: Vec3Like): void {
    const arena = this.game.arena;
    if (typeof arena.brazierPositions !== 'function') return;
    const list = arena.brazierPositions(this.brazierPos);
    this.braziers.sync(list.map((pos, i) => ({ key: i, pos })), listener, BRAZIER_LOOP);
  }

  private updateShifts(listener: Vec3Like): void {
    const features = this.game.shifts?.features ?? [];
    const pools: Point[] = [];
    const springs: Point[] = [];
    for (const f of features) {
      const p = { key: f, pos: { x: f.x, y: 0.2, z: f.z } };
      if (f.kind === 'pool') pools.push(p);
      else if (f.kind === 'spring') springs.push(p);
    }
    const own = this.theme ? THEME_SHIFT[this.theme]?.pool : undefined;
    const poolId = own && this.engine.isLoaded(own) ? own : POOL_LOOP;
    this.pools.sync(pools, listener, poolId);
    this.springs.sync(springs, listener, SPRING_LOOP);
  }

  private updateMovers(dt: number, listener: Vec3Like): void {
    if (this.theme !== 'void' || dt <= 0) {
      if (this.movers.size) this.movers.clear();
      return;
    }
    const moving: Point[] = [];
    for (const p of this.game.arena.movingCover ?? []) {
      const last = this.moverLast.get(p);
      const { x, z } = p.position;
      if (last) {
        const speed = Math.hypot(x - last.x, z - last.z) / dt;
        last.still = speed > AMBIENCE_TUNING.moverSpeed ? 0 : last.still + dt;
        last.x = x;
        last.z = z;
        // A short hold so a block easing into its end stop does not flutter.
        if (last.still < 0.15) moving.push({ key: p, pos: { x, y: 0.5, z } });
      } else {
        this.moverLast.set(p, { x, z, still: 1 });
      }
    }
    this.movers.sync(moving, listener, MOVER_LOOP);
  }
}
