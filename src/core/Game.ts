import * as THREE from 'three';
import { CONFIG, type Difficulty } from '../config';
import { AssetLoader } from '../assets/AssetLoader';
import { peekSavedStaff } from '../staff/loadout';
import { MODELS, type ModelKey } from '../assets/manifest';
import { bossFighters, type BossDef, type BossPartner } from '../campaign/levels';
import { BossStages } from '../campaign/BossStages';
import { Arena } from '../arena/Arena';
import { ArenaShifts } from '../arena/ArenaShifts';
import { FireRing } from '../arena/FireRing';
import { GoldenTickets } from '../arena/GoldenTickets';
import { LifePacks } from '../arena/LifePacks';
import { CameraRig } from '../camera/CameraRig';
import { Effects } from '../fx/Effects';
import { Physics } from '../physics/Physics';
import { PlayerController } from '../player/PlayerController';
import type { IntentSource } from '../input/IntentSource';
import type { GamepadInput } from './Gamepad';
import { Renderer } from '../render/Renderer';
import { SpellSystem } from '../spells/SpellSystem';
import { DamageNumbers, type PopupStyle } from '../ui/DamageNumbers';
import { Wizard } from '../wizard/Wizard';
import { WizardVisual } from '../wizard/WizardVisual';
import { events } from './events';
import { SimDriver } from './SimDriver';
import type { SimEvent, SimSetup } from '../sim-core';
import type { Match } from './Match';
import { feel } from './feel';
import { Input } from './Input';
import { createFrameLoop } from './crash';

/** Anything that drives a wizard from inside the fixed tick (AI, training dummy). */
export interface TickController {
  update(dt: number): void;
  reset?(): void;
}

const tmp = new THREE.Vector3();
const tmpEye = new THREE.Vector3();
const tmpColor = new THREE.Color();
const FADE = CONFIG.camera.bossFade;

/** Every stage model a gauntlet boss (and its partner) can wear: load them before dressing it. */
export function bossModelKeys(boss: BossDef): ModelKey[] {
  const keys: ModelKey[] = [];
  for (const def of bossFighters(boss)) for (const st of def.stages) if (!keys.includes(st.model)) keys.push(st.model);
  return keys;
}

/** The standing wizard in `list` nearest `from`, or null if all are down. */
export function nearestStanding(from: Wizard, list: readonly Wizard[]): Wizard | null {
  let best: Wizard | null = null;
  let bestD = Infinity;
  for (const w of list) {
    if (!w.alive) continue;
    const d = w.pos.distanceToSquared(from.pos);
    if (d < bestD) {
      bestD = d;
      best = w;
    }
  }
  return best;
}

export class Game {
  readonly renderer: Renderer;
  readonly input: Input;
  readonly rig: CameraRig;
  readonly arena: Arena;
  readonly fx: Effects;
  readonly fire: FireRing;
  readonly spells: SpellSystem;
  /**
   * Every wizard in the fight, the single source of truth (SpellSystem holds this same array).
   * [player, enemy], plus `partner` while a double fight is on. Mutated in place, never replaced.
   */
  readonly wizards: Wizard[];
  readonly player: Wizard;
  /** The rival (index 1, side 1): the Quick Duel opponent or the campaign boss. */
  readonly enemy: Wizard;
  /**
   * A double fight's second boss (index 2, side 1), created once. Only in `wizards` (and solid and
   * visible) while the current boss has a `partner`; otherwise parked. See setupPartner.
   */
  readonly partner: Wizard;
  /** The player's opponents in this fight, alive or not: [enemy], or [enemy, partner]. Mutated in place. */
  readonly enemies: Wizard[];
  /** Seat 0's local human (keyboard + mouse and the active pad). Also `controllers[0]`. */
  readonly playerController: PlayerController;
  /**
   * What drives each seat, by wizard index: [player, rival, partner]. Seat 0 is `playerController`;
   * seat 1 is null in single player (the AI runs through `enemyController`), a second local human
   * in Local Versus, or a RemoteSource on an online host. Local sources get `frame()` per rendered
   * frame, every source `tick()` per fixed tick.
   */
  readonly controllers: (IntentSource | null)[] = [];
  /** Seats with a camera and a view on this screen: [0], or [0, 1] in Local Versus. */
  readonly localSeats: number[] = [0];
  /** One camera rig per local seat (rigs[i] follows wizards[localSeats[i]]). rigs[0] is `rig`. */
  readonly rigs: CameraRig[] = [];
  /** Pads owned by extra local seats: polled and ended every frame like Input's own pad. */
  readonly extraPads: GamepadInput[] = [];
  readonly popups: DamageNumbers;
  /** Split-screen popup layers (left, right), built on first use; `popups` is hidden meanwhile. */
  private splitPopups: DamageNumbers[] = [];
  /** Golden-ticket pickups (mana boost). Match enables spawning during the fight phase. */
  readonly tickets: GoldenTickets;
  /** Life packs (health pickups, Boss Gauntlet only): Match enables them during a gauntlet fight. */
  readonly lifePacks: LifePacks;
  /** Each boss stage reshapes the arena: hazard pools, a healing spring, erupting vents (src/arena/ArenaShifts.ts). */
  readonly shifts: ArenaShifts;
  /** Drives the enemies inside the fixed tick (App: the rival's AI, and the partner's in a double fight). */
  enemyController: TickController | null = null;
  /** The app's long-lived AI controllers (rival, partner, menu duel): the QA sandbox mutes them while a scenario runs. */
  readonly residentBrains: { muted: boolean }[] = [];
  /** The campaign boss the rival is dressed as, or null for the default rival. */
  boss: BossDef | null = null;
  /** The boss's three in-round stages (evolution, stage looks and attacks). Idle without a boss. */
  readonly stages: BossStages;
  /** The partner's own stages, keyed to its own health bar. Idle outside a double fight. */
  readonly partnerStages: BossStages;
  private enemyLook = 'rival';
  private partnerLook = '';

