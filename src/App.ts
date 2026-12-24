import { HubSdkError } from '@metaverse/hub-sdk';
import * as THREE from 'three';
import { CONFIG, type AIProfile, type TeamPalette } from './config';
import { AudioManager } from './audio/AudioManager';
import { BossCinematic } from './campaign/BossCinematic';
import { Campaign } from './campaign/Campaign';
import { StoryDirector } from './campaign/storyDirector';
import {
  caption, connectScript, CONNECT_SIDE, continueLine, drinkTimeSpirit, endingApproach, endingDeferLine, endingPull, endingPurchase,
  exchangeLine, koLines, openingAsides, openingLines, openingSkipLines, pauseRemoteLine, pitchLines, quickCadenceLine,
  restockLine, resultLine, shopReturnLine, sideScript, skinQuip, staffMemoryLine,
} from './campaign/story';
import { StoryState } from './campaign/storyState';
import { DEFAULT_SKIN, SKINS, getSelectedSkin, setSelectedSkin, skinDef, skinScale, type SkinDef } from './campaign/skins';
import { MODELS } from './assets/manifest';
import { BOSSES, bossDisplayName, type BossDef } from './campaign/levels';
import { DoubleTap } from './core/DoubleTap';
import { awayNotice, stallForfeit, STALL_FORFEIT, STAY_HINT, watchAway } from './core/onlineAway';
import { events } from './core/events';
import { disputedText, onlineReason, onlineTitle, partyReason } from './core/onlineText';
import { bindRumble, connectedPadIndices, GamepadInput, PAD_BUTTONS, padsHolding, rewardLabels, spellLabels, unsupportedPads } from './core/Gamepad';
import { bossModelKeys, nearestStanding, type Game } from './core/Game';
import { Match } from './core/Match';
import { GAUNTLET, ONLINE, PRACTICE, QUICK, VERSUS, type MatchRules } from './core/rules';
import { Tutorial } from './tutorial/Tutorial';
import type { OnlineController } from './net/OnlineController';
import type { OnlineLobby, OnlineSession, SessionState } from './net/OnlineSession';
import type { AcceptEndMsg, FoundMsg, OutcomeMsg, RematchStateMsg, StartMsg } from './net/protocol';
/** The online stack, loaded on first use (keeps it out of the boot bundle). */
type NetStack = typeof import('./net/onlineStack');
import type { TickController } from './core/Game';
import { assignDevices } from './input/assignDevices';
import { applyControlPrefs, loadControlPrefs } from './input/controlPrefs';
import { escLeavesFullscreen } from './ui/fullscreen';
import { LockRefusals } from './input/LockRefusals';
import { TouchControls } from './input/touch/TouchControls';
import { joinStep, newJoinState, type JoinState } from './input/versusJoin';
import type { DeviceBinding } from './input/IntentSource';
import { LocalHumanSource } from './player/PlayerController';
import { AIController } from './enemy/AIController';
import { GraphicsNotice } from './ui/GraphicsNotice';
import { HUD } from './ui/HUD';
import { TitleStaffPreview } from './ui/TitleStaffPreview';
import { Menus, loadSettings, saveSettings, type MenuAction, type PartyRoomView, type ResultData, type Settings, type StageInfo, type UnsavedReason } from './ui/Menus';
import { HubLink } from './hub/link';
import { SharedItems } from './hub/sharedItems';
import { ItemLooks } from './staff/itemLooks';
import { equipStaff, isStaffId, SPROTO_STAFF, staffCard, staffModelPath, type StaffId } from './staff/catalog';
import { getLoadout, setSelectedStaff, setSessionRelics } from './staff/loadout';
import { REWARD_SPELLS, REWARD_SPELL_INFO, type RewardSpellId } from './spells/rewardCatalog';
import type { Wizard } from './wizard/Wizard';

type AppState = 'menu' | 'playing' | 'paused' | 'results';

/** What the feedback window froze, so closing it puts back exactly that (App.holdForFeedback). */
export interface FeedbackHold {
  state: AppState;
  simulating: boolean;
  locked: boolean;
}
/**
 * Quick Duel (one fixed rival), the Boss Gauntlet campaign (the difficulty ladder), Local Versus
 * (two players, split-screen) or an online 1v1.
 */
export type GameMode = 'quick' | 'gauntlet' | 'versus' | 'online' | 'practice';

/** The room of two friends who came from the plaza together (App.joinParty). */
export interface PartyRoom {
  matchId: string;
  /** The friend's name. */
  friend: string;
  /** This player left the room before the duel. */
  left(): void;
}

type OpenRoom = PartyRoom & { open: boolean; seen: boolean };

/** The waiting line shows after this long (ms): most answers are quicker, and a flash of text tells nobody anything. */
const PARTY_WAIT_SHOW_MS = 500;

const WHITE = new THREE.Color(1, 1, 1);
/** Set once the "Turn your phone" hint was shown on this device. */
const TURN_HINT_KEY = 'sproto-duel-turn-hint';

/** Top-level flow: menus, match, pause, pointer lock, audio and settings. */
export class App {
  state: AppState = 'menu';
  mode: GameMode = 'quick';
  /** Boss Gauntlet progress (saved in localStorage). */
  private readonly story = new StoryState();
  private readonly director: StoryDirector;
  /** A saved win whose Remote check has not played yet. Quitting grants it without the scene. */
  private pendingConnect: { bossId: string; spellNew: boolean } | null = null;
  readonly campaign: Campaign;
  /** Items from the other games that the player wears here, and how they are drawn (looks only). */
  readonly items: SharedItems;
  readonly looks: ItemLooks;
  /** Result of the last gauntlet win, so the results screen knows where "next" leads. */
  private gauntletOutcome: 'next' | 'complete' | null = null;
  /**
   * God mode was on at some point during this fight (until it ended): a win then saves no progress
   * and counts no clear, and the results say so.
   */
  godUsed = false;
  /**
   * Why the last gauntlet win saved nothing, decided when the fight ended (the results show this):
   * 'god', god mode was used in it; 'skipped', earlier fights of this run were won in god mode (see
   * Campaign.continuesSave). null: it was saved (or it wasn't a gauntlet win).
   */
  winUnsaved: UnsavedReason | null = null;
  /**
   * New Gauntlet's fight-1 card is up: the save starts over only once Begin is pressed, so backing
   * out to the menu keeps Continue.
   */
  private freshRun = false;
  /** Boss transformations as cinematics during a gauntlet fight. */
  readonly cinematic: BossCinematic;
  /** The "99" god-mode cheat. Public so QA can feed it timed presses. */
  readonly godCheat = new DoubleTap(CONFIG.debug.godCheatKeys, CONFIG.debug.godCheatWindowMs);
  readonly match: Match;
  readonly hud: HUD;
  readonly menus: Menus;
  readonly audio: AudioManager;
  /** The rival's AI (Quick Duel opponent or campaign boss). */
  readonly ai: AIController;
  /** A double fight's partner's AI (Game.partner); idle outside one. */
  readonly partnerAi: AIController;
  /** Drives the rival (and partner) in single player: Game.enemyController outside Local Versus. */
  private readonly aiDriver: TickController;
  /** Local Versus: P2's own pad, and P2's seat (built on first use). */
  readonly p2Pad = new GamepadInput();
  private p2Source: LocalHumanSource | null = null;
  /** Practice: the lessons and the training dummy's seat (src/tutorial). */
  readonly tutorial: Tutorial;
  /** Local Versus is set up (split-screen, P2's seat, no AI): leaveVersus undoes it. */
  private versusOn = false;
  /** The device split of the current (or last) Local Versus, for Rematch. */
  private versusDevices: [DeviceBinding, DeviceBinding] | null = null;
  /** Local Versus join screen: the pad that joined as P2, and whether A / B were let go since. */
  private join: JoinState | null = null;
  /** The current online match (or search), its game wiring, and the server's verdict. */
  onlineSession: OnlineSession | null = null;
  onlineCtl: OnlineController | null = null;
  private onlineOutcome: OutcomeMsg | null = null;
  private onlineLobbyCache: OnlineLobby | null = null;
  /** Last `sproto.online_count`. Polled at most every 10 s, and only while an online menu is up. */
  private onlineCounts: { online: number; queued: number } | null = null;
  private onlineCountAt = Number.NEGATIVE_INFINITY;
  /** A count was asked for and has not answered. */
  private countsPending = false;
  /** Socket round trip from the count RPC, until a match PING replaces it. -1 before either. */
  private socketRtt = -1;
  /** When the current quick-match search started, and a one-line notice (a re-queue). */
  private searchT0 = 0;
  private searchNote = '';
  /** Local copy of the accept-window clock. 0 until the first FOUND. */
  private acceptDeadline = 0;
  private acceptTotal = 10;
  /** Local copy of the rematch clock. 0 until the server opens or offers. */
  private rematchDeadline = 0;
  private rematchTotal = 15;
  /** Dev only: a lobby on an in-page fake server with a scripted opponent (`?netsim=<latency ms>`). */
  devLobby: (() => OnlineLobby) | null = null;
  private net: NetStack | null = null;
  private settings: Settings;
  /** Drives the player's wizard in the menu background (attract mode). */
  private readonly attract: AIController;
  private attractReset = 0;
  /** Pointer lock is required to play with mouse + keyboard; automation can turn it off with `?nolock`. */
  private lockWanted = !new URLSearchParams(location.search).has('nolock');
  /** Only the mouse needs pointer lock: while a gamepad or touch is the active device, play runs without it. */
  get requireLock(): boolean {
    return this.lockWanted && this.game.input.pad.device === 'kbm';
  }
  set requireLock(v: boolean) {
    this.lockWanted = v;
  }
  private resultsTimer = 0;
  /** The title screen's live Wizard Sproto (its own small renderer); freed when a fight starts. */
  private titlePreview: TitleStaffPreview | null = null;
  /** The character skin the title preview shows. */
  private titlePreviewSkin: string | null = null;
  /** The character skin the player wears now, and the latest pending wear (models load async). */
  private wornSkin = DEFAULT_SKIN;
  private skinToken = 0;
  /** The "Sound is off" toast for gamepad players went up (once per session). */
  private audioHintShown = false;
  /** Says when the browser took the graphics away, and holds the fight meanwhile (SD-21). */
  private readonly graphics: GraphicsNotice;
  /** Tells an ordinary refusal of the mouse from a browser that never gives it (SD-22). */
  private readonly lockRefusals = new LockRefusals();
  /** The on-screen controls (src/input/touch): on while a fight is played by touch. */
  private readonly touchControls: TouchControls;
  /** The hint about turning an upright phone was considered (once per visit; TURN_HINT_KEY: once per device). */
  private toldToTurn = false;
  /** The fight was frozen for a cinematic on the last frame. */
  private wasFrozen = false;
  /** When the last pause happened (ms); the Esc that released pointer lock must not also resume. */
  private pausedAt = 0;
  /**
   * The hub feedback window is open (src/hub/feedback.ts). It owns the keyboard and the mouse: the
   * game's own pause and resume, the pad's Start and menu navigation wait until it closes.
   */
  feedbackOpen = false;
  /** Online only: the mouse was captured when the window opened, so capture it again on close. */
  private feedbackRelock = false;
  /** Opens the feedback window from More, loading the feedback adapter on first use. */
  onFeedback: (() => void) | null = null;
  /**
   * `on`: the page came from a hub that has parties, and until the hub has said whether this player came with
   * one, a waiting line stands in place of the title. `alone`: the player did not want to wait.
   */
  partyWait: 'off' | 'on' | 'alone' = 'off';
  private partyWaitText = '';
  private partyWaitFrom = 0;
  /** "Play alone" on the waiting line (src/hub/party.ts gives the place in the duel up). */
  onPlayAlone: (() => void) | null = null;
  /** The party's room, from the way in to the start of its duel. `open`: this page is in it. `seen`: so is the friend's. */
  private partyRoom: OpenRoom | null = null;
  /** The whole Boss Gauntlet was just cleared and saved (src/hub/AccountDesk.ts asks the hub for its item). */
  onGauntletClear: (() => void) | null = null;
  /** Hub idempotency id for the fight in progress. One per start, reused if the win handler runs again. */
  private reportMatchId: string | null = null;

