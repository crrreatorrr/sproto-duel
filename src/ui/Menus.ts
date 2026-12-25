import type { GameMode } from '../App';
import { BRAND, MODES, MODE_ORDER, seal, sheet } from './spellMenu';
import { CONFIG, type Difficulty } from '../config';
import type { ExchangeView, HubStatus } from '../hub/link';
import type { ItemRow, ItemsView } from '../hub/sharedItems';
import { ITEM_TEXT } from '@metaverse/hub-sdk';
import { padGlyph, type InputDevice, type PadButton, type PadStyle } from '../core/Gamepad';
import {
  ACTION_LABELS, DEADZONE_MAX, DEADZONE_MIN, applyControlPrefs, bindKey, bindPad, clearKey, defaultControlPrefs,
  keyLabel, loadControlPrefs, saveControlPrefs, type BindResult, type ControlPrefs, type KeyAction, type PadAction,
} from '../input/controlPrefs';
import { moveKeys } from './moveKeys';
import { fullscreenSupported, isFullscreen, toggleFullscreen } from './fullscreen';
import { REWARD_SPELLS, REWARD_SPELL_INFO, type RewardSpellId } from '../spells/rewardCatalog';
import { rewardIcon } from './icons';
import { MENU_BACK, MenuNav } from './MenuNav';
import { resolveImage } from '../assets/AssetLoader';
import { bossStagePortrait } from '../assets/manifest';
import { STAGE_COUNT, stageAttackSummary } from '../campaign/BossStages';
import { ARENA_NAMES, BOSSES, bossDisplayName, type BossDef, type BossFighter } from '../campaign/levels';
import { bossPortraitHtml, bossStyleVars } from '../campaign/portrait';
import { ticketChipLabel, ticketChipText } from './ticketChip';
import type { MenuCue } from '../audio/uiSounds';
import { GRAPHICS_LABEL, GRAPHICS_SETTINGS, QUALITY, graphicsLabel, resolveLevel, type GraphicsSetting } from '../render/quality';
import { touchOnly } from '../input/touchOnly';
import { followKeyboard } from './keyboard';
import './phoneMenus.css';

/**
 * Room code alphabet and length for typing a code with a controller (MenuNav's pad text entry).
 * Same as ROOM_ALPHABET / ROOM_CODE_LENGTH in net/protocol (a test keeps them equal); not imported,
 * so the online protocol stays in its lazily loaded chunk.
 */
export const ROOM_CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const ROOM_CODE_MAX = 6;

export interface Settings {
  /** Multiplier on CONFIG.camera.sensitivity. */
  sensitivity: number;
  invertY: boolean;
  /**
   * Volume slider positions, 0..1. The audio facade squares them into gain (`sliderGain`, v²), so
   * half way is −12 dB. Ambience and Interface scale within Effects.
   */
  master: number;
  music: number;
  sfx: number;
  ambience: number;
  ui: number;
  /** Every sound off (Settings → Audio and the pause sheet). The sliders keep their values. */
  mute: boolean;
  /**
   * How the volume sliders map to gain: 2 = squared. Saves without it were linear and are
   * converted on load (√v keeps each saved level as loud as it was).
   */
  volumeCurve: number;
  /** How much the renderer draws (render/quality.ts); 'auto' picks a level for this device. */
  graphics: GraphicsSetting;
  bloom: boolean;
  shadows: boolean;
  /** Controller: multiplier on CONFIG.gamepad.sensitivity. */
  padSensitivity: number;
  padInvertY: boolean;
  /** Controller aim assist strength (0 = off, 1 = default). */
  aimAssist: number;
  rumble: boolean;
  /** Touch: multiplier on the look drag's speed. */
  touchSensitivity: number;
  /** Touch: size of the on-screen buttons (1 = default). */
  touchScale: number;
  /** Touch: the move thumb on the right, the buttons on the left. */
  touchLeftHanded: boolean;
  /** Quick Duel's rival: Apprentice ('easy'), Adept ('normal') or Archmage ('hard'). */
  quickDifficulty: Difficulty;
}

const DIFFICULTY_ORDER: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const DIFFICULTY_BLURB: Record<Difficulty, string> = {
  easy: 'slower to react, misses more',
  normal: 'dodges, shields and punishes',
  hard: 'fast, accurate, reflects your spells',
};

const STORAGE_KEY = 'arcane-duel-settings';

type NumericSetting = 'sensitivity' | 'master' | 'music' | 'sfx' | 'ambience' | 'ui' | 'padSensitivity' | 'aimAssist' | 'touchSensitivity' | 'touchScale';

/** The volume sliders (Settings → Audio). */
const VOLUME_KEYS = ['master', 'music', 'sfx', 'ambience', 'ui'] as const;
/** `Settings.volumeCurve` of today's saves: squared sliders. */
const VOLUME_CURVE = 2;

/**
 * Default slider position for a linear default gain (CONFIG.audio, unchanged since the sliders
 * were linear): √g on the 5 % grid, so a fresh install sounds as before.
 */
const volumeDefault = (gain: number): number => Math.round(Math.sqrt(Math.max(0, Math.min(1, gain))) * 20) / 20;

/** The Settings sliders' ranges. A saved number outside one is clamped into it. */
const SLIDERS: Record<NumericSetting, { min: number; max: number; step: number }> = {
  master: { min: 0, max: 1, step: 0.05 },
  music: { min: 0, max: 1, step: 0.05 },
  sfx: { min: 0, max: 1, step: 0.05 },
  ambience: { min: 0, max: 1, step: 0.05 },
  ui: { min: 0, max: 1, step: 0.05 },
  sensitivity: { min: 0.3, max: 2.5, step: 0.05 },
  padSensitivity: { min: 0.3, max: 2.5, step: 0.05 },
  aimAssist: { min: 0, max: 1.5, step: 0.05 },
  touchSensitivity: { min: 0.3, max: 2.5, step: 0.05 },
  touchScale: { min: 0.8, max: 1.3, step: 0.05 },
};

/**
 * Checks a saved settings object field by field against the defaults: a number must be finite
 * (clamped to its slider), a toggle a boolean, the rival and the graphics choice one of the listed. Anything else, and any
 * key the game doesn't know, falls back to the default. A wrong-typed `sensitivity` used to reach
 * the camera as NaN (QA DUEL-006: black screen, no movement).
 */
export function sanitizeSettings(saved: unknown, defaults: Settings): Settings {
  const out: Settings = { ...defaults };
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out;
  const src = saved as Record<string, unknown>;
  const set = out as unknown as Record<string, unknown>;
  for (const key of Object.keys(defaults) as (keyof Settings)[]) {
    const value = src[key];
    if (key === 'quickDifficulty') {
      if (DIFFICULTY_ORDER.includes(value as Difficulty)) out.quickDifficulty = value as Difficulty;
    } else if (key === 'graphics') {
      if (GRAPHICS_SETTINGS.includes(value as GraphicsSetting)) out.graphics = value as GraphicsSetting;
    } else if (typeof defaults[key] === 'boolean') {
      if (typeof value === 'boolean') set[key] = value;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      const range = SLIDERS[key as NumericSetting];
      set[key] = range ? Math.min(range.max, Math.max(range.min, value)) : value;
    }
  }
  // Volumes saved before the squared sliders were linear gains: √v keeps each as loud as it was.
  if (src.volumeCurve !== VOLUME_CURVE) {
    for (const key of VOLUME_KEYS) {
      const value = src[key];
      if (typeof value === 'number' && Number.isFinite(value)) out[key] = Math.sqrt(out[key]);
    }
  }
  out.volumeCurve = VOLUME_CURVE;
  // A legacy `practiceDone` rides along untouched: the campaign's device copy still reads it from
  // this key (campaign/progress.ts readLegacyProgress), and saveSettings writes the object back.
  if (src.practiceDone === true) set.practiceDone = true;
  return out;
}

/** The settings as this tab last loaded or saved them: saveSettings writes only what differs from it. */
let lastSaved: Settings | null = null;

export function loadSettings(): Settings {
  const s = readSettings() ?? defaultSettings();
  lastSaved = { ...s };
  return s;
}

function defaultSettings(): Settings {
  return {
    sensitivity: 1,
    invertY: false,
    master: volumeDefault(CONFIG.audio.master),
    music: volumeDefault(CONFIG.audio.music),
    sfx: volumeDefault(CONFIG.audio.sfx),
    ambience: 1,
    ui: 1,
    mute: false,
    volumeCurve: VOLUME_CURVE,
    graphics: 'auto',
    bloom: CONFIG.render.bloom,
    shadows: CONFIG.render.shadows,
    padSensitivity: 1,
    padInvertY: false,
    aimAssist: CONFIG.gamepad.aimAssist.strength,
    rumble: CONFIG.gamepad.rumble.enabled,
    touchSensitivity: 1,
    touchScale: 1,
    touchLeftHanded: false,
    quickDifficulty: 'easy',
  };
}

/** The stored settings, checked field by field, or null when there are none (or they are unreadable). */
function readSettings(): Settings | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      // Older saves carried a `difficulty` from before the single Rival; the choice now lives in
      // `quickDifficulty` and starts at Apprentice. `practiceDone` moved into the campaign's progress
      // store (it is progress, kept per hub account); an old value stays in the save untouched for
      // the device copy to read. sanitizeSettings keeps the known keys (and `practiceDone`) only,
      // so `difficulty` is dropped there.
      return sanitizeSettings(JSON.parse(raw), defaultSettings());
    }
  } catch {
    // Storage unavailable (private mode, blocked): defaults are fine.
  }
  return null;
}

/**
 * Save what this tab changed on top of what is stored now. Another tab may have saved since this one
 * loaded: writing the whole object would undo its changes.
 */