  /** False while paused or in menus: the simulation doesn't advance. */
  simulating = true;
  /** Player input is read only while true. */
  playerControl = true;
  /** When true (countdowns, round end) nobody can move or cast; the camera still turns. */
  actionsLocked = false;
  /** Set by the QA harness: match flow and other tick hooks stay out of scenario runs. */
  qaMode = false;
  /**
   * True for the whole of a QA sandbox (scenarios, soaks), even while a scenario lets the match
   * flow run (qaMode off): transformation cinematics stay headless unless a scenario asks for them.
   */
  inSandbox = false;
  /**
   * Plays boss transformations as cinematics (App's BossCinematic). While it is `live` (a gauntlet
   * fight being played, not QA or a soak) BossStages leaves the light show to it.
   */
  presenter: { readonly live: boolean } | null = null;
  /**
   * Time scale a cinematic applies to the simulation, on top of hit-stop and slow-mo: 1 normal, 0
   * frozen (no ticks: nobody moves, casts, burns or takes damage). Below 1 the player's input is
   * ignored, and effects (particles, flashes, rings) run on real time so the cinematic stays alive.
   */
  cinematicScale = 1;
  /** Takes over the camera each frame after the rig has placed it (BossCinematic), or null. */
  director: ((realDt: number) => void) | null = null;
  /**
   * Extra things a warm-up should draw (BossCinematic's glow shells): called with the roots of the
   * warm looks just before the offscreen draw, returns the undo.
   */
  readonly warmHooks: ((looks: readonly THREE.Object3D[]) => () => void)[] = [];
  /** What the last warm-up covered (fightKey); a change runs one before the next frame is drawn. */
  private warmKey = '';
  /**
   * One hidden copy of every boss stage model warmed so far (out of the scene except while a warm-up
   * draws it): its materials keep their programs compiled and its textures uploaded for the
   * session, so a stage swap mid-fight never compiles or uploads anything.
   */
  private readonly warmLooks = new Map<ModelKey, WizardVisual>();
  /** Programs the last warm-up compiled, how long it took (ms) and what it covered (QA). */
  readonly lastWarmUp = { programs: 0, ms: 0, key: '' };
  /** Total simulated time. */
  simTime = 0;
  /** Fixed ticks run so far (net intent frames and snapshots are stamped with it). */
  simTick = 0;
  /**
   * Online play: hit-stop, slow-mo and cinematics scale only rendering and effects, never the sim
   * accumulator, so sim time tracks wall-clock time (and the peer's input ticks).
   */
  fixedTimeScale = false;
  /**
   * 'local': the whole sim runs here (single player, Local Versus). 'host': the same, for an online
   * match (it also streams snapshots). 'replica': an online guest: no gameplay runs, the state comes
   * from the host's snapshots, and `replicaHooks` run per tick instead (sampling local input).
   */
  role: 'local' | 'host' | 'replica' = 'local';
  /** Per fixed tick on a replica, in place of the simulation. */
  readonly replicaHooks: ((dt: number, simTick: number) => void)[] = [];
  /**
   * The deterministic sim running the current match (src/sim-core via SimDriver), or null: QA
   * sandboxes and online replicas run without one. While it is set the sim is the source of truth
   * and the game's own gameplay code only presents it.
   */
  sim: SimDriver | null = null;
  /** Matches run on the sim (off only for tools that need the legacy engine). */
  useSim = true;
  /** The match flow (set by Match's constructor). */
  match: Match | null = null;
  /** Online host: the seed and staffs from START, and the wizards by network seat. */
  simSeed: number | null = null;
  simStaffs: (string | null)[] | null = null;
  /** The reward spells the player has earned (App: the campaign save), without god mode's extras. */
  simLearned: string[] | null = null;
  simSeats: Wizard[] | null = null;
  /** Quick Duel: the rival profile the player chose (App, from Settings). */
  simDifficulty: Difficulty = 'normal';
  /** Gauntlet extras a SimDriver hands over (boss powers, reward spells, shifts, life packs). */
  presentSimEvent: ((e: SimEvent, pos: THREE.Vector3, w: Wizard | null, o: Wizard | null) => void) | null = null;

  /** Start a match on the sim (Match.startMatch). Seats default to [player, rival, partner]. */
  startSim(setup: SimSetup): SimDriver {
    const seats = this.simSeats ?? [this.player, this.enemy, this.partner];
    this.sim = new SimDriver(this, setup, seats);
    return this.sim;
  }

  stopSim(): void {
    this.sim = null;
    this.checkpointReady = false;
  }

  /** The Practice tutorial is running (the HUD drops the round furniture). */
  practice = false;
  /** A knockout now would restart the boss stage instead of ending the fight (SimDriver, from the sim). */
  checkpointReady = false;

  /** The sim restarted a boss stage at a checkpoint: clear effects and popups, and look behind the player. */
  onSimCheckpoint(packs: number): void {
    // The hearts and the pack on the floor follow the sim: `packs` spent ones are back.
    this.lifePacks.restore(packs);
    this.fx.clear();
    this.popups.clear();
    feel.reset();
    this.rig.snap(this.player.pos, this.player.facing);
  }