  constructor(readonly game: Game, campaign = new Campaign(), private readonly hub = HubLink.standalone()) {
    // The player's saved key / button layout and dead zone (Controller Settings), before anything reads them.
    applyControlPrefs(loadControlPrefs());
    // Relics the existing init already returned. No session: the staff cache stays the fallback.
    setSessionRelics(hub.connected ? hub.relics : null);
    this.campaign = campaign;
    this.items = new SharedItems(hub);
    this.looks = new ItemLooks(this.items, {
      player: game.player,
      assets: game.assets,
      competitive: () => hub.ranked || this.mode === 'versus' || this.mode === 'online',
      fighting: () => this.state === 'playing' || this.state === 'paused',
      preview: (path) => this.titlePreview?.setLook(path),
    });
    this.items.changed = () => this.looks.refresh();
    this.settings = loadSettings();
    // God mode is a session-only testing aid: CONFIG.debug.godMode, `?god`, Settings or F9.
    game.setGodMode(CONFIG.debug.godMode || new URLSearchParams(location.search).has('god'));
    this.syncLearned();
    game.input.mouseNeedsLock = this.lockWanted;
    this.match = new Match(game);
    // Saved volumes and mute go in before anything can sound (the context only exists after the
    // first gesture; applySettings below repeats this with the rest of Settings).
    this.audio = new AudioManager();
    this.audio.applySettings(this.settings);
    this.audio.bind(game);
    this.ai = new AIController(game.enemy, game.player, game.spells, game.physics, game.arena, 'normal');
    this.partnerAi = new AIController(game.partner, game.player, game.spells, game.physics, game.arena, 'normal');
    // Both bosses of a double fight keep apart and flank; alone, the rival has nobody to space from.
    this.ai.allies = this.partnerAi.allies = game.enemies;
    this.ai.tickets = this.partnerAi.tickets = game.tickets;
    const ai = this.ai, partnerAi = this.partnerAi;
    this.p2Pad.slot = null;
    game.enemyController = this.aiDriver = {
      update(dt) {
        ai.update(dt);
        if (game.partnerActive) partnerAi.update(dt);
      },
      reset() {
        ai.reset();
        partnerAi.reset();
      },
    };
    this.attract = new AIController(game.player, game.enemy, game.spells, game.physics, game.arena, 'normal');
    this.attract.useRewards = false; // the menu's background duel never shows off learned spells
    game.residentBrains.push(this.ai, this.partnerAi, this.attract);
    game.onTick((dt) => this.attractTick(dt));

    this.hud = new HUD(game.ui, game, this.match);
    this.hud.cueSound = (k) => this.audio.ui(k);
    this.director = new StoryDirector(this.hud, game, this.match, this.story);
    this.tutorial = new Tutorial(game, game.ui);
    const buttons = [...this.hud.touchTargets, { id: 'skip' as const, el: this.tutorial.skipButton }];
    this.touchControls = new TouchControls(game.ui, game.input, () => buttons);
    this.cinematic = new BossCinematic(game, this.hud.root);
    game.presenter = this.cinematic;
    this.menus = new Menus(game.ui, this.settings, {
      start: () => this.startMatch(),
      practice: () => this.startPractice(),
      versus: () => this.showVersusJoin(),
      online: () => ({ enabled: true, why: 'Best of three · 0 Tickets' }),
      openOnline: () => this.openOnline(),
      gauntlet: () => this.newGauntlet(),
      continueGauntlet: () => this.continueGauntlet(),
      pendingShop: () => !this.game.qaMode && this.story.data.shopWaiting && !this.story.data.paidInFull,
      openShop: () => this.openShop(),
      pendingBottle: () => !this.game.qaMode && this.story.data.items.timeSpiritPotion,
      touchBottle: () => this.touchBottle(),
      storyExchange: () => this.storyExchangeLine(),
      practiceDone: () => this.campaign.practiceDone,
      gauntletStatus: () => {
        const c = this.campaign;
        return { canContinue: c.canContinue, next: c.canContinue ? BOSSES[c.saved.next] : null, nextIndex: c.saved.next, clears: c.saved.clears };
      },
      resume: () => this.resume(),
      feedback: () => this.onFeedback?.(),
      restart: () => this.restart(),
      quit: () => this.toMenu(),
      settingsChanged: (s) => this.applySettings(s),
      godMode: () => CONFIG.debug.godMode,
      setGodMode: (on) => this.setGodMode(on),
      learnedSpells: () => new Set(this.game.player.learned),
      savedSpells: () => new Set(this.campaign.unlocked),
      forgetSpells: () => this.forgetSpells(),
      hubStatus: () => this.hub.status(),
      exchangeTickets: (tickets) => this.hub.exchangeTickets(tickets),
      exitHub: () => this.hub.exitHub(),
      signInLabel: () => this.hub.signInLabel,
      signIn: () => this.signIn(),
      refreshTickets: () => this.hub.refreshBalance(),
      staffRack: () => this.staffRack(),
      selectStaff: (id) => this.selectStaff(id),
      characterRack: () => this.characterRack(),
      selectCharacter: (id) => this.selectCharacter(id),
      titleStage: (slot) => this.showTitleStage(slot),
      items: () => (this.items.available ? {
        view: () => this.items.view({ bossSkin: this.currentSkin().id !== DEFAULT_SKIN, thrownObject: !!this.game.player.staff?.boltSkin }),
        load: () => this.items.load(),
        toggle: (id) => this.items.toggle(id),
      } : null),
      inFight: () => (this.state === 'paused' ? (this.mode === 'online' ? 'online' : 'local') : null),
      toHub: () => {
        this.endOnline();
        this.hub.exitHub();
      },
      reload: () => {
        this.endOnline();
        location.reload();
      },
      progressKept: () => !this.campaign.onlyOnThisPage,
      controlsChanged: () => this.relabel(),
      uiSound: (kind) => this.audio.ui(kind),
      setMuted: (muted) => this.audio.setMuted(muted),
    });
    this.applySettings(this.settings);
    this.graphics = new GraphicsNotice(game.renderer.canvas, game.ui, {
      online: () => this.inOnlineFight(),
      onLost: () => this.holdForGraphics(),
      reload: () => location.reload(),
    });

    game.onFrame((dt) => this.frame(dt));
    game.beforeRender.push(() => this.onlineCtl?.frame());
    events.on('matchEnd', (e) => this.onMatchEnd(e.winner));
    this.bindInput();
    this.applyStaff();
    this.applySkin();
    this.toMenu();
    // Progress arrived from the hub account's cloud save or another tab.
    campaign.subscribe(() => this.progressChanged());
    // A hidden tab stops the game loop, and the referee forfeits a stalled online seat (DUEL-011).
    if (typeof document !== 'undefined') watchAway(document, () => performance.now(), () => this.inOnlineFight(), (s) => this.backFromAway(s));
  }

  /**
   * The campaign's progress changed outside a win: the account's cloud save merged in, another tab
   * saved, or the owner switched. A fight keeps its spells (every match start syncs them); menus
   * show the new spells, skins and Continue.
   */
  private progressChanged(): void {
    if (this.state === 'playing' || this.state === 'paused') return;
    this.syncLearned();
    this.applySkin();
    if (this.menus.current === 'main') this.menus.showMain();
    if (this.menus.current === 'loadout') this.menus.showLoadout();
  }

  /**
   * Equip the staff `getLoadout` allows. Ranked (`HubLink.ranked`, from the vendored SDK init)
   * keeps the mesh and colours and uses starter stats. There is no mid-fight swap of stats: menus
   * call this, and every match start calls it again. A staff whose model is not loaded yet (only
   * the equipped one loads at boot) shows the previous mesh, or a procedural one, until it lands
   * (mountStaff). That is a look-only swap, which normally lands within the 2.4 s intro countdown.
   * Equipping does not report Tickets, Relics, or scores.
   */
  private applyStaff(cosmetic = false): void {
    const load = getLoadout();
    if (load.replaced) this.menus.toast('Gear unavailable', load.replaced);
    // Ranked flag is already on the hub session. Standalone play leaves it false. Versus and
    // online use the same starter stats (`cosmetic`), so the staff is only a look there.
    this.mountStaff(this.game.player, load.staff, this.hub.ranked || cosmetic);
  }

  private mountStaff(wizard: Wizard, id: StaffId, cosmetic: boolean): void {
    const equipped = equipStaff(id, cosmetic);
    wizard.staff = equipped;
    if (wizard.visual.mountedStaffId === id) {
      wizard.visual.setStaff(equipped);
      return;
    }
    const assets = this.game.assets;
    const path = staffModelPath(id);
    if (!assets.propSettled(path)) {
      // Only the equipped staff loads at boot. Keep the staff on show (or a procedural one) until
      // this one arrives, then swap it in if the wizard still holds it.
      if (wizard.visual.mountedStaffId === null) wizard.visual.setStaff(equipped, null);
      void assets.loadProp(path).then(() => {
        if (wizard.staff?.id !== id) return;
        const prop = assets.instantiateProp(path);
        if (!prop) console.warn(`[staff] missing ${path}, using a placeholder staff`);
        wizard.visual.setStaff(wizard.staff, prop);
      });
      return;
    }
    const prop = assets.instantiateProp(path);
    if (!prop) console.warn(`[staff] missing ${path}, using a placeholder staff`);
    wizard.visual.setStaff(equipped, prop);
  }

  private staffRack() {
    const load = getLoadout();
    return {
      owned: load.owned.map((id) => staffCard(id)),
      selected: load.staff,
      ranked: this.hub.ranked,
    };
  }

  /** Rack clicks. Ignored during a fight so a staff can't change between casts. */
  private selectStaff(id: string): void {
    if (this.state === 'playing' || this.state === 'paused') return;
    if (!setSelectedStaff(id)) {
      this.menus.toast('Gear unavailable', id);
      return;
    }
    if (id !== SPROTO_STAFF && !this.game.qaMode && this.story.noteStaff()) {
      const line = staffMemoryLine();
      if (line) this.menus.toast(line.speaker === 'wizard' ? 'Wizard Sproto' : 'Staff', line.text);
    }
    if (this.onlineSession) this.onlineSession.staffId = id;
    this.applyStaff();
    if (isStaffId(id)) this.titlePreview?.select(id);
  }

  /** Character skins unlocked: Sproto, every fighter beaten in a saved gauntlet win, all of them in god mode. */
  private unlockedSkins(): Set<string> {
    if (CONFIG.debug.godMode) return new Set(SKINS.map((s) => s.id));
    return new Set([DEFAULT_SKIN, ...this.campaign.defeated]);
  }

  /** The skin to wear: the saved choice while it is unlocked, else Sproto. */
  private currentSkin(): SkinDef {
    const id = getSelectedSkin();
    return (this.unlockedSkins().has(id) && skinDef(id)) || skinDef(DEFAULT_SKIN)!;
  }

  private characterRack() {
    const unlocked = this.unlockedSkins();
    return {
      skins: SKINS.map((s) => {
        const locked = !unlocked.has(s.id);
        return { id: s.id, name: s.name, accent: s.accent, locked, line: s.id === DEFAULT_SKIN ? 'The original' : locked ? `Beat ${s.unlockedBy}` : 'Boss skin · look only' };
      }),
      selected: this.currentSkin().id,
    };
  }

  /** Character rack clicks. Locked skins say which boss unlocks them. Ignored during a fight. */
  private selectCharacter(id: string): void {
    if (this.state === 'playing' || this.state === 'paused') return;
    const skin = skinDef(id);
    if (!skin) return;
    if (!this.unlockedSkins().has(id)) {
      this.menus.toast('Character locked', `Beat ${skin.unlockedBy} in the Boss Gauntlet`);
      return;
    }
    setSelectedSkin(id);
    this.applySkin();
  }

  /**
   * Dress the player in the current skin (look only: the hitbox, stats and muzzles the sim uses
   * stay the player's). A boss look loads on demand and is scaled to the player's height; it keeps
   * its own props, so the staff isn't shown on it. The title preview follows.
   */
  private applySkin(): void {
    const skin = this.currentSkin();
    const token = ++this.skinToken;
    const wear = () => {
      if (token !== this.skinToken) return;
      this.refreshTitleStage();
      if (skin.id === this.wornSkin) return;
      const assets = this.game.assets;
      const inst = assets.instantiate(skin.model);
      if (!inst) {
        console.warn(`[skin] missing model for ${skin.id}`);
        return;
      }
      const boss = skin.id !== DEFAULT_SKIN;
      if (boss) inst.root.scale.multiplyScalar(skinScale(skin));
      const p = this.game.player;
      p.visual.setAppearance(p.team, inst, boss ? { ...MODELS[skin.model], fitHeight: MODELS.wizardPlayer.fitHeight } : MODELS[skin.model]);
      this.wornSkin = skin.id;
    };
    if (this.game.assets.modelsReady([skin.model])) wear();
    else void this.game.assets.ensureModels([skin.model]).then(wear, () => undefined);
  }

  /** Rebuild the title preview in place if the main menu shows one for another skin. */
  private refreshTitleStage(): void {
    const slot = this.menus.root.querySelector<HTMLElement>('[data-title-slot]');
    if (slot && this.titlePreviewSkin !== this.currentSkin().id) this.showTitleStage(slot);
  }

