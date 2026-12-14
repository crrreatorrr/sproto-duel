/**
 * Music director (SOUND_ARCHITECTURE.md §7, AUDIO_SPEC §5 and §9). Owned by WP2.
 *
 * One base state (menu, story, prefight, duel, duel_final_round, boss_intro, boss_p1..3, transform,
 * victory, defeat, draw, reward, complete) plus modifiers (low_health, urgency, paused). Track changes
 * land on the playing track's next bar at least 0.1 s ahead (the next beat when a bar is over
 * 2.5 s) when it has tempo metadata, else crossfade 1.5 s; a new start that follows a game beat
 * ("Duel!", "Fight!") defines the downbeat (§7.1).
 *
 * The bar grid comes from the loop as decoded: bar = loop length / bars (`loopGrid`), so it stays on
 * the music across loop wraps even when the file's real tempo is off its nominal bpm.
 *
 * Boss stages 2 and 3 use `mus_boss_<id>_intense` when it is present and loaded. Until then (the
 * files may never come) the base theme stands in with runtime intensity (`PROCESSING` in
 * musicConfig.ts): the low-pass opening, a high shelf, gain, tempo-locked pulse layers and a riser
 * into the phase's first downbeat. If the intense file loads later it takes over on a bar line.
 *
 * The clock is `engine.now()` (the AudioContext). Everything is scheduled sample-accurately with
 * `when`: pulses a lookahead ahead from `update()`, never with timers; anything that may be
 * cancelled (a newer screen wins) waits in `pending` and runs from `update()`. `update()` does not
 * allocate on a frame with nothing to start. The director never throws: every entry point logs
 * its first failure and carries on.
 */
import type { GameEvents } from '../core/events';
import type { BossDef } from '../campaign/levels';
import type { RewardSpellId } from '../spells/rewardCatalog';
import type {
  AudioEngine, BossMusicId, BusOn, DirectorHost, DirectorState, MatchInfo, MatchView, MusicDirector, MusicMeta,
  Screen, SfxPort, SoundId, TrackHandle, VoiceHandle,
} from './types';
import { AUDIO_CONFIG } from './audioConfig';
import {
  BOSS_IDS, BOSS_MUSIC_IDS, BOSS_TENSION, DIRECTOR, GENERIC, HOLD_WHILE_MS, MUSIC, MUSIC_META, PROCESSING, REWARD_TAG,
  POWER_KINDS, STING, cueId, fighterMusicId, genericPowerIds, type Processing, type ProcessingId,
} from './musicConfig';

export { MUSIC_META } from './musicConfig';

export type DirectorModifier = 'low_health' | 'urgency' | 'paused';

/** One dev-log record (§7.7, AUDIO_SPEC §9 `{ t, from, to, reason }`): every state, modifier and track change. */
export interface DirectorLogEntry {
  t: number;
  from: DirectorState;
  to: DirectorState;
  reason: string;
}

/** The director plus what the playtest and tests read. */
export interface MusicDirectorDev extends MusicDirector {
  readonly log: readonly DirectorLogEntry[];
  /** Id of the track now playing (or scheduled), null for none. */
  readonly trackId: SoundId | null;
  readonly processing: ProcessingId;
  /** The boss stage (0..2) the music follows: the furthest any boss reached. */
  readonly musicStage: number;
  /** True while stages 2–3 run on the base theme because the intense file is missing. */
  readonly intenseFallback: boolean;
}

/** The bar grid of one loop: seconds per bar and beat, and the loop length it repeats on. */
export interface LoopGrid {
  bar: number;
  beat: number;
  beatsPerBar: number;
  loop: number;
  loopBars: number;
}

/**
 * The grid of a loop (AUDIO_SPEC §9: the decoded length is the source of truth). A decoded length
 * within `loopTolerance` of bpm × bars is the loop itself, so bar = decoded / bars; a shorter file
 * outside it loops on its own end (the engine does that), so the same; a longer one carries a
 * tail the engine trims at bpm × bars, so the nominal grid. No meta (a placeholder): no grid.
 */
export function loopGrid(m: MusicMeta | null | undefined, decoded: number | null | undefined): LoopGrid | null {
  if (!m || !(m.bpm > 0) || !(m.beatsPerBar > 0)) return null;
  const bars = m.loopBars > 0 ? m.loopBars : 0;
  const nominal = bars > 0 ? (m.loopSeconds > 0 ? m.loopSeconds : (bars * m.beatsPerBar * 60) / m.bpm) : 0;
  if (!(nominal > 0)) {
    const beat = 60 / m.bpm;
    return { bar: beat * m.beatsPerBar, beat, beatsPerBar: m.beatsPerBar, loop: 0, loopBars: 0 };
  }
  let loop = nominal;
  if (decoded != null && decoded > 0) {
    if (Math.abs(decoded - nominal) <= nominal * DIRECTOR.loopTolerance || decoded < nominal) loop = decoded;
  }
  const bar = loop / bars;
  return { bar, beat: bar / m.beatsPerBar, beatsPerBar: m.beatsPerBar, loop, loopBars: bars };
}

const BOSS_STATE: readonly DirectorState[] = ['boss_p1', 'boss_p2', 'boss_p3'];
const BATTLE: ReadonlySet<DirectorState> = new Set(['duel', 'duel_final_round', 'boss_p1', 'boss_p2', 'boss_p3', 'transform']);
/** Urgency lifts the processing to at least `p3`; the fallback steps already rank above it. */
const PROC_RANK: Record<ProcessingId, number> = { none: 0, p3: 1, p2fallback: 2, p3fallback: 3 };
/** Runtime-intensity step of boss stage 1 or 2 (0-based) on the base theme. */
const FALLBACK_PROC: readonly ProcessingId[] = ['none', 'p2fallback', 'p3fallback'];
/** Ring of the last scheduled pulse voices (stopped when the intensity stops). */
const PULSE_RING = 16;
/** A grid line this far (s) in the past is missed: skipped, never played late. */
const LATE = 0.002;

// ------------------------------------------------------------------ pure helpers (shared with bossSounds)

/** Boss music family (§4): sahil, obama(+midget) → pumpdump, broccoli, agent, tinubu. */
export function bossMusicId(boss: BossDef): BossMusicId {
  return fighterMusicId(boss.id);
}

/** `'win'`/`'loss'`/`'draw'` when this `roundEnd` decides the match on a KO (§7.5), else null. */
export function isFinalBlow(e: GameEvents['roundEnd'], m: MatchView): 'win' | 'loss' | 'draw' | null {
  if (e.reason !== 'ko') return null;
  if (m.wins[0] < m.roundsToWin && m.wins[1] < m.roundsToWin) return null;
  if (!e.winner) return 'draw';
  return e.winner.side === m.localSide ? 'win' : 'loss';
}

const uniq = (ids: readonly SoundId[]): SoundId[] => [...new Set(ids)];

/** Stingers and the director's match-wide sounds (the `combat` scope, §4). */
export const STING_IDS: readonly SoundId[] = uniq([
  STING.roundIntro, STING.matchPoint, STING.finalRound, STING.roundWon, STING.roundLost, STING.draw,
  STING.timeUp, STING.victory, STING.defeat, STING.suddenDeath, STING.fightCap, GENERIC.lowHealthLoop, GENERIC.pulse,
]);