  /** The sim began a round: clear the arena's leftovers and look behind the player, as Match.startRound did. */
  onSimRoundIntro(): void {
    this.resetArena();
    for (const w of this.wizards) w.visual.celebrate = false;
    this.rig.snap(this.player.pos, this.player.facing);
    if (this.split) this.rigs[1].snap(this.wizards[this.localSeats[1]].pos, this.wizards[this.localSeats[1]].facing);
  }

  /** Smoothed frame stats for the QA harness / perf overlay. */
  readonly perf = { fps: 0, frameMs: 0, worstMs: 0, frames: 0 };

  private accumulator = 0;
  private lastTime = 0;
  /** How long the last rendered frame really took (s). What moves the game is never more than 0.1. */
  frameTime = 0;
  private renderTime = 0;
  private readonly tickHooks: ((dt: number) => void)[] = [];
  private readonly frameHooks: ((realDt: number, alpha: number) => void)[] = [];

  static async create(container: HTMLElement, ui: HTMLElement): Promise<Game> {
    const [physics, assets] = await Promise.all([Physics.create(), (async () => {
      const a = new AssetLoader();
      // Only the equipped staff blocks boot; the rest load when something equips them. The hub
      // account (and its relics) is not known yet: guess from the saved choice, checking nothing,
      // and App loads the account's own staff if it differs.
      await a.loadAll(undefined, [peekSavedStaff()]);
      return a;
    })()]);
    return new Game(container, ui, physics, assets);
  }

  private constructor(
    container: HTMLElement,
    readonly ui: HTMLElement,
    readonly physics: Physics,
    readonly assets: AssetLoader,
  ) {
    this.renderer = new Renderer(container);
    const scene = this.renderer.scene;
    this.input = new Input(this.renderer.canvas);
    this.rig = new CameraRig(this.renderer.camera);
    this.arena = new Arena(scene, physics, assets);
    this.fx = new Effects(scene);
    this.fire = new FireRing(scene, this.fx);
    this.arena.attach(this.fire);

    const makeWizard = (index: 0 | 1 | 2) => {
      const team = CONFIG.teams[index === 0 ? 0 : 1];
      const modelKey = index === 0 ? 'wizardPlayer' : 'wizardRival';
      const visual = new WizardVisual(team, assets.instantiate(modelKey), MODELS[modelKey]);
      scene.add(visual.root);
      return new Wizard(index, index === 0 ? 0 : 1, team, team.name, visual, physics);
    };
    this.player = makeWizard(0);
    this.enemy = makeWizard(1);
    this.partner = makeWizard(2);
    this.wizards = [this.player, this.enemy];
    this.enemies = [this.enemy];
    feel.local = this.player;

    this.spells = new SpellSystem(scene, physics, this.fx, this.wizards, this.arena);
    this.tickets = new GoldenTickets(scene, physics, this.fx, this.wizards, this.arena, assets);
    this.lifePacks = new LifePacks(scene, physics, this.fx, this.player, this.enemies, this.tickets, this.arena, () => this.furthestStage(), assets);
    this.shifts = new ArenaShifts(scene, this);
    this.playerController = new PlayerController(this.input, this.rig, this.player, physics, () => this.enemies);
    this.controllers.push(this.playerController, null, null);
    this.rigs.push(this.rig);
    this.popups = new DamageNumbers(ui, this.renderer.camera);
    this.stages = new BossStages(this, this.enemy, this.player);
    this.partnerStages = new BossStages(this, this.partner, this.player);
    this.parkPartner();

    const syncPointScale = () => {
      this.fx.setPointScale(this.renderer.pointScale);
      this.arena.setPointScale(this.renderer.pointScale);
    };
    this.renderer.onResize(syncPointScale);
    syncPointScale();

    this.bindPopups();
    this.spawnWizards();
  }

  private dustTimer = 0;
  /** Sim time of each wizard's last IMMUNE popup (rate limit). */
  private readonly immunePopupAt = new Map<Wizard, number>();

  private bindPopups(): void {
    events.on('dodge', (e) => this.fx.roll(e.wizard.pos, e.wizard.dodgeDir, e.wizard.staff?.trailColor || e.wizard.team.spell));
    events.on('jump', (e) => this.fx.dust(tmp.set(e.pos.x, e.pos.y + 0.1, e.pos.z), 2, 0.5));
    events.on('land', (e) => this.fx.dust(tmp.set(e.pos.x, e.pos.y + 0.1, e.pos.z), Math.round(2 + e.speed * 0.6), 1.1));
    events.on('damage', (e) => {
      if ((e.target.immune || e.target.evolving) && e.amount <= 0) {
        // Rate-limited per target: bursts and the fire ring would otherwise stack them illegibly.
        const last = this.immunePopupAt.get(e.target) ?? -1e9;
        if (this.simTime - last >= CONFIG.ui.immunePopupInterval) {
          this.immunePopupAt.set(e.target, this.simTime);
          this.spawnPopup(e.target.chest(tmp), 'IMMUNE', 'block');
        }
        return;
      }
      const other = e.kind === 'fire' || e.kind === 'scorch' || e.kind === 'toxic' || e.kind === 'pool' ? 'burn' : 'dmg';
      const big = e.amount >= 15 ? 'dmgBig' : other;
      const text = String(Math.round(e.amount));
      if (!this.split) {
        this.popups.spawn(e.target.chest(tmp), text, e.target === this.player ? 'dmgSelf' : big);
        return;
      }
      // Split-screen: each half styles the hit from its own seat's point of view.
      this.splitPopups.forEach((layer, i) => layer.spawn(e.target.chest(tmp), text, e.target === this.wizards[this.localSeats[i]] ? 'dmgSelf' : big));
    });
    events.on('callout', (e) => this.spawnPopup(e.pos, e.text, e.style));
    events.on('ticketPickup', (e) => this.spawnPopup(e.wizard.chest(tmp), '+MANA', e.wizard === this.player ? 'mana' : 'manaFoe'));
  }

