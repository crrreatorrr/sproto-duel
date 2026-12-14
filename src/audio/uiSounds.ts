/**
 * Menu, HUD, countdown, clock tick, pause, online and loadout cues (SOUND_ARCHITECTURE.md §11.3,
 * SOUND_MAP.md "UI" and "Round flow"). Owned by WP4.
 *
 * - `cue(kind)`: one UI sound per cue, throttled per id (hover 40 ms, slider 50 ms, ...), so double
 *   triggers (a toast and the online notice behind it) sound once.
 * - The reward reveal: `revealStart` plays the whoosh with the screen and schedules the impact and the
 *   shimmer loop on the icon pop (REVEAL_POP_S, the `reveal-pop` keyframe); `revealEnd` fades the
 *   shimmer out. The spell-learned sting and the music are the director's (WP2).
 * - Bus: countdown ticks pitch-stepped 3/2/1 and the "go" on `roundStart`.
 * - Polled in `frame`: the clock's last ten seconds (Quick Duel, Versus, Online) and the player's
 *   Blast / Shield / Stun cooldowns coming back.
 */
import type { Game } from '../core/Game';
import { STAFF_IDS } from '../staff/catalog';
import { boltCastId } from './staffSounds';
import type { AudioEngine, BusOn, Disposer, PlayOpts, SfxPort, SoundId, UiCue, VoiceHandle } from './types';

/**
 * The cues Menus and the HUD ask for: the contract's `UiCue` plus menu-only ones. The facade's
 * `ui(kind)` should accept this type (contract note in the WP4 report).
 */
export type MenuCue = UiCue
  | 'toggleOff' | 'open' | 'close' | 'start' | 'scroll' | 'bossCard' | 'story' | 'unlock' | 'quip' | 'cooldown'
  | 'revealStart' | 'revealEnd';

interface CueSpec { id: SoundId; gapMs?: number; gainDb?: number; rate?: number }

/** One row per simple cue. `revealPop`, `revealStart` and `revealEnd` are handled on their own. */
export const CUES: Readonly<Record<Exclude<MenuCue, 'revealPop' | 'revealStart' | 'revealEnd'>, CueSpec>> = {
  hover: { id: 'ui_hover', gapMs: 40 },
  click: { id: 'ui_click' },
  back: { id: 'ui_back' },
  toggle: { id: 'ui_toggle_on' },
  toggleOff: { id: 'ui_toggle_off' },
  slider: { id: 'ui_slider_tick', gapMs: 50 },
  tab: { id: 'ui_click', rate: 1.15, gainDb: -3 },
  error: { id: 'ui_error', gapMs: 120 },
  pause: { id: 'ui_pause' },
  resume: { id: 'ui_unpause' },
  toast: { id: 'ui_toast', gapMs: 150 },
  join: { id: 'ui_click' },
  matchFound: { id: 'ui_match_found' },
  peerLeft: { id: 'ui_toast', gapMs: 150 },
  peerBack: { id: 'ui_toast', gapMs: 150 },
  rematch: { id: 'ui_toast', gapMs: 150 },
  equip: { id: 'ui_staff_equip' },
  lessonComplete: { id: 'ui_lesson_complete' },
  open: { id: 'ui_menu_open' },
  close: { id: 'ui_menu_close' },
  start: { id: 'ui_start_match', gapMs: 200 },
  scroll: { id: 'ui_staff_rack_scroll', gapMs: 60 },
  bossCard: { id: 'ui_boss_card_reveal', gapMs: 500 },
  story: { id: 'ui_story_advance', gapMs: 60 },
  unlock: { id: 'ui_unlock', gapMs: 150 },
  quip: { id: 'ui_quip_blip', gapMs: 150 },
  cooldown: { id: 'ui_cooldown_ready', gapMs: 150 },
};

export const REVEAL_WHOOSH = 'sfx_reward_reveal_whoosh';
export const REVEAL_IMPACT = 'sfx_reward_reveal_impact';
export const REVEAL_SHIMMER = 'sfx_reward_shimmer_loop';
export const COUNTDOWN_TICK = 'sting_countdown_tick';
export const COUNTDOWN_GO = 'sting_countdown_go';
export const CLOCK_TICK = 'sting_clock_tick';

/**
 * Seconds from the reveal screen's mount to the icon pop. `.reveal-icon` runs `reveal-pop 0.75s
 * cubic-bezier(0.2, 1.5, 0.35, 1)`: the icon reaches full size at about 0.19 s and peaks its
 * overshoot at about 0.32 s; the impact lands between the two.
 */
export const REVEAL_POP_S = 0.25;
/** Countdown pitch steps (exact rates): 3, 2, 1. */
export const COUNTDOWN_RATES: Readonly<Record<number, number>> = { 3: 1.0, 2: 1.12, 1: 1.26 };
/** The clock ticks on each whole second from this down to 1. */
export const CLOCK_TICK_FROM = 10;
/** Delay of the staff's own cast tag after the equip click. */
export const EQUIP_TAG_S = 0.12;
/** Cooldowns that sound when they come back, and the least cooldown that counts. */
const COOLDOWN_SLOTS = ['blast', 'shield', 'stun'] as const;
const COOLDOWN_MIN_S = 1;

/** The `boot` scope's UI ids (§4): every menu cue, the reveal layers, countdown and clock. */
export const UI_IDS: readonly SoundId[] = [...new Set([
  ...Object.values(CUES).map((c) => c.id),
  REVEAL_WHOOSH, REVEAL_IMPACT, REVEAL_SHIMMER, COUNTDOWN_TICK, COUNTDOWN_GO, CLOCK_TICK,
])];
/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = [...UI_IDS, ...STAFF_IDS.map((id) => boltCastId({ id }))];