/** Gauntlet-wide sounds (the `gauntlet` scope): director stings and tags, generic transform beats, per-kind power fallbacks, shared cues. */
export const GAUNTLET_IDS: readonly SoundId[] = uniq([
  STING.checkpoint, STING.spellLearned, STING.complete, STING.fightCap, STING.tick, STING.go,
  GENERIC.riser, GENERIC.burst, GENERIC.slam, GENERIC.death, GENERIC.volley, GENERIC.pulse, ...Object.values(REWARD_TAG),
  ...POWER_KINDS.flatMap((k) => Object.values(genericPowerIds(k)).filter((x): x is SoundId => !!x)),
  cueId('whoosh'), cueId('thud'),
]);

/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = uniq([
  MUSIC.menu, MUSIC.duel, ...STING_IDS, ...GAUNTLET_IDS,
  ...BOSS_MUSIC_IDS.flatMap((b) => [
    MUSIC.base(b), MUSIC.intense(b), BOSS_TENSION[b].introTag, BOSS_TENSION[b].pulseId, BOSS_IDS.riser(b), BOSS_IDS.burst(b),
  ]),
]);

let latestLog: DirectorLogEntry[] = [];
/** The newest director's dev log (the facade exposes it on `window.__audioLog`). */
export function getDirectorLog(): readonly DirectorLogEntry[] {
  return latestLog;
}

function consoleFlag(): boolean {
  try {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('audiolog')) return true;
    return typeof localStorage !== 'undefined' && localStorage.getItem('sproto.audio.debug') === '1';
  } catch {
    return false;
  }
}

interface Playing { id: SoundId; h: TrackHandle; baseDb: number; g: LoopGrid | null }
/**
 * A track the director asked for that the engine could not start yet (not decoded: the call kicks
 * off a lazy load). Retried from `update()` until it plays or the state moves on. `t0` is where its
 * bar 0 should have been, so a late start joins that grid on the next bar instead of restarting.
 */
interface Wanted { id: SoundId; baseDb: number; fadeMs: number; when?: number; t0: number; reason: string; nextTry: number }
interface StingRetry { id: SoundId; o: StingOpts; deadline: number; nextTry: number }
interface StingOpts { when?: number; gainDb?: number }
/**
 * One running pulse layer: line `idx` sounds at `t0 + phase + idx·unit`, up to (not including) `end`.
 * `perBar` lines make a bar (0: never a downbeat), for the accent.
 */
interface Layer { id: SoundId; h: TrackHandle; t0: number; unit: number; phase: number; perBar: number; gainDb: number; accentDb: number; idx: number; end: number }

/** Retry cadence for a wanted track, its fade when it joins late, and how long a stinger stays relevant. */
const RETRY = { trackEvery: 0.15, lateFadeMs: 150, stingEvery: 0.05, stingWindow: 0.3 } as const;
interface Pending { at: number; tag: string; fn: () => void }
interface TransformState { rises: boolean; newStage: number; fighter: BossMusicId; startedAt: number; countRiser: boolean }

/**
 * `sfx`: optional late-bound port for the director's one-shots (stingers, pulses, risers, hits,
 * the heartbeat), so the QA harness's play patch on the facade sees them; default `engine.play`.
 * Tracks always go through `engine.playTrack`.
 */
export function createMusicDirector(engine: AudioEngine, host: DirectorHost, on: BusOn, sfx?: SfxPort): MusicDirectorDev {
  return new Director(engine, host, on, sfx ?? engine);
}

class Director implements MusicDirectorDev {
  readonly log: DirectorLogEntry[] = [];
  private st: DirectorState = 'silent';
  private readonly mods = new Set<DirectorModifier>();
  private readonly unsubs: (() => void)[] = [];
  private cur: Playing | null = null;
  private readonly pending: Pending[] = [];
  private proc: ProcessingId = 'none';

  // Pulse layers (lookahead scheduler).
  private readonly layers: Layer[] = [];
  /** Lines up to `horizon` on `horizonTrack` are scheduled: a re-armed layer starts after them. */
  private horizon = -Infinity;
  private horizonTrack: TrackHandle | null = null;
  private readonly pulseVoices: (VoiceHandle | null)[] = new Array<VoiceHandle | null>(PULSE_RING).fill(null);
  private pulsePos = 0;

  /** A real match is running (matchBegin until a screen change or stop): match events count. */
  private inMatch = false;
  private bm: BossMusicId | null = null;
  private intenseId: SoundId | null = null;
  private nextIntenseCheck = 0;
  private stage = 0;
  private fallback = false;
  private stingPlayed = false;
  private finalRound = false;
  private restartOnRoundStart = false;
  private lastIntro: { round: number; t: number; handled: boolean } | null = null;
  private lastSting: VoiceHandle | null = null;
  private riser: VoiceHandle | null = null;
  private transform: TransformState | null = null;
  private lowLoop: VoiceHandle | null = null;
  private heartRate = 1;
  private wanted: Wanted | null = null;
  private readonly stingRetries: StingRetry[] = [];
  private readonly failed = new Set<string>();
  private readonly debug = consoleFlag();

  constructor(private readonly engine: AudioEngine, private readonly host: DirectorHost, on: BusOn, private readonly out: SfxPort) {
    latestLog = this.log;
    const sub = <K extends keyof GameEvents>(k: K, fn: (e: GameEvents[K]) => void): (() => void) =>
      on(k, (e) => {
        try {
          fn(e);
        } catch (err) {
          this.fail(`on ${k}`, err);
        }
      });
    this.unsubs.push(
      sub('roundIntro', (e) => this.onRoundIntro(e)),
      sub('roundStart', () => this.onRoundStart()),
      sub('roundEnd', (e) => this.onRoundEnd(e)),
      sub('matchEnd', (e) => this.onMatchEnd(e)),
      sub('ko', (e) => this.onKo(e)),
      sub('suddenDeath', () => this.onUrgency(STING.suddenDeath, 'suddenDeath')),
      sub('fightCap', () => this.onUrgency(STING.fightCap, 'fightCap')),
      sub('checkpoint', (e) => this.onCheckpoint(e)),
      sub('bossEvolve', (e) => this.onBossEvolve(e)),
      sub('bossCinematic', (e) => this.onCinematic(e)),
    );
  }

  // ---------------------------------------------------------------- MusicDirector

  get state(): DirectorState {
    return this.st;
  }

  get modifiers(): ReadonlySet<DirectorModifier> {
    return this.mods;
  }

  get trackId(): SoundId | null {
    return this.cur?.id ?? null;
  }

  get processing(): ProcessingId {
    return this.proc;
  }

  get musicStage(): number {
    return this.stage;
  }

  get intenseFallback(): boolean {
    return this.fallback;
  }

  screen(s: Screen, ctx?: { boss?: BossDef; spell?: RewardSpellId }): void {
    try {
      this.doScreen(s, ctx);
    } catch (err) {
      this.fail('screen', err);
    }
  }

  matchBegin(info: MatchInfo): void {
    try {
      this.doMatchBegin(info);
    } catch (err) {
      this.fail('matchBegin', err);
    }
  }

  setPaused(p: boolean): void {
    try {
      this.doSetPaused(p);
    } catch (err) {
      this.fail('setPaused', err);
    }
  }

  stop(fadeMs = 600): void {
    try {
      this.cancelPending();
      this.leaveMatch('stop');
      this.stopTrack(fadeMs);
      this.setState('silent', 'stop');
    } catch (err) {
      this.fail('stop', err);
    }
  }