  /** A popup in every view on screen. */
  spawnPopup(pos: THREE.Vector3, text: string, style: PopupStyle): void {
    if (!this.split) this.popups.spawn(pos, text, style);
    else for (const layer of this.splitPopups) layer.spawn(pos, text, style);
  }

  /** Two local players on split-screen (Local Versus). */
  get split(): boolean {
    return this.localSeats.length > 1;
  }

  /**
   * Local Versus split-screen on (P1 left following seat 0, P2 right following seat 1) or off.
   * The caller sets controllers[1]. Builds the second rig, camera, composer and popup layers on
   * first use. See Renderer.setViews for what split-screen changes in rendering.
   */
  setSplit(on: boolean): void {
    if (on === this.split) return;
    const V = CONFIG.versus;
    if (on) {
      if (this.rigs.length < 2) this.rigs.push(new CameraRig(this.renderer.secondCamera));
      this.rigs[1].sensitivity = this.rig.sensitivity;
      this.rigs[1].invertY = false;
      this.localSeats.splice(0, this.localSeats.length, 0, 1);
      feel.locals.add(this.enemy);
      this.renderer.setViews(2);
      if (!this.splitPopups.length) {
        this.splitPopups = [
          new DamageNumbers(this.ui, this.renderer.camera, 24, { x: 0, w: 0.5 }),
          new DamageNumbers(this.ui, this.renderer.secondCamera, 24, { x: 0.5, w: 0.5 }),
        ];
      }
      for (const layer of this.splitPopups) layer.setVisible(true);
      this.popups.setVisible(false);
      for (const r of this.rigs) r.baseFov = V.fov;
      this.rigs[1].snap(this.enemy.pos, Math.PI);
    } else {
      this.localSeats.splice(0, this.localSeats.length, 0);
      feel.local = this.player;
      this.renderer.setViews(1);
      for (const layer of this.splitPopups) layer.setVisible(false);
      this.popups.setVisible(true);
      for (const r of this.rigs) r.baseFov = CONFIG.camera.fov;
    }
    // Both wizards are normal size: nobody fades in split-screen (see updateOcclusionFade).
    for (const w of this.wizards) w.visual.setFade(1, 1);
  }

  private readonly fireDamage = (w: Wizard, amount: number, point: THREE.Vector3) => {
    this.spells.dealDamage(w, null, amount, point, 'fire');
  };

  /** Clear every spell, effect and popup and restore pillars and the fire ring. */
  resetArena(): void {
    this.spells.clear();
    this.tickets.clear();
    this.lifePacks.clearPack();
    this.arena.reset();
    this.shifts.clear();
    this.fx.clear();
    this.popups.clear();
    for (const layer of this.splitPopups) layer.clear();
    feel.reset();
    this.accumulator = 0;
    this.stages.reset();
    this.partnerStages.reset();
  }

  /**
   * Dress the rival as a campaign boss (name, palette, model, max health, damage), or restore the
   * default rival with `null`. The AI profile and arena theme are set by the caller (App).
   */
  setupEnemy(boss: BossDef | null): void {
    const e = this.enemy;
    const team = boss ? boss.palette : CONFIG.teams[1];
    const modelKey: ModelKey = boss ? boss.model : 'wizardRival';
    this.boss = boss;
    e.team = team;
    e.name = boss ? boss.name : team.name;
    e.maxHealth = boss ? boss.stageHealth[0] : CONFIG.wizard.maxHealth;
    e.health = Math.min(e.health, e.maxHealth);
    e.damageMultiplier = boss?.damageMultiplier ?? 1;
    e.speedMultiplier = boss?.speed ?? 1;
    this.spells.pool.setTeamPalette(e.index, team);
    // The boss throws its objects (rugs, phones, bullets...); the default rival casts orbs.
    e.skins = boss ? boss.skins : null;
    this.spells.pool.prepareSkins(e.index, e.skins);
    const look = boss ? boss.id : 'rival';
    if (look !== this.enemyLook) {
      this.enemyLook = look;
      e.visual.setAppearance(team, this.assets.instantiate(modelKey), MODELS[modelKey], boss ? boss.id : 'wizard');
    }
    this.stages.setBoss(boss);
    this.setupPartner(boss?.partner ?? null);
  }

  /** A double fight is on: the partner is in `wizards` and `enemies`. */
  get partnerActive(): boolean {
    return this.enemies.length > 1;
  }

  /**
   * How far the fight has come: every boss's stage plus one per boss knocked out. It changes on
   * every transformation and KO (the gauntlet's stage cap restarts then).
   */
  fightProgress(): number {
    let n = 0;
    for (const w of this.enemies) n += (this.stagesOf(w)?.stage ?? 0) + (w.alive ? 0 : 1);
    return n;
  }

  /** The furthest stage (0..2) any boss of this fight has reached (life packs unlock one per stage). */
  furthestStage(): number {
    return this.partnerActive ? Math.max(this.stages.stage, this.partnerStages.stage) : this.stages.stage;
  }