  /**
   * Main menu: the live Wizard Sproto holding the equipped staff.
   * Built on first use and again after a fight freed it.
   */
  private showTitleStage(slot: HTMLElement): void {
    const skin = this.currentSkin();
    if (this.titlePreviewSkin !== skin.id) {
      // A boss skin that hasn't loaded yet: keep what's there, applySkin comes back once it has.
      if (!this.game.assets.modelsReady([skin.model])) return;
      this.disposeTitleStage();
    }
    this.titlePreview ??= TitleStaffPreview.create(this.game.assets, skin.id === DEFAULT_SKIN ? null : skin);
    this.titlePreviewSkin = skin.id;
    const load = getLoadout();
    this.titlePreview?.setLook(this.looks.staffPath);
    this.titlePreview?.mount(slot, load.staff);
  }

  private disposeTitleStage(): void {
    this.titlePreview?.dispose();
    this.titlePreview = null;
    this.titlePreviewSkin = null;
  }

  private bindInput(): void {
    const g = this.game;
    document.addEventListener('pointerlockchange', () => {
      if (g.input.locked) {
        this.lockRefusals.granted();
        if (this.state === 'playing') this.playOn();
        else if (this.graphics.lost) g.input.releaseLock(); // asked for just before the pause
        return;
      }
      this.lockRefusals.released(performance.now());
      // A finger took over from the mouse: the lock was let go for it, and play goes on.
      if (this.state === 'playing' && this.lockWanted && g.input.pad.device !== 'touch') {
        this.pause();
      }
    });
    document.addEventListener('pointerlockerror', () => {
      if (this.state !== 'playing' || g.input.pad.device === 'touch') return;
      if (this.lockRefusals.refused(performance.now()) || !g.input.canLock) this.showLockHelp();
      else this.menus.showClickToResume();
    });
    g.renderer.canvas.addEventListener('click', () => {
      if (this.state === 'playing' && !g.input.locked && g.input.pad.device !== 'touch') g.input.requestLock();
    });
    this.menus.root.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.click-resume')) g.input.requestLock();
    });
    window.addEventListener('keydown', (e) => {
      // God mode: F9, or "99" (two presses of 9 in quick succession). 9 is not bound to anything.
      if (e.repeat) return;
      // Typing in a text field (the room code has 9s) is not the cheat.
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const cheat = this.godCheat.press(e.code, e.timeStamp);
      if (cheat || e.code === CONFIG.debug.godHotkey) {
        e.preventDefault();
        this.setGodMode(!CONFIG.debug.godMode);
      }
    });
    window.addEventListener('keydown', (e) => {
      // Practice: Enter skips the lesson on screen, unless a menu used it (Resume duel).
      if (!e.repeat && !e.defaultPrevented && e.code === 'Enter' && this.state === 'playing' && this.mode === 'practice' && !this.feedbackOpen) this.tutorial.skip();
    });
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      // Esc in browser full screen leaves full screen; the next Esc backs out or pauses.
      if (escLeavesFullscreen(e)) return;
      const back = CONFIG.controls.menu.back.includes(e.code);
      if (!back && !CONFIG.controls.pause.includes(e.code)) return;
      if (this.state === 'playing') return this.pause();
      if (this.state === 'paused') {
        // Esc on a pause sub-screen (Settings, How to Play, the Return to Hub check) steps back to
        // the pause menu, like the pad's B; on the pause menu itself (and P anywhere) it resumes.
        const sub = this.menus.current !== 'pause' && this.menus.current !== 'online-pause';
        if (back && sub && this.menus.back()) return;
        if (performance.now() - this.pausedAt > 300) this.resume();
        return;
      }
      // Menus and results: Esc backs out (leaves an online search, declines a match, Back).
      if (back && !this.escapeOnline()) this.menus.back();
    });
    // Browsers only start audio after a gesture: AudioManager listens for pointerdown, keydown,
    // touchend and click itself (never removed, so an iOS interruption resumes on the next tap), and
    // re-enters the menu music once the boot sounds decode. Gamepad presses: padFrame.
    this.bindGamepad();
    this.bindTouch();
  }

  /** HUD prompts and menu glyphs for the active device and the current bindings. */
  private relabel(): void {
    const pad = this.game.input.pad;
    this.menus.padStyle = pad.style;
    this.menus.padDevice = pad.device;
    this.hud.setKeyLabels(spellLabels(pad.device, pad.style));
    this.hud.setRewardKeyLabels(rewardLabels(pad.device, pad.style));
  }

  /** Controller: HUD prompts follow the active device, Start pauses, pad menu navigation, rumble. */
  private bindGamepad(): void {
    const g = this.game;
    const pad = g.input.pad;
    const relabel = () => this.relabel();
    // Saved bindings may differ from the defaults the HUD was built with.
    relabel();
    pad.onDeviceChange((device) => {
      relabel();
      this.syncTouch();
      if (device === 'kbm') return this.holdForMouse();
      if (device === 'touch') {
        g.input.releaseLock();
        // That screen has buttons: onFinger knows a tap on them from one beside them.
        if (this.lockHelpOpen) return;
      }
      // Picked up a pad, or tapped, while the game waits for the mouse to be captured: just play.
      if (!this.feedbackOpen && this.state === 'playing' && (!g.simulating || this.mode === 'online') && !g.qaMode && (!this.menus.visible || this.menus.awaitingClick || this.lockHelpOpen)) this.playOn();
    });
    // Every finger, not only the one that made touch the device: that one may have slid off a button.
    g.input.onFinger = (on) => {
      if (this.lockHelpOpen && !this.feedbackOpen && !g.qaMode && !(on as Element | null)?.closest?.('button')) this.playOn();
    };
    pad.onConnectionChange((connected) => {
      relabel();
      // The pad in use was unplugged (or ran out of battery) mid-duel.
      if (!connected && pad.device === 'gamepad' && this.state === 'playing' && !g.qaMode) this.pause();
    });
    // Player 2's pad, the same. It is only polled in Local Versus, and is P2's only device.
    this.p2Pad.onConnectionChange((connected) => {
      if (connected || this.state !== 'playing' || g.qaMode) return;
      this.pause();
      this.menus.toast('Controller disconnected', "Player 2's controller is not connected");
    });
    // Player 1's mouse, keys and taps work the menus P2's pad is driving (P2 keeps the pad in the fight).
    g.input.onKeyboardMouse = () => this.p2Pad.shareMenus();
    window.addEventListener('gamepadconnected', (e) => {
      if (e.gamepad.mapping !== 'standard') this.tellUnsupportedPad();
    });
    bindRumble(g);
    g.onFrame((dt) => this.padFrame(dt));
  }

  /** Touch: let go of everything when the fight stops taking input, and hold a solo fight nobody can see. */
  private bindTouch(): void {
    const g = this.game;
    events.on('roundEnd', () => g.input.touch.releaseAll());
    // Another app or a locked phone: there is no pointer lock to lose, so this is what pauses.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden' || g.input.pad.device !== 'touch' || g.qaMode) return;
      if (this.state === 'playing' && this.mode !== 'online') this.pause();
    });
  }

  /** The on-screen controls follow the device in use, and take fingers only while a fight does. */
  private syncTouch(): void {
    const g = this.game;
    const touch = g.input.pad.device === 'touch';
    g.ui.classList.toggle('touch-ui', touch);
    const live = touch && this.state === 'playing' && !this.menus.visible && !this.feedbackOpen;
    this.touchControls.split = g.split;
    // Every frame comes here: the page is only measured when the controls come up.
    if (live === this.touchControls.active) return;
    this.touchControls.setActive(live);
    if (live && window.innerHeight > window.innerWidth && window.innerWidth < 600) this.tellToTurn();
  }

  /** Upright works, but sideways shows more: said once on this device, never in the way. */
  private tellToTurn(): void {
    if (this.toldToTurn) return;
    this.toldToTurn = true;
    try {
      if (localStorage.getItem(TURN_HINT_KEY)) return;
      localStorage.setItem(TURN_HINT_KEY, '1');
    } catch {
      /* no storage: once per visit */
    }
    if (!this.game.qaMode) this.menus.toast('Turn your phone', 'Sideways shows more of the arena');
  }

  /** Once per rendered frame, after the fight read the fingers: the buttons that are not spells. */
  private touchFrame(): void {
    const g = this.game;
    const touch = g.input.touch;
    if (this.state === 'playing' && !this.feedbackOpen) {
      if (touch.wasPressed('pause')) this.pause();
      else if (touch.wasPressed('skip') && this.mode === 'practice') this.tutorial.skip();
    }
    // A cinematic takes the controls away: a finger that was firing has to press again after it.
    const frozen = g.cinematicScale < 1;
    if (frozen && !this.wasFrozen) touch.releaseAll();
    this.wasFrozen = frozen;
    this.syncTouch();
    this.touchControls.frame();
  }

  private tellUnsupportedPad(): void {
    if (!this.game.qaMode) this.menus.toast('Controller not supported', 'This browser does not know its buttons. Try an Xbox, PlayStation or Switch Pro controller');
  }

  /**
   * A pad press while audio is not running: try to unlock. Most browsers do not count a pad press
   * as a gesture, so if sound is still off shortly after, a quiet toast (once) says what will.
   */
  private padAudioUnlock(): void {
    // QA injects synthetic pads: no hint toast in its scenarios.
    if (!this.audio.gamepadGesture() || this.audioHintShown || this.game.qaMode) return;
    this.audioHintShown = true;
    setTimeout(() => {
      if (this.audio.available && !this.audio.running) this.menus.toast('Sound is off', 'Click, tap or press a key to turn it on');
      else this.audioHintShown = false;
    }, 800);
  }

  /** Per-frame controller handling outside gameplay: Start toggles pause; menus get pad navigation. */
  padFrame(dt: number): void {
    const pad = this.game.input.pad;
    pad.update();
    const split = this.game.split;
    if (split) this.p2Pad.update();
    // Gamepad-only players: a button press is a gesture attempt for audio (browsers send no event).
    if (!this.audio.running && (pad.wasPressed(PAD_BUTTONS) || (split && this.p2Pad.wasPressed(PAD_BUTTONS)))) this.padAudioUnlock();
    // The feedback window is up: Start and pad menu navigation would act on what is under it.
    if (this.feedbackOpen) return;
    // Controller Settings is waiting for a button: it takes the press, Start included.
    if (this.menus.capturing) return this.menus.nav.update(split && !pad.connected ? this.p2Pad : pad, dt);
    const pause = CONFIG.gamepad.bindings.pause;
    if (pad.wasPressed(pause) || (split && this.p2Pad.wasPressed(pause))) {
      if (this.state === 'playing') return this.pause();
      if (this.state === 'paused') return this.resume();
    }
    if (this.join && this.menus.current === 'versus-join') return this.joinFrame();
    // Split-screen pause menu: whichever pad is there navigates it.
    this.menus.nav.update(split && !pad.connected ? this.p2Pad : pad, dt);
  }

  /** Local Versus join screen, once per frame: A on a pad joins P2, A again starts, B backs out (src/input/versusJoin.ts). */
  private joinFrame(): void {
    const j = this.join!;
    const action = joinStep(j, { pads: connectedPadIndices(), aHeld: padsHolding('a'), bHeld: padsHolding('b') });
    if (action === 'joined' || action === 'left') this.audio.ui('join');
    if (action === 'start') return this.startVersusFromJoin();
    if (action === 'back') {
      this.join = null;
      return this.toMenu();
    }
    this.menus.updateVersusJoin(this.joinView());
  }

  private joinView() {
    const pads = connectedPadIndices();
    const j = this.join;
    const p2 = j?.p2 ?? null;
    const devices = p2 !== null && pads.includes(p2) ? assignDevices(pads, true, p2) : null;
    const p1Pad = devices?.[0].pad ?? null;
    return {
      p1: `${this.game.input.pad.fallback === 'touch' ? 'Touch' : 'Keyboard + mouse'}${typeof p1Pad === 'number' ? ` + Controller ${p1Pad + 1}` : ''}`,
      p2: devices ? `Controller ${p2! + 1}` : null,
      pads: pads.length,
    };
  }

  /** Local Versus: the join screen over the attract duel. */
  showVersusJoin(): void {
    this.enterMenuState('quick');
    this.join = newJoinState();
    this.menus.showVersusJoin(this.joinView(), { start: () => this.startVersusFromJoin(), back: () => this.toMenu() });
    if (!connectedPadIndices().length && unsupportedPads().length) this.tellUnsupportedPad();
  }

  private startVersusFromJoin(): void {
    const j = this.join;
    const pads = connectedPadIndices();
    const devices = j && j.p2 !== null ? assignDevices(pads, true, j.p2) : null;
    if (!devices) {
      this.menus.toast('Player 2 needs a controller', 'Press A on a controller to join');
      return;
    }
    this.join = null;
    this.startVersus(devices);
  }

  /**
   * Local Versus: P1 (seat 0, left) against P2 (seat 1, right, the rival's look and palette) in
   * the moonlit arena, split-screen, best of three under VERSUS rules: no AI, reward spells, life
   * packs or god mode, both staffs cosmetic (starter stats), and nothing reported to the hub.
   */
  startVersus(devices: [DeviceBinding, DeviceBinding]): void {
    const g = this.game;
    this.endOnline();
    this.leavePractice();
    this.versusDevices = devices;
    this.mode = 'versus';
    this.dressEnemy(null);
    // P1's pad changes hands (to P2, or to a fixed slot): forget its state without the "pad
    // unplugged" notice, which would pause the match, and play P1 on keyboard + mouse (or touch,
    // whichever they used last) until used.
    g.input.pad.reset();
    g.input.pad.slot = devices[0].pad;
    g.input.pad.excluded.clear();
    if (devices[0].keyboardMouse) g.input.pad.setDevice(g.input.pad.fallback);
    g.playerController.kbm = devices[0].keyboardMouse;
    this.p2Pad.reset();
    this.p2Pad.slot = devices[1].pad;
    this.p2Pad.setDevice('gamepad');
    g.setSplit(true);
    this.versusOn = true;
    if (!this.p2Source) {
      this.p2Source = new LocalHumanSource(g.input, g.rigs[1], g.enemy, g.physics, () => [g.player], { keyboardMouse: false, pad: this.p2Pad });
    }
    this.p2Source.applyPadSettings(this.settings);
    g.controllers[1] = this.p2Source;
    if (!g.extraPads.includes(this.p2Pad)) g.extraPads.push(this.p2Pad);
    g.enemyController = null;
    g.enemy.intent.clear();
    this.hud.setViews(2);
    this.hud.setNames(['P1', 'P2'], [this.items.title]);
    this.beginMatch(null, VERSUS);
  }

  // ------------------------------------------------------------------ Online Duel

  /**
   * Matchmaking for this visit: the dev fake (`?netsim`), the portal game session, or a guest
   * device session. Guests are included. There is no qualifying step.
   */
  private onlineLobby(): OnlineLobby | null {
    if (this.devLobby) return (this.onlineLobbyCache ??= this.devLobby());
    if (this.onlineLobbyCache) return this.onlineLobbyCache;
    if (!this.net) return null;
    const rt = this.hub.openOnlineRealtime(this.net.realtimeFromSdk);
    if (!rt) return null;
    return (this.onlineLobbyCache = new this.net.HubLobby(rt));
  }

  /** The Online Duel menu over the attract duel. `note`: why the last attempt ended. */
  openOnline(note = ''): void {
    this.searchNote = '';
    this.searchT0 = 0;
    this.enterMenuState('quick');
    this.menus.showOnline({
      quick: () => {
        this.searchNote = '';
        this.startOnline('quick');
      },
      create: () => this.startOnline('create'),
      join: (code) => this.startOnline('join', code),
      back: () => this.toMenu(),
    }, note);
    void this.refreshCounts();
    this.paintCounts(note !== '');
  }

  /**
   * Who's online, on the online menu. "Checking…" only while the answer is on its way, and not next
   * to the note that says why the last attempt failed.
   */
  private paintCounts(quiet = false): void {
    const c = this.onlineCounts;
    this.menus.setOnlineCounts(c?.online ?? null, c?.queued ?? null);
    if (c || (this.countsPending && !quiet)) return;
    const line = this.menus.root.querySelector('.menu-panel.online > .online-counts');
    if (line) line.textContent = '';
  }

  /** Search, open a room, or join one; START then begins the match (beginOnline). */
  startOnline(kind: 'quick' | 'create' | 'join', code = ''): void {
    if (!this.net) {
      this.menus.showOnlineStatus('Connecting…', 'Loading Online Duel', { cancel: () => this.openOnline() });
      void import('./net/onlineStack').then((net) => {
        this.net = net;
        if (this.menus.current === 'online-status') this.startOnline(kind, code);
      }, () => this.openOnline('Could not load Online Duel. Check your connection.'));
      return;
    }
    const net = this.net;
    const lobby = this.onlineLobby();
    if (!lobby) {
      this.openOnline('Could not open Online Duel.');
      return;
    }
    const s = this.openSession(net, lobby);
    if (kind === 'quick') void s.quickMatch();
    else if (kind === 'create') {
      void s.createRoom().then((c) => {
        if (c && s.state === 'hosting-room') this.menus.showOnlineStatus('Room Created', 'Share the code. Waiting for your opponent…', { cancel: () => this.openOnline() }, c);
      });
    } else void s.joinRoom(code);
  }

  /** A new session, wired to the screens. */
  private openSession(net: NetStack, lobby: OnlineLobby): OnlineSession {
    this.endOnline();
    this.acceptDeadline = 0;
    this.rematchDeadline = 0;
    const N = CONFIG.net;
    const s = new net.OnlineSession(lobby, {
      scheduler: net.realScheduler,
      staff: getLoadout().staff,
      inputDelayTicks: N.inputDelayTicks,
      maxInputLagTicks: N.maxInputLagTicks,
      interpDelayMs: N.interpDelayMs,
      extrapolateMaxMs: N.extrapolateMaxMs,
      tickMs: CONFIG.sim.fixedDt * 1000,
      pingEveryMs: N.pingEveryS * 1000,
      inputEveryTicks: N.snapEveryTicks,
    });
    this.onlineSession = s;
    this.onlineOutcome = null;
    const cancel = () => this.openOnline();
    s.on('state', (st) => this.onlineState(s, st, cancel));
    s.on('start', (m) => this.beginOnline(s, m));
    s.on('peer', (p) => {
      this.audio.ui(p.present ? 'peerBack' : 'peerLeft');
      this.menus.toast(p.present ? 'Opponent is back' : 'Opponent disconnected', p.present ? '' : `Waiting up to ${p.graceS} s`);
    });
    s.on('outcome', (o) => this.onOutcome(s, o));
    s.on('cancel', (reason) => {
      // On the way into a party's room: joinParty tells whoever asked for it, and they try again.
      if (this.partyRoom && !this.partyRoom.open) return;
      this.audio.ui('peerLeft');
      this.onOnlineEnded(s, reason);
    });
    s.on('found', (f) => {
      this.audio.ui('matchFound');
      this.onFound(s, f);
    });
    s.on('acceptEnd', (m) => this.onAcceptEnd(s, m));
    s.on('rematch', (m) => {
      this.audio.ui('rematch');
      this.onRematch(s, m);
    });
    s.on('room', () => {
      const room = this.partyRoom;
      if (s !== this.onlineSession || !room?.open) return;
      if (s.peerHere && !room.seen) this.audio.ui('peerBack');
      room.seen = s.peerHere;
      this.menus.setPartyRoom(this.partyRoomView(s));
    });
    return s;
  }

  /**
   * No title yet: this player may have come with a party (src/hub/party.ts, main.ts). The line and "Play
   * alone" show when the answer takes longer than a moment (frame()).
   */
  waitForParty(text = 'One moment…'): void {
    this.partyWaitText = text;
    if (this.partyWait === 'on') {
      const line = this.menus.root.querySelector('.party-wait .online-sub');
      if (line) line.textContent = text;
      return;
    }
    if (this.state === 'results') this.toMenu();
    this.partyWait = 'on';
    this.partyWaitFrom = performance.now();
    this.menus.showPartyWait();
  }

  private tickPartyWait(): void {
    if (this.partyWait !== 'on' || performance.now() - this.partyWaitFrom < PARTY_WAIT_SHOW_MS) return;
    this.partyWaitFrom = Infinity;
    this.menus.showPartyWait(this.partyWaitText, {
      alone: () => {
        this.partyWait = 'alone';
        // Leaves the room too, if this page is on its way into it.
        this.toMenu();
        this.onPlayAlone?.();
      },
    });
  }

  /** The hub has answered: the title, unless the party's room or its duel is up. */
  endPartyWait(): void {
    if (this.partyWait === 'on') this.partyWait = 'off';
    // Still on the way in: too late now.
    if (this.partyRoom && !this.partyRoom.open) this.endOnline();
    if (this.menus.current === 'party-wait') this.menus.showMain();
  }

  /**
   * Into the room of two friends who came from the plaza together. Resolves in the room (or in its duel,
   * when that ran already). Rejects with a code; what is on screen stays then.
   */
  async joinParty(room: PartyRoom): Promise<void> {
    const net = (this.net ??= await import('./net/onlineStack'));
    if (this.partyWait === 'alone') throw new HubSdkError('left', 'left');
    const lobby = this.onlineLobby();
    if (!lobby) throw new HubSdkError('no_session', 'no_session');
    const s = this.openSession(net, lobby);
    const mine: OpenRoom = (this.partyRoom = { ...room, open: false, seen: false });
    try {
      await s.joinParty(room.matchId);
    } catch (err) {
      if (this.partyRoom === mine) this.endOnline();
      throw err;
    }
    // Left while the room answered, or in the duel already.
    if (this.partyRoom !== mine) {
      if (s === this.onlineSession) return;
      throw new HubSdkError('left', 'left');
    }
    mine.open = true;
    mine.seen = s.peerHere;
    this.partyWait = 'off';
    this.menus.showPartyRoom(this.partyRoomView(s), { ready: () => s.ready(), leave: () => this.toMenu() });
  }

  private partyRoomView(s: OnlineSession): PartyRoomView {
    return { friend: this.partyRoom?.friend ?? '', here: s.peerHere, ready: s.saidReady };
  }

  private onlineState(s: OnlineSession, st: SessionState, cancel: () => void): void {
    if (s !== this.onlineSession || this.state === 'playing' || this.state === 'paused' || this.partyRoom) return;
    // A rematch joins straight out of the results screen.
    if (st === 'starting' && this.state === 'results') return;
    if (st === 'accepting') return;
    if (st === 'searching') {
      this.searchT0 = performance.now();
      this.menus.showSearching(this.searchView(), { cancel: () => { s.leave(); cancel(); } });
      return;
    }
    if (st === 'rematch') return;
    const screens: Partial<Record<SessionState, [string, string]>> = {
      connecting: ['Connecting…', 'Opening the hub connection'],
      'hosting-room': ['Creating Room…', ''],
      'joining-room': ['Joining Room…', s.roomCode ?? ''],
      starting: ['Opponent Found', 'Starting…'],
    };
    const screen = screens[st];
    if (screen) this.menus.showOnlineStatus(screen[0], screen[1], { cancel: () => { s.leave(); cancel(); } });
  }

  private searchView() {
    const s = this.onlineSession;
    return {
      elapsedS: this.searchT0 ? (performance.now() - this.searchT0) / 1000 : 0,
      online: this.onlineCounts?.online ?? null,
      queued: this.onlineCounts?.queued ?? null,
      note: this.searchNote,
      rttMs: s && s.rttMs >= 0 ? s.rttMs : this.socketRtt,
    };
  }

  private foundView(s: OnlineSession) {
    const f = s.found!;
    const total = this.acceptTotal || f.acceptS;
    return {
      names: f.names,
      accepted: f.accepted,
      seat: f.seat,
      leftS: this.acceptDeadline ? Math.max(0, (this.acceptDeadline - performance.now()) / 1000) : f.acceptS,
      totalS: total,
      rttMs: s.rttMs >= 0 ? s.rttMs : this.socketRtt,
    };
  }

  private rematchView(s: OnlineSession) {
    const m = s.rematchState;
    const offeredBy = m && m.phase === 'offered' ? (m.seat === s.seat ? 'you' : 'them') : null;
    return {
      leftS: this.rematchDeadline ? Math.max(0, (this.rematchDeadline - performance.now()) / 1000) : this.rematchTotal,
      totalS: this.rematchTotal,
      offeredBy,
      youOffered: s.rematchYes || offeredBy === 'you',
    } as const;
  }

  private onFound(s: OnlineSession, f: FoundMsg): void {
    if (s !== this.onlineSession || s.state !== 'accepting') return;
    if (!this.acceptDeadline) {
      this.acceptDeadline = performance.now() + f.acceptS * 1000;
      this.acceptTotal = f.acceptS;
    }
    const view = this.foundView(s);
    if (this.menus.current === 'match-found') this.menus.setMatchFound(view);
    else this.menus.showMatchFound(view, { accept: () => s.accept(), decline: () => s.decline() });
  }

  /** ACCEPT_END. `next` is this seat's own step: re-queue, or back to the menu. */
  private onAcceptEnd(s: OnlineSession, m: AcceptEndMsg): void {
    if (s !== this.onlineSession) return;
    if (m.next === 'queue') {
      this.searchNote = m.status === 'declined' ? 'Opponent declined. Searching again.' : 'No accept. Searching again.';
      this.acceptDeadline = 0;
      this.startOnline('quick');
      return;
    }
    this.openOnline(m.status === 'accept_timeout' ? 'Accept timed out.' : 'Match declined.');
  }

  private onRematch(s: OnlineSession, m: RematchStateMsg): void {
    if (s !== this.onlineSession) return;
    if (m.phase === 'closed') {
      const why = m.reason === 'rematch_timeout' ? 'Rematch timed out.' : 'Rematch declined.';
      // Away past the whole rematch window, the results were never seen: say why the duel was lost.
      const lost = stallForfeit(this.onlineOutcome, s.seat, s.isHost);
      this.openOnline(lost ? `${lost}. ${why}` : why);
      return;
    }
    if (m.phase === 'started') return;
    this.rematchDeadline = performance.now() + m.waitS * 1000;
    this.rematchTotal = m.waitS || 15;
    this.paintRematch();
  }

  private paintRematch(): void {
    const s = this.onlineSession;
    const m = s?.rematchState;
    if (!s || !m || (m.phase !== 'open' && m.phase !== 'offered') || this.state !== 'results') return;
    this.menus.showRematch(this.rematchView(s), {
      yes: () => s.rematch(true),
      no: () => {
        s.rematch(false);
        this.openOnline('Rematch declined.');
      },
    });
  }

  /** Online menu, the search screen, or the accept modal. The fight and the results do not poll. */
  private onlineMenuOpen(): boolean {
    const c = this.menus.current;
    return c === 'online' || c === 'online-status' || c === 'match-found';
  }

  /** At most one `sproto.online_count` every 10 s, and only while an online menu is open. */
  private async refreshCounts(): Promise<void> {
    if (!this.onlineMenuOpen()) return;
    const now = performance.now();
    if (now - this.onlineCountAt < 10_000) return;
    this.onlineCountAt = now;
    const lobby = this.onlineLobby();
    if (!lobby) return;
    const t0 = performance.now();
    this.countsPending = true;
    try {
      const c = await lobby.onlineCount();
      this.socketRtt = Math.max(0, performance.now() - t0);
      this.onlineCounts = { online: c.online, queued: c.queued };
    } catch {
      // Keep the last numbers. The next try waits out the 10 s gap.
    }
    this.countsPending = false;
    this.paintCounts();
    if (this.onlineSession?.state === 'searching') this.menus.setSearching(this.searchView());
  }

  /** Esc on the search screen cancels the ticket. Esc on Match Found declines. */
  /** Esc on an online search or accept screen. True when it did something. */
  private escapeOnline(): boolean {
    const s = this.onlineSession;
    if (!s) return false;
    const cur = this.menus.current;
    if (cur === 'match-found' && s.state === 'accepting') {
      s.decline();
      this.menus.root.querySelectorAll('button').forEach((b) => { (b as HTMLButtonElement).disabled = true; });
      return true;
    }
    if (cur === 'online-status' && (s.state === 'searching' || s.state === 'connecting' || s.state === 'hosting-room' || s.state === 'joining-room' || s.state === 'starting')) {
      s.leave();
      this.openOnline();
      return true;
    }
    return false;
  }

  /** START: both sides set up their game (the host runs the sim, the guest a replica). */
  private beginOnline(s: OnlineSession, start: StartMsg): void {
    if (s !== this.onlineSession) return;
    this.partyRoom = null;
    this.partyWait = 'off';
    this.leaveVersus();
    this.mode = 'online';
    this.dressEnemy(null);
    this.onlineOutcome = null;
    const ctl = (this.onlineCtl = new this.net!.OnlineController(this.game, this.match, s, this.net!.realScheduler));
    ctl.begin(start);
    this.hud.setNames(['You', start.names[1 - start.seat] || 'Opponent'], [this.items.title]);
    this.beginMatch(null, ONLINE, !s.isHost, start);
    this.menus.toast(STAY_HINT.title, STAY_HINT.sub);
  }

  /** An online fight is on screen (playing, or the online pause menu, where the match runs on). */
  private inOnlineFight(): boolean {
    return this.mode === 'online' && this.onlineSession !== null && (this.state === 'playing' || this.state === 'paused');
  }

  /**
   * Back on the tab after hiding it during an online fight: the game loop stopped meanwhile, so say
   * what that cost. A forfeit that arrived while away also shows on the results and the online menu.
   */
  private backFromAway(awayS: number): void {
    const s = this.onlineSession;
    if (!s || this.mode !== 'online') return;
    if (stallForfeit(this.onlineOutcome, s.seat, s.isHost)) this.menus.toast(STALL_FORFEIT.title, STALL_FORFEIT.sub);
    else if (!this.onlineOutcome && this.inOnlineFight()) {
      const n = awayNotice(awayS);
      this.menus.toast(n.title, n.sub);
    }
  }

  /** The server's verdict, shown on the results. Online stakes are 0 Tickets; the client does not mint. */
  private onOutcome(s: OnlineSession, o: OutcomeMsg): void {
    if (s !== this.onlineSession) return;
    this.onlineOutcome = o;
    void this.hub.onOnlineOutcome(o, this.onlineLobby()?.selfId ?? null);
    // Record a forfeit in the host's log and send it before stopping the controller (stop clears
    // the seed and hooks it needs). This listener runs before the controller's own.
    this.onlineCtl?.settleOutcome(o);
    this.onlineCtl?.stop();
    if (this.state === 'results') this.menus.updateResults(this.onlineHead());
    // A match that ended early (forfeit, opponent gone, stall): results now. A finished one keeps
    // its KO beat (onMatchEnd's results timer) and shows the verdict when the screen comes up.
    else if ((this.state === 'playing' || this.state === 'paused') && this.match.phase !== 'matchEnd') this.showResults();
  }

  /** Ended without an outcome: back to the online menu with the reason. */
  private onOnlineEnded(s: OnlineSession, reason: string): void {
    if (s !== this.onlineSession) return;
    const inMatch = this.state === 'playing' || this.state === 'paused';
    this.onlineCtl?.stop();
    if (reason === 'left' && !inMatch) return;
    if (this.state === 'results' && this.mode === 'online') {
      this.menus.setResultNote(this.outcomeText());
      return;
    }
    this.openOnline(this.partyRoom ? partyReason(reason) : onlineReason(reason));
  }

  /** The top of the online results as things stand: the verdict, or this side's own score until it comes. */
  private onlineHead(): Pick<ResultData, 'title' | 'victory' | 'subtitle'> {
    return { ...onlineTitle(this.onlineOutcome, this.onlineSession?.seat ?? 0, [this.match.wins[0], this.match.wins[1]]), subtitle: this.outcomeText() };
  }

  /** Results line. The stake is always 0 Tickets; `paid` on the outcome is not shown and not minted. */
  private outcomeText(): string {
    const o = this.onlineOutcome;
    const s = this.onlineSession;
    const stake = '0 Tickets';
    if (!o) return s && s.state === 'ended' ? `The server sent no result · ${stake}` : `Confirming with the server… · ${stake}`;
    const won = o.winnerSeat === (s?.seat ?? 0);
    switch (o.status) {
      case 'verified':
        return `Confirmed · ${stake}`;
      case 'forfeit':
        return won ? `Opponent left, you win · ${stake}` : `${(s && stallForfeit(o, s.seat, s.isHost)) ?? 'Forfeited'} · ${stake}`;
      case 'disputed':
        return disputedText(o, stake);
      case 'draw':
        return `Draw · ${stake}`;
      case 'timeout':
        return `Ran out of time · ${stake}`;
      case 'both_left':
        return `Both players left · ${stake}`;
      default:
        return `The server ended the match · ${stake}`;
    }
  }

  /** Leave any online search or match (the server treats it as leaving) and undo its wiring. */
  private endOnline(): void {
    const s = this.onlineSession;
    const ctl = this.onlineCtl;
    const room = this.partyRoom;
    this.onlineCtl = null;
    this.onlineSession = null;
    this.partyRoom = null;
    // The friend hears at once that nobody comes, instead of waiting for the room's end.
    if (room?.open && s?.state === 'party-room') room.left();
    if (s?.active) s.leave();
    if (!ctl) return;
    // Only what an online match changed is put back (the AI rival, the local role).
    ctl.stop();
    if (this.game.enemyController === null) this.game.enemyController = this.aiDriver;
    this.game.role = 'local';
    this.game.fixedTimeScale = false;
  }

  /** Back to one player on one screen (every non-Versus mode starts with this). */
  /**
   * Practice: the tutorial against a training dummy (the rival's look, standing on its mark). A
   * real match on the sim under PRACTICE rules, with the dummy's seat scripted by the Tutorial and
   * the fight kept open until the lessons are done.
   */
  startPractice(): void {
    const g = this.game;
    this.endOnline();
    this.leaveVersus();
    this.mode = 'practice';
    this.dressEnemy(null);
    g.enemyController = null;
    g.enemy.intent.clear();
    g.controllers[1] = this.tutorial.source;
    g.practice = true;
    g.ui.classList.add('practice');
    this.hud.setNames(['You', 'Training Dummy'], [this.items.title]);
    this.beginMatch(null, PRACTICE);
    this.tutorial.begin();
  }

  /** Undo startPractice (any other mode starting, or a menu). */
  private leavePractice(): void {
    const g = this.game;
    this.tutorial.end();
    if (!g.practice) return;
    g.practice = false;
    g.ui.classList.remove('practice');
    if (g.controllers[1] === this.tutorial.source) g.controllers[1] = null;
    g.enemyController = this.aiDriver;
  }

  /** Every lesson is done (or skipped): remember it and offer a first Quick Duel. */
  private finishPractice(earned: number, count: number): void {
    this.campaign.markPracticeDone();
    this.enterMenuState('quick');
    this.dressEnemy(null);
    this.ai.setProfile(this.quickProfile());
    this.resetAttract();
    this.menus.showPracticeDone(
      { earned, count, rival: CONFIG.ai.difficulty[this.settings.quickDifficulty].label },
      { duel: () => this.startMatch(), again: () => this.startPractice(), menu: () => this.toMenu() },
    );
  }

  private leaveVersus(): void {
    const g = this.game;
    this.join = null;
    this.leavePractice();
    if (!this.versusOn) return;
    this.versusOn = false;
    g.setSplit(false);
    if (g.controllers[1] === this.p2Source) g.controllers[1] = null;
    g.extraPads.length = 0;
    g.enemyController = this.aiDriver;
    g.input.pad.reset();
    g.input.pad.slot = 'any';
    g.input.pad.excluded.clear();
    g.playerController.kbm = true;
    this.p2Pad.reset();
    this.p2Pad.slot = null;
    this.hud.setViews(1);
  }

  private applySettings(s: Settings): void {
    this.settings = s;
    saveSettings(s);
    const g = this.game;
    g.rig.sensitivity = CONFIG.camera.sensitivity * s.sensitivity;
    g.rig.invertY = s.invertY;
    g.renderer.setQuality({ graphics: s.graphics, bloom: s.bloom, shadows: s.shadows });
    this.audio.applySettings(s);
    g.playerController.applyPadSettings(s);
    g.playerController.applyTouchSettings(s);
    this.touchControls.applySettings(s);
    this.p2Source?.applyPadSettings(s);
    for (const r of g.rigs) r.sensitivity = CONFIG.camera.sensitivity * s.sensitivity;
  }

  /** Menu background: both wizards duel; a KO resets the arena after a beat. */
  private attractTick(dt: number): void {
    if (this.state !== 'menu') return;
    const g = this.game;
    g.actionsLocked = false;
    const foe = nearestStanding(g.player, g.enemies);
    if (foe) this.attract.setTarget(foe);
    this.attract.update(dt);
    if (!g.player.alive || !foe) {
      this.attractReset += dt;
      if (this.attractReset > 2.5) this.resetAttract();
    }
  }

  private resetAttract(): void {
    const g = this.game;
    this.attractReset = 0;
    g.resetArena();
    for (const w of g.wizards) w.resetForRound(false);
    g.spawnWizards();
    this.ai.reset();
    this.partnerAi.reset();
    this.attract.setTarget(g.enemy);
    this.attract.reset();
  }

  /** The Quick Duel rival the player chose on the main menu (Settings.quickDifficulty). */
  private quickProfile(): AIProfile {
    return CONFIG.ai.difficulty[this.settings.quickDifficulty];
  }

  /** Quick Duel: the Rival at the chosen difficulty, in the moonlit arena. */
  startMatch(): void {
    this.endOnline();
    this.leaveVersus();
    this.mode = 'quick';
    // The sim plays the rival, so the choice goes into its setup (and the input log).
    this.game.simDifficulty = this.settings.quickDifficulty;
    this.dressEnemy(null);
    this.ai.setProfile(this.quickProfile());
    this.hud.setNames(['You', CONFIG.teams[1].name], [this.items.title]);
    this.beginMatch(null);
  }

  /**
   * Boss Gauntlet from fight 1: its card. The saved run is only replaced when Begin is pressed
   * (startBossFight), so New Gauntlet then Main Menu still offers Continue.
   */
  newGauntlet(): void {
    this.campaign.index = 0;
    if (!this.game.qaMode && !this.story.data.channelChangedSeen) {
      this.playOpening();
      return;
    }
    this.showBossCard(true);
  }

  /**
   * Background download of the gauntlet boss models needed next: the saved fight's boss, or with
   * `after` the one after it. Skipped while an online duel is set up or running (it needs none).
   */
  prefetchNextBoss(after = false): void {
    if (this.onlineSession || this.mode === 'online') return;
    const boss = after ? this.campaign.nextBoss : this.campaign.boss;
    if (boss) void this.game.assets.ensureModels(bossModelKeys(boss)).catch(() => undefined);
  }

  /** Boss Gauntlet from the saved fight. */
  continueGauntlet(): void {
    this.campaign.resume();
    this.showBossCard();
    if (!this.game.qaMode && this.story.data.gauntletStoryActive && !this.story.data.paidInFull) {
      const line = continueLine(false);
      if (line) this.menus.toast('Wizard Sproto', line.text);
    }
  }

  /**
   * Pre-fight card for the current gauntlet boss, over a preview of their arena. `freshRun`: New
   * Gauntlet's fight-1 card (Begin starts the run over; the card says so if that replaces a save).
   */
  showBossCard(freshRun = false): void {
    const c = this.campaign;
    const boss = c.boss;
    // Boss stage models load on demand (AssetLoader.loadAll skips them): wait for this boss's.
    const keys = bossModelKeys(boss);
    if (!this.game.assets.modelsReady(keys)) {
      // Show the card only if the player is still on the screen they asked from: a slow load must
      // not jump over a screen opened since (it would also end an online search or Local Versus).
      const from = this.menus.current;
      this.menus.toast('Summoning…', bossDisplayName(boss));
      void this.game.assets.ensureModels(keys).then(() => {
        if (this.state !== 'playing' && this.state !== 'paused' && this.campaign.boss === boss && this.menus.current === from) this.showBossCard(freshRun);
      });
      return;
    }
    this.enterMenuState('gauntlet');
    this.audio.bossCard(boss);
    this.freshRun = freshRun;
    // The fight after this one, while the card is read.
    this.prefetchNextBoss(true);
    this.dressEnemy(boss);
    this.resetAttract();
    this.menus.showBossIntro(
      {
        boss, index: c.index, total: c.total, rewardLearned: c.hasLearned(boss.reward), rewardNote: this.rewardNote(),
        beginNote: freshRun && c.canContinue ? `Replaces your save at fight ${c.saved.next + 1}` : undefined,
      },
      { begin: () => this.startBossFight(), back: () => this.toMenu() },
    );
  }

  /**
   * Whether a win on the current boss card would be saved: 'god' while god mode is on, 'skipped'
   * when earlier fights of this run were won in god mode (Campaign.continuesSave), else null.
   */
  private rewardNote(): UnsavedReason | null {
    if (CONFIG.debug.godMode) return 'god';
    return this.campaign.continuesSave ? null : 'skipped';
  }

  /** One life against the current gauntlet boss (all three stages), in their arena. */
  startBossFight(): void {
    if (this.shouldPitch()) {
      this.playPitch();
      return;
    }
    if (this.freshRun) {
      // Begin on New Gauntlet's card: now the run starts over.
      this.freshRun = false;
      this.campaign.startNew();
    }
    const boss = this.campaign.boss;
    this.endOnline();
    this.leaveVersus();
    this.mode = 'gauntlet';
    this.dressEnemy(boss);
    const names = ['You', boss.name], titles = [this.items.title, boss.title];
    if (boss.partner) names.push(boss.partner.name);
    this.hud.setNames(names, titles);
    this.beginMatch(boss);
  }

  /** Rematch / Retry / pause "Restart": the same opponent again. */
  restart(): void {
    if (this.mode === 'gauntlet') this.startBossFight();
    else if (this.mode === 'practice') this.startPractice();
    else if (this.mode === 'versus' && this.versusDevices) {
      const pad = this.versusDevices[1].pad;
      if (typeof pad !== 'number' || connectedPadIndices().includes(pad)) return this.startVersus(this.versusDevices);
      // Player 2's controller is gone: nobody would play that seat, so they join again.
      this.toMenu();
      this.showVersusJoin();
      this.menus.toast('Controller disconnected', "Player 2's controller is not connected");
    } else this.startMatch();
  }

  /**
   * The player's reward spells: everything the campaign save has learned, plus all five while god
   * mode is on (testing; never saved). Called whenever either changes and at every match start.
   * `base`: what counts as learned, when it is not the save (a running fight after a Forget).
   */
  syncLearned(base: Iterable<string> = this.campaign.unlocked): void {
    const learned = this.game.player.learned;
    learned.clear();
    for (const id of [...base]) learned.add(id as RewardSpellId);
    // The sim's setup takes only the earned spells: its god mode adds the rest, and takes them back.
    this.game.simLearned = [...learned];
    if (CONFIG.debug.godMode) for (const id of REWARD_SPELLS) learned.add(id);
  }

  /**
   * Settings: "Forget learned spells". The save keeps its progress and clears. A running fight keeps
   * the spells it started with (they are in its setup and its replay), so its HUD does too.
   */
  forgetSpells(): void {
    this.campaign.forgetSpells();
    const kept = (this.state === 'playing' || this.state === 'paused') && this.match.rules.rewardSpells;
    if (!kept) this.syncLearned();
    this.menus.toast('Spells Forgotten', kept ? 'This fight keeps them. They are gone from the next one' : 'Beat the bosses again to relearn them');
  }

  /**
   * God mode (testing): toggled from Settings, F9 or "99" (mid-fight too), or `?god`. Never saved.
   * Once the fight is decided (the final KO) its result is settled: a toggle before the results
   * changes nothing.
   */
  setGodMode(on: boolean): void {
    if (on && (this.state === 'playing' || this.state === 'paused') && !this.match.rules.godModeAllowed) {
      this.menus.toast('God mode is off here', 'Local Versus and online duels are played even');
      return;
    }
    const live = (this.state === 'playing' || this.state === 'paused') && !this.match.decided;
    // On the sim, a toggle mid-fight applies from the next tick and goes into the input log, so the
    // replay plays it the same way.
    if (live && this.game.sim && !this.game.sim.setGodMode(on)) {
      this.menus.toast('God mode unchanged', 'Too many toggles this fight');
      return;
    }
    this.game.setGodMode(on);
    this.syncLearned((this.state === 'playing' || this.state === 'paused') && this.game.simLearned ? this.game.simLearned : undefined);
    if (this.state !== 'playing' && this.state !== 'paused') this.applySkin();
    if (on && live) this.godUsed = true;
    this.menus.syncGodMode(on);
    if (this.menus.current === 'boss') this.menus.setBossRewardNote(this.rewardNote());
    this.menus.toast(on ? 'God Mode On' : 'God Mode Off', on ? `No damage · unlimited mana · no cooldowns · ${CONFIG.debug.godPowerMultiplier}× damage` : '', on ? 'god-on' : 'god-off');
  }

  /**
   * Rival look, stats, AI profile and arena theme for a boss, or the default rival in the
   * moonlit arena (`null`). The caller sets the AI profile for Quick Duel.
   */
  private dressEnemy(boss: BossDef | null): void {
    const g = this.game;
    if (g.enemy.staff) {
      g.enemy.staff = null;
      g.enemy.visual.setStaff(null, null);
    }
    g.setupEnemy(boss);
    const theme = boss ? boss.theme : 'moonlit';
    if (g.arena.theme !== theme) g.arena.applyTheme(theme);
    this.audio.theme(theme);
    if (boss) this.ai.setProfile(boss.ai);
    if (boss?.partner) this.partnerAi.setProfile(boss.partner.ai);
    this.applyRivalColors(boss ? boss.palette : null);
    this.hud.setPartnerColors(boss?.partner?.palette ?? null);
  }

  /** HUD/menu accents for the rival (health bar, pips, arrow, results) follow the boss palette. */
  private applyRivalColors(team: TeamPalette | null): void {
    const style = this.game.ui.style;
    if (!team) {
      for (const k of ['--rival', '--rival-hi', '--rival-lo']) style.removeProperty(k);
      return;
    }
    const c = new THREE.Color(team.spell);
    style.setProperty('--rival', `#${c.getHexString()}`);
    style.setProperty('--rival-hi', `#${c.clone().lerp(WHITE, 0.5).getHexString()}`);
    style.setProperty('--rival-lo', `#${c.clone().multiplyScalar(0.75).getHexString()}`);
  }

  private beginMatch(boss: BossDef | null, rules?: Readonly<MatchRules>, replica = false, online?: StartMsg): void {
    const g = this.game;
    this.disposeTitleStage();
    const r = rules ?? (boss ? undefined : QUICK);
    const reports = (r ?? (boss ? GAUNTLET : QUICK)).reportToHub;
    this.reportMatchId = reports && !replica ? this.hub.beginFight() : null;
    const even = r !== undefined && !r.godModeAllowed;
    this.audio.gameplayMuted = false;
    g.player.intent.clear();
    this.syncLearned();
    // Versus / online: no reward spells, and the staff is the look only (starter stats).
    if (even) g.player.learned.clear();
    if (online) {
      const own = online.staffs[online.seat];
      const rival = online.staffs[1 - online.seat];
      this.mountStaff(g.player, isStaffId(own) ? own : SPROTO_STAFF, true);
      this.mountStaff(g.enemy, isStaffId(rival) ? rival : SPROTO_STAFF, true);
    } else {
      this.applyStaff(even);
    }
    this.looks.refresh(true);
    // God mode's stats come back on the player (the menu's background duel fights without them),
    // except where the rules forbid it: then they stay held off, whatever the flag says.
    g.holdGodMode(even);
    this.gauntletOutcome = null;
    this.winUnsaved = null;
    this.godUsed = !even && CONFIG.debug.godMode;
    this.cinematic.abort();
    this.cinematic.armed = boss !== null;
    this.menus.hide();
    this.hud.show(true);
    g.rig.orbit = false;
    g.playerControl = true;
    this.state = 'playing';
    this.resultsTimer = 0;
    if (replica) this.match.prepareReplica(r ?? ONLINE);
    else this.match.startMatch(boss, r);
    this.audio.setPaused(false);
    // Loads this match's sounds (usually fetched already in the menu's idle time) and starts the
    // director's match flow. Online staffs come from the start message.
    this.audio.matchBegin({
      mode: this.mode,
      boss,
      staffs: online ? online.staffs.map((id) => (isStaffId(id) ? id : null)) : g.wizards.map((w) => w.staff?.id ?? null),
    });
    if (this.requireLock) {
      // An online match never waits for the mouse: the other player's game keeps going.
      if (r?.pause !== false) g.simulating = g.input.locked;
      g.input.requestLock();
    }
    this.director.arm(this.mode === 'gauntlet' && boss !== null && !g.qaMode);
  }

  /** The graphics are gone: a local fight waits in the pause menu. An online one cannot. */
  private holdForGraphics(): void {
    if (this.graphics.lost && this.mode !== 'online') this.pause();
  }

  /**
   * Back to the mouse in a fight that runs without it (a stray touch let go of it, the fight was
   * started by a tap, a controller was put down): it does not aim until it is captured, so say so.
   * A click takes it, and a tap or the controller goes on without it. An online fight cannot wait.
   */
  private holdForMouse(): void {
    const g = this.game;
    // Once the fight is decided there is nothing left to aim at: its results are on the way.
    if (this.state !== 'playing' || !this.requireLock || g.input.locked || this.menus.visible || this.feedbackOpen || g.qaMode || this.resultsTimer > 0) return;
    if (this.mode !== 'online') {
      if (!g.simulating) return;
      g.simulating = false;
      this.audio.setPaused(true);
    }
    if (g.input.canLock) this.menus.showClickToResume();
    else this.showLockHelp();
  }

  /** The fight goes on: what waited for the mouse has it, or does without. */
  private playOn(): void {
    this.menus.hide();
    this.game.simulating = true;
    this.audio.setPaused(false);
  }

  /** The "mouse not captured" screen is up. Stories open between fights only, so this is the one. */
  private get lockHelpOpen(): boolean {
    return this.state === 'playing' && this.menus.current === 'story';
  }

  /** The browser keeps refusing the mouse (or cannot give it): say so, with a way out. */
  private showLockHelp(): void {
    const can = this.game.input.canLock;
    // Tapped: fingers need no mouse, so the fight goes on without it.
    const again = () => {
      if (this.game.input.pad.device !== 'touch') return this.game.input.requestLock();
      this.playOn();
    };
    this.menus.showStory({
      kicker: this.mode === 'online' ? 'The duel goes on' : 'Waiting to start',
      title: 'Mouse not captured',
      lines: [{
        speaker: '',
        text: can
          ? 'The game aims with the mouse, and your browser is not letting it. Try again, or allow this site to hide the pointer. A controller works without it: press any button on it.'
          : 'The game aims with the mouse, and this browser cannot hand it over. Use a desktop browser, a controller (press any button on it) or a touch screen (tap it).',
      }],
      choices: [{ id: 'retry', label: 'Try again' }],
      skipLabel: 'Main menu',
    }, {
      done: again,
      choice: again,
      skip: () => this.toMenu(),
    });
    // Trying again cannot help a browser without the API.
    if (!can) this.menus.root.querySelector('[data-choice="retry"]')?.remove();
  }

  pause(): void {
    if (this.state !== 'playing' || this.feedbackOpen) return;
    if (this.mode === 'online') {
      // Online never pauses: an overlay over the running fight (Resume / Forfeit).
      this.state = 'paused';
      this.pausedAt = performance.now();
      this.game.input.releaseLock();
      this.menus.showOnlinePause({ resume: () => this.resume(), forfeit: () => (this.onlineCtl ? this.onlineCtl.forfeit() : this.onlineSession?.forfeit()) });
      return;
    }
    this.state = 'paused';
    this.pausedAt = performance.now();
    this.game.simulating = false;
    this.game.input.releaseLock();
    const boss = this.match.boss;
    const g = this.game;
    // Each boss's current stage (both in a double fight).
    const stages: StageInfo[] = [];
    if (boss) {
      for (const w of g.enemies) {
        const st = g.stagesOf(w);
        if (st?.current) stages.push({ index: st.stage, name: st.current.name, who: boss.partner ? w.name : '', down: !w.alive });
      }
    }
    const sub = boss ? `Fight ${this.match.bossIndex + 1} of ${BOSSES.length} · ${bossDisplayName(boss)}, ${boss.title}` : this.mode === 'practice' ? 'Training arena' : `Round ${this.match.round}`;
    this.menus.showPause(sub, stages, boss ? 'Restart Fight' : this.mode === 'practice' ? 'Restart Practice' : 'Restart Match', this.mode);
    if (boss && this.mode === 'gauntlet' && this.story.notePauseRemote()) {
      const line = pauseRemoteLine();
      if (line) this.menus.toast('The Remote', `${line.text} Helpful.`);
    }
    this.audio.setPaused(true);
  }

  resume(): void {
    if (this.state !== 'paused' || this.feedbackOpen) return;
    // Nothing to see yet: the notice says why (GraphicsNotice).
    if (this.graphics.lost && this.mode !== 'online') return;
    this.state = 'playing';
    this.menus.hide();
    if (this.mode === 'online') {
      if (this.requireLock) this.game.input.requestLock();
      return;
    }
    this.audio.setPaused(false);
    if (this.requireLock && !this.game.input.locked) {
      // Stay frozen until the mouse is captured again.
      this.game.simulating = false;
      this.game.input.requestLock();
    } else {
      this.game.simulating = true;
    }
  }

  /**
   * The feedback window is opening. Freeze the game where it stands, without the pause menu (the
   * window is the overlay) and without changing `state`, and return what to put back. An online
   * match cannot pause: this returns false, the fight runs on, and only the mouse is let go.
   */
  holdForFeedback(): FeedbackHold | false {
    const g = this.game;
    const locked = g.input.locked;
    this.feedbackOpen = true;
    g.input.clearHeld();
    if (this.mode === 'online' || this.onlineSession || this.onlineCtl) {
      this.feedbackRelock = locked && this.state === 'playing';
      g.input.releaseLock();
      return false;
    }
    const hold: FeedbackHold = { state: this.state, simulating: g.simulating, locked };
    g.simulating = false;
    if (this.state === 'playing') {
      g.input.releaseLock();
      this.audio.setPaused(true);
    }
    return hold;
  }

  /** The feedback window closed over a frozen game: back to exactly what `holdForFeedback` found. */
  releaseFeedback(hold: FeedbackHold): void {
    const g = this.game;
    this.feedbackOpen = false;
    g.input.clearHeld();
    // Something else moved the game on meanwhile (it should not: the sim was stopped). Leave it.
    if (this.state !== hold.state) return;
    if (hold.state !== 'playing') {
      g.simulating = hold.simulating;
      return;
    }
    this.audio.setPaused(false);
    if (hold.locked && this.requireLock) {
      // Stay frozen until the mouse is captured again (pointerlockchange starts the sim; if the
      // browser refuses, pointerlockerror shows "Click to resume").
      g.simulating = false;
      g.input.requestLock();
    } else {
      g.simulating = hold.simulating;
    }
  }

  /** The feedback window is gone, paused or not (online: take the mouse back). Safe to call twice. */
  endFeedback(): void {
    this.feedbackOpen = false;
    const relock = this.feedbackRelock;
    this.feedbackRelock = false;
    if (relock && this.state === 'playing' && this.requireLock) this.game.input.requestLock();
  }

  toMenu(): void {
    if (this.pendingConnect) {
      this.story.beginConnect(this.pendingConnect.bossId, true);
      this.pendingConnect = null;
    }
    this.director.arm(false);
    this.syncLearned();
    this.applySkin();
    this.audio.leaveGauntlet();
    this.enterMenuState('quick');
    this.dressEnemy(null);
    this.ai.setProfile(this.quickProfile());
    this.resetAttract();
    this.looks.refresh();
    this.looks.fetchTitle();
    this.menus.showMain();
  }

  /** A fight, an online search or match, or the wait for a party: nothing about the account may come up now. */
  get busy(): boolean {
    return this.state === 'playing' || this.state === 'paused' || !!this.onlineSession || this.partyWait === 'on';
  }

  /** A menu is up, and no duel runs or is on its way: the party's card may show (src/hub/party.ts). */
  get cardFree(): boolean {
    if (this.partyWait === 'on' || this.feedbackOpen || !this.menus.visible || this.state === 'playing') return false;
    if (this.state === 'results') return this.onlineSession?.state !== 'starting';
    return this.state === 'paused' ? this.mode !== 'online' : !this.onlineSession;
  }

  /**
   * Sign in, from the main menu or the notice that the session ended: leaves the page and comes back to
   * the menu. An account has its own gauntlet run, so a run this device would leave behind is named first.
   */
  signIn(): void {
    if (this.busy) return;
    this.toMenu();
    const c = this.campaign;
    const go = () => this.hub.signIn();
    if (c.onlyOnThisPage) return this.menus.confirmSignIn('This browser does not store your progress. What you won on this visit is gone when you leave the page.', go);
    if (c.owner().kind === 'account' || !c.canContinue) return go();
    this.menus.confirmSignIn(`Your Boss Gauntlet run (fight ${c.saved.next + 1} of ${BOSSES.length}) stays on this device. An account plays its own run. You find this one here again when you play without signing in.`, go);
  }

  /**
   * "Back to hub" and "Reload" on the notice about the hub session. It can also stand beside a fight that
   * runs: that one is held, and asked about like from its own menu.
   */
  leavePage(to: 'hub' | 'reload'): void {
    this.pause();
    this.menus.leavePage(to);
  }

  /** Shared by the main menu, boss cards and the gauntlet-complete screen: attract duel behind a menu. */
  private enterMenuState(mode: GameMode): void {
    const g = this.game;
    this.endOnline();
    this.leaveVersus();
    // A match left through the pause menu must not keep simulating (and finishing) behind the menu.
    g.stopSim();
    this.match.rules = QUICK;
    g.spells.rewardSpellsEnabled = true;
    this.freshRun = false;
    this.cinematic.abort();
    this.cinematic.armed = false;
    this.mode = mode;
    this.state = 'menu';
    this.match.phase = 'menu';
    this.match.boss = null;
    g.tickets.spawnInterval = CONFIG.tickets.spawnInterval;
    this.resultsTimer = 0;
    g.input.releaseLock();
    g.simulating = true;
    g.playerControl = false;
    g.rig.orbit = true;
    this.audio.gameplayMuted = true;
    this.hud.show(false);
    this.audio.setPaused(false);
    this.audio.screen('menu');
    // The background duel is a show, not a test drive: stock stats even with god mode on.
    g.holdGodMode(true);
  }

  /**
   * The fight's result is settled here, once, from what happened while it was live (`godUsed` ignores
   * toggles after the final KO): nothing done before the results show changes it. A gauntlet win
   * saves progress and teaches the boss's spell only if god mode was never on in it and the run so
   * far is saved (Campaign.continuesSave); otherwise it moves you on in this session only: no saved
   * progress, no clear, no spell, and the results say why.
   */
  private onMatchEnd(winner: Wizard | null): void {
    this.resultsTimer = 2.2;
    this.winUnsaved = null;
    if (this.mode === 'gauntlet' && this.match.boss && winner === this.game.player) {
      const c = this.campaign;
      this.gauntletOutcome = c.isLast ? 'complete' : 'next';
      c.lastLearned = null;
      if (this.godUsed) this.winUnsaved = 'god';
      else {
        const before = new Set(c.defeated);
        const saved = c.recordWin();
        if (saved === 'unsaved') this.winUnsaved = 'skipped';
        else {
          // Only a saved clear of the whole gauntlet: a god-mode or skipped run never comes here.
          if (saved === 'complete' && !this.game.qaMode) this.onGauntletClear?.();
          this.syncLearned();
          const fresh = c.defeated.filter((id) => !before.has(id)).map((id) => skinDef(id)?.name).filter(Boolean);
          if (fresh.length) this.menus.toast('Character unlocked', `${fresh.join(' & ')}: pick in Loadout`);
        }
      }
    }
    // Hub reports go around Campaign.recordWin. A gauntlet win against a story boss posts
    // sproto.boss_defeated (the hub pays). Quick Duel posts no Tickets. A god-mode win reports nothing.
    // Local Versus and online report nothing from the client (rules.reportToHub; see planDuelWin).
    if (!this.game.qaMode && this.match.rules.reportToHub) {
      const bossId = this.match.boss?.id ?? null;
      const sim = this.game.sim;
      void this.hub.onDuelWin(
        {
          mode: this.mode === 'practice' ? 'versus' : this.mode,
          playerWon: winner === this.game.player,
          bossId,
          godMode: this.godUsed || !!(sim && sim.world.setup.godMode),
          // A fair win in a run that got here through god-mode wins saves nothing: it reports nothing.
          runSkipped: this.mode === 'gauntlet' && this.winUnsaved === 'skipped',
          elapsed: this.match.elapsed,
          matchId: this.reportMatchId ?? undefined,
          replay: sim ? sim.log() : undefined,
        },
        (title, sub) => {
          setSessionRelics(this.hub.connected ? this.hub.relics : null);
          this.menus.toastNext(title, sub, 'tickets');
        },
      );
    }
  }

  /**
   * "NEW SPELL LEARNED": the reward spell a gauntlet win just taught, after the results. `then` is
   * where the results' primary button was going (the next boss's card, or the completion screen).
   */
  showSpellReveal(id: RewardSpellId, then: MenuAction): void {
    this.state = 'results';
    this.audio.screen('reward', { spell: id });
    this.menus.showSpellReveal(id, { next: then, menu: () => this.toMenu() });
  }

  /** The pitch plays once, after Begin, and never in the QA harness or a finished story. */
  private shouldPitch(): boolean {
    return !this.game.qaMode && this.mode === 'gauntlet' && !this.story.data.paidInFull && !this.story.pitchSeen(this.campaign.boss.id);
  }

  private playOpening(): void {
    this.enterMenuState('gauntlet');
    this.dressEnemy(null);
    this.ai.setProfile(this.quickProfile());
    this.resetAttract();
    const skip = openingSkipLines();
    this.audio.screen('story');
    this.menus.showStory({
      kicker: 'Moonlit Ruins',
      title: 'Channel Changed',
      lines: openingLines().map(caption),
      asides: openingAsides().map((a) => ({ label: a.label, ...caption(a.line) })),
    }, {
      done: () => {
        this.story.markChannel();
        this.showBossCard(true);
      },
      skip: () => {
        this.story.markChannel();
        this.showBossCard(true);
        this.menus.toast(skip[0]?.text ?? 'NO SIGNAL. NEEDS A COMPUTER.', skip[1]?.text ?? 'Staffs up. One life against each boss.');
      },
    });
  }

  private playPitch(): void {
    const boss = this.campaign.boss;
    this.story.markPitch(boss.id);
    const lines = pitchLines(boss.id).map(caption);
    if (!lines.length) {
      this.startBossFight();
      return;
    }
    this.audio.screen('story');
    this.menus.showStory({
      kicker: `Fight ${this.campaign.index + 1} of ${BOSSES.length}`,
      title: bossDisplayName(boss),
      lines,
    }, { done: () => this.startBossFight(), skip: () => this.startBossFight() });
  }

  private playPending(then: () => void): void {
    const pending = this.pendingConnect;
    this.pendingConnect = null;
    if (!pending || !this.story.beginConnect(pending.bossId, true)) {
      then();
      return;
    }
    const side = pending.bossId in CONNECT_SIDE ? CONNECT_SIDE[pending.bossId as keyof typeof CONNECT_SIDE] : '';
    const lines = connectScript(pending.bossId, pending.spellNew).map(caption);
    this.audio.screen('story');
    this.menus.showStory({
      kicker: 'The Remote',
      title: 'Between fights',
      lines: lines.length ? lines : [{ speaker: 'The Remote', text: 'NO SIGNAL.' }],
      extra: side && !this.story.sideSeen(side) ? { label: 'Look closer' } : undefined,
    }, {
      done: then,
      skip: then,
      extra: () => {
        if (!side) return;
        this.story.inspect(side);
        const more = sideScript(side).map(caption);
        this.audio.screen('story');
        this.menus.showStory({
          kicker: 'Look closer',
          title: 'A keepsake',
          lines: more.length ? more : lines,
        }, { done: then, skip: then });
      },
    });
  }

  private playEnding(returning: boolean): void {
    this.enterMenuState('quick');
    this.dressEnemy(null);
    this.ai.setProfile(this.quickProfile());
    this.resetAttract();
    const approach = (returning ? [shopReturnLine()].filter((l) => l !== null) : endingApproach(this.story.sideSeen('se-6'))).map((l) => caption(l!));
    this.audio.screen('story');
    this.menus.showStory({
      kicker: 'Moonlit Ruins',
      title: 'Paid in Full',
      lines: approach.length ? approach : endingPurchase().map(caption),
      choices: [
        { id: 'buy', label: 'Buy the computer' },
        { id: 'not-yet', label: 'Not yet' },
      ],
      skipLabel: 'Skip and buy',
    }, {
      done: () => this.finishShop(true),
      skip: () => this.finishShop(true),
      choice: (id) => this.finishShop(id !== 'not-yet'),
    });
  }

  private finishShop(buy: boolean): void {
    if (!buy) {
      this.story.deferShop();
      const line = endingDeferLine();
      this.showSportingComplete();
      if (line) this.menus.toast('Wizard Sproto', line.text);
      return;
    }
    this.story.buy();
    this.audio.screen('story');
    this.menus.showStory({
      kicker: 'Moonlit Ruins',
      title: 'Paid in Full',
      lines: [...endingPurchase(), ...endingPull()].map(caption),
    }, { done: () => this.showSportingComplete(), skip: () => this.showSportingComplete() });
  }

  private openShop(): void {
    if (this.game.qaMode || this.story.data.paidInFull) return;
    this.playEnding(true);
  }

  private touchBottle(): void {
    const sip = drinkTimeSpirit();
    this.menus.toast('Time Spirit Potion', sip.line?.text ?? 'It will not open here.');
  }

  private storyExchangeLine(): string | null {
    if (this.game.qaMode || !this.story.noteExchange()) return null;
    return exchangeLine()?.text ?? null;
  }

  /** The sporting clear. The first story clear goes through Paid in Full instead. */
  private showSportingComplete(): void {
    this.enterMenuState('quick');
    this.dressEnemy(null);
    this.ai.setProfile(this.quickProfile());
    this.resetAttract();
    const clears = this.campaign.saved.clears;
    const story = !this.game.qaMode && this.story.data.paidInFull && clears > 1 && this.story.noteRestock() ? restockLine()?.text : undefined;
    this.audio.screen('complete');
    this.menus.showCampaignComplete(
      { clears, unsaved: this.winUnsaved, story },
      { again: () => this.newGauntlet(), menu: () => this.toMenu() },
    );
  }

  /** After the final boss: the gauntlet-complete screen over the moonlit arena. */
  showCampaignComplete(): void {
    if (!this.game.qaMode && !this.winUnsaved && !this.story.data.paidInFull && !this.story.data.endingSeen && this.story.data.remote >= 5) {
      this.playEnding(false);
      return;
    }
    this.showSportingComplete();
  }

  /** Results screen. Public so QA can finish a match without waiting for the results delay. */
  showResults(): void {
    const g = this.game;
    this.state = 'results';
    this.resultsTimer = 0;
    this.audio.gameplayMuted = true;
    g.input.releaseLock();
    g.playerControl = false;
    this.hud.show(false);
    this.director.arm(false);
    const rounds = this.match.roundWinners.map((w) => (w === g.player ? 'win' : w ? 'lose' : 'draw') as 'win' | 'lose' | 'draw');
    const p1Won = this.match.wins[0] > this.match.wins[1];
    // A double fight's two bosses share one column.
    const enemy = { ...g.enemy.stats };
    for (const w of g.enemies) {
      if (w === g.enemy) continue;
      for (const k of Object.keys(enemy) as (keyof typeof enemy)[]) enemy[k] += w.stats[k];
    }
    const stats = { player: { ...g.player.stats }, enemy };
    const boss = this.match.boss;
    let data: ResultData;
    if (boss) {
      const c = this.campaign;
      const next = c.nextBoss;
      const learned = p1Won ? c.lastLearned : null;
      const unsaved = p1Won ? this.winUnsaved : this.godUsed ? 'god' : null;
      this.pendingConnect = !g.qaMode && p1Won && !unsaved ? { bossId: boss.id, spellNew: !!learned } : null;
      const after = (action: () => void) => () => this.playPending(action);
      const onward = this.gauntletOutcome === 'complete' || !next
        ? { label: 'Claim Victory', action: after(() => this.showCampaignComplete()) }
        : { label: 'Next Fight', sub: bossDisplayName(next), action: after(() => (c.advance(), this.showBossCard())) };
      // A newly learned spell is revealed on the way onward.
      const primary = !p1Won
        ? { label: 'Retry', action: () => this.startBossFight() }
        : learned
          ? { label: 'Continue', action: () => this.showSpellReveal(learned, onward) }
          : onward;
      const name = bossDisplayName(boss);
      const pair = !!boss.partner;
      const quote = g.qaMode ? null : p1Won ? resultLine(boss.id, true) : koLines()[Math.floor(Math.random() * Math.max(1, koLines().length))];
      data = {
        title: p1Won ? 'Victory' : 'Defeat',
        subtitle: quote?.text ?? (p1Won ? `${name}, ${boss.title}, ${pair ? 'fall' : 'falls'}.` : `${name}, ${boss.title}, ${pair ? 'win' : 'wins'} this time.`),
        eyebrow: `Fight ${this.match.bossIndex + 1} of ${BOSSES.length}${p1Won ? (unsaved ? ' · not saved' : ' cleared') : ''}`,
        boss,
        primary,
        victory: p1Won,
        names: ['You', name],
        // One life, one round: the fight's facts instead of a round strip.
        rounds: [],
        facts: this.fightFacts(p1Won),
        tag: unsaved === 'god' ? 'God mode · progress not saved' : unsaved === 'skipped' ? 'Not saved · earlier wins used god mode' : undefined,
        learned: learned ? REWARD_SPELL_INFO[learned].name : undefined,
        ...stats,
      };
    } else if (this.mode === 'online') {
      const me = this.onlineSession?.seat ?? 0;
      const opp = this.onlineSession?.start?.names[1 - me] || 'Opponent';
      data = {
        ...this.onlineHead(),
        eyebrow: 'Online Duel',
        names: ['You', opp],
        rounds,
        primary: { label: 'Online Menu', action: () => this.openOnline() },
        ...stats,
      };
    } else if (this.mode === 'versus') {
      const draw = this.match.wins[0] === this.match.wins[1];
      data = {
        title: draw ? 'Draw' : p1Won ? 'Player 1 wins' : 'Player 2 wins',
        subtitle: `${this.match.wins[0]} – ${this.match.wins[1]}`,
        eyebrow: 'Local Versus',
        victory: p1Won,
        names: ['P1', 'P2'],
        rounds,
        ...stats,
      };
    } else {
      const rival = CONFIG.teams[1].name;
      let subtitle = p1Won ? `You bested the ${rival}.` : `The ${rival} wins this time.`;
      if (!g.qaMode && this.mode === 'quick' && p1Won) {
        if (this.campaign.defeated.length > 0 && this.story.noteQuick()) subtitle = quickCadenceLine()?.text ?? subtitle;
        else if (this.story.data.paidInFull) {
          const skin = this.currentSkin();
          if (skin.id !== DEFAULT_SKIN && this.story.noteSkin(skin.id)) subtitle = skinQuip(skin.id)?.text ?? subtitle;
        }
      }
      data = {
        title: p1Won ? 'Victory' : 'Defeat',
        subtitle,
        victory: p1Won,
        names: ['You', rival],
        rounds,
        ...stats,
      };
    }
    this.menus.showResults(data);
    if (this.mode === 'online') this.paintRematch();
    this.audio.screen('results');
  }

  /** Gauntlet results: fight length, how far each boss got, life packs, health left. */
  private fightFacts(won: boolean): { label: string; value: string }[] {
    const g = this.game;
    const m = this.match;
    const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    const roman = ['I', 'II', 'III'];
    const reached = g.enemies
      .map((w) => {
        const st = g.stagesOf(w);
        if (!st?.current) return '';
        return g.partnerActive ? `${w.name} ${roman[st.stage]}` : `${st.stage + 1} of 3 · ${st.current.name}`;
      })
      .filter(Boolean)
      .join(' · ');
    const lp = g.lifePacks;
    const facts = [
      { label: 'Fight time', value: clock(m.elapsed) },
      { label: g.partnerActive ? 'Stages reached' : 'Stage reached', value: reached },
      { label: 'Life packs', value: `${lp.collected} of ${CONFIG.lifePacks.maxPerFight}` },
    ];
    if (won) facts.push({ label: 'Health left', value: `${Math.round((g.player.health / g.player.maxHealth) * 100)}%` });
    return facts;
  }

  private frame(dt: number): void {
    const g = this.game;
    // A fight that started, or came back from the feedback window, while the graphics are gone.
    if (this.graphics.lost) this.holdForGraphics();
    const lessons = this.tutorial.result;
    // (A frozen Practice waits for the feedback window to close, like a fight's results.)
    if (lessons && this.mode === 'practice' && this.state === 'playing' && !this.feedbackOpen) this.finishPractice(lessons.earned, lessons.count);
    if (this.state === 'playing' || this.state === 'paused') this.hud.update(dt);
    if (this.state === 'playing') this.director.tick(dt);
    const session = this.onlineSession;
    if (session?.active && !this.onlineCtl?.active) session.update();
    this.hud.setPing(this.onlineCtl?.active ? session?.rttMs ?? -1 : null);
    if (this.onlineMenuOpen() && performance.now() - this.onlineCountAt >= 10_000) void this.refreshCounts();
    this.tickOnlineScreens();
    this.touchFrame();
    // Auto graphics: a fight that keeps running too slowly drops a level (menus, pauses and cinematics don't count).
    g.renderer.watchFrameRate(g.frameTime, this.state === 'playing' && g.simulating && !this.menus.visible && g.cinematicScale === 1 && !g.qaMode);
    // A frozen fight's results wait for the feedback window to close, and for a local pause menu
    // (Esc, a lost mouse, a pad unplugged during the KO beat) to be resumed: the KO delay is kept.
    // Online fights run on, so their results come up even with the duel menu open.
    const liveFight = this.state === 'playing' || (this.state === 'paused' && this.mode === 'online');
    if (this.resultsTimer > 0 && liveFight && !(this.feedbackOpen && !g.simulating)) {
      this.resultsTimer -= dt;
      if (this.resultsTimer <= 0) this.showResults();
    }
    this.audio.frame(dt, g.renderer.camera);
  }

  /** Countdown rings and the search clock (text only; the ring dash is the time left), and the waiting line. */
  private tickOnlineScreens(): void {
    this.tickPartyWait();
    const s = this.onlineSession;
    if (!s) return;
    if (s.state === 'searching' && this.menus.current === 'online-status') this.menus.setSearching(this.searchView());
    else if (s.state === 'accepting' && s.found && this.menus.current === 'match-found') this.menus.setMatchFound(this.foundView(s));
    else if (s.state === 'rematch' && this.menus.current === 'results' && (s.rematchState?.phase === 'open' || s.rematchState?.phase === 'offered')) {
      this.menus.setRematch(this.rematchView(s));
    }
  }
}