  /** Per frame. Each step is guarded on its own, so one failing step does not stop the others. */
  update(_dt: number): void {
    let now: number;
    try {
      now = this.engine.now();
    } catch (err) {
      this.fail('update.now', err);
      return;
    }
    try {
      this.runPending(now);
    } catch (err) {
      this.fail('update.pending', err);
    }
    try {
      this.retryTrack(now);
    } catch (err) {
      this.fail('update.retryTrack', err);
    }
    try {
      this.retryStings(now);
    } catch (err) {
      this.fail('update.retryStings', err);
    }
    try {
      this.checkIntense(now);
    } catch (err) {
      this.fail('update.checkIntense', err);
    }
    try {
      this.pump(now);
    } catch (err) {
      this.fail('update.pulses', err);
    }
    try {
      this.pollHealth();
    } catch (err) {
      this.fail('update.health', err);
    }
    try {
      if (this.cur && !this.cur.h.alive && this.cur.h.endTime <= now) this.cur = null;
    } catch (err) {
      this.fail('update.track', err);
    }
  }

  dispose(): void {
    try {
      for (const u of this.unsubs.splice(0)) u();
      this.cancelPending();
      this.clearLowHealth('dispose');
      this.stopIntensity();
      this.stopRiser(40);
      this.stopTrack(200);
    } catch (err) {
      this.fail('dispose', err);
    }
  }

  // ---------------------------------------------------------------- entry points

  private doScreen(s: Screen, ctx?: { boss?: BossDef; spell?: RewardSpellId }): void {
    const reason = `screen:${s}`;
    if (this.sameScreen(s)) return;
    this.leaveMatch(reason);
    // Screens are never paused (quitting from the pause sheet lands here); the engine owns the pause ducks.
    this.mods.delete('paused');
    const now = this.engine.now();
    const bus = this.engine.bus('musicTrack');
    switch (s) {
      case 'menu': {
        this.setState('menu', reason);
        if (this.playing(MUSIC.menu)) this.setTrackGain(0, DIRECTOR.story.rampMs);
        else this.replaceTrack(MUSIC.menu, 0, this.cur ? DIRECTOR.crossfadeMs : DIRECTOR.menuFadeInMs);
        bus.setLowpass(null, DIRECTOR.story.rampMs);
        break;
      }
      case 'story': {
        // Same track (menu or the boss card's stripped theme), muffled and lower (§7.3).
        this.setState('story', reason);
        if (!this.cur) this.replaceTrack(MUSIC.menu, 0, DIRECTOR.story.rampMs);
        this.cur?.h.setGainDb(this.cur.baseDb + DIRECTOR.story.db, DIRECTOR.story.rampMs);
        bus.setLowpass(DIRECTOR.story.lowpassHz, DIRECTOR.story.rampMs);
        break;
      }
      case 'prefight': {
        if (!ctx?.boss) return;
        this.setBoss(bossMusicId(ctx.boss));
        const base = MUSIC.base(this.bm!);
        const P = DIRECTOR.prefight;
        this.setState('prefight', reason);
        if (this.playing(base)) this.setTrackGain(P.db, P.fadeMs);
        else this.replaceTrack(base, P.db, P.fadeMs);
        bus.setLowpass(P.lowpassHz, P.fadeMs);
        break;
      }
      case 'results': {
        // After the result sting ends: the menu theme, low, fading in (§7.3). No battle music under it.
        const R = DIRECTOR.results;
        if (this.playing(MUSIC.menu)) this.setTrackGain(R.db, 1000);
        else {
          const end = this.lastSting && this.lastSting.alive && Number.isFinite(this.lastSting.endTime) ? this.lastSting.endTime : now;
          this.replaceTrack(MUSIC.menu, R.db, R.fadeInMs, { when: Math.max(now, end), stopOldMs: DIRECTOR.matchEndStopMs });
        }
        bus.setLowpass(null, 300);
        this.pushLog(this.st, reason);
        break;
      }
      case 'reward': {
        const W = DIRECTOR.reward;
        this.setState('reward', reason);
        if (this.playing(MUSIC.menu)) this.setTrackGain(W.db, W.rampMs);
        else this.replaceTrack(MUSIC.menu, W.db, W.rampMs);
        bus.setLowpass(W.lowpassHz, W.rampMs);
        this.sting(STING.spellLearned);
        const spell = ctx?.spell;
        if (spell) this.schedule(now + W.tagDelay, 'reward', () => this.out.play(REWARD_TAG[spell], { bus: 'ui', spatial: 'none' }));
        const len = this.engine.duration(STING.spellLearned) ?? DIRECTOR.sting.fallbackLen;
        this.schedule(now + len + W.returnAfter, 'reward', () => {
          this.setTrackGain(W.returnDb, 1000);
          this.engine.bus('musicTrack').setLowpass(null, 1000);
        });
        break;
      }
      case 'complete': {
        this.setState('complete', reason);
        this.sting(STING.complete);
        if (this.playing(MUSIC.menu)) this.setTrackGain(0, 1000);
        else {
          const len = this.engine.duration(STING.complete) ?? DIRECTOR.sting.fallbackLen;
          this.replaceTrack(MUSIC.menu, 0, DIRECTOR.menuFadeInMs, { when: now + len * 0.6 });
        }
        bus.setLowpass(null, 300);
        break;
      }
    }
  }

  private doMatchBegin(info: MatchInfo): void {
    const now = this.engine.now();
    this.cancelPending();
    this.resetMatchFlags('matchBegin');
    this.inMatch = true;
    const bus = this.engine.bus('musicTrack');
    bus.setHighShelf(0, 100);
    if (info.boss) {
      this.setBoss(bossMusicId(info.boss));
      const bm = this.bm!;
      const base = MUSIC.base(bm);
      const I = DIRECTOR.intro;
      this.setState('boss_intro', 'matchBegin');
      // Dip the stripped theme (the boss card's), or bring it in low; the theme proper waits for "Duel!".
      if (this.playing(base)) this.setTrackGain(I.dipDb, I.dipMs);
      else this.replaceTrack(base, I.dipDb, I.dipMs);
      bus.setLowpass(DIRECTOR.prefight.lowpassHz, I.dipMs);
      const tag = this.engine.firstOf(BOSS_TENSION[bm].introTag);
      if (tag) this.sting(tag, { when: now + I.stingDelay });
      this.out.play(GENERIC.slam, { when: now + I.stingDelay, gainDb: I.hitDb, exactPitch: true });
    } else {
      this.setBoss(null);
      this.setState('duel', 'matchBegin');
      this.stopTrack(DIRECTOR.menuOutMs);
      bus.setLowpass(null, 300);
    }
    // App starts the match (which announces round 1) just before it calls matchBegin.
    const li = this.lastIntro;
    if (li && !li.handled && now - li.t <= DIRECTOR.introGrace) this.handleRoundIntro(li);
  }

  private doSetPaused(p: boolean): void {
    if (p === this.mods.has('paused')) return;
    // The pause ducks (AUDIO_CONFIG.ducks.pause*) are the engine's own (`engine.setPaused`).
    if (p) {
      this.mods.add('paused');
      // The intensity and the heartbeat stop; pulses resume on the grid after the pause (missed lines skipped).
      this.cancelScheduledPulses();
      this.stopRiser(DIRECTOR.transform.riserStopMs);
      this.clearLowHealth('pause');
    } else this.mods.delete('paused');
    this.pushLog(this.st, p ? 'setPaused(true)' : 'setPaused(false)');
  }

  // ---------------------------------------------------------------- match events

  private live(): boolean {
    return this.inMatch && !this.engine.gameplayMuted;
  }

  private onRoundIntro(e: GameEvents['roundIntro']): void {
    // Recorded even while gameplay is muted: App starts the match (round 1's intro) before matchBegin.
    const li = { round: e.round, t: this.engine.now(), handled: false };
    this.lastIntro = li;
    if (this.live()) this.handleRoundIntro(li);
  }