  /** The stages driving boss wizard `w` (the rival's or the partner's), or null for anyone else. */
  stagesOf(w: Wizard): BossStages | null {
    return w === this.enemy ? this.stages : w === this.partner ? this.partnerStages : null;
  }

  /**
   * Dress the partner as a double fight's second boss and bring it into the fight (`def`), or park
   * it (`null`). Called by setupEnemy with the boss's `partner`; public so QA can bench it.
   * Parked: out of `wizards`/`enemies`, collider disabled, visual hidden, nothing in flight.
   */
  setupPartner(def: BossPartner | null): void {
    const w = this.partner;
    if (!def) {
      this.partnerStages.setBoss(null);
      this.parkPartner();
      return;
    }
    w.team = def.palette;
    w.name = def.name;
    w.maxHealth = def.stageHealth[0];
    w.damageMultiplier = def.damageMultiplier;
    w.speedMultiplier = def.speed ?? 1;
    w.setHitbox(def.hitbox.radius, def.hitbox.height);
    this.spells.pool.setTeamPalette(w.index, def.palette);
    w.skins = def.skins;
    this.spells.pool.prepareSkins(w.index, w.skins);
    if (this.partnerLook !== def.id) {
      this.partnerLook = def.id;
      const key = def.stages[0].model;
      w.visual.setAppearance(def.palette, this.assets.instantiate(key), MODELS[key], def.id);
    }
    if (!this.partnerActive) {
      this.wizards.push(w);
      this.enemies.push(w);
      w.setEnabled(true);
      w.resetForRound(false);
      w.resetStats();
      w.visual.root.visible = true;
      const [x, z, facing] = this.spawnSpot(w);
      w.spawn(x, z, facing);
    }
    w.health = Math.min(w.health, w.maxHealth);
    this.partnerStages.setBoss(def);
  }

  private parkPartner(): void {
    const w = this.partner;
    const i = this.wizards.indexOf(w);
    if (i >= 0) this.wizards.splice(i, 1);
    const j = this.enemies.indexOf(w);
    if (j >= 0) this.enemies.splice(j, 1);
    this.spells.releaseOwned(w);
    // Free its object looks (phones, pigs...): nothing of its is in flight any more.
    this.spells.pool.prepareSkins(w.index, null);
    w.setEnabled(false);
    w.visual.root.visible = false;
    // It may be wearing a later stage's model (parked mid-fight): dress it afresh next time, in stage 1's.
    this.partnerLook = '';
  }

  /** God mode's stats are held off the player (App: the menus' background duel); see holdGodMode. */
  get godHeld(): boolean {
    return this.godHold;
  }
  private godHold = false;

  /**
   * God mode for the player (CONFIG.debug): no damage taken, unlimited mana, extra damage and clash
   * power. While held (holdGodMode) the flag changes but the player keeps stock stats.
   */
  setGodMode(on: boolean): void {
    CONFIG.debug.godMode = on;
    this.applyGodStats();
  }

  /**
   * Hold god mode's stats off the player (true: stock stats whatever CONFIG.debug.godMode says, for
   * the menus' background duel) or give them back (false: a match starts).
   */
  holdGodMode(held: boolean): void {
    this.godHold = held;
    this.applyGodStats();
  }

  private applyGodStats(): void {
    const D = CONFIG.debug;
    const on = D.godMode && !this.godHold;
    const p = this.player;
    p.immune = on;
    p.infiniteMana = on;
    p.noCooldowns = on;
    if (on) p.mana = CONFIG.wizard.maxMana;
    p.damageMultiplier = on ? D.godPowerMultiplier : 1;
    p.clashPowerMultiplier = on ? D.godClashMultiplier : 1;
  }

  /**
   * Give every wizard default combat stats, and suspend boss stages, until the returned function is
   * called (QA scenarios assume stock health and damage, whatever boss or god mode is active).
   */
  useDefaultStats(): () => void {
    const saved = this.wizards.map((w) => ({
      w, max: w.maxHealth, mult: w.damageMultiplier, spellK: w.spellDamageScale, speed: w.speedMultiplier, clash: w.clashPowerMultiplier, immune: w.immune, mana: w.infiniteMana, cds: w.noCooldowns, ultk: w.ultChargeMultiplier,
      learned: [...w.learned],
    }));
    for (const w of this.wizards) {
      w.maxHealth = CONFIG.wizard.maxHealth;
      w.damageMultiplier = w.spellDamageScale = w.speedMultiplier = w.clashPowerMultiplier = w.ultChargeMultiplier = 1;
      w.immune = w.infiniteMana = w.noCooldowns = false;
      // No reward spells either (a scenario that wants some sets them).
      w.learned.clear();
    }
    const stagesSuspended = this.stages.suspended;
    const partnerSuspended = this.partnerStages.suspended;
    this.stages.suspended = this.partnerStages.suspended = true;
    return () => {
      for (const s of saved) {
        s.w.maxHealth = s.max;
        s.w.health = Math.min(s.w.health, s.max);
        s.w.damageMultiplier = s.mult;
        s.w.spellDamageScale = s.spellK;
        s.w.speedMultiplier = s.speed;
        s.w.clashPowerMultiplier = s.clash;
        s.w.ultChargeMultiplier = s.ultk;
        s.w.immune = s.immune;
        s.w.infiniteMana = s.mana;
        s.w.noCooldowns = s.cds;
        s.w.learned.clear();
        for (const id of s.learned) s.w.learned.add(id);
      }
      this.stages.suspended = stagesSuspended;
      this.partnerStages.suspended = partnerSuspended;
    };
  }