export interface UiSounds { cue(kind: UiCue): void; frame(dt: number): void; dispose(): void }
/** What `bindUiSounds` returns: `cue` also takes the menu-only cues. */
export interface MenuUiSounds extends UiSounds { cue(kind: MenuCue): void }

export function bindUiSounds(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn): MenuUiSounds {
  const lastAt = new Map<SoundId, number>();
  let shimmer: VoiceHandle | null = null;
  let impact: VoiceHandle | null = null;
  let impactAt = -Infinity;
  let lastTimer: number | null = null;
  /** Cooldown tracking per COOLDOWN_SLOTS index; `cdArmed` false until the first fight frame. */
  const cdPrev = [0, 0, 0];
  const cdPeak = [0, 0, 0];
  let cdArmed = false;

  /** Plays `id` unless it played less than `gapMs` ago. */
  const play = (id: SoundId, gapMs = 30, opts?: PlayOpts): VoiceHandle | null => {
    const now = engine.now();
    const last = lastAt.get(id) ?? -Infinity;
    if ((now - last) * 1000 < gapMs) return null;
    lastAt.set(id, now);
    return sfx.play(id, opts);
  };

  const stopReveal = (fadeMs: number) => {
    shimmer?.stop(fadeMs);
    shimmer = null;
    if (impact && engine.now() < impactAt) impact.stop(0);
    impact = null;
    impactAt = -Infinity;
  };

  const reveal = (kind: 'revealStart' | 'revealPop' | 'revealEnd') => {
    const now = engine.now();
    if (kind === 'revealEnd') {
      stopReveal(1000);
      return;
    }
    if (kind === 'revealStart') {
      stopReveal(150);
      sfx.play(REVEAL_WHOOSH, { exactPitch: true });
      impactAt = now + REVEAL_POP_S;
      impact = sfx.play(REVEAL_IMPACT, { when: impactAt, exactPitch: true });
      shimmer = sfx.play(REVEAL_SHIMMER, { when: impactAt, loop: true, fadeInMs: 600 });
      return;
    }
    // revealPop on its own: the hit and the shimmer now, unless revealStart already scheduled them.
    if (!(impact && impact.alive)) {
      impactAt = now;
      impact = sfx.play(REVEAL_IMPACT, { exactPitch: true });
    }
    if (!shimmer?.alive) shimmer = sfx.play(REVEAL_SHIMMER, { loop: true, fadeInMs: 600 });
  };

  const cue = (kind: MenuCue) => {
    if (kind === 'revealStart' || kind === 'revealPop' || kind === 'revealEnd') {
      reveal(kind);
      return;
    }
    const spec = CUES[kind];
    if (!spec) return;
    const opts: PlayOpts | undefined = spec.rate || spec.gainDb
      ? { rate: spec.rate, gainDb: spec.gainDb, exactPitch: spec.rate !== undefined }
      : undefined;
    const h = play(spec.id, spec.gapMs, opts);
    if (h && kind === 'equip') {
      const staff = game.player?.staff;
      // The staff's own cast (the equip tag).
      const tag = staff ? boltCastId(staff) : null;
      if (tag && engine.has(tag)) sfx.play(tag, { when: engine.now() + EQUIP_TAG_S, gainDb: -4, spatial: 'none' });
    }
  };

  const offs: Disposer[] = [
    on('countdown', (e) => {
      const rate = COUNTDOWN_RATES[e.value];
      if (rate !== undefined) sfx.play(COUNTDOWN_TICK, { rate, exactPitch: true });
    }),
    on('roundStart', () => {
      sfx.play(COUNTDOWN_GO, { exactPitch: true });
    }),
  ];

  /** Fight phase of a clocked match the player hears (not the menus' attract duel, not practice). */
  const clocked = (): boolean => {
    const m = game.match;
    return !!m && !m.single && !game.practice && m.phase === 'fight' && !engine.gameplayMuted && Number.isFinite(m.timer);
  };

  const clockTick = () => {
    if (!clocked()) {
      lastTimer = null;
      return;
    }
    const t = game.match!.timer;
    if (lastTimer !== null && t < lastTimer) {
      // The highest whole second crossed this frame (one tick per frame at most).
      const n = Math.min(CLOCK_TICK_FROM, Math.floor(lastTimer));
      if (n >= 1 && n > t) {
        sfx.play(CLOCK_TICK, { variant: n % 2, exactPitch: true, gainDb: (CLOCK_TICK_FROM - n) * 0.3 });
      }
    }
    lastTimer = t;
  };

  /** Polled every frame: preallocated state, no allocation. */
  const cooldowns = () => {
    const p = game.player;
    const m = game.match;
    const cds = p?.cd;
    if (!p || !cds || !p.alive || !m || m.phase !== 'fight' || engine.gameplayMuted) {
      cdArmed = false;
      return;
    }
    for (let i = 0; i < COOLDOWN_SLOTS.length; i++) {
      const v = cds[COOLDOWN_SLOTS[i]];
      if (!cdArmed) {
        cdPrev[i] = cdPeak[i] = v;
        continue;
      }
      if (v > cdPrev[i]) cdPeak[i] = v;
      if (cdPrev[i] > 0 && v <= 0 && cdPeak[i] >= COOLDOWN_MIN_S) cue('cooldown');
      if (v <= 0) cdPeak[i] = 0;
      cdPrev[i] = v;
    }
    cdArmed = true;
  };

  return {
    cue,
    frame() {
      clockTick();
      cooldowns();
    },
    dispose() {
      for (const off of offs.splice(0)) off();
      stopReveal(0);
    },
  };
}