  /** §7.3: match point / final round from the score (HUD.ts:418 rule); boss fights had their intro sting at matchBegin. */
  private handleRoundIntro(li: { round: number; handled: boolean }): void {
    li.handled = true;
    if (this.bm) return;
    const m = this.host.match();
    if (m.single || m.practice) return;
    const need = m.roundsToWin - 1;
    const a = need > 0 && m.wins[0] >= need;
    const b = need > 0 && m.wins[1] >= need;
    const id = a && b ? STING.finalRound : a || b ? STING.matchPoint : STING.roundIntro;
    if (a && b) this.finalRound = true;
    this.sting(id);
    this.pushLog(this.st, `roundIntro ${li.round}: ${id}`);
  }

  private onRoundStart(): void {
    if (!this.live()) return;
    this.engine.unduck('roundEnd', 300);
    // "Duel!" itself (sting_countdown_go) is uiSounds' (WP4), with the 3-2-1.
    if (this.bm) {
      // boss_intro → boss_p1: the theme starts at bar 0 on "Duel!". After a checkpoint: the phase track again from the top.
      if (this.st === 'boss_intro' || this.restartOnRoundStart || !this.cur) {
        this.restartOnRoundStart = false;
        this.startStageTrack(this.stage, this.st === 'boss_intro' ? 'roundStart' : 'roundStart (restart)');
      }
      return;
    }
    const fresh = !this.cur || !this.cur.h.alive;
    this.setState(this.finalRound ? 'duel_final_round' : 'duel', 'roundStart');
    if (fresh) this.startDownbeat(MUSIC.duel, 0, 'roundStart');
    this.applyProcessing(this.desiredProcessing(), fresh ? undefined : this.nextBar());
  }

  private onRoundEnd(e: GameEvents['roundEnd']): void {
    if (!this.live()) return;
    this.clearLowHealth('roundEnd');
    this.clearUrgency('roundEnd');
    const m = this.host.match();
    if (isFinalBlow(e, m)) {
      this.finalBlow(e);
      return;
    }
    this.pushLog(this.st, `roundEnd (${e.reason}${e.winner ? '' : ', draw'})`);
    const now = this.engine.now();
    let delay = 0;
    if (e.reason === 'time') {
      this.sting(STING.timeUp);
      delay = this.engine.duration(STING.timeUp) ?? 0.8;
    }
    const decided = m.wins[0] >= m.roundsToWin || m.wins[1] >= m.roundsToWin;
    if (decided) {
      // Decided on the clock: no battle music under the result; matchEnd plays its sting.
      this.stopIntensity();
      this.stopRiser(40);
      this.stopTrack(DIRECTOR.matchEndStopMs);
      return;
    }
    const id = !e.winner ? STING.draw : this.host.isLocal(e.winner) ? STING.roundWon : STING.roundLost;
    this.sting(id, { when: now + delay });
    this.engine.duck('roundEnd', { bus: 'musicTrack', db: DIRECTOR.roundEndDuckDb, attackMs: 80, holdMs: HOLD_WHILE_MS, releaseMs: 300 });
  }

  /**
   * §7.5 / AUDIO_SPEC §9 near-silence (`AUDIO_CONFIG.ducks.finalBlowMusic` on musicTrack and
   * ambience, `finalBlowSfx` on the enemy, boss and world groups, under two keys), the hold
   * lengthened by a boss's extra silence. The intensity stops at once, the track at +stopAt
   * (bossSounds plays the death then), the result sting at +stingAt with no music under it.
   */
  private finalBlow(e: GameEvents['roundEnd']): void {
    const F = DIRECTOR.finalBlow;
    const D = AUDIO_CONFIG.ducks;
    const now = this.engine.now();
    const result = this.resultOf(e.winner);
    const extra = this.bm ? BOSS_TENSION[this.bm].extraSilenceMs / 1000 : 0;
    this.stingPlayed = true;
    this.engine.duck('finalBlow', { ...D.finalBlowMusic, holdMs: D.finalBlowMusic.holdMs + extra * 1000 });
    this.engine.duck('finalBlowSfx', { ...D.finalBlowSfx, holdMs: D.finalBlowSfx.holdMs + extra * 1000 });
    this.stopIntensity();
    this.stopRiser(DIRECTOR.transform.riserStopMs);
    this.stopTrack(F.stopFadeMs, now + F.stopAt + extra);
    this.sting(this.resultSting(result), { when: now + F.stingAt + extra });
    this.setState(result, 'finalBlow');
  }

  private onMatchEnd(e: GameEvents['matchEnd']): void {
    if (!this.live()) return;
    const result = this.resultOf(e.winner);
    this.clearLowHealth('matchEnd');
    this.clearUrgency('matchEnd');
    if (!this.stingPlayed) {
      // Fixes the double stinger: only when the final blow did not already play one.
      this.stingPlayed = true;
      this.stopIntensity();
      this.stopRiser(40);
      this.stopTrack(DIRECTOR.matchEndStopMs);
      this.sting(this.resultSting(result));
    }
    this.setState(result, 'matchEnd');
  }

  private onKo(e: GameEvents['ko']): void {
    if (!this.live()) return;
    if (this.host.isLocal(e.loser)) this.clearLowHealth('ko');
  }

  private onUrgency(id: SoundId, reason: string): void {
    if (!this.live() || !BATTLE.has(this.st)) return;
    this.sting(id);
    if (this.mods.has('urgency')) return;
    this.mods.add('urgency');
    this.pushLog(this.st, reason);
    // From the next bar; during a cinematic the resume applies it.
    if (this.st !== 'transform') this.applyProcessing(this.desiredProcessing(), this.nextBar());
  }

  private onCheckpoint(e: GameEvents['checkpoint']): void {
    if (!this.live() || !this.bm) return;
    this.sting(STING.checkpoint);
    this.clearLowHealth('checkpoint');
    this.clearUrgency('checkpoint');
    this.stopIntensity();
    this.stopTrack(DIRECTOR.checkpointFadeMs);
    if (e.stage >= 0 && e.stage <= 2) this.stage = Math.max(this.stage, e.stage);
    this.restartOnRoundStart = true;
    this.pushLog(this.st, 'checkpoint');
  }

  // ---------------------------------------------------------------- boss stages

  /**
   * Headless (no cinematic): the hit now, the next phase on the current track's next bar (§7.3,
   * AUDIO_SPEC §9). The intense theme joins at the base theme's play offset with a 0.4 s crossfade;
   * without it the runtime intensity starts on that bar, with a riser ending exactly on it.
   */
  private onBossEvolve(e: GameEvents['bossEvolve']): void {
    if (!this.live() || !this.bm || this.host.cinematicsLive()) return;
    const fighter = fighterMusicId(e.boss.id);
    const hit = this.engine.firstOf(BOSS_IDS.burst(fighter), GENERIC.burst);
    const next = Math.max(this.host.furthestStage(), e.stage);
    if (next <= this.stage) {
      this.tailRiser(fighter);
      if (hit) this.out.play(hit, { exactPitch: true, duck: 'impact' });
      return;
    }
    this.stage = next;
    const intense = this.intenseId!;
    const now = this.engine.now();
    let at: number | undefined;
    if (this.usable(intense) && this.cur?.id !== intense) {
      at = this.nextBar() ?? now;
      this.fallback = false;
      this.setState(BOSS_STATE[next], 'bossEvolve (headless)');
      this.switchTrack(intense, at, PROCESSING[this.desiredProcessing()].gainDb);
      this.tailRiser(fighter);
    } else {
      this.fallback = this.cur?.id !== intense;
      at = this.nextBar();
      this.setState(BOSS_STATE[next], 'bossEvolve (headless)');
      const r = PROCESSING[this.desiredProcessing()].riser;
      const bar = this.cur?.g?.bar ?? 0;
      if (!(r && at !== undefined && this.riserInto(at, fighter, r.gainDb, r.maxBars * bar))) this.tailRiser(fighter);
    }
    if (hit) this.out.play(hit, { exactPitch: true, duck: 'impact' });
    this.applyProcessing(this.desiredProcessing(), at);
  }