  /**
   * Spawn mark (x, z, facing) for `w`: the player and the rival face each other across the arena;
   * in a double fight the two bosses stand side by side, CONFIG.campaign.duo.spawnSpacing apart.
   */
  spawnSpot(w: Wizard): [number, number, number] {
    const d = CONFIG.arena.spawnDistance / 2;
    if (w.side === 0) return [0, -d, 0];
    const half = this.partnerActive ? CONFIG.campaign.duo.spawnSpacing / 2 : 0;
    return [w === this.partner ? -half : half, d, Math.PI];
  }

  /** Put every wizard on its spawn mark, facing the other side. */
  spawnWizards(): void {
    for (const w of this.wizards) {
      const [x, z, facing] = this.spawnSpot(w);
      w.spawn(x, z, facing);
      w.aimPoint.set(x, 1.2, -z);
    }
    this.physics.step();
    this.rig.snap(this.player.pos, 0);
    if (this.split) this.rigs[1].snap(this.wizards[this.localSeats[1]].pos, Math.PI);
  }

  onTick(fn: (dt: number) => void): void {
    this.tickHooks.push(fn);
  }

  offTick(fn: (dt: number) => void): void {
    const i = this.tickHooks.indexOf(fn);
    if (i >= 0) this.tickHooks.splice(i, 1);
  }

  onFrame(fn: (realDt: number, alpha: number) => void): void {
    this.frameHooks.push(fn);
  }

  start(): void {
    this.lastTime = performance.now();
    requestAnimationFrame(this.frame);
  }

  /** Boss transformations play as cinematics right now (headless otherwise). */
  get transformCinematics(): boolean {
    return !!this.presenter?.live;
  }

  /**
   * The rAF loop. It always reschedules, even when a frame throws; a throw ends that frame (no
   * further fixed steps run in it, and the step backlog is dropped). After a few failing frames in a
   * row the crash guard pauses the game and shows the "Something broke" panel (core/crash.ts).
   */
  private readonly frame = createFrameLoop((now: number) => this.animate(now));

  private animate(now: number): boolean {
    this.frameTime = Math.max(0, (now - this.lastTime) / 1000);
    this.lastTime = now;
    // Clamp both ways: long stalls (tab switch) and clocks going backwards must never explode smoothing.
    return this.advance(Math.min(0.1, this.frameTime));
  }

  /**
   * One rendered frame: input, simulation steps, render. The rAF loop calls it; QA may too (no new loop).
   * Returns whether the crash guard should count the frame as good: true when a fixed step ran or sim
   * time is stopped (menus, hit-stop), false when sim time ran but no step was due yet (a 144 Hz
   * frame), so a step that throws every time it runs still trips the panel.
   */
  advance(realDt: number): boolean {
    try {
      return this.advanceFrame(realDt);
    } catch (err) {
      // The failed step already bumped simTime/simTick and left its systems half-applied: drop the
      // backlog so it is not rerun on top of that state in the next frame.
      this.accumulator = 0;
      throw err;
    } finally {
      // Even on a throw: a one-frame press must not replay next frame (a double cast).
      this.input.endFrame();
      for (const p of this.extraPads) p.endFrame();
    }
  }

  private advanceFrame(realDt: number): boolean {
    this.trackPerf(realDt);

    // A cinematic freezes the fight: no aiming, moving or casting until it hands control back.
    if (this.playerControl && this.simulating && this.cinematicScale >= 1) {
      for (const seat of this.localSeats) this.controllers[seat]?.frame?.(realDt);
    } else {
      this.input.consumeMouseDelta();
    }

    // Hit-stop, slow-mo and cinematics scale simulated time; camera and UI keep running on real time.
    const scale = this.simulating ? feel.update(realDt) * this.cinematicScale : 0;
    const fixed = CONFIG.sim.fixedDt;
    // Online: the sim runs on wall-clock time; hit-stop and slow-mo stay visual (`scale` below).
    const added = this.fixedTimeScale ? (this.simulating ? realDt : 0) : realDt * scale;
    this.accumulator += added;
    let steps = 0;
    while (this.accumulator >= fixed && steps < CONFIG.sim.maxStepsPerFrame) {
      this.tick(fixed);
      this.accumulator -= fixed;
      steps++;
      if (feel.hitStop > 0 && !this.fixedTimeScale) break; // freeze lands on the impact frame
    }
    if (steps >= CONFIG.sim.maxStepsPerFrame) this.accumulator = 0;
    const alpha = Math.min(1, this.accumulator / fixed);

    // Effects keep real time through a cinematic (the world is frozen, its light show isn't).
    const fxDt = this.simulating && this.cinematicScale < 1 ? realDt : realDt * scale;
    this.renderFrame(realDt, realDt * scale, alpha, fxDt);
    return steps > 0 || added === 0;
  }