export function saveSettings(s: Settings): void {
  try {
    const stored = readSettings();
    let out = s;
    if (stored && lastSaved) {
      const before = lastSaved;
      const changed = (Object.keys(s) as (keyof Settings)[]).filter((key) => s[key] !== before[key]);
      out = { ...stored, ...Object.fromEntries(changed.map((key) => [key, s[key]])) };
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
    lastSaved = { ...s };
  } catch {
    // Not critical.
  }
}

export interface ResultData {
  title: string;
  subtitle: string;
  /** Styles the screen in player 1's colour (true) or player 2's / the rival's (false). */
  victory: boolean;
  names: [string, string];
  rounds: ('win' | 'lose' | 'draw')[];
  /** Boss Gauntlet (one round): facts shown instead of the round strip, e.g. fight time and stage reached. */
  facts?: { label: string; value: string }[];
  /** A pill above the title, e.g. "God mode · progress not saved". */
  tag?: string;
  player: { damageDealt: number; casts: number; hits: number; perfects: number; dodges: number };
  enemy: { damageDealt: number; casts: number; hits: number; perfects: number; dodges: number };
  /** Small line above the title, e.g. "Fight 2 of 5". */
  eyebrow?: string;
  /** Campaign boss for the portrait and colours. */
  boss?: BossDef;
  /** Main button; defaults to "Rematch" (MenuHandlers.restart). */
  primary?: MenuAction;
  /** A reward spell this win taught for the first time (its name): a chip, then the reveal screen. */
  learned?: string;
}

/** One skippable story beat. Lines are plain text; the menu escapes them. */
export interface StoryView {
  kicker: string;
  title: string;
  lines: { speaker: string; text: string }[];
  /** Optional looks around the opening. They show a line and do not finish the beat. */
  asides?: { label: string; speaker: string; text: string }[];
  extra?: { label: string };
  /** Shown on the last line instead of Continue. */
  choices?: { id: string; label: string }[];
  /** Skip button label. Defaults to Skip. On the terminal, skip still buys. */
  skipLabel?: string;
}

/** A button: its label, an optional second line (e.g. the next boss's name), and what it does. */
export interface MenuAction {
  label: string;
  sub?: string;
  action(): void;
}

/**
 * Why beating the boss on the card would save nothing: 'god', god mode is on; 'skipped', earlier
 * fights of this run were won in god mode (App.rewardNote).
 */
export type UnsavedReason = 'god' | 'skipped';

/** What the boss intro card shows. */
export interface BossIntro {
  boss: BossDef;
  /** 0-based fight number. */
  index: number;
  total: number;
  /** The player already knows this boss's reward spell. */
  rewardLearned?: boolean;
  /** A win here would not be saved (the reward line says so instead of "Defeat to learn"). */
  rewardNote?: UnsavedReason | null;
  /** A line under Begin, e.g. that it replaces the saved run (New Gauntlet). */
  beginNote?: string;
}

/** A boss's current stage, for the pause screen. */
export interface StageInfo {
  /** 0-based stage. */
  index: number;
  name: string;
  /** Whose stage, in a double fight (shown before it); '' for a lone boss. */
  who?: string;
  /** That boss is knocked out this round. */
  down?: boolean;
}

const NUMERALS = ['I', 'II', 'III'];

/** Actions that have a controller button (the rest are on the sticks). */
const PAD_ACTION_SET: ReadonlySet<string> = new Set<PadAction>(['sprint', 'jump', 'dodge', 'bolt', 'blast', 'shield', 'stun', 'ultimate', 'carpet', 'pump', 'vape', 'lockon', 'breath', 'pause']);
const DEFAULT_BIND_NOTE = 'Pick a slot, then press the new key or button. One already in use swaps with it.';
/** On a phone the screen lists the controller only: there are no keys to press. */
const PAD_BIND_NOTE = 'For a controller: tap a slot, then press the new button. One already in use swaps with it.';

/** Saved gauntlet progress, for the main menu. */
export interface GauntletStatus {
  canContinue: boolean;
  /** Boss that Continue would start. */
  next: BossDef | null;
  nextIndex: number;
  clears: number;
}

/** Quick-match search screen. `rttMs` is -1 until a sample exists. */
export interface SearchView {
  elapsedS: number;
  online: number | null;
  queued: number | null;
  note: string;
  rttMs: number;
}

/** Match-found accept window. `leftS` counts down from `totalS`. */
export interface FoundView {
  names: [string, string];
  accepted: [boolean, boolean];
  seat: 0 | 1;
  leftS: number;
  totalS: number;
  rttMs: number;
}

/** A party's room (showPartyRoom). */
export interface PartyRoomView {
  friend: string;
  /** The friend's page is in the room. */
  here: boolean;
  /** It was, and is not now. The hub keeps the place until the room's time is up. */
  gone: boolean;
  /** This player said ready. The hub does not say so of the friend. */
  ready: boolean;
}

/** Rematch prompt on the results screen. */
export interface RematchView {
  leftS: number;
  totalS: number;
  offeredBy: 'you' | 'them' | null;
  youOffered: boolean;
}

/** Local Versus join screen state (App polls the pads and repaints it). */
export interface VersusJoinView {
  /** What P1 plays with, e.g. "Keyboard + mouse" or "Keyboard + mouse + Controller 1". */
  p1: string;
  /** What P2 plays with once joined, or null while waiting for a pad. */
  p2: string | null;
  /** Connected controllers. */
  pads: number;
}

/** What the Items screen needs (src/hub/sharedItems.ts). */
export interface ItemsMenu {
  view(): ItemsView;
  /** Ask the hub again. Never rejects. */
  load(): Promise<void>;
  /** Put the item on, or take it off when it is worn. Resolves with what to say, '' when it is saved. */
  toggle(id: string): Promise<string>;
}

/** The import question (SDK `IMPORT_TEXT`), and `adding`: on the same button while the answer is on its way. */
export type ImportText = Record<'question' | 'accept' | 'adding' | 'decline' | 'later', string>;

export interface MenuHandlers {
  /** Quick Duel against the Rival at Settings.quickDifficulty. */
  start(): void;
  /** Practice: the playable tutorial against a training dummy. Missing hides the button. */
  practice?(): void;
  /** The Practice lessons were finished once (progress): the main menu stops pointing at them. */
  practiceDone?(): boolean;
  /** Local Versus: open the join screen. */
  versus?(): void;
  /** Online Duel on the main menu. Null hides the button. `why` is the second line; a disabled button still shows. */
  online?(): { enabled: boolean; why: string } | null;
  openOnline?(): void;
  /** Boss Gauntlet from fight 1. */
  gauntlet(): void;
  /** Resume the saved gauntlet. */
  continueGauntlet(): void;
  gauntletStatus(): GauntletStatus;
  resume(): void;
  /** Open the hub feedback window (the pause menus' Send Feedback). */
  feedback?(): void;
  restart(): void;
  quit(): void;
  settingsChanged(s: Settings): void;
  /** God mode (testing) is session-only, so it lives outside the saved Settings. */
  godMode(): boolean;
  setGodMode(on: boolean): void;
  /** A UI sound (src/audio/uiSounds.ts MenuCue: the contract's UiCue plus menu-only cues). */
  uiSound(kind: MenuCue): void;
  /** Mute toggled (Settings → Audio or the pause sheet). Also in `settingsChanged`'s `mute`. */
  setMuted?(muted: boolean): void;
  /** Reward spells the player can cast now (saved ones, plus all five in god mode). */
  learnedSpells(): ReadonlySet<RewardSpellId>;
  /** Reward spells the campaign save has learned. */
  savedSpells(): ReadonlySet<RewardSpellId>;
  /** Settings: forget the learned reward spells. */
  forgetSpells(): void;
  /** Hub session, if this visit was opened from a portal. */
  hubStatus(): HubStatus;
  /** Spend Tickets for Verse. The server enforces the rate and the daily cap. */
  exchangeTickets(tickets: number): Promise<ExchangeView>;
  /** Close the hub session and go back to the Sproto Duel portal. */
  exitHub(): void;
  /** The main menu's sign-in button ("Sign in", "Create account"). Null or missing: no button. */
  signInLabel?(): string | null;
  /** Leave for the hub's sign-in screen and come back here. */
  signIn?(): void;
  /** Re-read the Ticket balance for the main menu's chip (read only; standalone does nothing). */
  refreshTickets?(): Promise<unknown>;
  /** Owned staffs and the equipped one. Sproto is always owned. */
  staffRack(): { owned: { id: string; name: string; line: string; accent: string; bolt: string }[]; selected: string; ranked: boolean };
  /** Equip a staff. No-op mid-fight. */
  selectStaff(id: string): void;
  /** The Paid in Full terminal is still waiting. Missing or false hides the button. */
  pendingShop?(): boolean;
  openShop?(): void;
  /** The Time Spirit Potion is in hand. It does not open. */
  pendingBottle?(): boolean;
  touchBottle?(): void;
  /** One line after the first successful exchange, or null. */
  storyExchange?(): string | null;
  /** Character skins (look only): every one, locked until its boss is beaten, and the chosen one. */
  characterRack?(): { skins: { id: string; name: string; line: string; accent: string; locked: boolean }[]; selected: string };
  /** Wear a character skin. No-op mid-fight; a locked one says how to unlock it. */
  selectCharacter?(id: string): void;
  /** The loadout preview slot (App fills it). */
  titleStage?(slot: HTMLElement): void;
  /** The player's items from the other games. Null, or missing: the Loadout has no Items button. */
  items?(): ItemsMenu | null;
  /**
   * A fight is going on behind the menu: 'local' (paused), 'online' (a live match that never
   * pauses), or null. Main Menu and Hub ask before leaving one.
   */
  inFight?(): 'local' | 'online' | null;
  /** Leave for the hub from any menu (an online search or match is closed first). Defaults to exitHub. */
  toHub?(): void;
  /** Load the page again (an online search or match is closed first). */
  reload?(): void;
  /** False while there is progress that only this page has: leaving it loses that. */
  progressKept?(): boolean;
  /** Controller settings changed the bindings: relabel what shows them (the HUD). */
  controlsChanged?(): void;
}

/**
 * The standard options a menu screen offers in its top-right bar, besides Full Screen (always
 * there when the browser supports it). `reopen` brings the screen back after Controller Settings.
 * A screen whose own panel already has Main Menu or Return to Hub (marked data-sys-main /
 * data-sys-hub) leaves that one out of the bar.
 */
export interface SysOptions {
  main?: boolean;
  hub?: boolean;
  /** Controller Settings (false on that screen itself). Default true. */
  controls?: boolean;
  reopen(): void;
}

/** A key's printed name: KeyW -> W, Digit1 -> 1, ShiftLeft -> Shift, Escape -> Esc. */
export function keyName(code: string): string {
  if (code === 'Escape') return 'Esc';
  return code.replace(/^Key|^Digit|^Numpad/, '').replace(/(Left|Right)$/, '');
}

/** Keys for an action, deduplicated ("Shift", not "Shift / Shift"). */
const keys = (codes: readonly string[]) => [...new Set(codes.map(keyName))].join(' / ');

/** How to Play's keyboard rows, from CONFIG.controls (so they always match the real bindings). */
export function keyboardControls(): [string, string][] {
  const K = CONFIG.controls;
  return [
    [moveKeys(), 'Move'],
    [keys(K.sprint), 'Sprint (drains mana)'],
    [keys(K.jump), 'Jump'],
    [keys(K.dodge), 'Dodge roll (brief invulnerability)'],
    [`Left click / ${keys(K.bolt)}`, 'Bolt: fast, cheap, hold to fire'],
    [`Right click / ${keys(K.blast)}`, 'Blast: slow orb, area damage'],
    [keys(K.shield), 'Shield: blocks. Perfect timing reflects'],
    [keys(K.stun), 'Stun beam: freezes for 1s'],
    [keys(K.ultimate), 'Ultimate: arena-wide shockwave'],
    [keys(K.pause), 'Pause'],
    ['Arrows / W S, Enter / Space, Esc', 'Menus: move, select, back'],
  ];
}

/** Controller rows for How to Play, from CONFIG.gamepad.bindings, in the pad's own glyphs. */
function padControls(style: PadStyle): [string, string][] {
  const b = CONFIG.gamepad.bindings;
  const g = (x: readonly string[]) => x.map((n) => padGlyph(n, style)).join(' / ');
  return [
    ['Left stick', 'Move (analog)'],
    ['Right stick', 'Camera'],
    [`${g(b.sprint)} (hold)`, 'Sprint'],
    [`${g(b.dodge)}`, 'Dodge roll'],
    [`${g(b.jump)}`, 'Jump'],
    [`${g(b.bolt)} (hold)`, 'Bolt'],
    [g(b.blast), 'Blast'],
    [g(b.shield), 'Shield (perfect timing reflects)'],
    [g(b.stun), 'Stun beam'],
    [g(b.ultimate), 'Ultimate'],
    [g(b.pause), 'Pause'],
    [`D-pad, ${padGlyph('a', style)} / ${padGlyph('b', style)}`, 'Menus: move, select, back'],
  ];
}

/**
 * Touch rows for How to Play: the on-screen controls (src/input/touch) under the names their buttons
 * show. Left-handed swaps the sides.
 */
export function touchControls(leftHanded: boolean): [string, string][] {
  const [move, look] = leftHanded ? ['Right', 'left'] : ['Left', 'right'];
  return [
    [`${move} thumb`, 'Move. Push further to sprint (drains mana)'],
    [`Drag the ${look} side`, 'Look and aim'],
    ['Bolt', 'Fast, cheap, hold to fire. Drag while holding to aim'],
    ['Blast', 'Slow orb, area damage'],
    ['Shield', 'Blocks. Perfect timing reflects'],
    ['Stun', 'Beam: freezes for 1s'],
    ['Ultimate', 'Arena-wide shockwave, once it is charged'],
    ['Jump', 'Jump'],
    ['Roll', 'Dodge roll (brief invulnerability)'],
    ['Boss spells', 'One button for each you have learned'],
    ['Pause', 'The button at the top'],
  ];
}

/** This device has a touch screen (a phone, a tablet, a laptop with one). */
export function hasTouchScreen(): boolean {
  return (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || touchOnly();
}

/** The boss that teaches reward spell `id`. */
const teacher = (id: RewardSpellId): BossDef => BOSSES.find((b) => b.reward === id)!;

/** Key and pad buttons for a reward spell, e.g. "Z · D-pad ←". */
function rewardKeys(id: RewardSpellId, style: PadStyle): string {
  const key = CONFIG.controls[id][0].replace(/^Key|^Digit/, '');
  return `${key} · ${CONFIG.gamepad.bindings[id].map((b) => padGlyph(b, style)).join(' / ')}`;
}

/** One row of the Items screen. A row that does nothing when pressed is still a button, so a pad can reach its text. */
function itemRowHtml(row: ItemRow): string {
  const idle = row.can === null || row.saving;
  const mark = row.saving ? 'Saving…' : row.can === 'wear' ? 'Wear' : row.can === 'remove' ? 'Take off' : ITEM_TEXT[row.status];
  return `<button type="button" class="item-row ${row.status}" data-item="${escapeHtml(row.id)}" aria-pressed="${row.status === 'worn'}"${idle ? ' aria-disabled="true"' : ''}><b>${escapeHtml(row.name)}</b><em>${mark}</em><small>${escapeHtml(row.line)}</small></button>`;
}

const START_ACTS = new Set(['begin', 'start', 'gauntlet', 'practice', 'again']);
const OPEN_ACTS = new Set(['settings', 'more', 'howto', 'loadout', 'items', 'exchange', 'online', 'versus']);
const LEAVE_ACTS = new Set(['menu', 'quit', 'leave']);

/**
 * The UI cue a menu button press sounds. Runs after the button's own handler, so it reads the
 * result (a staff that did not equip is an error; the mute button says what it is now).
 */
export function buttonCue(btn: HTMLElement): MenuCue {
  const act = btn.dataset.act ?? '';
  const sys = btn.dataset.sys ?? '';
  const screen = btn.closest('.menu-screen');
  if (btn.getAttribute('aria-busy') === 'true') return 'click';
  if (btn.getAttribute('aria-disabled') === 'true') return 'error';
  if (btn.dataset.staff !== undefined) return btn.classList.contains('equipped') ? 'equip' : 'error';
  if (btn.dataset.category !== undefined || btn.dataset.mode !== undefined) return 'tab';
  if (btn.dataset.difficulty !== undefined || btn.dataset.graphics !== undefined) return 'toggle';
  if (act === 'mute') return btn.getAttribute('aria-pressed') === 'true' ? 'toggleOff' : 'toggle';
  if (sys === 'fullscreen') return 'toggle';
  if (act === 'resume' || act === 'return') return 'resume';
  if (screen?.classList.contains('story') && (act === 'next' || act === 'skip' || btn.dataset.aside !== undefined)) return 'story';
  if (START_ACTS.has(act) || (act === 'continue' && !screen?.classList.contains('reveal'))) return 'start';
  if (OPEN_ACTS.has(act) || sys === 'controls') return 'open';
  if (LEAVE_ACTS.has(act) || sys === 'main' || sys === 'hub') return 'close';
  if (btn.matches(MENU_BACK)) return 'back';
  return 'click';
}

/** Main menu, pause, settings and results screens (DOM overlays). */
export class Menus {
  readonly root: HTMLElement;
  /** Gamepad navigation over whichever screen is open (App drives it each frame). */
  readonly nav: MenuNav;
  /** Glyph set for controller prompts; App keeps it in sync with the connected pad. */
  padStyle: PadStyle = 'xbox';
  private device: InputDevice = touchOnly() ? 'touch' : 'kbm';
  private readonly toastEl: HTMLElement;
  private settings: Settings;
  private selection: GameMode = 'quick';
  private sessionMode: GameMode = 'quick';
  private screen: HTMLElement | null = null;
  /** The boss card on screen (its reward line follows god mode: setBossRewardNote). */
  private bossIntro: BossIntro | null = null;
  /** Controller settings being edited (the live layout: applied and saved on every change). */
  private controls: ControlPrefs = loadControlPrefs();
  /** The pause sheet (or a screen opened from it) is up: its sound plays once, when it opens. */
  private pauseOpen = false;
  /** The spell reveal is on screen: its shimmer loop stops when the screen goes. */
  private revealLive = false;
  /** The latest results, kept up to date while Controls is open over them, so Back shows the present. */
  private results: { data: ResultData; rematch: { view: RematchView; h: { yes(): void; no(): void } } | null } | null = null;
  /** Watches whether the open screen is taller than the window (watchOverflow). */
  private overflow: ResizeObserver | null = null;
  /** Press-to-bind in progress on the controller screen. */
  private capture: { kind: 'key' | 'pad'; action: string; slot: number; btn: HTMLButtonElement } | null = null;

  constructor(parent: HTMLElement, initial: Settings, private readonly h: MenuHandlers) {
    this.settings = { ...initial };
    this.root = document.createElement('div');
    this.root.className = 'menus';
    parent.appendChild(this.root);
    this.paintDevice();
    followKeyboard(this.root);
    this.nav = new MenuNav(this.root, () => this.h.uiSound('hover'));
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'toast';
    this.toastEl.setAttribute('role', 'status');
    parent.appendChild(this.toastEl);
    // UI sounds for every button.
    this.root.addEventListener('pointerover', (e) => {
      // A finger does not hover: its tap would sound twice.
      if (e.pointerType === 'touch') return;
      const btn = (e.target as HTMLElement).closest('button');
      if (btn && !btn.contains(e.relatedTarget as Node)) this.h.uiSound('hover');
    });
    // The button's own handler has run by now (it may have mounted another screen): the cue reads
    // what it left (an equipped staff, a pressed mute...).
    this.root.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button');
      if (btn) this.h.uiSound(buttonCue(btn));
    });
    // Toggles and sliders (Settings, Controller settings, Ticket Exchange). Ranges step 5 % at a
    // time; uiSounds throttles the ticks.
    this.root.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.type === 'range') this.h.uiSound('slider');
      else if (input.type === 'checkbox') this.h.uiSound(input.checked ? 'toggle' : 'toggleOff');
    });
    // Staff Rack: arrows move between staffs, [ ] equips the neighbour. Then the menu keys
    // (arrows / W / S move, Enter / Space press; MenuNav.key). Esc is App's.
    document.addEventListener('keydown', (e) => {
      // Tab belongs to native focus traversal while a menu is open. The gameplay Input
      // listener normally cancels its browser action at window and treats it as a spell key.
      if (this.visible && e.code === 'Tab') {
        e.stopPropagation();
        return;
      }
      this.onStaffKey(e);
      this.nav.key(e);
    });
    // Press-to-bind takes the next key before anything else sees it (Input, App's Esc, MenuNav).
    window.addEventListener('keydown', (e) => this.onCaptureKey(e), true);
    // A click anywhere but a binding slot cancels a bind in progress.
    document.addEventListener('pointerdown', (e) => {
      if (this.capture && !(e.target as Element | null)?.closest?.('[data-bind]')) this.cancelCapture();
    }, true);
    // F11 or Esc can leave full screen without the button: every visible toggle follows.
    document.addEventListener('fullscreenchange', () => this.paintFullscreen());
  }

  private onStaffKey(e: KeyboardEvent): void {
    const rack = this.screen?.querySelector('[data-staff-rack]');
    if (!rack) return;
    if ((e.target as HTMLElement | null)?.matches('input, textarea, select')) return;
    const buttons = [...rack.querySelectorAll<HTMLButtonElement>('[data-staff]')];
    if (!buttons.length) return;
    if (e.key === '[' || e.key === ']') {
      e.preventDefault();
      const equipped = buttons.findIndex((b) => b.classList.contains('equipped'));
      const dir = e.key === ']' ? 1 : -1;
      const next = buttons[(equipped + dir + buttons.length) % buttons.length];
      next.click();
      next.focus();
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const current = document.activeElement as HTMLElement | null;
    const i = buttons.findIndex((b) => b === current);
    if (i < 0 && !rack.contains(current)) return;
    e.preventDefault();
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    const from = i < 0 ? 0 : i;
    buttons[(from + dir + buttons.length) % buttons.length].focus();
    this.h.uiSound('scroll');
  }

  /** The active input device: the texts name its keys or buttons, or neither on touch. */
  get padDevice(): InputDevice {
    return this.device;
  }

  /** App keeps it in sync with the device in use; the screen that is open follows. */
  set padDevice(device: InputDevice) {
    this.device = device;
    this.paintDevice();
  }

  private get touch(): boolean {
    return this.device === 'touch';
  }

  private paintDevice(): void {
    this.root.classList.toggle('touch', this.touch);
    this.root.querySelectorAll<HTMLElement>('[data-key-hint]').forEach((el) => { el.hidden = this.touch; });
    const resume = this.root.querySelector('.click-resume');
    if (resume) resume.textContent = this.resumeText();
  }

  private resumeText(): string {
    return this.touch ? 'Tap to resume' : 'Click to resume';
  }

  /** The key that does what a button does, in front of its label. Not shown on touch. */
  private keyHint(key: string): string {
    return `<kbd data-key-hint${this.touch ? ' hidden' : ''}>${key}</kbd> `;
  }

  /** Horizontal staff buttons. `autofocus` marks the equipped one so a pad starts there. */
  private staffRackHtml(autofocus: boolean, kicker = 'Staff'): string {
    const view = this.h.staffRack();
    const picks = view.owned.map((s) => {
      const on = s.id === view.selected;
      return `<button type="button" class="staff-pick${on ? ' equipped' : ''}" data-staff="${escapeHtml(s.id)}" style="--accent:${s.accent};--bolt:${s.bolt}" aria-pressed="${on}"${on && autofocus ? ' data-autofocus' : ''}>
        <i class="staff-orb" aria-hidden="true"></i><span class="staff-copy"><b>${escapeHtml(s.name)}</b><small>${escapeHtml(s.line)}</small></span></button>`;
    }).join('');
    const note = view.ranked ? '<p class="staff-ranked">Ranked: staff look only, starter stats</p>' : '';
    return `<div class="staff-rack" data-staff-rack><span class="staff-kicker">${escapeHtml(kicker)}</span>${picks}</div>${note}`;
  }

  /** Character skins, Wizard Sproto first; locked ones show the boss that unlocks them. */
  private characterRackHtml(): string {
    const view = this.h.characterRack?.();
    if (!view) return '';
    const picks = view.skins.map((s) => {
      const on = s.id === view.selected;
      return `<button type="button" class="staff-pick char-pick${on ? ' equipped' : ''}${s.locked ? ' locked' : ''}" data-skin="${escapeHtml(s.id)}" style="--accent:${s.accent};--bolt:${s.locked ? '#4a4366' : s.accent}" aria-pressed="${on}"${s.locked ? ' aria-disabled="true"' : ''}>
        <i class="staff-orb" aria-hidden="true"></i><span class="staff-copy"><b>${escapeHtml(s.name)}</b><small>${escapeHtml(s.line)}</small></span></button>`;
    }).join('');
    return `<div class="staff-rack char-rack" data-char-rack><span class="staff-kicker">Character</span>${picks}</div>`;
  }

  private bindCharacter(root: ParentNode): void {
    root.querySelectorAll<HTMLButtonElement>('[data-skin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.h.selectCharacter?.(btn.dataset.skin ?? '');
        this.paintCharacter(root);
      });
    });
  }

  private paintCharacter(root: ParentNode): void {
    const view = this.h.characterRack?.();
    if (!view) return;
    root.querySelectorAll<HTMLButtonElement>('[data-skin]').forEach((btn) => {
      const on = btn.dataset.skin === view.selected;
      btn.classList.toggle('equipped', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  private bindStaff(root: ParentNode): void {
    root.querySelectorAll<HTMLButtonElement>('[data-staff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.h.selectStaff(btn.dataset.staff ?? '');
        this.paintStaff(root);
      });
    });
  }

  private paintStaff(root: ParentNode): void {
    const view = this.h.staffRack();
    root.querySelectorAll<HTMLButtonElement>('[data-staff]').forEach((btn) => {
      const on = btn.dataset.staff === view.selected;
      btn.classList.toggle('equipped', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  private staffName(): string {
    const view = this.h.staffRack();
    return view.owned.find((s) => s.id === view.selected)?.name ?? 'Sproto Staff';
  }

  get visible(): boolean {
    return this.screen !== null;
  }

  /** The "Click to resume" overlay is up (waiting for pointer lock, or for a tap). */
  get awaitingClick(): boolean {
    return !!this.screen?.classList.contains('click');
  }

  /** Which screen is showing ('main', 'boss', 'results', 'complete', ...), or null. */
  /** A setting the app changed itself (not through a menu): the menus' copy and the save follow. */
  updateSettings(patch: Partial<Settings>): void {
    Object.assign(this.settings, patch);
    saveSettings(this.settings);
    this.h.settingsChanged(this.settings);
  }

  get current(): string | null {
    return this.screen?.classList[1] ?? null;
  }

  /**
   * Esc on a menu: press the screen's Back (or Cancel, Keep Fighting...: the same control as the
   * pad's B). False when the screen has none (main menu, results), so Esc there does nothing.
   */
  back(): boolean {
    const el = this.screen?.querySelector<HTMLElement>(MENU_BACK);
    if (!el || (el as HTMLButtonElement).disabled) return false;
    el.click();
    return true;
  }

  /** A toast is still up: one that must be read waits for it. The times are those of the CSS animation. */
  get toasting(): boolean {
    return performance.now() < this.toastUntil;
  }

  private toastUntil = 0;

  /** Short notice at the top of the screen, over menus and the HUD alike (e.g. "God Mode On"). */
  toast(text: string, sub = '', style = ''): void {
    const el = this.toastEl;
    el.innerHTML = `<b></b>${sub ? '<small></small>' : ''}`;
    el.querySelector('b')!.textContent = text;
    if (sub) el.querySelector('small')!.textContent = sub;
    el.className = `toast ${style}`;
    void el.offsetWidth; // restart the animation
    el.classList.add('show');
    this.toastUntil = performance.now() + (style === 'earned' ? 5000 : 1800);
    this.h.uiSound(text === 'Character unlocked' ? 'unlock' : 'toast');
  }

  /** A notice that comes by itself, whenever the hub answers: one that must be read stays, and this one follows. */
  toastNext(text: string, sub = '', style = ''): void {
    const left = this.toastUntil - performance.now();
    if (left > 0 && this.toastEl.classList.contains('earned')) setTimeout(() => this.toastNext(text, sub, style), left);
    else this.toast(text, sub, style);
  }

  /** Keep the Settings checkbox in step when god mode is toggled elsewhere (F9, "99"). */
  syncGodMode(on: boolean): void {
    const box = this.root.querySelector<HTMLInputElement>('input[data-god]');
    if (box) box.checked = on;
  }

  /** The end of the hub session, or a refused sign-in, as `sessionEnded` was last told. */
  private ended: string | null = null;
  /** Redraws an open screen that says so itself and has its own Sign in: Items and Exchange. */
  private onEnded: (() => void) | null = null;

  /**
   * From the account desk, on every frame: null while the hub session has not ended and no sign-in was refused, else
   * the sentence for it ('' until that is known). True when the open screen says it, so that no notice has to.
   */
  sessionEnded(text: string | null): boolean {
    if (text !== this.ended) {
      this.ended = text;
      this.onEnded?.();
    }
    return text !== null && this.onEnded !== null;
  }

  hide(): void {
    this.nav.leaveNotice();
    this.onEnded = null;
    this.endReveal();
    this.pauseOpen = false;
    this.endCapture();
    this.root.innerHTML = '';
    this.screen = null;
    this.root.classList.remove('open');
    this.root.parentElement?.classList.remove('menu-open');
  }

  private mount(html: string, cls: string): HTMLElement {
    this.nav.leaveNotice();
    this.endReveal();
    this.endCapture();
    this.bossIntro = null;
    this.onEnded = null;
    // The Loadout's notices ("Character locked") are about its own buttons: they go with it.
    if (this.current === 'loadout' && !this.toastEl.classList.contains('earned')) this.toastEl.classList.remove('show');
    this.root.innerHTML = `<div class="menu-screen ${cls}">${html}</div>`;
    this.root.classList.add('open');
    // The HUD steps aside behind every menu (pause, its settings...), except the click-to-resume hint.
    this.root.parentElement?.classList.toggle('menu-open', cls !== 'click');
    this.screen = this.root.firstElementChild as HTMLElement;
    this.watchOverflow(this.screen);
    return this.screen;
  }

  /**
   * Marks a screen that is taller than the window (`.scrolls`). On a phone its buttons stay in view
   * at the bottom (phoneMenus.css), and need a backing only when something scrolls under them.
   */
  private watchOverflow(s: HTMLElement): void {
    this.overflow?.disconnect();
    if (typeof ResizeObserver === 'undefined') return;
    const mark = () => s.classList.toggle('scrolls', s.scrollHeight > s.clientHeight + 1);
    const o = (this.overflow = new ResizeObserver(mark));
    o.observe(s);
    for (const child of s.children) o.observe(child);
  }

  /** The reveal screen is going: its shimmer fades out. */
  private endReveal(): void {
    if (!this.revealLive) return;
    this.revealLive = false;
    this.h.uiSound('revealEnd');
  }

  /** Mute on or off (the Audio tab's toggle and the pause sheet's button). */
  private setMute(muted: boolean): void {
    this.updateSettings({ mute: muted });
    this.h.setMuted?.(muted);
  }

  /** What a mouse reads by hovering (the `title`), a finger reads by tapping: as a toast. */
  private tapTitles(s: HTMLElement, sel: string): void {
    this.on(s, sel, (e) => {
      const title = (e.currentTarget as HTMLElement).title;
      if (this.touch && title) this.toast(title);
    });
  }

  private on(el: ParentNode, sel: string, fn: (e: Event) => void): void {
    el.querySelectorAll(sel).forEach((n) => n.addEventListener('click', fn));
  }

  // ------------------------------------------------------------------ Standard options

  /**
   * The top-right bar every menu screen carries: Main Menu, Hub and Controller Settings where
   * `o` asks for them, and Full Screen. `extra` goes at its end (the main menu's Ticket chip).
   */
  private sysBarHtml(o: SysOptions, extra = ''): string {
    const fs = fullscreenSupported()
      ? `<button type="button" class="sys-btn" data-sys="fullscreen" aria-pressed="${isFullscreen()}">Full Screen<small data-fs-state>${isFullscreen() ? 'On' : 'Off'}</small></button>`
      : '';
    return `<nav class="sys-bar" aria-label="Game options">
      ${o.main ? '<button type="button" class="sys-btn" data-sys="main">Main Menu</button>' : ''}
      ${o.hub ? '<button type="button" class="sys-btn" data-sys="hub">Hub</button>' : ''}
      ${o.controls !== false ? '<button type="button" class="sys-btn" data-sys="controls">Controls</button>' : ''}
      ${fs}${extra}</nav>`;
  }

  /** Add the bar to screen `s` (after its panel, so a pad starts on the panel) and wire it. */
  private sysBar(s: HTMLElement, o: SysOptions, extra = ''): void {
    s.insertAdjacentHTML('beforeend', this.sysBarHtml(o, extra));
    this.bindSys(s, o);
  }

  private bindSys(s: HTMLElement, o: SysOptions): void {
    this.on(s, '[data-sys="main"]', () => this.goMain(o.reopen));
    this.on(s, '[data-sys="hub"]', () => this.leavePage('hub', o.reopen));
    this.on(s, '[data-sys="controls"]', () => this.showControls({ main: true, hub: true, ...o, controls: false }));
    s.querySelectorAll<HTMLButtonElement>('[data-sys="fullscreen"]').forEach((btn) => {
      // The request runs inside this click (or the key that pressed it): browsers need the gesture.
      btn.addEventListener('click', () => {
        void toggleFullscreen().then((ok) => {
          if (!ok) this.toast('Full screen unavailable', this.touch ? 'Tap the button again' : 'Click the button, or press F11');
          this.paintFullscreen();
        });
      });
    });
  }

  /** Full Screen buttons say whether the page is in full screen now. */
  private paintFullscreen(): void {
    const on = isFullscreen();
    this.root.querySelectorAll<HTMLButtonElement>('[data-sys="fullscreen"]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(on));
      const state = btn.querySelector('[data-fs-state]');
      if (state) state.textContent = on ? 'On' : 'Off';
    });
  }

  /** Main Menu from any screen: a fight in progress asks first. */
  private goMain(reopen: () => void): void {
    const fight = this.h.inFight?.() ?? null;
    if (fight) this.showExitConfirm(reopen, 'menu', fight === 'online');
    else this.h.quit();
  }

  /** The pause menu as it was opened last. */
  private reopenPause: () => void = () => {};

  /**
   * Hub from any screen, and both ways out that the notice about the hub session has (HubNotice.ts):
   * a fight in progress asks first. Keep Fighting is `reopen`.
   */
  leavePage(to: 'hub' | 'reload', reopen = this.reopenPause): void {
    const fight = this.h.inFight?.() ?? null;
    if (fight) this.showExitConfirm(reopen, to, fight === 'online');
    else this.leave(to);
  }

  private leave(to: 'hub' | 'reload' | 'menu'): void {
    if (to === 'menu') this.h.quit();
    else if (to === 'reload') this.h.reload?.();
    else if (this.h.toHub) this.h.toHub();
    else this.h.exitHub();
  }

  // ------------------------------------------------------------------ Controller settings

  /** A press-to-bind is waiting for a key or button. */
  get capturing(): boolean {
    return this.capture !== null;
  }

  /**
   * Controller Settings: every action's keys and pad button, press-to-bind remapping (Esc / B
   * cancels, a key or button already in use swaps), vibration, the left-stick dead zone and
   * Reset to Defaults. Changes apply at once and are saved (src/input/controlPrefs.ts).
   * `o.reopen` is Back.
   */
  showControls(o: SysOptions): void {
    // A phone has no keys to press: its list is the controller's buttons (the style sheet drops the rest).
    const padOnly = touchOnly();
    const keySlot = (a: KeyAction, slot: number) =>
      `<button type="button" class="bind" data-bind="key" data-action="${a}" data-slot="${slot}"${a === 'pause' && slot === 0 ? ' disabled' : ''}></button>`;
    const padSlot = (a: PadAction) => `<button type="button" class="bind pad" data-bind="pad" data-action="${a}" data-slot="0"></button>`;
    const fixed = (t: string) => `<span class="bind-fixed">${t}</span>`;
    const row = (label: string, keys: string, pad: string) => `<div class="bind-row"><span class="bind-label">${label}</span>${keys}${pad}</div>`;
    const action = (a: KeyAction, note = '') =>
      row(`${ACTION_LABELS[a]}${note && !padOnly ? `<small>${note}</small>` : ''}`, `${keySlot(a, 0)}${keySlot(a, 1)}`, (PAD_ACTION_SET.has(a) ? padSlot(a as PadAction) : fixed('Left stick')));
    const head = `<div class="bind-row bind-head"><span>Action</span><span>Key</span><span>Alt key</span><span>Controller</span></div>`;
    const colA = [
      action('forward'), action('back'), action('left'), action('right'),
      row('Look / aim', fixed('Mouse') + fixed(''), fixed('Right stick')),
      action('sprint'), action('jump'), action('dodge'),
      action('bolt', 'and left click'), action('blast', 'and right click'),
    ].join('');
    const colB = [
      action('shield'), action('stun'), action('ultimate'),
      action('carpet'), action('pump'), action('vape'), action('lockon'), action('breath'),
      action('pause'),
      row('Menus', fixed('Arrows, Enter') + fixed('Esc back'), fixed(`D-pad, ${padGlyph('a', this.padStyle)} / ${padGlyph('b', this.padStyle)}`)),
    ].join('');
    const dz = this.controls.moveDeadzone;
    const note = padOnly ? PAD_BIND_NOTE : DEFAULT_BIND_NOTE;
    const s = this.mount(`
      <div class="menu-panel controls-panel${padOnly ? ' pad-only' : ''}">
        <h2>${padOnly ? 'Controller' : 'Controls'}</h2>
        <p class="note bind-note" data-bind-note role="status"></p>
        <div class="bind-list">
          <div class="bind-col">${head}${colA}</div>
          <div class="bind-col">${head}${colB}</div>
        </div>
        <div class="controls-options">
          <label class="setting toggle"><span>Vibration</span><input type="checkbox" data-rumble ${this.settings.rumble ? 'checked' : ''}><i></i></label>
          <label class="setting"><span>Left stick dead zone</span>
            <input type="range" min="${DEADZONE_MIN}" max="${DEADZONE_MAX}" step="0.01" value="${dz}" data-deadzone>
            <output>${dz.toFixed(2)}</output></label>
        </div>
        <div class="menu-actions row">
          <button class="ghost" data-act="reset-controls">Reset to Defaults</button>
          <button class="primary" data-act="back">Back</button>
        </div>
      </div>`, 'controller');
    // Keep Fighting on a Main Menu / Hub check comes back here; Back goes to where this was opened.
    this.sysBar(s, { ...o, controls: false, reopen: () => this.showControls(o) });
    this.paintBinds();
    this.setBindNote(note);
    s.querySelectorAll<HTMLButtonElement>('[data-bind]').forEach((btn) => btn.addEventListener('click', () => this.startCapture(btn)));
    const rumble = s.querySelector<HTMLInputElement>('[data-rumble]')!;
    rumble.addEventListener('input', () => {
      this.settings.rumble = rumble.checked;
      this.h.settingsChanged({ ...this.settings });
    });
    const dzInput = s.querySelector<HTMLInputElement>('[data-deadzone]')!;
    dzInput.addEventListener('input', () => {
      const v = Number(dzInput.value);
      dzInput.parentElement!.querySelector('output')!.textContent = v.toFixed(2);
      this.commitControls({ ...this.controls, moveDeadzone: v });
    });
    this.on(s, '[data-act="reset-controls"]', () => {
      this.commitControls(defaultControlPrefs());
      this.settings.rumble = CONFIG.gamepad.rumble.enabled;
      this.h.settingsChanged({ ...this.settings });
      rumble.checked = this.settings.rumble;
      dzInput.value = String(this.controls.moveDeadzone);
      dzInput.parentElement!.querySelector('output')!.textContent = this.controls.moveDeadzone.toFixed(2);
      this.paintBinds();
      this.setBindNote('Back to the default layout.');
    });
    this.on(s, '[data-act="back"]', () => o.reopen());
  }

  /** Save, apply (input layer) and announce a new layout. */
  private commitControls(next: ControlPrefs): void {
    this.controls = next;
    saveControlPrefs(next);
    applyControlPrefs(next);
    this.h.controlsChanged?.();
  }

  /** Write every slot's key or button name. */
  private paintBinds(): void {
    this.screen?.querySelectorAll<HTMLButtonElement>('[data-bind]').forEach((btn) => {
      if (this.capture?.btn === btn) return;
      const a = btn.dataset.action!;
      const slot = Number(btn.dataset.slot);
      const label = ACTION_LABELS[a as KeyAction];
      if (btn.dataset.bind === 'key') {
        const code = this.controls.keys[a as KeyAction][slot] ?? '';
        btn.textContent = code ? keyLabel(code) : '—';
        btn.classList.toggle('empty', !code);
        btn.setAttribute('aria-label', `${label}, ${slot ? 'alternate key' : 'key'}: ${code ? keyLabel(code) : 'none'}`);
      } else {
        const names = this.controls.pad[a as PadAction].map((b) => padGlyph(b, this.padStyle)).join(' / ');
        btn.textContent = names || '—';
        btn.classList.toggle('empty', !names);
        btn.setAttribute('aria-label', `${label}, controller: ${names || 'none'}`);
      }
      btn.classList.remove('capturing');
    });
  }

  private setBindNote(text: string, warn = false): void {
    const el = this.screen?.querySelector<HTMLElement>('[data-bind-note]');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('warn', warn);
  }

  private startCapture(btn: HTMLButtonElement): void {
    this.endCapture();
    const kind = btn.dataset.bind === 'pad' ? 'pad' : 'key';
    const action = btn.dataset.action ?? '';
    const slot = Number(btn.dataset.slot) || 0;
    this.capture = { kind, action, slot, btn };
    btn.classList.add('capturing');
    btn.textContent = 'Press…';
    const label = ACTION_LABELS[action as KeyAction];
    this.setBindNote(kind === 'key'
      ? `Press a key for ${label}. Esc or ${padGlyph('b', this.padStyle)} cancels${slot ? ', Backspace clears it' : ''}.`
      : `Press a controller button for ${label}. ${padGlyph('b', this.padStyle)}${touchOnly() ? ' or a tap' : ' or Esc'} cancels.`);
    this.nav.capture = (b) => this.onCapturePad(b);
  }

  /** Stop listening without a message (a new screen, the menus closing). */
  private endCapture(): void {
    this.capture = null;
    this.nav.capture = null;
  }

  private cancelCapture(): void {
    if (!this.capture) return;
    this.endCapture();
    this.paintBinds();
    this.setBindNote('Cancelled. ' + (touchOnly() ? PAD_BIND_NOTE : DEFAULT_BIND_NOTE));
  }

  private onCaptureKey(e: KeyboardEvent): void {
    const c = this.capture;
    if (!c) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code === 'Escape') return this.cancelCapture();
    if (c.kind === 'pad') {
      this.setBindNote(`Press a controller button for ${ACTION_LABELS[c.action as PadAction]}. Esc cancels.`);
      return;
    }
    const action = c.action as KeyAction;
    const result = e.code === 'Backspace' || e.code === 'Delete'
      ? clearKey(this.controls, action, c.slot)
      : bindKey(this.controls, action, c.slot, e.code);
    this.finishCapture(result, keyLabel(e.code));
  }

  private onCapturePad(b: PadButton): void {
    const c = this.capture;
    if (!c) return;
    if (b === 'b') return this.cancelCapture();
    if (c.kind === 'key') return;
    this.finishCapture(bindPad(this.controls, c.action as PadAction, b), padGlyph(b, this.padStyle));
  }

  private finishCapture(result: BindResult, name: string): void {
    const c = this.capture!;
    const btn = c.btn;
    this.endCapture();
    if (!result.ok) {
      this.paintBinds();
      this.setBindNote(result.reason, true);
      btn.focus({ preventScroll: true });
      return;
    }
    this.commitControls(result.prefs);
    this.paintBinds();
    const label = ACTION_LABELS[c.action as KeyAction];
    const other = result.swapped;
    let note = `${label}: ${name}.`;
    if (other) {
      const now = c.kind === 'key'
        ? this.controls.keys[other as KeyAction].filter(Boolean).map(keyLabel).join(' / ')
        : this.controls.pad[other as PadAction].map((x) => padGlyph(x, this.padStyle)).join(' / ');
      note += ` Swapped: ${ACTION_LABELS[other]} is now ${now || 'unbound'}.`;
    }
    this.setBindNote(note);
    btn.focus({ preventScroll: true });
  }

  showMain(): void {
    this.pauseOpen = false;
    const online = this.h.online?.();
    const available = MODE_ORDER.filter((mode) => {
      if (mode === 'versus') return !!this.h.versus;
      if (mode === 'online') return !!online;
      if (mode === 'practice') return !!this.h.practice;
      return true;
    });
    if (!available.includes(this.selection)) this.selection = 'quick';
    const buttons = available.map((mode) => `<button type="button" data-mode="${mode}" aria-pressed="${mode === this.selection}"${mode === this.selection ? ' data-autofocus' : ''}>
      ${seal(mode)}<span class="rune-label">${MODES[mode].name}</span></button>`).join('');
    const story = [
      this.h.pendingShop?.() ? '<button class="story-act" data-act="shop">The terminal is still for sale<small>Buy the computer, or leave it</small></button>' : '',
      this.h.pendingBottle?.() ? '<button class="story-act" data-act="bottle">Time Spirit Potion<small>It will not open here</small></button>' : '',
    ].join('');
    const s = this.mount(`<header class="spell-head">${BRAND}<nav aria-label="Game options">
      ${story}<button data-act="loadout">Loadout</button><button data-act="settings">Settings</button>
      <button data-act="more">More</button><button data-sys="hub">Hub</button></nav></header>
      <section class="spell-hero"><h1></h1><p></p></section>
      <section class="spell-deck" aria-label="Choose a duel">
        <div class="spell-modes" role="group" aria-label="Duel mode">${buttons}</div>
        <div class="spell-setup" aria-label="Mode setup"></div></section>
      <div class="spell-hints"><span><kbd>← →</kbd> Choose mode</span><span><kbd>Tab</kbd> Move focus</span><span><kbd>Enter</kbd> Select</span></div>`, 'main spell-screen');
    const setup = s.querySelector<HTMLElement>('.spell-setup')!;
    const returnMain = (selector: string) => () => { this.showMain(); this.focus(selector); };
    this.on(s, '[data-act="loadout"]', () => this.showLoadout());
    this.on(s, '[data-act="settings"]', () => this.showSettings(returnMain('[data-act="settings"]')));
    this.on(s, '[data-act="more"]', () => this.showMore(returnMain('[data-act="more"]'), true));
    this.on(s, '[data-sys="hub"]', () => this.leave('hub'));
    this.paintSignIn();
    this.on(s, '[data-act="shop"]', () => this.h.openShop?.());
    this.on(s, '[data-act="bottle"]', () => this.h.touchBottle?.());
    const select = (mode: GameMode) => {
      this.selection = mode;
      s.querySelector('h1')!.textContent = MODES[mode].name;
      s.querySelector('.spell-hero p')!.textContent = MODES[mode].description;
      for (const button of s.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
        const selected = button.dataset.mode === mode;
        button.setAttribute('aria-pressed', String(selected));
        button.tabIndex = selected ? 0 : -1;
        button.toggleAttribute('data-autofocus', selected);
      }
      setup.innerHTML = this.setupHtml(mode, online);
      this.bindDifficulty(setup);
      this.on(setup, '[data-act="start"]', () => this.h.start());
      this.on(setup, '[data-act="continue"]', () => this.h.continueGauntlet());
      this.on(setup, '[data-act="gauntlet"]', () => this.h.gauntlet());
      this.on(setup, '[data-act="versus"]', () => this.h.versus?.());
      this.on(setup, '[data-act="online"]', () => this.h.openOnline?.());
      this.on(setup, '[data-act="practice"]', () => this.h.practice?.());
    };
    for (const button of s.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
      const choose = () => {
        const mode = button.dataset.mode as GameMode;
        if (mode !== this.selection) select(mode);
      };
      button.addEventListener('focus', choose);
      button.addEventListener('click', (event) => {
        choose();
        // Enter or pad A on a sigil moves to the explicit launch action.
        if (!event.detail) setup.querySelector<HTMLElement>('.rune-launch:not(:disabled)')?.focus({ preventScroll: true });
      });
    }
    select(this.selection);
    this.focus('[data-mode][aria-pressed="true"]');
  }

  /**
   * The sign-in button of the open main menu, as it should be now: a session can end while the menu is up.
   * Only the button changes, so the focus stays where the player has it.
   */
  paintSignIn(): void {
    const nav = this.screen?.querySelector('.spell-head nav');
    if (!nav) return;
    const label = this.h.signInLabel?.() ?? '';
    const old = nav.querySelector<HTMLButtonElement>('[data-act="sign-in"]');
    if ((old?.textContent ?? '') === label) return;
    if (old && label) old.textContent = label;
    else if (old) {
      const focused = document.activeElement === old;
      old.remove();
      if (focused) this.focus('[data-mode][aria-pressed="true"]');
    } else {
      const button = document.createElement('button');
      button.dataset.act = 'sign-in';
      button.textContent = label;
      button.addEventListener('click', () => this.h.signIn?.());
      nav.querySelector('[data-act="loadout"]')!.before(button);
    }
  }

  private focus(selector: string): void {
    this.screen?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }

  private setupHtml(mode: GameMode, online: { enabled: boolean; why: string } | null | undefined): string {
    const launch = (action: string, title: string, disabled = false) => `<button class="rune-launch" data-act="${action}"${disabled ? ' disabled' : ''}>${title}<span aria-hidden="true"> ›</span></button>`;
    if (mode === 'quick') return `<div><div class="rune-context">Rival difficulty</div>${this.difficultyHtml()}</div>
      <p data-quick-line></p>${launch('start', 'Start duel')}`;
    if (mode === 'gauntlet') {
      const g = this.h.gauntletStatus();
      const continuing = g.canContinue && g.next !== null;
      const index = continuing ? g.nextIndex : 0;
      const opponent = bossDisplayName(continuing ? g.next! : BOSSES[0]);
      const pips = BOSSES.map((_, i) => `<i class="${i < index ? 'cleared' : i === index ? 'current' : ''}"></i>`).join('');
      return `<div><div class="rune-context">Fight ${index + 1} of ${BOSSES.length}</div>
        <div class="rune-progress" aria-hidden="true">${pips}</div></div><p>${escapeHtml(opponent)}${g.clears ? ` · Cleared ×${g.clears}` : ''}</p>
        ${continuing ? `<button class="new-run" data-act="gauntlet">New gauntlet</button>${launch('continue', 'Continue')}` : launch('gauntlet', 'Begin gauntlet')}`;
    }
    if (mode === 'versus') return `<p>Connect a controller for the second player.</p>${launch('versus', 'Set up players')}`;
    if (mode === 'online') return `<p>${escapeHtml(online?.why ?? 'Unavailable')}</p>${launch('online', 'Online lobby', !online?.enabled)}`;
    return `<p>${this.h.practiceDone?.() ? 'Replay the training lessons.' : 'New here? Start with guided lessons.'}</p>${launch('practice', 'Start practice')}`;
  }

  showLoadout(): void {
    const s = this.mount(`<div class="menu-panel loadout-panel"><h2>Loadout</h2>${this.characterRackHtml()}
      ${this.staffRackHtml(false)}<div class="menu-actions">${this.h.items?.() ? '<button data-act="items">Items</button>' : ''}<button class="primary" data-act="back">Back</button></div></div>
      <div class="title-slot" data-title-slot></div>`, 'loadout');
    this.bindCharacter(s);
    this.bindStaff(s);
    this.h.titleStage?.(s.querySelector<HTMLElement>('[data-title-slot]')!);
    this.sysBar(s, { main: true, hub: true, reopen: () => this.showLoadout() });
    this.on(s, '[data-act="items"]', () => this.showItems());
    this.on(s, '[data-act="back"]', () => { this.showMain(); this.focus('[data-act="loadout"]'); });
  }

  /**
   * The player's items from the other games: what each does here, or how to get it. Pressing an owned
   * one puts it on or takes it off; the row changes once the hub has saved that. A list that did not
   * load is said to be that, with Try again, and is never shown as an empty one. When the hub session has
   * ended, the screen says so by itself and offers Sign in: nothing can be changed any more.
   */
  showItems(): void {
    const items = this.h.items?.();
    if (!items) return this.showLoadout();
    const s = this.mount(`<div class="menu-panel loadout-panel items-panel"><h2>Items</h2>
      <p class="note">Won in the Sproto games. Only you see them, and they never change a fight.</p>
      <p class="note items-note" role="status"></p>
      <div class="item-list" data-item-list></div>
      <div class="menu-actions"><button data-act="retry" hidden>Try again</button><button data-act="sign-in" hidden>Sign in</button><button class="primary" data-act="back" data-autofocus>Back</button></div></div>
      <div class="title-slot" data-title-slot></div>`, 'items loadout');
    this.sysBar(s, { main: true, hub: true, reopen: () => this.showItems() });
    this.h.titleStage?.(s.querySelector<HTMLElement>('[data-title-slot]')!);
    const list = s.querySelector<HTMLElement>('[data-item-list]')!;
    const note = s.querySelector<HTMLElement>('.items-note')!;
    const retry = s.querySelector<HTMLButtonElement>('[data-act="retry"]')!;
    const signIn = s.querySelector<HTMLButtonElement>('[data-act="sign-in"]')!;
    let drawn = '';
    /** `say`: what became of the last press. It stays until the next one. */
    const paint = (say = '') => {
      if (!s.isConnected) return;
      const view = items.view();
      note.textContent = this.ended || say || view.note;
      note.classList.toggle('err', !this.ended && say !== '');
      signIn.hidden = this.ended === null;
      const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.item : undefined;
      const html = (view.rows ?? []).map(itemRowHtml).join('');
      if (html !== drawn) list.innerHTML = drawn = html;
      if (focused) [...list.querySelectorAll<HTMLElement>('[data-item]')].find((b) => b.dataset.item === focused)?.focus({ preventScroll: true });
      const lostFocus = document.activeElement === retry;
      retry.hidden = !view.retry;
      if (retry.hidden && lostFocus) this.focus('[data-act="back"]');
    };
    const load = () => {
      void items.load().then(() => paint());
      paint();
    };
    list.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
      if (!button || button.getAttribute('aria-disabled') === 'true') return;
      void items.toggle(button.dataset.item!).then(paint);
      paint();
    });
    this.on(s, '[data-act="retry"]', load);
    this.on(s, '[data-act="sign-in"]', () => this.h.signIn?.());
    this.onEnded = () => paint();
    this.on(s, '[data-act="back"]', () => { this.showLoadout(); this.focus('[data-act="items"]'); });
    load();
  }

  /** The lower-frequency actions remain available without crowding the selection and pause screens. */
  private showMore(back: () => void, fromMain = false): void {
    const fight = this.h.inFight?.();
    const reopen = () => this.showMore(back, fromMain);
    const s = this.mount(`<div class="menu-panel"><h2>More options</h2>
      ${fight ? `<p class="note">Staff: ${escapeHtml(this.staffName())} · change it before the next fight</p>` : ''}
      <button data-act="howto">How to play</button>
      ${!fight ? '<button data-act="exchange">Exchange Tickets</button>' : ''}
      ${this.h.feedback ? '<button data-act="feedback">Send feedback</button>' : ''}
      <button class="primary" data-act="back">Back</button></div>`, 'more');
    this.sysBar(s, { main: !fromMain, hub: true, reopen }, !fight ? '<div class="ticket-chip" data-ticket-chip role="status"><span>Tickets</span><b></b></div>' : '');
    this.paintTicketChip(s);
    this.tapTitles(s, '[data-ticket-chip]');
    this.on(s, '[data-act="howto"]', () => this.showHowTo(reopen));
    this.on(s, '[data-act="exchange"]', () => this.showExchange(reopen));
    this.on(s, '[data-act="feedback"]', () => this.h.feedback?.());
    this.on(s, '[data-act="back"]', back);
    this.focus('[data-act="back"]');
  }

  /** Quick Duel's rival: Apprentice, Adept or Archmage (CONFIG.ai.difficulty), remembered in Settings. */
  private difficultyHtml(): string {
    const picks = DIFFICULTY_ORDER.map((d) => {
      const on = d === this.settings.quickDifficulty;
      return `<button type="button" class="diff-pick${on ? ' on' : ''}" data-difficulty="${d}" role="radio" aria-checked="${on}" title="${escapeHtml(DIFFICULTY_BLURB[d])}">${escapeHtml(CONFIG.ai.difficulty[d].label)}</button>`;
    }).join('');
    return `<div class="difficulty-pick" role="radiogroup" aria-label="Quick Duel rival">${picks}</div>`;
  }

  private bindDifficulty(root: ParentNode): void {
    const paint = () => {
      const d = this.settings.quickDifficulty;
      root.querySelectorAll<HTMLButtonElement>('[data-difficulty]').forEach((btn) => {
        const on = btn.dataset.difficulty === d;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      const line = root.querySelector('[data-quick-line]');
      if (line) line.textContent = `${CONFIG.ai.difficulty[d].label}: ${DIFFICULTY_BLURB[d]}.`;
    };
    root.querySelectorAll<HTMLButtonElement>('[data-difficulty]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.difficulty as Difficulty;
        if (!DIFFICULTY_ORDER.includes(d)) return;
        this.settings.quickDifficulty = d;
        saveSettings(this.settings);
        this.h.settingsChanged(this.settings);
        paint();
      });
    });
    paint();
  }

  /** The always-visible Ticket chip: the balance now, then again once a fresh read lands. */
  private paintTicketChip(s: HTMLElement): void {
    const chip = s.querySelector<HTMLElement>('[data-ticket-chip]');
    if (!chip) return;
    const paint = () => {
      const status = this.h.hubStatus();
      chip.querySelector('b')!.textContent = ticketChipText(status);
      chip.title = ticketChipLabel(status);
      chip.setAttribute('aria-label', chip.title);
      chip.classList.toggle('linked', status.connected);
    };
    paint();
    void this.h.refreshTickets?.().then(() => {
      if (chip.isConnected) paint();
    });
  }

  /**
   * Local Versus join screen: P1 is already in (keyboard + mouse, plus a pad when there are two);
   * P2 joins by pressing A on a controller (App polls the pads and calls updateVersusJoin). Then
   * either player starts. Needs one controller at least.
   */
  showVersusJoin(view: VersusJoinView, h: { start(): void; back(): void }): void {
    const s = this.mount(`
      <div class="menu-panel versus-join">
        <h2>Local Versus</h2>
        <p class="note">Two players, one screen, best of three. No reward spells, life packs or god mode, and nothing is reported to the hub.</p>
        <div class="join-seats">
          <div class="join-seat ready" data-seat="1"><b>Player 1</b><span class="join-dev"></span></div>
          <div class="join-seat" data-seat="2"><b>Player 2</b><span class="join-dev"></span></div>
        </div>
        <p class="join-hint"></p>
        <div class="menu-actions">
          <button class="primary" data-act="start" disabled>Fight</button>
          <button data-act="back" data-back>Back</button>
        </div>
      </div>`, 'versus-join');
    this.sysBar(s, { main: true, hub: true, reopen: () => this.showVersusJoin(view, h) });
    this.on(s, '[data-act="start"]', () => h.start());
    this.on(s, '[data-act="back"]', () => h.back());
    this.updateVersusJoin(view);
  }

  updateVersusJoin(view: VersusJoinView): void {
    const s = this.screen;
    if (!s?.classList.contains('versus-join')) return;
    s.querySelector('[data-seat="1"] .join-dev')!.textContent = view.p1;
    const p2 = s.querySelector('[data-seat="2"]')!;
    p2.classList.toggle('ready', view.p2 !== null);
    // Controller 1 is P1's when there are two or more, so P2 joins with another one.
    const waiting = view.pads >= 2 ? 'Press A on Controller 2' : view.pads ? 'Press A on a controller' : 'Connect a controller, then press A';
    p2.querySelector('.join-dev')!.textContent = view.p2 ?? waiting;
    s.querySelector<HTMLButtonElement>('[data-act="start"]')!.disabled = view.p2 === null;
    s.querySelector('.join-hint')!.textContent = view.p2 === null
      ? `Player 2 plays with a controller. Player 1 keeps ${this.touch ? 'the touch controls' : 'keyboard + mouse'} (and Controller 1, when there are two). B goes back.`
      : 'Press A again (or Fight) to start, B to unjoin Player 2. Start pauses from either side.';
  }

  /** Tickets to Verse. The rate is fixed; the daily cap is enforced by the hub. After the end of the hub session it offers Sign in instead. */
  showExchange(back: () => void = () => this.showMain()): void {
    const rate = CONFIG.hub.ticketsPerVerse;
    const cap = CONFIG.hub.verseDailyCap;
    const s = this.mount(`
      <div class="menu-panel exchange">
        <h2>Exchange</h2>
        <p class="note">Spend Tickets for Verse. ${rate} Tickets = 1 Verse, and this game can grant at most ${cap} Verse a day. The hub enforces the cap.</p>
        <p class="note hub-balance"></p>
        <label class="setting"><span>Verse</span>
          <input type="range" min="1" max="${cap}" step="1" value="1" data-verse data-autofocus>
          <output>1</output></label>
        <p class="note exchange-cost"></p>
        <p class="exchange-result" role="status"></p>
        <div class="menu-actions">
          <button class="primary" data-act="confirm">Exchange</button>
          <button data-act="sign-in" hidden>Sign in</button>
          <button data-act="back" data-back>Back</button>
        </div>
      </div>`, 'exchange');
    this.sysBar(s, { main: true, hub: true, reopen: () => this.showExchange(back) });
    const balance = s.querySelector('.hub-balance')!;
    const cost = s.querySelector('.exchange-cost')!;
    const result = s.querySelector('.exchange-result')!;
    const slider = s.querySelector<HTMLInputElement>('[data-verse]')!;
    const output = s.querySelector('output')!;
    const confirm = s.querySelector<HTMLButtonElement>('[data-act="confirm"]')!;
    const signIn = s.querySelector<HTMLButtonElement>('[data-act="sign-in"]')!;
    let exchanging = false;
    const paintStatus = () => {
      const now = this.h.hubStatus();
      confirm.disabled = exchanging || this.ended !== null;
      signIn.hidden = this.ended === null;
      if (this.ended) balance.textContent = this.ended;
      else if (now.error) balance.textContent = now.error;
      else if (!now.connected) balance.textContent = 'Not linked to the hub. Sign in from the main menu to exchange.';
      else if (now.balance === null) {
        const left = now.ticketsCapLeft === null ? '' : ` Tickets still earnable today: ${now.ticketsCapLeft}.`;
        balance.textContent = `Linked to the hub.${left} Your Ticket balance shows after a win or an exchange.`;
      } else {
        balance.textContent = `Tickets: ${now.balance}`;
      }
    };
    const paintCost = () => {
      const verse = Number(slider.value);
      output.textContent = String(verse);
      cost.textContent = `${verse * rate} Tickets = ${verse} Verse`;
    };
    paintStatus();
    paintCost();
    this.onEnded = paintStatus;
    this.on(s, '[data-act="sign-in"]', () => this.h.signIn?.());
    slider.addEventListener('input', paintCost);
    this.on(s, '[data-act="back"]', back);
    this.on(s, '[data-act="confirm"]', () => {
      const tickets = Number(slider.value) * rate;
      exchanging = true;
      paintStatus();
      result.className = 'exchange-result';
      result.textContent = 'Exchanging…';
      void this.h.exchangeTickets(tickets).then((view) => {
        exchanging = false;
        paintStatus();
        if (view.ok) {
          result.className = 'exchange-result ok';
          const aside = this.h.storyExchange?.() ?? '';
          result.textContent = `Received ${view.verse} Verse (Verse wallet: ${view.walletVerse}). Tickets left: ${view.ticketsLeft}. Receipt ${view.receiptId}.${aside ? ` ${aside}` : ''}`;
        } else {
          result.className = 'exchange-result err';
          result.textContent = view.message;
        }
      });
    });
  }

  showHowTo(back: () => void): void {
    const section = (title: string, rows: [string, string][]) =>
      `<div><h3>${title}</h3><div class="controls">${rows.map(([k, v]) => `<kbd>${k}</kbd><span>${v}</span>`).join('')}</div></div>`;
    const sections = [section('Keyboard &amp; Mouse', keyboardControls()), section('Controller', padControls(this.padStyle))];
    if (hasTouchScreen()) {
      const touch = section('Touch', touchControls(this.settings.touchLeftHanded));
      // A phone: its own controls first, and no keyboard list.
      if (touchOnly()) sections.splice(0, 1, touch);
      else if (this.touch) sections.unshift(touch);
      else sections.push(touch);
    }
    const s = this.mount(`
      <div class="menu-panel howto">
        <h2>How to Play</h2>
        <div class="control-cols">${sections.join('')}</div>

        <ul class="tips">
          <li>Spells that collide mid-air clash. The bigger spell survives, weakened.</li>
          <li>A Shield raised in the last instant reflects the spell back, faster and stronger.</li>
          <li>Roll through the Ultimate's wave, or hide behind a pillar. Pillars crumble.</li>
          <li>The ring of fire burns. When time runs low, it closes in.</li>
          <li>Deal and take damage to charge your Ultimate. It carries over between rounds.</li>
          <li>Boss Gauntlet: one life per boss. Each boss stage has its own health bar; empty it and the boss transforms. Grab the life packs (three per fight).</li>
          <li>New to this? Practice on the main menu teaches mana, Blast, the roll, the Shield and Golden Tickets against a training dummy.</li>
          <li>Checkpoints: fall in a boss's second or third stage and that stage starts over once, with a life pack back. Fall again in the same stage and the fight is lost.</li>
          <li>Every boss you beat teaches you its spell for good, in every later fight and in Quick Duel.</li>
        </ul>
        <h3 class="reward-head">Boss spells</h3>
        <ul class="reward-list">${this.rewardRows()}</ul>
        <div class="menu-actions"><button class="primary" data-act="back">Back</button></div>
      </div>`, 'howto');
    this.sysBar(s, { main: true, hub: true, reopen: () => this.showHowTo(back) });
    this.on(s, '[data-act="back"]', back);
  }

  /** How to Play's boss spell list: icon, name, keys, what it does, and whether you know it yet. */
  private rewardRows(): string {
    const learned = this.h.learnedSpells();
    return REWARD_SPELLS.map((id) => {
      const info = REWARD_SPELL_INFO[id];
      const b = teacher(id);
      const status = learned.has(id) ? '<em class="learned">Learned</em>' : `<em>Beat ${bossDisplayName(b)}</em>`;
      return `<li class="${learned.has(id) ? 'learned' : 'locked'}" style="--accent:${info.color}">
        <span class="reward-icon">${rewardIcon(id)}</span>
        <span class="reward-text"><b>${info.name}</b>${this.touch ? '' : `<kbd>${rewardKeys(id, this.padStyle)}</kbd>`}${status}<small>${info.short}</small></span></li>`;
    }).join('');
  }

  showSettings(back: () => void, category = 'Audio'): void {
    const st = this.settings;
    const percent = (key: string) => (VOLUME_KEYS as readonly string[]).includes(key);
    const format = (key: string, value: number) => percent(key) ? `${Math.round(value * 100)}%` : `${Number(value.toFixed(2))}×`;
    const note = (text: string) => `<small>${text}</small>`;
    const slider = (key: NumericSetting, label: string) => {
      const { min, max, step } = SLIDERS[key];
      return `
      <label class="setting rune-slider"><span>${label}</span>
        <input type="range" min="${min}" max="${max}" step="${step}" value="${st[key]}" data-key="${key}">
        <output>${format(key, Number(st[key]))}</output></label>`;
    };
    const toggle = (key: keyof Settings, label: string) => `<label class="setting toggle"><span>${label}</span>
      <input type="checkbox" data-key="${key}" ${st[key] ? 'checked' : ''}><i></i></label>`;
    const known = this.h.savedSpells().size;
    // A phone has no mouse: its Controls tab is the touch controls, then a controller's.
    const touchScreen = hasTouchScreen(), phone = touchOnly();
    const mouse = phone ? '' : slider('sensitivity', 'Mouse sensitivity') + toggle('invertY', 'Invert mouse Y');
    const pad = slider('padSensitivity', 'Controller sensitivity') + toggle('padInvertY', 'Invert controller Y');
    const touch = !touchScreen ? '' : `<h3 class="rune-context">Touch</h3>${slider('touchSensitivity', 'Look sensitivity')}${slider('touchScale', 'Button size')}`
      + toggle('touchLeftHanded', `Left-handed${note('Move with the right thumb, cast with the left')}`);
    const graphics = `<div class="setting graphics-setting"><span id="graphics-label">Graphics</span>
      <div class="rune-pick" role="radiogroup" aria-labelledby="graphics-label">${GRAPHICS_SETTINGS.map((g) =>
        `<button type="button" role="radio" data-graphics="${g}">${g === 'auto' ? graphicsLabel(g) : GRAPHICS_LABEL[g]}</button>`).join('')}</div></div>`;
    const categories = {
      Audio: toggle('mute', 'Mute all sound') + slider('master', 'Master volume') + slider('music', 'Music') + slider('sfx', 'Effects')
        + slider('ambience', 'Ambience') + slider('ui', 'Interface'),
      Controls: touch + (touchScreen ? `<h3 class="rune-context">${phone ? 'Controller' : 'Mouse and controller'}</h3>` : '') + mouse + pad
        + slider('aimAssist', touchScreen ? `Aim assist${note('Touch and controller')}` : 'Aim assist') + toggle('rumble', touchScreen ? `Vibration${note('Controller')}` : 'Vibration')
        + `<button class="sheet-action" data-sys="controls">${phone ? 'Controller buttons' : 'Key &amp; button bindings'}</button>`,
      Display: graphics + toggle('bloom', 'Bloom<small data-off-note></small>') + toggle('shadows', 'Shadows<small data-off-note></small>') + (fullscreenSupported()
        ? `<button class="sheet-action" data-sys="fullscreen" aria-pressed="${isFullscreen()}"><span>Full screen: <span data-fs-state>${isFullscreen() ? 'On' : 'Off'}</span></span></button>` : ''),
      Progress: `<div class="setting forget-setting"><span>Boss spells<small>${known} of ${REWARD_SPELLS.length} learned</small></span>
        <button class="ghost small" data-act="forget" ${known ? '' : 'disabled'}>Forget learned spells</button></div>
        <label class="setting toggle"><span>God mode (testing)<small>Resets on reload. Boss progress is not saved.</small></span>
        <input type="checkbox" data-god ${this.h.godMode() ? 'checked' : ''}><i></i></label>`,
    };
    const tabs = Object.keys(categories).map((name) => `<button data-category="${name}" aria-pressed="${name === category}">${name}</button>`).join('');
    const panes = Object.entries(categories).map(([name, html]) => `<section data-pane="${name}" aria-label="${name}" ${name === category ? '' : 'hidden'}>${html}</section>`).join('');
    const fight = this.h.inFight?.();
    const mode = fight ? this.sessionMode : this.selection;
    const where = fight ? `${MODES[mode].name} · ${fight === 'online' ? 'Live' : 'Offline'}` : MODES[mode].name;
    const footer = `<button data-act="back">${this.keyHint('Esc')}${fight ? 'Back to duel menu' : 'Back'}</button><button data-act="more">More</button>`;
    const s = this.mount(sheet(mode, where, 'Settings', '', `<div class="rune-tabs" role="group" aria-label="Settings categories">${tabs}</div>${panes}`, footer), 'settings spell-screen');
    const reopen = () => this.showSettings(back, category);
    const chooseTab = (name: string) => {
      category = name;
      for (const btn of s.querySelectorAll<HTMLButtonElement>('[data-category]')) btn.setAttribute('aria-pressed', String(btn.dataset.category === name));
      for (const pane of s.querySelectorAll<HTMLElement>('[data-pane]')) pane.hidden = pane.dataset.pane !== name;
    };
    for (const btn of s.querySelectorAll<HTMLButtonElement>('[data-category]')) btn.onclick = () => chooseTab(btn.dataset.category!);
    this.bindSys(s, { main: true, hub: true, reopen: () => { reopen(); this.focus('[data-sys="controls"]'); } });
    this.on(s, '[data-act="more"]', () => this.showMore(() => { reopen(); this.focus('[data-act="more"]'); }));
    this.on(s, '[data-act="back"]', back);
    const god = s.querySelector<HTMLInputElement>('input[data-god]')!;
    god.addEventListener('input', () => this.h.setGodMode(god.checked));
    this.bindGraphics(s);
    this.on(s, '[data-act="forget"]', () => this.confirmSheet('Forget learned spells?', 'This removes all learned boss spells from your saved progress.', 'Forget spells', () => {
      this.h.forgetSpells(); reopen();
    }, () => { reopen(); this.focus('[data-act="forget"]'); }, mode));
    for (const input of s.querySelectorAll<HTMLInputElement>('input[data-key]')) {
      const paint = () => {
        if (input.type !== 'range') return;
        input.style.setProperty('--progress', `${100 * (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min))}%`);
        const value = format(input.dataset.key!, Number(input.value));
        input.setAttribute('aria-valuetext', value);
        input.parentElement!.querySelector('output')!.textContent = value;
      };
      paint();
      input.addEventListener('input', () => {
        const key = input.dataset.key as keyof Settings;
        if (key === 'mute') this.setMute(input.checked);
        else this.updateSettings({ [key]: input.type === 'checkbox' ? input.checked : Number(input.value) });
        paint();
      });
    }
    this.focus(`[data-category="${category}"]`);
  }

  /**
   * The Graphics choice, and what it does to the Bloom and Shadows switches: a level without one of
   * them turns its switch off and says so. The player's own choice is kept for the other levels.
   */
  private bindGraphics(s: HTMLElement): void {
    const picks = [...s.querySelectorAll<HTMLButtonElement>('[data-graphics]')];
    const paint = () => {
      const level = resolveLevel(this.settings.graphics);
      for (const btn of picks) {
        const on = btn.dataset.graphics === this.settings.graphics;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-checked', String(on));
      }
      for (const key of ['bloom', 'shadows'] as const) {
        const box = s.querySelector<HTMLInputElement>(`input[data-key="${key}"]`)!;
        const allowed = QUALITY[level][key];
        box.disabled = !allowed;
        box.checked = allowed && this.settings[key];
        const row = box.closest('label')!;
        row.classList.toggle('unavailable', !allowed);
        row.querySelector('[data-off-note]')!.textContent = allowed ? '' : `Off at ${GRAPHICS_LABEL[level]} graphics`;
      }
    };
    for (const btn of picks) {
      btn.addEventListener('click', () => {
        this.updateSettings({ graphics: btn.dataset.graphics as GraphicsSetting });
        paint();
      });
    }
    paint();
  }

  private confirmSheet(title: string, prompt: string, action: string, confirm: () => void, cancel: () => void, mode = this.sessionMode): void {
    const s = this.mount(sheet(mode, MODES[mode].name, title, '', `<p class="rune-note">${prompt}</p>
      <button class="sheet-action primary" data-act="stay" data-back data-autofocus>Cancel</button>
      <button class="sheet-action" data-act="confirm">${action}</button>`, ''), 'confirm spell-screen');
    this.on(s, '[data-act="confirm"]', confirm);
    this.on(s, '[data-act="stay"]', cancel);
    this.focus('[data-act="stay"]');
  }

  /**
   * Before a sign-in that would leave something behind: `prompt` says what. Cancel has the focus.
   */
  confirmSignIn(prompt: string, confirm: () => void): void {
    this.confirmSheet('Sign in now?', prompt, 'Sign in', confirm, () => {
      this.showMain();
      this.focus('[data-act="sign-in"]');
    }, this.selection);
  }

  /** The import question ignores every press this long. */
  private static readonly IMPORT_DEAF_MS = 500;

  /**
   * The one question about this browser's progress. It opens by itself and a yes cannot be taken back,
   * so the answer that only closes it has the focus, and no press counts in the first half second: a click, a tap, Enter,
   * Esc and the pad all arrive as clicks here. `question` has the account's name in it: text, never HTML.
   * After "Add it" the screen says "Adding…" and takes no press until the caller closes it.
   */
  showImport(text: ImportText, answer: (choice: 'add' | 'not-mine' | 'later') => void): void {
    const s = this.mount(sheet(this.selection, 'Your account', 'Bring your progress?', '', `<p class="rune-note" data-question></p>
      <p class="rune-note">An unfinished Boss Gauntlet run is not added. Its Continue stays on this device.</p>`,
      // In the foot, below the text that scrolls: on a small phone too, all three are in view.
      `<button class="sheet-action" data-act="import-add"></button>
      <button class="sheet-action" data-act="import-not-mine"></button>
      <button class="sheet-action primary" data-act="import-later" data-back data-autofocus></button>`), 'import confirm spell-screen');
    const opened = performance.now();
    let adding = false;
    s.addEventListener('click', (e) => {
      if (adding || performance.now() - opened < Menus.IMPORT_DEAF_MS) e.stopImmediatePropagation();
    }, true);
    s.querySelector('[data-question]')!.textContent = text.question;
    s.querySelector('[data-act="import-add"]')!.textContent = text.accept;
    s.querySelector('[data-act="import-not-mine"]')!.textContent = text.decline;
    s.querySelector('[data-act="import-later"]')!.textContent = text.later;
    this.on(s, '[data-act="import-add"]', (e) => {
      adding = true;
      const add = e.currentTarget as HTMLElement;
      add.textContent = text.adding;
      add.setAttribute('aria-busy', 'true');
      // Not `disabled`: the focus would be lost.
      for (const b of s.querySelectorAll('.sheet-foot button')) b.setAttribute('aria-disabled', 'true');
      answer('add');
    });
    this.on(s, '[data-act="import-not-mine"]', () => answer('not-mine'));
    this.on(s, '[data-act="import-later"]', () => answer('later'));
    this.focus('[data-act="import-later"]');
  }

  showPause(subtitle = '', stages: StageInfo[] = [], restartLabel = 'Restart Match', mode: GameMode = 'quick'): void {
    this.sessionMode = mode;
    const line = (st: StageInfo) => {
      const pips = Array.from({ length: STAGE_COUNT }, (_, i) => `<i class="${i < st.index ? 'done' : i === st.index ? 'on' : ''}"></i>`).join('');
      const who = st.who ? `${escapeHtml(st.who)}: ` : '';
      return `<p class="pause-stage${st.down ? ' down' : ''}"><span class="stage-pips">${pips}</span>${who}Stage ${st.index + 1} of ${STAGE_COUNT} · ${escapeHtml(st.name)}${st.down ? ' (down)' : ''}</p>`;
    };
    const muted = this.settings.mute;
    const actions = `<div class="sheet-actions"><button class="primary sheet-action" data-act="resume" data-autofocus>Resume duel</button>
      <button class="sheet-action" data-act="settings">Settings</button><button class="sheet-action" data-act="howto">How to play</button>
      <button class="sheet-action" data-act="mute" aria-pressed="${muted}"><span>Sound: <span data-mute-state>${muted ? 'Muted' : 'On'}</span></span></button>
      <button class="sheet-action" data-act="restart">${escapeHtml(restartLabel)}</button>
      <button class="sheet-action" data-act="quit" data-sys-main>Leave duel</button></div>`;
    const footer = `<button data-act="return">${this.keyHint('Esc')}Return to duel</button><button data-act="more">More</button>`;
    const s = this.mount(sheet(mode, `${MODES[mode].name} · Offline`, 'Paused', `<p class="pause-sub">${escapeHtml(subtitle)}</p>`, stages.map(line).join('') + actions, footer), 'pause spell-screen');
    if (!this.pauseOpen) this.h.uiSound('pause');
    this.pauseOpen = true;
    const reopen = (this.reopenPause = () => this.showPause(subtitle, stages, restartLabel, mode));
    const returnTo = (act: string) => () => { reopen(); this.focus(`[data-act="${act}"]`); };
    this.on(s, '[data-act="mute"]', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      const next = !this.settings.mute;
      this.setMute(next);
      btn.setAttribute('aria-pressed', String(next));
      btn.querySelector('[data-mute-state]')!.textContent = next ? 'Muted' : 'On';
    });
    this.on(s, '[data-act="resume"], [data-act="return"]', () => this.h.resume());
    this.on(s, '[data-act="settings"]', () => this.showSettings(returnTo('settings')));
    this.on(s, '[data-act="howto"]', () => this.showHowTo(returnTo('howto')));
    this.on(s, '[data-act="restart"]', () => this.confirmSheet(`${escapeHtml(restartLabel)}?`, mode === 'practice' ? 'The lessons start over from the first one.' : 'Current fight progress will be lost.', escapeHtml(restartLabel), () => this.h.restart(), returnTo('restart')));
    this.on(s, '[data-act="quit"]', () => this.showExitConfirm(returnTo('quit'), 'menu'));
    this.on(s, '[data-act="more"]', () => this.showMore(returnTo('more')));
    this.focus('[data-act="resume"]');
  }

  /**
   * Return to Hub, Reload or Main Menu mid-fight asks first: leaving ends this fight with no result (the
   * main menu's Return to Hub leaves at once). Online, leaving is a forfeit.
   */
  showExitConfirm(back: () => void, to: 'hub' | 'menu' | 'reload' = 'hub', online = false): void {
    const [title, leave] = {
      hub: ['Return to Hub?', 'Leave for the Hub'],
      menu: ['Quit to Main Menu?', 'Leave for the Main Menu'],
      reload: ['Reload the game?', 'Reload'],
    }[to];
    const kept = to === 'menu' || (this.h.progressKept?.() ?? true);
    const note = online
      ? 'Leaving counts as a forfeit: the match is lost. 0 Tickets either way.'
      : `This fight ends here and counts for nothing. ${kept
        ? 'Saved gauntlet progress, learned spells and your staff are kept.'
        : 'This browser does not store your progress. What you won on this visit is gone when you leave the page.'}`;
    const mode = online ? 'online' : this.sessionMode;
    const s = this.mount(sheet(mode, MODES[mode].name, title, '', `<p class="rune-note">${note}</p>
      <button class="primary sheet-action" data-act="stay" data-back data-autofocus>Keep Fighting</button>
      <button class="sheet-action" data-act="leave">${online ? `Forfeit and ${to === 'reload' ? 'Reload' : 'Leave'}` : leave}</button>`, ''), 'exit-confirm spell-screen');
    this.focus('[data-act="stay"]');
    this.on(s, '[data-act="stay"]', back);
    this.on(s, '[data-act="leave"]', () => this.leave(to));
  }

  /** The five-step gauntlet ladder: cleared, current and locked fights. */
  private ladderHtml(current: number, cleared: number): string {
    return `<ol class="boss-ladder">${BOSSES.map((b, i) => {
      const state = i < cleared ? 'cleared' : i === current ? 'current' : 'locked';
      return `<li class="${state}" style="${bossStyleVars(b)}" title="${i < cleared || i === current ? bossDisplayName(b) : '???'}"><span>${i < cleared ? '✓' : i + 1}</span></li>`;
    }).join('')}</ol>`;
  }

  /** A boss's three stages: concept art (or a numeral), name, and what each one unlocks. */
  private stagesHtml(b: BossFighter, cls = '', style = ''): string {
    return `<ol class="boss-stages${cls}"${style ? ` style="${style}"` : ''}>${b.stages.map((st, i) => {
      const art = resolveImage(bossStagePortrait(b.id, i));
      return `<li><div class="stage-art">${art ? `<img src="${art}" alt="${st.name}" draggable="false">` : NUMERALS[i]}</div>
        <b><i>${NUMERALS[i]}</i>${st.name}</b><small>${stageAttackSummary(b, i)}</small></li>`;
    }).join('')}</ol>`;
  }

  /**
   * Pre-fight card: portrait, name, title, intro line, fight number, and the three stages. A double
   * fight names both bosses, lists both health pools, and shows each one's stages under its name.
   */
  showBossIntro(info: BossIntro, actions: { begin(): void; back(): void }): void {
    const b = info.boss;
    const pair = b.partner;
    // Every stage has its own bar: list all three.
    const hpOf = (f: BossFighter) => f.stageHealth.join(' · ');
    const hp = pair ? `${b.name.split(' ').pop()} ${hpOf(b)}<br>${pair.name.replace(/^The /, '')} ${hpOf(pair)}` : `${hpOf(b)} HP`;
    const threat = BOSSES.map((_, i) => `<i class="${i <= info.index ? 'on' : ''}"></i>`).join('');
    const stages = pair
      ? `<p class="boss-stages-who">${b.name}</p>${this.stagesHtml(b)}
        <p class="boss-stages-who partner" style="${bossStyleVars(pair)}">${pair.name}</p>${this.stagesHtml(pair, ' partner', bossStyleVars(pair))}`
      : this.stagesHtml(b);
    const head = `${this.ladderHtml(info.index, info.index)}
        <div class="boss-card-body">
          ${bossPortraitHtml(b, 'large')}
          <div class="boss-text">
            <p class="boss-fight">Fight ${info.index + 1} of ${info.total}</p>
            <h1 class="boss-name${pair ? ' duo' : ''}">${pair ? `<span>${b.name}</span> <span>&amp; ${pair.name}</span>` : b.name}</h1>
            <p class="boss-title">${b.title}</p>
            <p class="boss-intro">${b.intro}</p>
            <dl class="boss-facts">
              <dt>Arena</dt><dd>${ARENA_NAMES[b.theme]}</dd>
              <dt>Lives</dt><dd>One. ${CONFIG.lifePacks.maxPerFight} life packs</dd>
              <dt>Stage bars</dt><dd>${hp}</dd>
              <dt>Threat</dt><dd class="threat">${threat}</dd>
            </dl>
          </div>
        </div>`;
    const foot = `${this.staffRackHtml(true)}
        <div class="menu-actions row"><button class="primary" data-act="begin">${this.label({ label: 'Begin', sub: info.beginNote })}</button>
        <button class="ghost" data-act="menu" data-back data-sys-main>Main Menu</button></div>`;
    // A double fight has two stage lists: its card takes two columns (intro and reward | stages,
    // staff and buttons) so it fits 1366x768 and 900x560 without scrolling.
    const s = this.mount(pair
      ? `
      <div class="menu-panel boss-card duo" style="${bossStyleVars(b)}">
        <div class="boss-card-col">${head}
        ${this.rewardLine(info)}</div>
        <div class="boss-card-col">${stages}
        ${foot}</div>
      </div>`
      : `
      <div class="menu-panel boss-card" style="${bossStyleVars(b)}">
        ${head}
        ${stages}
        ${this.rewardLine(info)}
        ${foot}
      </div>`, 'boss');
    this.sysBar(s, { hub: true, reopen: () => this.showBossIntro(info, actions) });
    this.bossIntro = { ...info };
    this.tapTitles(s, '.boss-ladder li');
    this.h.uiSound('bossCard');
    this.on(s, '[data-act="begin"]', () => actions.begin());
    this.on(s, '[data-act="menu"]', () => actions.back());
    this.bindStaff(s);
  }

  /** God mode was toggled on the boss card: its reward line says whether a win would be saved. */
  setBossRewardNote(note: UnsavedReason | null): void {
    const info = this.bossIntro;
    const line = this.screen?.querySelector('.boss-reward');
    if (!info || !line) return;
    info.rewardNote = note;
    line.outerHTML = this.rewardLine(info);
  }

  /**
   * The boss card's reward line: "Defeat to learn: <icon> Magic Carpet", that you know it already,
   * or that a win would not be saved (god mode on, or earlier wins of this run used it).
   */
  private rewardLine(intro: BossIntro): string {
    const id = intro.boss.reward;
    const info = REWARD_SPELL_INFO[id];
    const note = intro.rewardNote;
    const head = note === 'god' ? 'God mode: progress not saved'
      : note === 'skipped' ? 'Not saved · earlier wins used god mode'
        : intro.rewardLearned ? 'Reward · already learned' : 'Defeat to learn';
    const cls = note ? ' unsaved' : intro.rewardLearned ? ' learned' : '';
    return `<div class="boss-reward${cls}" style="--accent:${info.color}">
      <span class="reward-icon">${rewardIcon(id)}</span>
      <span class="reward-text"><small>${head}</small><b>${info.name}</b><i>${info.short}</i></span></div>`;
  }

  /** A button's inner HTML: its label and, if any, a second line (both plain text, escaped). */
  private label(a: { label: string; sub?: string }): string {
    return a.sub ? `${escapeHtml(a.label)}<small>${escapeHtml(a.sub)}</small>` : escapeHtml(a.label);
  }

  /**
   * "NEW SPELL LEARNED": the reward spell a gauntlet win just taught (after the results). `next` is
   * where the results were heading (the next boss card, or the completion screen).
   */
  showSpellReveal(id: RewardSpellId, actions: { next: MenuAction; menu(): void }): void {
    const info = REWARD_SPELL_INFO[id];
    const b = teacher(id);
    const key = CONFIG.controls[id][0].replace(/^Key|^Digit/, '');
    const pad = CONFIG.gamepad.bindings[id].map((x) => padGlyph(x, this.padStyle)).join(' / ');
    const keys = this.touch
      ? '<span>It has its own button in every fight</span>'
      : this.padDevice === 'gamepad'
        ? `<kbd class="pad">${pad}</kbd><span>or</span><kbd>${key}</kbd>`
        : `<kbd>${key}</kbd><span>or</span><kbd class="pad">${pad}</kbd>`;
    const s = this.mount(`
      <div class="menu-panel reveal" style="--accent:${info.color};${bossStyleVars(b)}">
        <p class="boss-fight">New spell learned</p>
        <div class="reveal-icon"><i class="reveal-rays"></i>${rewardIcon(id)}</div>
        <h1 class="reveal-name">${info.name}</h1>
        <p class="reveal-from">Taken from ${bossDisplayName(b)}, ${b.title}</p>
        <p class="reveal-desc">${info.description}</p>
        <p class="reveal-keys">${keys}</p>
        <p class="note">Yours for good: in every fight from now on, and in Quick Duel.</p>
        <div class="menu-actions"><button class="primary" data-act="continue" data-autofocus>${this.label(actions.next)}</button>
        <button class="ghost" data-act="menu" data-sys-main>Main Menu</button></div>
      </div>`, 'reveal');
    this.sysBar(s, { hub: true, reopen: () => this.showSpellReveal(id, actions) });
    // Whoosh now; the impact and the shimmer loop land on the icon's reveal-pop (uiSounds.REVEAL_POP_S).
    // The shimmer holds until the screen goes (Continue, Main Menu...: mount/hide end it).
    this.revealLive = true;
    this.h.uiSound('revealStart');
    this.on(s, '[data-act="continue"]', () => actions.next.action());
    this.on(s, '[data-act="menu"]', () => actions.menu());
  }

  /**
   * A skippable story beat: one line at a time. Next advances, Skip finishes the beat.
   * It does not pause a fight, because it only opens between fights.
   */
  showStory(
    view: StoryView,
    actions: { done(): void; skip(): void; extra?(): void; choice?(id: string): void },
  ): void {
    let index = 0;
    const last = () => index >= view.lines.length - 1;
    const paint = (s: HTMLElement) => {
      const line = view.lines[index];
      const who = s.querySelector('.story-who')!;
      const text = s.querySelector('.story-line')!;
      who.textContent = line?.speaker ?? '';
      text.textContent = line?.text ?? '';
      const count = s.querySelector('.story-count')!;
      count.textContent = view.lines.length ? `${index + 1} / ${view.lines.length}` : '';
      const next = s.querySelector<HTMLButtonElement>('[data-act="next"]')!;
      const choosing = last() && !!view.choices?.length;
      next.hidden = choosing;
      next.textContent = last() ? 'Continue' : 'Next';
      s.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
        btn.hidden = !choosing;
      });
      if (choosing) s.querySelector<HTMLButtonElement>('[data-choice="buy"]')?.focus();
    };
    const choices = (view.choices ?? []).map((c) =>
      `<button class="${c.id === 'buy' ? 'primary' : 'ghost'}" data-choice="${escapeHtml(c.id)}">${escapeHtml(c.label)}</button>`,
    ).join('');
    const asides = (view.asides ?? []).map((a, i) =>
      `<button class="ghost" data-aside="${i}">${escapeHtml(a.label)}</button>`,
    ).join('');
    const s = this.mount(`
      <div class="menu-panel story">
        <p class="boss-fight">${escapeHtml(view.kicker)}</p>
        <h2>${escapeHtml(view.title)}</h2>
        <p class="story-who"></p>
        <p class="story-line"></p>
        <p class="story-count note"></p>
        ${asides ? `<div class="menu-actions row story-asides">${asides}</div>` : ''}
        <div class="menu-actions row">
          <button class="primary" data-act="next" data-autofocus>Next</button>
          ${view.extra ? `<button class="ghost" data-act="extra">${escapeHtml(view.extra.label)}</button>` : ''}
          ${choices}
          <button class="ghost" data-act="skip" data-back>${escapeHtml(view.skipLabel ?? 'Skip')}</button>
        </div>
      </div>`, 'story');
    paint(s);
    this.on(s, '[data-act="next"]', () => {
      if (!last()) {
        index += 1;
        paint(s);
        s.querySelector<HTMLButtonElement>('[data-act="next"]')?.focus();
        return;
      }
      actions.done();
    });
    this.on(s, '[data-act="skip"]', () => actions.skip());
    this.on(s, '[data-act="extra"]', () => actions.extra?.());
    this.on(s, '[data-choice]', (e) => {
      const id = (e.currentTarget as HTMLElement).dataset.choice ?? '';
      actions.choice?.(id);
    });
    this.on(s, '[data-aside]', (e) => {
      const i = Number((e.currentTarget as HTMLElement).dataset.aside);
      const aside = view.asides?.[i];
      if (!aside) return;
      s.querySelector('.story-who')!.textContent = aside.speaker;
      s.querySelector('.story-line')!.textContent = aside.text;
    });
  }

  /** Shown after the final boss falls. `unsaved`: why this clear is not counted (god mode now, or earlier in the run). */
  showCampaignComplete(info: { clears: number; unsaved?: UnsavedReason | null; story?: string }, actions: { again(): void; menu(): void }): void {
    const s = this.mount(`
      <div class="menu-panel complete">
        <p class="boss-fight">Boss Gauntlet</p>
        <h1 class="result-title">Conquered</h1>
        <p class="tagline">All ${BOSSES.length} bosses have fallen to your staff.</p>
        <ol class="complete-roll">
          ${BOSSES.map((b) => `<li style="${bossStyleVars(b)}">${bossPortraitHtml(b, 'small')}<b>${bossDisplayName(b)}</b><small>${b.title}</small></li>`).join('')}
        </ol>
        <p class="note">${info.unsaved === 'god' ? 'God mode was on: this clear is not counted.' : info.unsaved === 'skipped' ? 'Earlier wins used god mode: this clear is not counted.' : info.clears > 1 ? `Gauntlet cleared ${info.clears} times.` : 'First clear. Well duelled.'}</p>
        ${info.story ? `<p class="note">${escapeHtml(info.story)}</p>` : ''}
        <div class="menu-actions"><button class="primary" data-act="again">Run It Again</button>
        <button class="ghost" data-act="menu" data-sys-main>Main Menu</button></div>
      </div>`, 'complete');
    this.sysBar(s, { hub: true, reopen: () => this.showCampaignComplete(info, actions) });
    this.on(s, '[data-act="again"]', () => actions.again());
    this.on(s, '[data-act="menu"]', () => actions.menu());
  }

  /** After the Practice lessons: what was covered, and a first Quick Duel. */
  showPracticeDone(info: { earned: number; count: number; rival: string }, actions: { duel(): void; again(): void; menu(): void }): void {
    const s = this.mount(`
      <div class="menu-panel practice-done">
        <p class="boss-fight">Practice</p>
        <h2>Ready to duel</h2>
        <p class="note">${info.earned >= info.count ? `All ${info.count} lessons done.` : `${info.earned} of ${info.count} lessons done, the rest skipped.`}</p>
        <ul class="tips">
          <li>Held fire runs your mana down. Let go for two seconds before a Blast or a Shield.</li>
          <li>The roll needs a moment between uses; a Shield raised at the last instant sends the spell back.</li>
          <li>Golden Tickets give you more mana for a while. Get to them before your rival does.</li>
          <li>Not covered here: Stun freezes a rival for a second, and your Ultimate charges as you deal and take damage.</li>
        </ul>
        <div class="menu-actions">
          <button class="primary" data-act="duel" data-autofocus>Quick Duel<small>Best of three against the ${escapeHtml(info.rival)}</small></button>
          <button class="ghost" data-act="again">Practice Again</button>
          <button class="ghost" data-act="menu" data-back data-sys-main>Main Menu</button>
        </div>
      </div>`, 'practice-done');
    this.sysBar(s, { hub: true, reopen: () => this.showPracticeDone(info, actions) });
    this.on(s, '[data-act="duel"]', () => actions.duel());
    this.on(s, '[data-act="again"]', () => actions.again());
    this.on(s, '[data-act="menu"]', () => actions.menu());
  }

  showResults(r: ResultData): void {
    this.results = { data: { ...r }, rematch: null };
    this.mountResults();
  }

  /** Draw the results from their current state (first time, and again on Back from Controls). */
  private mountResults(): void {
    const { data: r, rematch } = this.results!;
    const acc = (x: ResultData['player']) => (x.casts ? `${Math.round((x.hits / x.casts) * 100)}%` : '–');
    const row = (label: string, a: string | number, b: string | number) => `<span>${a}</span><b>${label}</b><span>${b}</span>`;
    const primary = r.primary ?? { label: 'Rematch', action: () => this.h.restart() };
    const head = `${r.boss ? `<div class="results-boss">${bossPortraitHtml(r.boss, 'small')}<p class="boss-fight">${escapeHtml(r.eyebrow ?? '')}</p></div>` : r.eyebrow ? `<p class="boss-fight">${escapeHtml(r.eyebrow)}</p>` : ''}
        ${r.tag ? `<p class="result-tag">${escapeHtml(r.tag)}</p>` : ''}
        <h1 class="result-title">${escapeHtml(r.title)}</h1>
        ${r.learned ? `<p class="result-learned">✦ New spell learned: <b>${escapeHtml(r.learned)}</b></p>` : ''}
        <p class="tagline">${escapeHtml(r.subtitle)}</p>
        ${r.facts
          ? `<dl class="fight-facts">${r.facts.map((f) => `<div><dt>${escapeHtml(f.label)}</dt><dd>${escapeHtml(f.value)}</dd></div>`).join('')}</dl>`
          : `<div class="round-strip">${r.rounds.map((x, i) => `<i class="${x}" title="Round ${i + 1}">${i + 1}</i>`).join('')}</div>`}`;
    const tail = `<div class="stats">
          <span class="you">${escapeHtml(r.names[0])}</span><b></b><span class="them">${escapeHtml(r.names[1])}</span>
          ${row('Damage dealt', Math.round(r.player.damageDealt), Math.round(r.enemy.damageDealt))}
          ${row('Accuracy', acc(r.player), acc(r.enemy))}
          ${row('Perfect reflects', r.player.perfects, r.enemy.perfects)}
          ${row('Dodges', r.player.dodges, r.enemy.dodges)}
        </div>
        ${this.staffRackHtml(false, 'Change Staff')}
        <div class="menu-actions row"><button class="primary" data-act="rematch">${this.label(primary)}</button>
        <button class="ghost" data-act="quit" data-sys-main>Main Menu</button></div>`;
    // Boss results (portrait, tag, learned spell, fight facts) are taller than a duel's: two
    // columns, headline | stats, staff and buttons, so they fit 1366x768 and 900x560.
    const s = this.mount(`
      <div class="menu-panel results ${r.victory ? 'victory' : 'defeat'}${r.boss ? ' boss-results' : ''}" style="${r.boss ? bossStyleVars(r.boss) : ''}">
        ${r.boss ? `<div class="results-col">${head}</div><div class="results-col">${tail}</div>` : `${head}
        ${tail}`}
      </div>`, 'results');
    this.sysBar(s, { hub: true, reopen: () => this.mountResults() });
    this.on(s, '[data-act="rematch"]', () => primary.action());
    this.on(s, '[data-act="quit"]', () => this.h.quit());
    this.bindStaff(s);
    if (rematch) this.showRematch(rematch.view, rematch.h);
  }

  /** Online Duel: quick match, private room (create or join by code), back. */
  showOnline(h: { quick(): void; create(): void; join(code: string): void; back(): void }, note = ''): void {
    const s = this.mount(`
      <div class="menu-panel online">
        <h2>Online Duel</h2>
        <p class="note">One best-of-three against another player. Even fight: starter staff stats, no reward spells or god mode. No Ticket stake and no wager: 0 T.</p>
        ${note ? `<p class="note online-note" role="status">${escapeHtml(note)}</p>` : ''}
        <p class="note online-counts" role="status"></p>
        <button class="primary" data-act="quick" data-autofocus>Quick Match<small>Play whoever is searching</small></button>
        <button data-act="create">Create Room<small>Get a code to share</small></button>
        <div class="row join-row">
          <input class="room-code" maxlength="7" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" aria-label="Room code" data-pad-chars="${ROOM_CODE_CHARS}" data-pad-max="${ROOM_CODE_MAX}">
          <button data-act="join">Join Room</button>
        </div>
        <button class="ghost" data-act="back" data-back>Back</button>
      </div>`, 'online');
    this.sysBar(s, { main: true, hub: true, reopen: () => this.showOnline(h, note) });
    const input = s.querySelector<HTMLInputElement>('.room-code')!;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') h.join(input.value);
    });
    this.on(s, '[data-act="quick"]', () => h.quick());
    this.on(s, '[data-act="create"]', () => h.create());
    this.on(s, '[data-act="join"]', () => h.join(input.value));
    this.on(s, '[data-act="back"]', () => h.back());
  }

  /** Waiting for an opponent (a room code to share, joining, connecting). Cancel backs out. */
  showOnlineStatus(title: string, sub: string, h: { cancel(): void }, code: string | null = null): void {
    const s = this.mount(`
      <div class="menu-panel online-status">
        <h2>${escapeHtml(title)}</h2>
        ${code ? `<button type="button" class="room-code-big" data-act="copy" aria-label="Copy room code">${escapeHtml(code)}</button>
        <div class="row room-actions"><button type="button" data-act="copy">Copy</button><button type="button" data-act="share">Share</button></div>` : ''}
        <p class="note online-sub" role="status">${escapeHtml(sub)}</p>
        <button class="ghost" data-act="cancel" data-back data-autofocus>Cancel</button>
      </div>`, 'online-status');
    this.sysBar(s, { main: true, hub: true, reopen: () => this.showOnlineStatus(title, sub, h, code) });
    this.on(s, '[data-act="cancel"]', () => h.cancel());
    this.on(s, '[data-act="copy"]', () => { void this.copyCode(code ?? ''); });
    this.on(s, '[data-act="share"]', () => { void this.shareCode(code ?? ''); });
  }

  /**
   * In place of the title while the hub says whether this player came with a party, and where its duel is
   * (App.waitForParty). Without `h` it is empty, so that a quick answer is no flash of text.
   */
  showPartyWait(text = '', h: { alone(): void } | null = null): void {
    const s = this.mount(h ? `
      <div class="menu-panel online-status">
        <p class="note online-sub" role="status">${escapeHtml(text)}</p>
        <button class="ghost" data-act="alone" data-back data-autofocus>Play alone</button>
      </div>` : '', 'party-wait');
    if (h) this.on(s, '[data-act="alone"]', () => h.alone());
  }

  /** The room of two friends who came from the plaza together. Leave is also Back. */
  showPartyRoom(view: PartyRoomView, h: { ready(): void; leave(): void }): void {
    const s = this.mount(`
      <div class="menu-panel match-found party-room">
        <h2>Your Duel</h2>
        <ul class="accept-seats">
          <li data-seat="you"><b>You</b><small role="status"></small></li>
          <li data-seat="friend"><b></b><small role="status"></small></li>
        </ul>
        <p class="note">It starts when you are both ready. You have 2 minutes.</p>
        <p class="note">0 Tickets. No wager.</p>
        <button class="primary" data-act="ready" data-autofocus>Ready</button>
        <button class="ghost" data-act="leave" data-back>Leave</button>
      </div>`, 'party-room');
    this.partyRoom = view;
    this.sysBar(s, { main: true, hub: true, reopen: () => this.showPartyRoom(this.partyRoom ?? view, h) });
    this.on(s, '[data-act="ready"]', () => {
      if (!this.partyRoom?.ready) h.ready();
    });
    this.on(s, '[data-act="leave"]', () => h.leave());
    this.setPartyRoom(view);
  }

  /** What the room showed last. */
  private partyRoom: PartyRoomView | null = null;

  /** The friend came or went, or this player is ready. */
  setPartyRoom(view: PartyRoomView): void {
    this.partyRoom = view;
    const root = this.screen?.querySelector('.party-room');
    if (!root) return;
    root.querySelector('[data-seat="you"]')!.classList.toggle('yes', view.ready);
    this.setText(root, '[data-seat="you"] small', view.ready ? 'Ready' : 'Not ready');
    this.setText(root, '[data-seat="friend"] small', view.here ? 'In the room' : view.gone ? 'Left, may come back' : 'On the way');
    this.setText(root, '[data-seat="friend"] b', view.friend);
    const btn = root.querySelector<HTMLButtonElement>('[data-act="ready"]')!;
    setWaiting(btn, view.ready);
    btn.textContent = view.ready ? 'Waiting for your friend' : 'Ready';
  }

  /** Quick-match search: elapsed time, who's online, ping, and Cancel (removes the ticket). */
  showSearching(view: SearchView, h: { cancel(): void }): void {
    const s = this.mount(`
      <div class="menu-panel online-status" data-search>
        <h2>Searching</h2>
        <p class="search-time" data-elapsed>0:00</p>
        <p class="note online-counts" role="status"></p>
        <p class="note online-note" data-note role="status"></p>
        <p class="note latency" data-ping>Ping …</p>
        <p class="note">0 Tickets. No wager.</p>
        <button class="ghost" data-act="cancel" data-back data-autofocus>Cancel</button>
      </div>`, 'online-status');
    this.sysBar(s, { main: true, hub: true, reopen: () => this.showSearching(view, h) });
    this.on(s, '[data-act="cancel"]', () => h.cancel());
    this.setSearching(view);
  }

  /** Patch the searching screen. No-op if that screen is not up. */
  setSearching(view: SearchView): void {
    const root = this.screen?.querySelector('[data-search]');
    if (!root) return;
    this.setText(root, '[data-elapsed]', clock(view.elapsedS));
    this.setText(root, '.online-counts', countsLine(view.online, view.queued));
    this.setText(root, '[data-note]', view.note);
    const note = root.querySelector<HTMLElement>('[data-note]');
    if (note) note.hidden = !view.note;
    this.setText(root, '[data-ping]', pingLine(view.rttMs));
  }

  /** Quick-match accept window. Decline is also Back. */
  showMatchFound(view: FoundView, h: { accept(): void; decline(): void }): void {
    const s = this.mount(`
      <div class="menu-panel match-found">
        <h2>Match Found</h2>
        <div class="accept-head">${ringHtml()}<p class="note">Both must accept</p></div>
        <ul class="accept-seats">
          <li data-seat="0"><b></b><small></small></li>
          <li data-seat="1"><b></b><small></small></li>
        </ul>
        <p class="note">0 Tickets. No wager.</p>
        <p class="note latency" data-ping></p>
        <button class="primary" data-act="accept" data-autofocus>Accept</button>
        <button class="ghost" data-act="decline" data-back>Decline</button>
      </div>`, 'match-found');
    this.sysBar(s, { main: true, hub: true, reopen: () => this.showMatchFound(view, h) });
    const accept = s.querySelector<HTMLButtonElement>('[data-act="accept"]')!;
    accept.addEventListener('click', () => {
      if (isWaiting(accept)) return;
      setWaiting(accept, true);
      h.accept();
    });
    this.on(s, '[data-act="decline"]', () => {
      h.decline();
      s.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    });
    this.setMatchFound(view);
  }

  setMatchFound(view: FoundView): void {
    const root = this.screen?.querySelector('.match-found');
    if (!root) return;
    paintRing(root, view.leftS, view.totalS);
    for (const seat of [0, 1] as const) {
      const li = root.querySelector<HTMLElement>(`[data-seat="${seat}"]`);
      if (!li) continue;
      li.classList.toggle('yes', view.accepted[seat]);
      const raw = view.names[seat] || (seat === view.seat ? 'You' : 'Opponent');
      const who = seat === view.seat && !/^you$/i.test(raw) ? `${raw} (you)` : raw;
      this.setText(li, 'b', who);
      this.setText(li, 'small', view.accepted[seat] ? 'Accepted' : 'Waiting');
    }
    // Also when the screen was built again after a look at Controls.
    if (view.accepted[view.seat]) setWaiting(root.querySelector<HTMLButtonElement>('[data-act="accept"]')!, true);
    this.setText(root, '[data-ping]', pingLine(view.rttMs));
  }

  /**
   * Rematch prompt on the results screen. Yes / No replace the results buttons while it is open.
   * Asked while Controls is open over the results, it shows on Back.
   */
  showRematch(view: RematchView, h: { yes(): void; no(): void }): void {
    if (this.results) this.results.rematch = { view, h };
    const panel = this.screen?.querySelector('.menu-panel.results');
    if (!panel) return;
    let bar = panel.querySelector<HTMLElement>('[data-rematch]');
    if (!bar) {
      panel.querySelector('.menu-actions')?.setAttribute('hidden', '');
      bar = document.createElement('div');
      bar.className = 'rematch-bar';
      bar.setAttribute('data-rematch', '');
      bar.innerHTML = `${ringHtml()}<div class="rematch-copy"><b>Rematch?</b><p class="note" data-rematch-note></p></div>
        <div class="row"><button class="primary" data-act="rematch-yes">Yes</button><button class="ghost" data-act="rematch-no" data-back>No</button></div>`;
      panel.appendChild(bar);
      const yes = bar.querySelector<HTMLButtonElement>('[data-act="rematch-yes"]')!;
      yes.addEventListener('click', () => {
        if (!isWaiting(yes)) h.yes();
      });
      this.on(bar, '[data-act="rematch-no"]', () => h.no());
    }
    this.setRematch(view);
  }

  setRematch(view: RematchView): void {
    if (this.results?.rematch) this.results.rematch.view = view;
    const bar = this.screen?.querySelector<HTMLElement>('[data-rematch]');
    if (!bar) return;
    paintRing(bar, view.leftS, view.totalS);
    const note = view.offeredBy === 'you' ? 'You offered. Waiting.' : view.offeredBy === 'them' ? 'Opponent wants a rematch.' : '0 Tickets. No wager.';
    this.setText(bar, '[data-rematch-note]', note);
    const yes = bar.querySelector<HTMLButtonElement>('[data-act="rematch-yes"]');
    if (yes) setWaiting(yes, view.youOffered);
  }

  /** Who's online, on the online menu. No-op on other screens. */
  setOnlineCounts(online: number | null, queued: number | null): void {
    const el = this.screen?.querySelector('.menu-panel.online > .online-counts');
    if (!el) return;
    el.textContent = countsLine(online, queued);
  }

  private setText(root: ParentNode, sel: string, text: string): void {
    const el = root.querySelector(sel);
    if (el && el.textContent !== text) el.textContent = text;
  }

  private async copyCode(code: string): Promise<void> {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      this.toast('Copied', code);
    } catch {
      this.toast('Copy failed', code);
    }
  }

  private async shareCode(code: string): Promise<void> {
    if (!code) return;
    const text = `Sproto Duel room ${code}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Sproto Duel', text });
        return;
      } catch {
        // The sheet was cancelled, or share is unavailable. Copy instead.
      }
    }
    await this.copyCode(code);
  }

  /** In an online match, Esc / Start: the fight never pauses; you can only resume or forfeit. */
  showOnlinePause(h: { resume(): void; forfeit(): void }): void {
    this.sessionMode = 'online';
    const s = this.mount(sheet('online', 'Online Duel · Live', 'Duel menu', '<p>The fight keeps going while this is open.</p>',
      '<button class="primary sheet-action" data-act="resume" data-autofocus>Return to duel</button><button class="sheet-action" data-act="settings">Settings</button><button class="sheet-action" data-act="forfeit">Forfeit duel</button><button class="sheet-action" data-act="quit" data-sys-main>Main menu</button>',
      `<button data-act="return">${this.keyHint('Esc')}Return to duel</button><button data-act="more">More</button>`), 'online-pause spell-screen');
    const reopen = (this.reopenPause = () => this.showOnlinePause(h));
    const returnTo = (act: string) => () => { reopen(); this.focus(`[data-act="${act}"]`); };
    this.on(s, '[data-act="resume"], [data-act="return"]', h.resume);
    this.on(s, '[data-act="settings"]', () => this.showSettings(returnTo('settings')));
    this.on(s, '[data-act="quit"]', () => this.showExitConfirm(returnTo('quit'), 'menu', true));
    this.on(s, '[data-act="forfeit"]', () => this.confirmSheet('Forfeit duel?', 'Forfeiting counts as a match loss.', 'Forfeit duel', h.forfeit, returnTo('forfeit')));
    this.on(s, '[data-act="more"]', () => this.showMore(returnTo('more')));
    this.focus('[data-act="resume"]');
  }

  /** The results screen's line under the title (online: the server's verdict once it arrives). */
  setResultNote(text: string): void {
    this.updateResults({ subtitle: text });
  }

  /**
   * Correct the open results in place (online: the server's verdict came after they were shown).
   * Works while Controls is open over them too: Back shows the new values.
   */
  updateResults(patch: Partial<Pick<ResultData, 'title' | 'subtitle' | 'victory'>>): void {
    if (!this.results) return;
    const data = Object.assign(this.results.data, patch);
    const panel = this.screen?.querySelector('.menu-panel.results');
    if (!panel) return;
    this.setText(panel, '.result-title', data.title);
    this.setText(panel, '.tagline', data.subtitle);
    panel.classList.toggle('victory', data.victory);
    panel.classList.toggle('defeat', !data.victory);
  }

  /** Overlay shown when the game needs a click to (re)capture the mouse, or a tap to go on. */
  showClickToResume(): void {
    this.mount(`<div class="click-resume">${this.resumeText()}</div>`, 'click');
  }
}

/**
 * Escape plain text for an HTML template. Every string that is not a literal in this file (names,
 * reasons and room codes from the server or hub, labels passed in by App) goes through this before
 * it is interpolated into innerHTML; all games share one origin with the hub session.
 */
function escapeHtml(t: string): string {
  return t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const RING_R = 16;
const RING_C = 2 * Math.PI * RING_R;

function ringHtml(): string {
  return `<span class="count-ring"><svg viewBox="0 0 40 40" aria-hidden="true"><circle class="track" cx="20" cy="20" r="${RING_R}"/><circle class="arc" cx="20" cy="20" r="${RING_R}"/></svg><b>0</b></span>`;
}

/**
 * An answer that waits for the other player. Not `disabled`: the focus would go on to the button that says no,
 * and a second A or Enter would press that.
 */
function setWaiting(button: HTMLButtonElement, waits: boolean): void {
  for (const name of ['aria-disabled', 'aria-busy']) {
    if (waits) button.setAttribute(name, 'true');
    else button.removeAttribute(name);
  }
}
const isWaiting = (button: HTMLButtonElement): boolean => button.getAttribute('aria-disabled') === 'true';

/** Move the countdown ring. No CSS animation: the dash is the time left. */
function paintRing(root: ParentNode, left: number, total: number): void {
  const ring = root.querySelector<HTMLElement>('.count-ring');
  if (!ring) return;
  const p = total <= 0 ? 0 : Math.max(0, Math.min(1, left / total));
  const arc = ring.querySelector<SVGCircleElement>('.arc');
  if (arc) arc.setAttribute('stroke-dasharray', `${(p * RING_C).toFixed(2)} ${RING_C.toFixed(2)}`);
  const label = String(Math.max(0, Math.ceil(left)));
  const b = ring.querySelector('b');
  if (b && b.textContent !== label) b.textContent = label;
}

function clock(seconds: number): string {
  const n = Math.max(0, Math.floor(seconds));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}

function countsLine(online: number | null, queued: number | null): string {
  if (online === null || queued === null) return 'Checking who is online…';
  return `${online} online · ${queued} queued`;
}

function pingLine(ms: number): string {
  return ms < 0 ? 'Ping …' : `${Math.round(ms)} ms`;
}