  private onCinematic(e: GameEvents['bossCinematic']): void {
    if (!this.live() || !this.bm) return;
    switch (e.beat) {
      case 'start': return this.transformStart(e);
      case 'preburst': {
        const T = DIRECTOR.transform;
        const r = this.riser;
        if (r?.alive) {
          r.setGainDb(T.riserPreburstDipDb, 20);
          r.setGainDb(0, 20, this.engine.now() + T.riserPreburstDipMs / 1000);
        }
        return;
      }
      case 'burst': return this.transformBurst();
      case 'count': return this.transformCount();
      case 'resume': return this.transformResume('bossCinematic:resume');
      case 'end': if (this.transform) this.transformResume('bossCinematic:end');
    }
  }

  private transformStart(e: GameEvents['bossCinematic']): void {
    const bm = this.bm!;
    const T = DIRECTOR.transform;
    const now = this.engine.now();
    const newStage = Math.max(this.host.furthestStage(), e.stage);
    const fighter = fighterMusicId(e.boss.id);
    this.transform = { rises: newStage > this.stage, newStage, fighter, startedAt: now, countRiser: false };
    this.stopIntensity();
    this.setState('transform', 'bossCinematic:start');
    const tension = BOSS_TENSION[bm];
    this.engine.duck('transform', {
      bus: 'musicTrack', db: T.db, attackMs: T.attackMs, holdMs: HOLD_WHILE_MS, releaseMs: T.restoreMs,
      lowpassHz: tension.transformLowpassHz ?? T.lowpassHz,
    });
    this.engine.duck('transformAmb', { bus: 'ambience', db: T.ambDb, attackMs: T.attackMs, holdMs: HOLD_WHILE_MS, releaseMs: T.restoreMs });
    // The riser's peak (its end) lands on the predicted burst: start(now, max(0, len − burstAt)).
    const burstAt = T.burstAt * T.duration[Math.min(2, Math.max(1, e.stage))];
    const riser = this.engine.firstOf(BOSS_IDS.riser(fighter), GENERIC.riser);
    this.stopRiser(40);
    if (riser) {
      const len = this.engine.duration(riser);
      const opts = len == null ? {} : len >= burstAt ? { offset: len - burstAt } : { when: now + burstAt - len };
      this.riser = this.out.play(riser, { exactPitch: true, noGainJitter: true, ...opts });
    }
    // Glowie's "[REDACTED]" stutter into the final form: 1/16-note gain gates before the burst.
    if (this.transform.rises && newStage === 2 && tension.exitEffect === 'stutter' && this.cur) {
      const sixteenth = this.cur.g ? this.cur.g.beat / 4 : 0.125;
      const t0 = now + burstAt - T.stutterWindow;
      const step = T.stutterWindow / T.stutterGates;
      for (let i = 0; i < T.stutterGates; i++) {
        const at = t0 + i * step;
        if (at < now) continue;
        this.cur.h.setGainDb(-60, 5, at);
        this.cur.h.setGainDb(this.cur.baseDb + PROCESSING[this.proc].gainDb, 5, at + sixteenth);
      }
    }
  }

  private transformBurst(): void {
    const t = this.transform;
    if (!t) return;
    const T = DIRECTOR.transform;
    this.stopRiser(T.riserStopMs);
    const hit = this.engine.firstOf(BOSS_IDS.burst(t.fighter), GENERIC.burst);
    if (hit) this.out.play(hit, { exactPitch: true, duck: 'impact' });
    if (!t.rises || !this.cur) return;
    // The old phase ends on the hit: the per-boss exit effect into the final form, else a quick stop.
    const tension = BOSS_TENSION[this.bm!];
    const old = this.cur;
    this.cur = null;
    if (t.newStage === 2 && (tension.exitEffect === 'tapeStop' || tension.exitEffect === 'pitchDive')) {
      this.engine.unduck('transform', 60);
      old.h.setRate(0.3, tension.exitMs);
      old.h.stop(60, this.engine.now() + tension.exitMs / 1000);
    } else old.h.stop(T.oldTrackStopMs);
    this.pushLog(this.st, 'bossCinematic:burst');
  }

  /**
   * The first "3" of the count: when the next phase runs on the base theme (no intense file), a
   * riser timed to end on "Fight!" (predicted; cut on the real one if the count was skipped faster).
   */
  private transformCount(): void {
    const t = this.transform;
    if (!t || !t.rises || t.countRiser) return;
    t.countRiser = true;
    if (this.intenseId && this.usable(this.intenseId)) return;
    const r = PROCESSING[FALLBACK_PROC[t.newStage] ?? 'none'].riser;
    if (!r) return;
    const T = DIRECTOR.transform;
    this.riserInto(this.engine.now() + T.countToResume, t.fighter, r.gainDb, T.countToResume);
  }

  private transformResume(reason: string): void {
    const t = this.transform;
    if (!t) return;
    const T = DIRECTOR.transform;
    this.transform = null;
    // A count riser ends here, on "Fight!" (the downbeat), whether or not it ran to its end.
    this.stopRiser(T.riserStopMs);
    this.engine.unduck('transformAmb', T.restoreMs);
    if (t.rises) {
      // The next phase starts at bar 0 on "Fight!".
      this.engine.unduck('transform', T.enterMs);
      this.startStageTrack(t.newStage, reason);
      return;
    }
    // Double fight, the other boss catching up: the same music comes back.
    this.engine.unduck('transform', T.restoreMs);
    if (!this.cur) this.startStageTrack(this.stage, `${reason} (catch-up)`);
    else {
      this.setState(BOSS_STATE[this.stage], `${reason} (catch-up)`);
      this.applyProcessing(this.desiredProcessing());
    }
  }

  /** The phase track for boss stage `stage` at bar 0 now (or `p3StartBar`): intense when usable, else base + intensity. */
  private startStageTrack(stage: number, reason: string): void {
    const bm = this.bm!;
    const intense = this.intenseId!;
    const id = stage > 0 && this.usable(intense) ? intense : MUSIC.base(bm);
    this.stage = stage;
    this.fallback = stage > 0 && id !== intense;
    const bars = stage === 2 && id === intense ? BOSS_TENSION[bm].p3StartBar : 0;
    this.engine.bus('musicTrack').setLowpass(null, DIRECTOR.downbeatFadeMs);
    this.setState(BOSS_STATE[stage], reason);
    const proc = this.desiredProcessing();
    this.startDownbeat(id, PROCESSING[proc].gainDb, reason, bars);
    this.applyProcessing(proc);
  }

  /**
   * Stages 2–3 on the base theme: once the intense file is usable it replaces the runtime intensity
   * on the next bar line (throttled check; nothing during a cinematic or a pause).
   */
  private checkIntense(now: number): void {
    if (!this.fallback || now < this.nextIntenseCheck) return;
    this.nextIntenseCheck = now + DIRECTOR.intenseCheckEvery;
    const intense = this.intenseId;
    if (!intense || !this.inMatch || this.transform || this.mods.has('paused') || !this.cur) return;
    if (this.st !== 'boss_p2' && this.st !== 'boss_p3') return;
    if (!this.usable(intense)) return;
    const at = this.nextBar() ?? now;
    this.fallback = false;
    const proc = this.desiredProcessing();
    this.pushLog(this.st, 'intense loaded: replaces the runtime intensity');
    this.switchTrack(intense, at, PROCESSING[proc].gainDb);
    this.applyProcessing(proc, at);
  }