  /** One fixed simulation step. Deterministic given the same intents. */
  tick(dt: number): void {
    this.simTime += dt;
    this.simTick++;
    if (this.sim && this.role !== 'replica' && !this.qaMode) {
      // Remote players and scripted seats feed their intents; local humans did in frame().
      for (const c of this.controllers) if (c && c.kind !== 'local') c.tick?.(dt, this.simTick);
      this.sim.tick();
      for (const fn of this.tickHooks) fn(dt);
      return;
    }
    if (this.role === 'replica') {
      for (const w of this.wizards) w.intent.tick(dt);
      for (const fn of this.replicaHooks) fn(dt, this.simTick);
      return;
    }
    if (this.actionsLocked) {
      // A remote player's buffer keeps playing out (its frames are dropped below), so it never backs up.
      for (const c of this.controllers) if (c?.kind === 'remote') c.tick?.(dt, this.simTick);
      for (const w of this.wizards) {
        const facing = w.intent.facing;
        w.intent.clear();
        w.intent.facing = facing;
      }
    } else {
      this.enemyController?.update(dt);
      for (const c of this.controllers) c?.tick?.(dt, this.simTick);
    }
    for (const w of this.wizards) w.updateTimers(dt);
    this.stages.update(dt);
    this.partnerStages.update(dt);
    this.spells.update(dt);
    // Before movement: quicksand slows this tick's steps.
    this.shifts.update(dt);
    for (const w of this.wizards) w.updateMovement(dt, this.physics);
    this.physics.step();
    this.arena.update(dt);
    this.fire.updateDamage(dt, this.arena.fireRadius, this.wizards, this.fireDamage);
    this.tickets.update(dt);
    this.lifePacks.update(dt);
    if (!this.qaMode) for (const fn of this.tickHooks) fn(dt);
  }

  /** Runs first in every rendered frame, before any visual reads the state (an online replica's interpolation). */
  readonly beforeRender: ((realDt: number) => void)[] = [];

  private renderFrame(realDt: number, simDt: number, alpha: number, fxDt = simDt): void {
    for (const fn of this.beforeRender) fn(realDt);
    this.renderTime += simDt;
    // Muzzle glows sit on the camera's side of their props (last frame's camera is close enough).
    WizardVisual.viewer.copy(this.renderer.camera.position);
    for (const w of this.wizards) w.visual.update(w, simDt, alpha);
    this.spells.sync(alpha, this.renderTime, simDt);
    this.fire.updateVisual(simDt, this.arena.fireRadius);
    this.shifts.updateVisual(simDt);
    this.arena.updateVisual(simDt, this.renderer.camera.position);
    this.tickets.updateVisual(simDt, this.renderer.camera.position);
    this.lifePacks.updateVisual(simDt, this.renderer.camera.position);
    this.dustTimer -= simDt;
    if (this.dustTimer <= 0) {
      this.dustTimer = 0.06;
      for (const w of this.wizards) if (w.sprinting && w.grounded && w.pos.y === 0) this.fx.footDust(w.pos);
    }
    // A flying boss stage rides a jet of sparks in its colours.
    if (simDt > 0) {
      const F = CONFIG.campaign.flight;
      for (const w of this.wizards) {
        if (!w.flying || !w.visual.root.visible) continue;
        const v = w.visual.root.position;
        tmpColor.setHex(w.team.spell);
        const n = Math.round(F.jetRate * simDt + Math.random() * 0.5);
        for (let i = 0; i < n; i++) {
          this.fx.sparks.emit(v.x + (Math.random() - 0.5) * 0.25, v.y + 0.05, v.z + (Math.random() - 0.5) * 0.25,
            (Math.random() - 0.5) * 0.8, -3 - Math.random() * 3, (Math.random() - 0.5) * 0.8, tmpColor, 2, F.jetSize, F.jetLife, { drag: 1.5 });
        }
      }
    }
    this.fx.update(fxDt);

    tmp.copy(this.player.visual.root.position);
    feel.listener.copy(tmp);
    if (this.rig.orbit) this.rig.updateOrbit(realDt);
    else this.rig.update(realDt, tmp, this.physics, this.player.sprinting, this.player.dodging);
    for (let i = 1; i < this.localSeats.length; i++) {
      const w = this.wizards[this.localSeats[i]];
      if (!w) continue;
      // Shake and the audio listener sit between the local players.
      feel.listener.lerp(w.visual.root.position, 1 / (i + 1));
      this.rigs[i].update(realDt, tmpEye.copy(w.visual.root.position), this.physics, w.sprinting, w.dodging);
    }
    if (this.director) {
      this.director(realDt);
      this.renderer.camera.updateMatrixWorld();
    }
    this.updateOcclusionFade(realDt);
    this.popups.update(realDt);
    for (const layer of this.splitPopups) layer.update(realDt);
    for (const fn of this.frameHooks) fn(realDt, alpha);
    // A new fight was just dressed (App: setupEnemy, then the arena theme), behind its boss card.
    if (!this.inSandbox && this.warmKey !== this.fightKey()) this.warmUp();
    this.renderer.render();
  }

  /**
   * What a warm-up depends on: the boss and its partner, the arena theme (and its asset files,
   * which arrive after it is applied), and the shadow setting (it changes every lit program).
   */
  private fightKey(): string {
    const shadows = this.renderer.renderer.shadowMap.enabled ? 'shadows' : 'flat';
    return `${this.boss?.id ?? 'rival'}|${this.partnerActive ? this.partner.name : ''}|${this.arena.theme}|${this.arena.version}|${shadows}`;
  }