  // ---------------------------------------------------------------- modifiers

  private pollHealth(): void {
    const has = this.mods.has('low_health');
    if (!this.inMatch || !BATTLE.has(this.st)) {
      if (has) this.clearLowHealth('state');
      return;
    }
    if (this.mods.has('paused')) return;
    const hp = this.host.playerHealth();
    const L = DIRECTOR.lowHealth;
    if (has) {
      if (hp == null || hp <= 0 || hp > L.exit) this.clearLowHealth('health');
      else this.tuneHeartbeat(hp);
    } else if (hp != null && hp > 0 && hp < L.enter && this.st !== 'transform') {
      this.mods.add('low_health');
      this.duckLowHealth();
      this.heartRate = 1;
      this.lowLoop = this.out.play(GENERIC.lowHealthLoop, { loop: true, fadeInMs: L.loopFadeInMs, noGainJitter: true });
      this.tuneHeartbeat(hp);
      this.pushLog(this.st, 'low_health enter');
    }
  }

  /** The heartbeat speeds up as health drops: 1× at `enter`, `rateMax` at 0, in `rateStep` steps. */
  private tuneHeartbeat(hp: number): void {
    const L = DIRECTOR.lowHealth;
    const x = Math.min(1, Math.max(0, (L.enter - hp) / L.enter));
    const rate = 1 + Math.round((x * (L.rateMax - 1)) / L.rateStep) * L.rateStep;
    if (Math.abs(rate - this.heartRate) < 1e-6) return;
    this.heartRate = rate;
    this.lowLoop?.setRate(rate, L.rateRampMs);
  }

  private duckLowHealth(): void {
    const L = DIRECTOR.lowHealth;
    this.engine.duck('lowHealth', {
      bus: 'musicTrack', db: L.db, attackMs: L.attackMs, holdMs: HOLD_WHILE_MS, releaseMs: L.releaseMs, lowpassHz: L.lowpassHz,
    });
  }

  private clearLowHealth(reason: string): void {
    if (!this.mods.has('low_health')) return;
    const L = DIRECTOR.lowHealth;
    this.mods.delete('low_health');
    this.engine.unduck('lowHealth', L.releaseMs);
    this.lowLoop?.stop(L.loopFadeOutMs);
    this.lowLoop = null;
    this.heartRate = 1;
    this.pushLog(this.st, `low_health exit (${reason})`);
  }

  private clearUrgency(reason: string): void {
    if (!this.mods.delete('urgency')) return;
    this.pushLog(this.st, `urgency exit (${reason})`);
  }

  // ---------------------------------------------------------------- processing and pulses

  private desiredProcessing(): ProcessingId {
    let p: ProcessingId = 'none';
    if (this.st === 'boss_p2') p = this.fallback ? 'p2fallback' : 'none';
    else if (this.st === 'boss_p3') p = this.fallback ? 'p3fallback' : 'p3';
    else if (this.st === 'duel_final_round') p = 'p3';
    if (this.mods.has('urgency') && BATTLE.has(this.st) && this.st !== 'transform' && PROC_RANK[p] < PROC_RANK.p3) p = 'p3';
    return p;
  }

  /**
   * Gain, high shelf, low-pass sweep and pulse layers for `id`, now or on `at` (a bar line). A
   * future change is queued to run one lookahead early, so the automation and the first pulse
   * land exactly on `at`.
   */
  private applyProcessing(id: ProcessingId, at?: number): void {
    const later = at !== undefined && at > this.engine.now() + 0.02 ? at : undefined;
    const run = (): void => {
      const p = PROCESSING[id];
      const changed = this.proc !== id;
      this.proc = id;
      const ramp = DIRECTOR.processRampMs;
      this.cur?.h.setGainDb(this.cur.baseDb + p.gainDb, ramp, later);
      const bus = this.engine.bus('musicTrack');
      bus.setHighShelf(p.shelfDb, ramp, later);
      if (changed && p.openFromHz) {
        // The low-pass jumps to openFromHz on the line and opens fully over openBars bars.
        const t = later ?? this.engine.now();
        const bar = this.cur?.g?.bar ?? 2;
        bus.setLowpass(p.openFromHz, 0, t);
        bus.setLowpass(null, Math.round(p.openBars * bar * 1000), t + 0.005);
      }
      this.setLayers(p, later);
      if (this.mods.has('low_health')) this.duckLowHealth();
      if (changed) this.pushLog(this.st, `processing ${id}`);
    };
    this.removePending('proc');
    if (later !== undefined) this.schedule(later - DIRECTOR.lookahead, 'proc', run);
    else run();
  }

  /**
   * Replaces the pulse layers with `p`'s on the playing track's grid, from `from` (a future bar
   * line: the old layers play up to it) or now (lines already scheduled are not scheduled twice).
   */
  private setLayers(p: Processing | null, from?: number): void {
    const now = this.engine.now();
    const future = from !== undefined && from > now;
    this.endLayers(future ? from : now);
    const cur = this.cur;
    if (!p || !p.layers.length || !cur || !cur.g) return;
    const g = cur.g;
    const boss = this.bm ? this.engine.firstOf(BOSS_TENSION[this.bm].pulseId) : null;
    const generic = this.engine.firstOf(GENERIC.pulse);
    const primary = boss ?? generic;
    const secondary = boss && generic ? generic : primary;
    for (const L of p.layers) {
      const id = L.src === 'primary' ? primary : secondary;
      if (!id) continue;
      const unit = L.every === 'beat' ? g.beat : g.bar;
      const phase = L.offbeat ? unit / 2 : 0;
      let start = Math.max(future ? from : now, cur.h.t0);
      if (this.horizonTrack === cur.h) start = Math.max(start, this.horizon + 1e-4);
      const idx = Math.max(0, Math.ceil((start - cur.h.t0 - phase) / unit - 1e-6));
      const perBar = L.offbeat ? 0 : Math.round(g.bar / unit);
      this.layers.push({
        id, h: cur.h, t0: cur.h.t0, unit, phase, perBar, gainDb: L.gainDb, accentDb: L.accentDb ?? L.gainDb, idx, end: Infinity,
      });
    }
    this.pump(now);
  }