  /**
   * Compile and upload now everything this fight can show later (Renderer.precompile), so nothing
   * hitches on first use: the pooled tickets, life pack, projectile skins, muzzle and reward-spell
   * effects, the cinematic's effects and glow shells, and every stage model of the boss (and its
   * partner), each drawn once from a hidden warm copy that stays alive. Runs by itself before the
   * first frame of a newly dressed fight (the boss card is up then); QA calls it directly.
   */
  warmUp(): number {
    const t0 = performance.now();
    this.warmKey = this.fightKey();
    const looks: THREE.Object3D[] = [];
    if (this.boss) {
      for (const def of bossFighters(this.boss)) {
        for (const st of def.stages) {
          let v = this.warmLooks.get(st.model);
          if (!v) {
            const model = this.assets.instantiate(st.model);
            if (!model) continue;
            v = new WizardVisual(def.palette, model, MODELS[st.model]);
            this.warmLooks.set(st.model, v);
          }
          if (!looks.includes(v.root)) looks.push(v.root);
        }
      }
    }
    // The player's reward spells' looks (the carpet, Pump It's phones) are built on first use otherwise.
    this.spells.rewards.fx.prepare(this.player);
    for (const r of looks) this.renderer.scene.add(r);
    const undo = this.warmHooks.map((h) => h(looks));
    let programs = 0;
    try {
      programs = this.renderer.precompile();
    } finally {
      for (const u of undo) u();
      for (const r of looks) r.removeFromParent();
    }
    const ms = performance.now() - t0;
    Object.assign(this.lastWarmUp, { programs, ms, key: this.warmKey });
    return programs;
  }

  /**
   * See-through bosses: an enemy look within CONFIG.camera.bossFade.near m of the camera, or standing
   * between the camera and the player, is dithered out (WizardVisual.setFade) so a 3 m stage-3 boss
   * never hides the player; within `clear` m of its bounds it vanishes at once, so nothing is ever
   * drawn inside the near plane. Every render frame, after the camera moved; public for QA.
   */
  updateOcclusionFade(dt: number): void {
    // Material fade is shared by both views of split-screen, so it can't be per view: nobody fades.
    if (this.split) return;
    const cam = this.renderer.camera.position;
    for (const w of this.wizards) {
      w.visual.setFade(w === this.player ? this.closeTarget(w, cam) : this.occlusionTarget(w, cam), dt);
    }
  }

  /**
   * How visible the player's own look should be (0..1): the camera pulled in against cover can end
   * up at (or inside) the body, so it dithers away rather than filling the screen from inside.
   */
  closeTarget(w: Wizard, cam: THREE.Vector3): number {
    const PF = CONFIG.camera.playerFade;
    const v = w.visual;
    const base = v.root.position;
    const scale = v.root.scale.x;
    const out = Math.max(0, Math.hypot(cam.x - base.x, cam.z - base.z) - v.boundsRadius * scale);
    const vert = Math.max(0, base.y - cam.y, cam.y - (base.y + v.topHeight * scale));
    const dist = Math.hypot(out, vert);
    if (dist <= PF.clear) return 0;
    if (dist >= PF.near || this.director) return 1;
    const t = (dist - PF.clear) / (PF.near - PF.clear);
    return PF.minVisible + (1 - PF.minVisible) * t * t * (3 - 2 * t);
  }

  /** How visible enemy `w`'s look should be from `cam` (0..1). */
  occlusionTarget(w: Wizard, cam: THREE.Vector3): number {
    const v = w.visual;
    const base = v.root.position;
    const scale = v.root.scale.x;
    const r = v.boundsRadius * scale;
    const top = base.y + v.topHeight * scale;
    // Distance from the camera to the look's bounding cylinder (0 inside it).
    const out = Math.max(0, Math.hypot(cam.x - base.x, cam.z - base.z) - r);
    const vert = Math.max(0, base.y - cam.y, cam.y - top);
    const dist = Math.hypot(out, vert);
    if (dist <= FADE.clear) return 0;
    // A cinematic frames the boss on purpose (BossCinematic keeps its camera clear of him).
    if (this.director) return 1;
    let target = 1;
    if (dist < FADE.near) {
      const t = (dist - FADE.clear) / (FADE.near - FADE.clear);
      target = FADE.minVisible + (1 - FADE.minVisible) * t * t * (3 - 2 * t);
    }
    // Between the camera and the player's chest or head: see-through.
    const p = this.player.visual.root.position;
    const k = this.player.sizeScale;
    const rr = r * FADE.radius;
    if (this.segmentCrosses(cam, tmpEye.set(p.x, p.y + 1.2 * k, p.z), base, rr, top) ||
      this.segmentCrosses(cam, tmpEye.set(p.x, p.y + 1.75 * k, p.z), base, rr, top)) {
      target = Math.min(target, FADE.occluded);
    }
    return target;
  }

  /** Does the segment a -> b pass through the upright cylinder (radius `r`, from `base` up to `top`) before reaching b? */
  private segmentCrosses(a: THREE.Vector3, b: THREE.Vector3, base: THREE.Vector3, r: number, top: number): boolean {
    const dx = b.x - a.x, dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 1e-8 ? Math.max(0, Math.min(1, ((base.x - a.x) * dx + (base.z - a.z) * dz) / len2)) : 0;
    if (t >= 0.98) return false; // the boss is behind the player, not in front
    const cx = a.x + dx * t - base.x, cz = a.z + dz * t - base.z;
    if (cx * cx + cz * cz > r * r) return false;
    const y = a.y + (b.y - a.y) * t;
    return y >= base.y && y <= top;
  }

  private trackPerf(dt: number): void {
    const ms = dt * 1000;
    const p = this.perf;
    p.frames++;
    p.frameMs = p.frameMs ? p.frameMs * 0.95 + ms * 0.05 : ms;
    p.fps = 1000 / p.frameMs;
    p.worstMs = Math.max(p.worstMs * 0.995, ms);
  }
}