  /** Layers stop scheduling at `end` (lines before it still play). */
  private endLayers(end: number): void {
    const ls = this.layers;
    let w = 0;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      if (end < l.end) l.end = end;
      if (l.t0 + l.phase + l.idx * l.unit < l.end) ls[w++] = l;
    }
    ls.length = w;
  }

  /** The runtime intensity stops now: no more lines, and the scheduled ones that have not sounded are cancelled. */
  private stopIntensity(): void {
    this.layers.length = 0;
    this.cancelScheduledPulses();
  }

  private cancelScheduledPulses(): void {
    const vs = this.pulseVoices;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (v && v.alive) v.stop(20);
      vs[i] = null;
    }
  }

  /**
   * Lookahead scheduler: every line in [now, now + lookahead] not yet scheduled is played with
   * `when` on the track's grid. Lines already behind `now` (a long frame, a hidden tab) are skipped,
   * never played late or in a burst. Nothing while paused. No allocation besides the play itself.
   */
  private pump(now: number): void {
    const ls = this.layers;
    if (!ls.length || this.mods.has('paused')) return;
    const until = now + DIRECTOR.lookahead;
    const max = DIRECTOR.maxLinesPerUpdate;
    let w = 0;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      let t = l.t0 + l.phase + l.idx * l.unit;
      if (t < now - LATE) {
        l.idx = Math.max(l.idx, Math.ceil((now - LATE - l.t0 - l.phase) / l.unit));
        t = l.t0 + l.phase + l.idx * l.unit;
      }
      let n = 0;
      while (t <= until && t < l.end - 1e-6 && n < max) {
        const accent = l.perBar > 0 && l.idx % l.perBar === 0;
        this.firePulse(l.id, t, accent ? l.accentDb : l.gainDb);
        l.idx++;
        n++;
        t = l.t0 + l.phase + l.idx * l.unit;
      }
      this.horizon = until;
      this.horizonTrack = l.h;
      if (t < l.end) ls[w++] = l;
    }
    ls.length = w;
  }

  private firePulse(id: SoundId, when: number, gainDb: number): void {
    const v = this.out.play(id, { when, bus: 'musicTrack', exactPitch: true, noGainJitter: true, gainDb });
    this.pulseVoices[this.pulsePos] = v;
    this.pulsePos = (this.pulsePos + 1) % PULSE_RING;
  }

  // ---------------------------------------------------------------- risers

  /**
   * A riser whose end lands exactly on `at` (a phase's first downbeat): at most `maxLead` s of its
   * tail, starting on a beat of the playing track when it has a grid. False when there is too
   * little time for one (or no riser).
   */
  private riserInto(at: number, fighter: BossMusicId, gainDb: number, maxLead: number): boolean {
    const now = this.engine.now();
    const id = this.engine.firstOf(BOSS_IDS.riser(fighter), GENERIC.riser);
    if (!id) return false;
    let lead = Math.min(at - now, maxLead > 0 ? maxLead : at - now);
    const cur = this.cur;
    if (cur?.g) {
      const beat = cur.g.beat;
      const first = cur.h.t0 + Math.ceil((at - lead - cur.h.t0) / beat - 1e-6) * beat;
      lead = at - first;
    }
    if (lead < DIRECTOR.riserMinLead) return false;
    const len = this.engine.duration(id);
    this.stopRiser(40);
    const base = { exactPitch: true, noGainJitter: true, gainDb };
    if (len == null) {
      this.riser = this.out.play(id, { ...base, when: at - lead });
      this.riser?.stop(DIRECTOR.transform.riserStopMs, at);
    } else if (len >= lead) {
      this.riser = this.out.play(id, { ...base, when: at - lead, offset: len - lead });
    } else {
      this.riser = this.out.play(id, { ...base, when: at - len });
    }
    return true;
  }

  /** The riser's last 0.4 s now (a hit with no downbeat to aim at). */
  private tailRiser(fighter: BossMusicId): void {
    const riser = this.engine.firstOf(BOSS_IDS.riser(fighter), GENERIC.riser);
    if (!riser) return;
    const len = this.engine.duration(riser);
    this.out.play(riser, { exactPitch: true, gainDb: -6, offset: len != null ? Math.max(0, len - 0.4) : undefined });
  }

  private stopRiser(fadeMs: number): void {
    this.riser?.stop(fadeMs);
    this.riser = null;
  }

  // ---------------------------------------------------------------- grid

  private gridFor(id: SoundId): LoopGrid | null {
    return loopGrid(this.engine.meta(id) ?? MUSIC_META[id] ?? null, this.engine.duration(id));
  }

  private track(id: SoundId, h: TrackHandle, baseDb: number): Playing {
    return { id, h, baseDb, g: loopGrid(h.meta, this.engine.duration(id)) };
  }

  /**
   * The playing track's next bar line at least `quantiseLead` s ahead (the next beat when a bar is
   * over `barWaitMax` s), on its decoded-loop grid; undefined with no grid.
   */
  private nextBar(): number | undefined {
    const c = this.cur;
    if (!c || !c.h.alive || !c.g) return undefined;
    const unit = c.g.bar <= DIRECTOR.barWaitMax ? c.g.bar : c.g.beat;
    return c.h.t0 + Math.ceil((this.engine.now() + DIRECTOR.quantiseLead - c.h.t0) / unit - 1e-9) * unit;
  }

  // ---------------------------------------------------------------- tracks

  private setBoss(bm: BossMusicId | null): void {
    this.bm = bm;
    this.intenseId = bm ? MUSIC.intense(bm) : null;
  }

  private playing(id: SoundId): boolean {
    return !!this.cur && this.cur.id === id && this.cur.h.alive;
  }

  /**
   * The intense file is usable: known, decoded, and not a short placeholder standing in for it
   * (a buffer much shorter than its declared loop cannot be the real theme).
   */
  private usable(id: SoundId): boolean {
    if (!this.engine.has(id) || !this.engine.isLoaded(id)) return false;
    const d = this.engine.duration(id);
    const m = this.engine.meta(id) ?? MUSIC_META[id];
    return d == null || !m || d >= m.loopSeconds * 0.9;
  }

  private setTrackGain(db: number, rampMs: number): void {
    if (this.wanted && !this.cur) this.wanted.baseDb = db;
    if (!this.cur) return;
    this.cur.baseDb = db;
    this.cur.h.setGainDb(db + PROCESSING[this.proc].gainDb, rampMs);
  }

  /** A new track now with a fade (or at `when`), the old one fading over the same time. */
  private replaceTrack(id: SoundId, baseDb: number, fadeMs: number, o: { when?: number; stopOldMs?: number; gainDb?: number; offset?: number } = {}): void {
    const old = this.cur;
    old?.h.stop(o.stopOldMs ?? fadeMs, o.when);
    if (o.when !== undefined && o.when > this.engine.now()) this.endLayers(o.when);
    else this.stopIntensity();
    const h = this.engine.playTrack(id, { when: o.when, offset: o.offset, gainDb: baseDb + (o.gainDb ?? 0), fadeInMs: fadeMs });
    this.cur = h ? this.track(id, h, baseDb) : null;
    this.want(h ? null : { id, baseDb, fadeMs, when: o.when, t0: (o.when ?? this.engine.now()) - (o.offset ?? 0), reason: `track ${id}` });
    this.pushLog(this.st, h ? `track ${id}` : `track ${id} (waiting to load)`);
  }

  /**
   * Base → intense on a bar line `at` (AUDIO_SPEC §9): the new track joins at the old one's play
   * offset there, modulo its own loop, with a 0.4 s crossfade (1.5 s when there is no grid).
   */
  private switchTrack(id: SoundId, at: number, gainDb: number): void {
    const old = this.cur;
    const quantised = at > this.engine.now() && !!old?.g;
    let offset = 0;
    const g = this.gridFor(id);
    if (old && quantised && g && g.loop > 0) {
      const played = at - old.h.t0;
      offset = ((played % g.loop) + g.loop) % g.loop;
    }
    const fade = quantised ? DIRECTOR.switchFadeMs : DIRECTOR.crossfadeMs;
    this.replaceTrack(id, old?.baseDb ?? 0, fade, { when: at, stopOldMs: fade, gainDb, offset });
  }

  /** A new start that follows a game beat defines the downbeat: bar 0 (or `bars` in) now (§7.1). */
  private startDownbeat(id: SoundId, gainDb: number, reason: string, bars = 0): void {
    const old = this.cur;
    old?.h.stop(DIRECTOR.handoffStopMs);
    this.stopIntensity();
    const g = this.gridFor(id);
    const offset = bars > 0 && g ? bars * g.bar : 0;
    const h = this.engine.playTrack(id, { offset, gainDb, fadeInMs: DIRECTOR.downbeatFadeMs });
    this.cur = h ? this.track(id, h, 0) : null;
    this.want(h ? null : { id, baseDb: 0, fadeMs: DIRECTOR.downbeatFadeMs, t0: this.engine.now() - offset, reason });
    this.pushLog(this.st, h ? `${reason}: track ${id}` : `${reason}: track ${id} (waiting to load)`);
  }

  private want(w: Omit<Wanted, 'nextTry'> | null): void {
    this.wanted = w ? { ...w, nextTry: this.engine.now() + RETRY.trackEvery } : null;
  }

  /**
   * Starts the wanted track once the engine can play it. Late: on the next bar of the grid it
   * should have had (offset to match), with a short fade; no grid: now, with its own fade.
   */
  private retryTrack(now: number): void {
    const w = this.wanted;
    if (!w || this.cur || now < w.nextTry) return;
    w.nextTry = now + RETRY.trackEvery;
    const g = this.gridFor(w.id);
    let when: number | undefined;
    let offset = 0;
    let fadeInMs = w.fadeMs;
    if (w.when !== undefined && w.when > now + 0.02) {
      when = w.when;
      offset = Math.max(0, w.when - w.t0);
    } else if (g) {
      when = w.t0 + Math.ceil((now + DIRECTOR.quantiseLead - w.t0) / g.bar - 1e-9) * g.bar;
      offset = g.loop > 0 ? (when - w.t0) % g.loop : 0;
      fadeInMs = RETRY.lateFadeMs;
    }
    const h = this.engine.playTrack(w.id, { when, offset, gainDb: w.baseDb + PROCESSING[this.proc].gainDb, fadeInMs });
    if (!h) return;
    this.wanted = null;
    this.cur = this.track(w.id, h, w.baseDb);
    this.pushLog(this.st, `${w.reason} (late start)`);
    this.setLayers(PROCESSING[this.proc], when);
  }

  /** Stingers still decoding, retried in place (no per-frame allocation). */
  private retryStings(now: number): void {
    const rs = this.stingRetries;
    if (!rs.length) return;
    let w = 0;
    for (let i = 0; i < rs.length; i++) {
      const r = rs[i];
      if (now > r.deadline) continue; // no longer relevant: dropped
      if (now >= r.nextTry) {
        r.nextTry = now + RETRY.stingEvery;
        const when = r.o.when !== undefined && r.o.when > now ? r.o.when : undefined;
        if (this.playSting(r.id, r.o, when)) continue;
      }
      rs[w++] = r;
    }
    rs.length = w;
  }

  private stopTrack(fadeMs: number, at?: number): void {
    this.wanted = null;
    if (!this.cur) return;
    this.cur.h.stop(fadeMs, at);
    this.cur = null;
    this.stopIntensity();
    this.pushLog(this.st, 'track stop');
  }

  /**
   * A stinger on the music bus. The engine ducks the track under every musicSting play
   * (`AUDIO_CONFIG.ducks.sting`, AUDIO_SPEC §9), so the director adds no duck of its own.
   */
  private sting(id: SoundId, o: StingOpts = {}): VoiceHandle | null {
    const h = this.playSting(id, o, o.when);
    if (!h) {
      // Not decoded yet: worth a retry only while it still lines up with its moment.
      const now = this.engine.now();
      this.stingRetries.push({ id, o, deadline: (o.when ?? now) + RETRY.stingWindow, nextTry: now + RETRY.stingEvery });
    }
    return h;
  }

  private playSting(id: SoundId, o: StingOpts, when: number | undefined): VoiceHandle | null {
    const h = this.out.play(id, { bus: 'musicSting', exactPitch: true, noGainJitter: true, when, gainDb: o.gainDb });
    if (h) this.lastSting = h;
    return h;
  }

  // ---------------------------------------------------------------- bookkeeping

  private resultOf(winner: GameEvents['matchEnd']['winner']): 'victory' | 'defeat' | 'draw' {
    if (!winner) return 'draw';
    return this.host.isLocal(winner) ? 'victory' : 'defeat';
  }

  private resultSting(r: 'victory' | 'defeat' | 'draw' | 'win' | 'loss'): SoundId {
    return r === 'victory' || r === 'win' ? STING.victory : r === 'draw' ? STING.draw : STING.defeat;
  }

  /** Screen calls the director is already in (a transition to the current state is a no-op). */
  private sameScreen(s: Screen): boolean {
    if (s === 'menu') return this.st === 'menu' && this.playing(MUSIC.menu);
    if (s === 'story') return this.st === 'story' && !!this.cur?.h.alive;
    return false;
  }

  /** Leaving the match (a screen change or stop): modifiers, transient ducks and match flags go. */
  private leaveMatch(reason: string): void {
    this.cancelPending();
    this.stingRetries.length = 0;
    this.inMatch = false;
    this.clearLowHealth(reason);
    this.clearUrgency(reason);
    this.transform = null;
    this.stopRiser(40);
    for (const k of ['roundEnd', 'transform', 'transformAmb']) this.engine.unduck(k, 300);
    this.stopIntensity();
    if (this.proc !== 'none') {
      this.proc = 'none';
      this.engine.bus('musicTrack').setHighShelf(0, 300);
    }
    this.fallback = false;
    this.finalRound = false;
    this.restartOnRoundStart = false;
  }

  private resetMatchFlags(reason: string): void {
    this.clearLowHealth(reason);
    this.clearUrgency(reason);
    for (const k of ['roundEnd', 'transform', 'transformAmb', 'finalBlow', 'finalBlowSfx']) this.engine.unduck(k, 100);
    this.stopRiser(40);
    this.transform = null;
    this.stingPlayed = false;
    this.finalRound = false;
    this.restartOnRoundStart = false;
    this.stage = 0;
    this.fallback = false;
    this.proc = 'none';
    this.stopIntensity();
  }

  private schedule(at: number, tag: string, fn: () => void): void {
    this.pending.push({ at, tag, fn });
  }

  private removePending(tag: string): void {
    const ps = this.pending;
    let w = 0;
    for (let i = 0; i < ps.length; i++) if (ps[i].tag !== tag) ps[w++] = ps[i];
    ps.length = w;
  }

  private cancelPending(): void {
    this.pending.length = 0;
  }

  /** Runs due entries in time order, in place; one failing entry does not stop the rest. */
  private runPending(now: number): void {
    const ps = this.pending;
    while (ps.length) {
      let k = -1;
      for (let i = 0; i < ps.length; i++) if (ps[i].at <= now && (k < 0 || ps[i].at < ps[k].at)) k = i;
      if (k < 0) return;
      const p = ps[k];
      for (let i = k + 1; i < ps.length; i++) ps[i - 1] = ps[i];
      ps.length--;
      try {
        p.fn();
      } catch (err) {
        this.fail(`pending ${p.tag}`, err);
      }
    }
  }

  private setState(to: DirectorState, reason: string): void {
    // A new state cancels a track still waiting to load (the transition asks for its own).
    if (to !== this.st) this.wanted = null;
    this.pushLog(to, reason);
  }

  private pushLog(to: DirectorState, reason: string): void {
    const entry: DirectorLogEntry = { t: this.engine.now(), from: this.st, to, reason };
    this.st = to;
    this.log.push(entry);
    if (this.log.length > DIRECTOR.logSize) this.log.splice(0, this.log.length - DIRECTOR.logSize);
    if (this.debug) console.debug('[music]', `${entry.from} → ${entry.to}`, reason, this.cur?.id ?? '', [...this.mods].join(','));
  }

  /** The first failure of each entry point is logged; the director (and the game) carry on. */
  private fail(what: string, err: unknown): void {
    if (this.failed.has(what)) return;
    this.failed.add(what);
    try {
      console.warn(`[music] ${what} failed; the director carries on:`, err);
    } catch {
      // nothing more to do
    }
  }
}
