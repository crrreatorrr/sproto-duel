/**
 * Music director (SOUND_ARCHITECTURE.md §7). Owned by WP2.
 *
 * One base state (menu, story, prefight, duel, duel_final_round, boss_intro, boss_p1..3, transform,
 * victory, defeat, draw, reward, complete) plus modifiers (low_health, urgency, paused). Track changes
 * land on the playing track's next bar (or beat) when it has tempo metadata, else crossfade 1.5 s;
 * a new start that follows a game beat ("Duel!", "Fight!") defines the downbeat (§7.1).
 *
 * Boss stages 2 and 3 use `mus_boss_<id>_intense` when it is present and loaded. Until then (the
 * files may never come) the base theme stands in, with runtime intensity: gain, a brighter high
 * shelf and a pulse sample on the track's grid (every bar at stage 2, every beat at stage 3).
 *
 * The clock is `engine.now()` (the AudioContext). Starts are scheduled sample-accurately with
 * `when`; anything that may be cancelled (a newer screen wins) waits in `pending` and runs from
 * `update()`.
 */
import type { GameEvents } from '../core/events';
import type { BossDef } from '../campaign/levels';
import type { RewardSpellId } from '../spells/rewardCatalog';
import type {
  AudioEngine, BossMusicId, BusOn, DirectorHost, DirectorState, MatchInfo, MatchView, MusicDirector, Screen,
  SoundId, TrackHandle, VoiceHandle,
} from './types';
import {
  BOSS_IDS, BOSS_MUSIC_IDS, BOSS_TENSION, DIRECTOR, GENERIC, HOLD_WHILE_MS, MUSIC, MUSIC_META, PROCESSING, REWARD_TAG,
  POWER_KINDS, STING, cueId, fighterMusicId, genericPowerIds, type Processing, type ProcessingId,
} from './musicConfig';

export { MUSIC_META } from './musicConfig';

export type DirectorModifier = 'low_health' | 'urgency' | 'paused';

/** One dev-log record (§7.7): every state, modifier and track change. */
export interface DirectorLogEntry {
  t: number;
  wall: number;
  from: DirectorState;
  to: DirectorState;
  reason: string;
  track: SoundId | null;
  modifiers: string[];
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

const BOSS_STATE: readonly DirectorState[] = ['boss_p1', 'boss_p2', 'boss_p3'];
const BATTLE: ReadonlySet<DirectorState> = new Set(['duel', 'duel_final_round', 'boss_p1', 'boss_p2', 'boss_p3', 'transform']);
const PROC_RANK: Record<ProcessingId, number> = { none: 0, p2fallback: 1, p3: 2, p3fallback: 3 };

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
/** The newest director's dev log (WP1 exposes it on `window.__audio`). */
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

function devFlag(): boolean {
  try {
    return !!import.meta.env?.DEV || consoleFlag();
  } catch {
    return false;
  }
}

interface Playing { id: SoundId; h: TrackHandle; baseDb: number }
/**
 * A track the director asked for that the engine could not start yet (not decoded: the call kicks
 * off a lazy load). Retried from `update()` until it plays or the state moves on. `t0` is where its
 * bar 0 should have been, so a late start joins that grid on the next bar instead of restarting.
 */
interface Wanted { id: SoundId; baseDb: number; fadeMs: number; when?: number; t0: number; reason: string; nextTry: number }
interface StingRetry { id: SoundId; o: StingOpts; deadline: number; nextTry: number }
interface StingOpts { when?: number; duck?: boolean; gainDb?: number }

/** Retry cadence for a wanted track, its fade when it joins late, and how long a stinger stays relevant. */
const RETRY = { trackEvery: 0.15, lateFadeMs: 150, stingEvery: 0.05, stingWindow: 0.3 } as const;
interface Pending { at: number; tag: string; fn: () => void }
interface PulseState { id: SoundId; unit: 'bar' | 'beat'; next: number; p: Processing }
interface TransformState { rises: boolean; newStage: number; fighter: BossMusicId; startedAt: number }

export function createMusicDirector(engine: AudioEngine, host: DirectorHost, on: BusOn): MusicDirectorDev {
  return new Director(engine, host, on);
}

class Director implements MusicDirectorDev {
  readonly log: DirectorLogEntry[] = [];
  private st: DirectorState = 'silent';
  private readonly mods = new Set<DirectorModifier>();
  private readonly unsubs: (() => void)[] = [];
  private cur: Playing | null = null;
  private pending: Pending[] = [];
  private pulse: PulseState | null = null;
  private proc: ProcessingId = 'none';

  /** A real match is running (matchBegin until a screen change or stop): match events count. */
  private inMatch = false;
  private bm: BossMusicId | null = null;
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
  private wanted: Wanted | null = null;
  private stingRetries: StingRetry[] = [];
  private readonly debug = consoleFlag();

  constructor(private readonly engine: AudioEngine, private readonly host: DirectorHost, on: BusOn) {
    latestLog = this.log;
    if (typeof window !== 'undefined' && devFlag()) (window as unknown as { __audioDirectorLog?: unknown }).__audioDirectorLog = this.log;
    this.unsubs.push(
      on('roundIntro', (e) => this.onRoundIntro(e)),
      on('roundStart', () => this.onRoundStart()),
      on('roundEnd', (e) => this.onRoundEnd(e)),
      on('matchEnd', (e) => this.onMatchEnd(e)),
      on('ko', (e) => this.onKo(e)),
      on('suddenDeath', () => this.onUrgency(STING.suddenDeath, 'suddenDeath')),
      on('fightCap', () => this.onUrgency(STING.fightCap, 'fightCap')),
      on('checkpoint', (e) => this.onCheckpoint(e)),
      on('bossEvolve', (e) => this.onBossEvolve(e)),
      on('bossCinematic', (e) => this.onCinematic(e)),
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
    const reason = `screen:${s}`;
    const same = this.sameScreen(s);
    if (same) return;
    this.leaveMatch(reason);
    // Screens are never paused (quitting from the pause sheet lands here).
    if (this.mods.delete('paused')) this.engine.unduck('pause', DIRECTOR.pause.releaseMs);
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
        this.bm = bossMusicId(ctx.boss);
        const base = MUSIC.base(this.bm);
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
        this.sting(STING.spellLearned, { duck: false });
        const spell = ctx?.spell;
        if (spell) this.schedule(now + W.tagDelay, 'reward', () => this.engine.play(REWARD_TAG[spell], { bus: 'ui', spatial: 'none' }));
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

  matchBegin(info: MatchInfo): void {
    const now = this.engine.now();
    this.cancelPending();
    this.resetMatchFlags('matchBegin');
    this.inMatch = true;
    const bus = this.engine.bus('musicTrack');
    bus.setHighShelf(0, 100);
    if (info.boss) {
      this.bm = bossMusicId(info.boss);
      const base = MUSIC.base(this.bm);
      const I = DIRECTOR.intro;
      this.setState('boss_intro', 'matchBegin');
      // Dip the stripped theme (the boss card's), or bring it in low; the theme proper waits for "Duel!".
      if (this.playing(base)) this.setTrackGain(I.dipDb, I.dipMs);
      else this.replaceTrack(base, I.dipDb, I.dipMs);
      bus.setLowpass(DIRECTOR.prefight.lowpassHz, I.dipMs);
      const tag = this.engine.firstOf(BOSS_TENSION[this.bm].introTag);
      if (tag) this.sting(tag, { when: now + I.stingDelay });
      this.engine.play(GENERIC.slam, { when: now + I.stingDelay, gainDb: I.hitDb, exactPitch: true });
    } else {
      this.bm = null;
      this.setState('duel', 'matchBegin');
      this.stopTrack(DIRECTOR.menuOutMs);
      bus.setLowpass(null, 300);
    }
    // App starts the match (which announces round 1) just before it calls matchBegin.
    const li = this.lastIntro;
    if (li && !li.handled && now - li.t <= DIRECTOR.introGrace) this.handleRoundIntro(li);
  }

  setPaused(p: boolean): void {
    if (p === this.mods.has('paused')) return;
    const P = DIRECTOR.pause;
    if (p) {
      this.mods.add('paused');
      this.engine.duck('pause', { bus: 'musicTrack', db: P.db, attackMs: P.attackMs, holdMs: HOLD_WHILE_MS, releaseMs: P.releaseMs, lowpassHz: P.lowpassHz });
    } else {
      this.mods.delete('paused');
      this.engine.unduck('pause', P.releaseMs);
    }
    this.pushLog(this.st, p ? 'setPaused(true)' : 'setPaused(false)');
  }

  stop(fadeMs = 600): void {
    this.cancelPending();
    this.leaveMatch('stop');
    this.stopTrack(fadeMs);
    this.setState('silent', 'stop');
  }

  update(_dt: number): void {
    const now = this.engine.now();
    this.runPending(now);
    this.retryTrack(now);
    this.retryStings(now);
    this.pumpPulses(now);
    this.pollHealth();
    if (this.cur && !this.cur.h.alive && this.cur.h.endTime <= now) this.cur = null;
  }

  dispose(): void {
    for (const u of this.unsubs.splice(0)) u();
    this.cancelPending();
    this.clearLowHealth('dispose');
    this.riser?.stop(40);
    this.riser = null;
    this.stopTrack(200);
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
      this.setPulse(null);
      this.stopTrack(DIRECTOR.matchEndStopMs);
      return;
    }
    const id = !e.winner ? STING.draw : this.host.isLocal(e.winner) ? STING.roundWon : STING.roundLost;
    this.sting(id, { when: now + delay });
    this.engine.duck('roundEnd', { bus: 'musicTrack', db: DIRECTOR.roundEndDuckDb, attackMs: 80, holdMs: HOLD_WHILE_MS, releaseMs: 300 });
  }

  /** §7.5: near-silence, the track stops at +0.2 s (bossSounds plays the death), the sting at +0.6 s. */
  private finalBlow(e: GameEvents['roundEnd']): void {
    const F = DIRECTOR.finalBlow;
    const now = this.engine.now();
    const result = this.resultOf(e.winner);
    const extra = this.bm ? BOSS_TENSION[this.bm].extraSilenceMs / 1000 : 0;
    this.stingPlayed = true;
    const spec = { attackMs: F.attackMs, holdMs: F.holdMs + extra * 1000, releaseMs: F.releaseMs };
    this.engine.duck('finalBlow', { bus: 'musicTrack', db: F.trackDb, ...spec });
    this.engine.duck('finalBlowSfx', { bus: 'sfx', db: F.sfxDb, ...spec });
    this.engine.duck('finalBlowAmb', { bus: 'ambience', db: F.ambDb, ...spec });
    this.setPulse(null);
    this.stopTrack(F.stopFadeMs, now + F.stopAt + extra);
    this.sting(this.resultSting(result), { when: now + F.stingAt + extra, duck: false });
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
      this.setPulse(null);
      this.stopTrack(DIRECTOR.matchEndStopMs);
      this.sting(this.resultSting(result), { duck: false });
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
    this.setPulse(null);
    this.stopTrack(DIRECTOR.checkpointFadeMs);
    if (e.stage >= 0 && e.stage <= 2) this.stage = Math.max(this.stage, e.stage);
    this.restartOnRoundStart = true;
    this.pushLog(this.st, 'checkpoint');
  }

  // ---------------------------------------------------------------- boss stages

  /** Headless (no cinematic): the hit now, the next phase on the current track's next bar (§7.3). */
  private onBossEvolve(e: GameEvents['bossEvolve']): void {
    if (!this.live() || !this.bm || this.host.cinematicsLive()) return;
    const fighter = fighterMusicId(e.boss.id);
    const riser = this.engine.firstOf(BOSS_IDS.riser(fighter), GENERIC.riser);
    const len = riser ? this.engine.duration(riser) : null;
    if (riser) this.engine.play(riser, { exactPitch: true, gainDb: -6, offset: len != null ? Math.max(0, len - 0.4) : undefined });
    const hit = this.engine.firstOf(BOSS_IDS.burst(fighter), GENERIC.burst);
    if (hit) this.engine.play(hit, { exactPitch: true, duck: 'impact' });
    const next = Math.max(this.host.furthestStage(), e.stage);
    if (next <= this.stage) return;
    this.stage = next;
    const intense = MUSIC.intense(this.bm);
    const useIntense = this.usable(intense);
    let at: number | undefined;
    if (useIntense && this.cur?.id !== intense) {
      at = this.nextBar() ?? this.engine.now();
      const quantised = at > this.engine.now();
      this.fallback = false;
      this.setState(BOSS_STATE[next], 'bossEvolve (headless)');
      const p = PROCESSING[this.desiredProcessing()];
      this.replaceTrack(intense, 0, quantised ? DIRECTOR.headlessFadeMs : DIRECTOR.crossfadeMs, {
        when: at, stopOldMs: quantised ? DIRECTOR.headlessFadeMs : DIRECTOR.crossfadeMs, gainDb: p.gainDb,
      });
    } else {
      this.fallback = this.cur?.id !== intense;
      at = this.nextBar();
      this.setState(BOSS_STATE[next], 'bossEvolve (headless)');
    }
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
    this.transform = { rises: newStage > this.stage, newStage, fighter, startedAt: now };
    this.setPulse(null);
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
    this.riser?.stop(40);
    this.riser = null;
    if (riser) {
      const len = this.engine.duration(riser);
      const opts = len == null ? {} : len >= burstAt ? { offset: len - burstAt } : { when: now + burstAt - len };
      this.riser = this.engine.play(riser, { exactPitch: true, noGainJitter: true, ...opts });
    }
    // Glowie's "[REDACTED]" stutter into the final form: 1/16-note gain gates before the burst.
    if (this.transform.rises && newStage === 2 && tension.exitEffect === 'stutter' && this.cur) {
      const m = this.cur.h.meta ?? MUSIC_META[this.cur.id] ?? null;
      const sixteenth = m ? 60 / m.bpm / 4 : 0.125;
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
    this.riser?.stop(T.riserStopMs);
    this.riser = null;
    const hit = this.engine.firstOf(BOSS_IDS.burst(t.fighter), GENERIC.burst);
    if (hit) this.engine.play(hit, { exactPitch: true, duck: 'impact' });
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

  private transformResume(reason: string): void {
    const t = this.transform;
    if (!t) return;
    const T = DIRECTOR.transform;
    this.transform = null;
    this.riser?.stop(T.riserStopMs);
    this.riser = null;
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
    const intense = MUSIC.intense(bm);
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

  // ---------------------------------------------------------------- modifiers

  private pollHealth(): void {
    const has = this.mods.has('low_health');
    if (!this.inMatch || !BATTLE.has(this.st)) {
      if (has) this.clearLowHealth('state');
      return;
    }
    const hp = this.host.playerHealth();
    const L = DIRECTOR.lowHealth;
    if (has) {
      if (hp == null || hp <= 0 || hp > L.exit) this.clearLowHealth('health');
    } else if (hp != null && hp > 0 && hp < L.enter && this.st !== 'transform') {
      this.mods.add('low_health');
      this.duckLowHealth();
      this.lowLoop = this.engine.play(GENERIC.lowHealthLoop, { loop: true, fadeInMs: L.loopFadeInMs });
      this.pushLog(this.st, 'low_health enter');
    }
  }

  private duckLowHealth(): void {
    const L = DIRECTOR.lowHealth;
    this.engine.duck('lowHealth', {
      bus: 'musicTrack', db: L.db, attackMs: L.attackMs, holdMs: HOLD_WHILE_MS, releaseMs: L.releaseMs,
      lowpassHz: this.st === 'boss_p3' ? L.lowpassP3Hz : L.lowpassHz,
    });
  }

  private clearLowHealth(reason: string): void {
    if (!this.mods.has('low_health')) return;
    const L = DIRECTOR.lowHealth;
    this.mods.delete('low_health');
    this.engine.unduck('lowHealth', L.releaseMs);
    this.lowLoop?.stop(L.loopFadeOutMs);
    this.lowLoop = null;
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
   * Gain, high shelf and pulses for `id`, now or on `at` (a bar line). A future change is queued
   * to run one lookahead early, so the automation and the first pulse land exactly on `at`.
   */
  private applyProcessing(id: ProcessingId, at?: number): void {
    const later = at !== undefined && at > this.engine.now() + 0.02 ? at : undefined;
    const run = (): void => {
      const p = PROCESSING[id];
      const changed = this.proc !== id;
      this.proc = id;
      const ramp = DIRECTOR.processRampMs;
      this.cur?.h.setGainDb(this.cur.baseDb + p.gainDb, ramp, later);
      this.engine.bus('musicTrack').setHighShelf(p.shelfDb, ramp, later);
      this.setPulse(p, later);
      if (this.mods.has('low_health')) this.duckLowHealth();
      if (changed) this.pushLog(this.st, `processing ${id}`);
    };
    this.pending = this.pending.filter((x) => x.tag !== 'proc');
    if (later !== undefined) this.schedule(later - DIRECTOR.lookahead, 'proc', run);
    else run();
  }

  private setPulse(p: Processing | null, from?: number): void {
    const h = this.cur?.h;
    const grid = h ? this.grid(h) : null;
    if (!p || p.pulse === 'none' || !h || !grid || !this.cur) {
      this.pulse = null;
      return;
    }
    const id = (this.bm && this.engine.firstOf(BOSS_TENSION[this.bm].pulseId, GENERIC.pulse)) || this.engine.firstOf(GENERIC.pulse);
    if (!id) {
      this.pulse = null;
      return;
    }
    const unit = p.pulse === 'beat' ? grid.beat : grid.bar;
    const now = this.engine.now();
    // The first grid line at or after `from` (default now), or the track's bar 0 when it starts later.
    const next = h.t0 + Math.ceil((Math.max(from ?? now, h.t0) - h.t0 - 1e-4) / unit) * unit;
    this.pulse = { id, unit: p.pulse, next, p };
    this.pumpPulses(now);
  }

  private pumpPulses(now: number): void {
    const ps = this.pulse;
    const h = this.cur?.h;
    if (!ps || !h) return;
    const grid = this.grid(h);
    if (!grid) return;
    const unit = ps.unit === 'beat' ? grid.beat : grid.bar;
    // A long frame (tab hitch): skip the missed hits instead of a burst of them.
    if (ps.next < now - 0.05) ps.next = h.t0 + Math.ceil((now - h.t0) / unit) * unit;
    while (ps.next <= now + DIRECTOR.lookahead) {
      const beatIndex = Math.round((ps.next - h.t0) / grid.beat);
      const downbeat = beatIndex % grid.beatsPerBar === 0;
      this.engine.play(ps.id, {
        when: ps.next, bus: 'musicTrack', exactPitch: true, noGainJitter: true,
        gainDb: ps.unit === 'beat' && downbeat ? ps.p.accentDb : ps.p.pulseDb,
      });
      ps.next += unit;
    }
  }

  private grid(h: TrackHandle): { beat: number; bar: number; beatsPerBar: number } | null {
    const m = h.meta;
    if (!m || !(m.bpm > 0)) return null;
    const beat = 60 / m.bpm;
    return { beat, bar: beat * m.beatsPerBar, beatsPerBar: m.beatsPerBar };
  }

  /** The playing track's next bar line (beat when a bar is over 2.5 s), or undefined with no grid. */
  private nextBar(): number | undefined {
    const h = this.cur?.h;
    if (!h || !h.alive || !h.meta) return undefined;
    return h.nextBoundary('bar');
  }

  // ---------------------------------------------------------------- tracks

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
  private replaceTrack(id: SoundId, baseDb: number, fadeMs: number, o: { when?: number; stopOldMs?: number; gainDb?: number } = {}): void {
    const old = this.cur;
    old?.h.stop(o.stopOldMs ?? fadeMs, o.when);
    this.setPulse(null);
    const h = this.engine.playTrack(id, { when: o.when, gainDb: baseDb + (o.gainDb ?? 0), fadeInMs: fadeMs });
    this.cur = h ? { id, h, baseDb } : null;
    this.want(h ? null : { id, baseDb, fadeMs, when: o.when, t0: o.when ?? this.engine.now(), reason: `track ${id}` });
    this.pushLog(this.st, h ? `track ${id}` : `track ${id} (waiting to load)`);
  }

  /** A new start that follows a game beat defines the downbeat: bar 0 (or `bars` in) now (§7.1). */
  private startDownbeat(id: SoundId, gainDb: number, reason: string, bars = 0): void {
    const old = this.cur;
    old?.h.stop(DIRECTOR.handoffStopMs);
    this.setPulse(null);
    const m = this.engine.meta(id) ?? MUSIC_META[id] ?? null;
    const offset = bars > 0 && m ? bars * m.beatsPerBar * (60 / m.bpm) : 0;
    const h = this.engine.playTrack(id, { offset, gainDb, fadeInMs: DIRECTOR.downbeatFadeMs });
    this.cur = h ? { id, h, baseDb: 0 } : null;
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
    const m = this.engine.meta(w.id) ?? MUSIC_META[w.id] ?? null;
    let when: number | undefined;
    let offset = 0;
    let fadeInMs = w.fadeMs;
    if (w.when !== undefined && w.when > now + 0.02) {
      when = w.when;
      offset = Math.max(0, w.when - w.t0);
    } else if (m && m.bpm > 0) {
      const bar = (60 / m.bpm) * m.beatsPerBar;
      when = w.t0 + Math.ceil((now + 0.05 - w.t0) / bar) * bar;
      offset = m.loopSeconds > 0 ? (when - w.t0) % m.loopSeconds : 0;
      fadeInMs = RETRY.lateFadeMs;
    }
    const h = this.engine.playTrack(w.id, { when, offset, gainDb: w.baseDb + PROCESSING[this.proc].gainDb, fadeInMs });
    if (!h) return;
    this.wanted = null;
    this.cur = { id: w.id, h, baseDb: w.baseDb };
    this.pushLog(this.st, `${w.reason} (late start)`);
    this.setPulse(PROCESSING[this.proc], when);
  }

  private retryStings(now: number): void {
    if (!this.stingRetries.length) return;
    const keep: StingRetry[] = [];
    for (const r of this.stingRetries) {
      if (now > r.deadline) continue; // no longer relevant: dropped
      if (now < r.nextTry) {
        keep.push(r);
        continue;
      }
      r.nextTry = now + RETRY.stingEvery;
      const when = r.o.when !== undefined && r.o.when > now ? r.o.when : undefined;
      if (!this.playSting(r.id, { ...r.o, when })) keep.push(r);
    }
    this.stingRetries = keep;
  }

  private stopTrack(fadeMs: number, at?: number): void {
    this.wanted = null;
    if (!this.cur) return;
    this.cur.h.stop(fadeMs, at);
    this.cur = null;
    this.setPulse(null);
    this.pushLog(this.st, 'track stop');
  }

  /** A stinger on the music bus, ducking the track for its length (§3 `sting`). */
  private sting(id: SoundId, o: StingOpts = {}): VoiceHandle | null {
    const h = this.playSting(id, o);
    if (!h) {
      // Not decoded yet: worth a retry only while it still lines up with its moment.
      const now = this.engine.now();
      this.stingRetries.push({ id, o, deadline: (o.when ?? now) + RETRY.stingWindow, nextTry: now + RETRY.stingEvery });
    }
    return h;
  }

  private playSting(id: SoundId, o: StingOpts): VoiceHandle | null {
    const S = DIRECTOR.sting;
    const h = this.engine.play(id, { bus: 'musicSting', exactPitch: true, noGainJitter: true, when: o.when, gainDb: o.gainDb });
    if (h) this.lastSting = h;
    if (h && o.duck !== false) {
      const len = this.engine.duration(id) ?? S.fallbackLen;
      const delay = Math.max(0, (o.when ?? this.engine.now()) - this.engine.now());
      this.engine.duck('sting', { bus: 'musicTrack', db: S.db, attackMs: S.attackMs, holdMs: Math.max(0, len * 1000 - S.tailMs) + delay * 1000, releaseMs: S.releaseMs });
    }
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
    this.riser?.stop(40);
    this.riser = null;
    for (const k of ['roundEnd', 'transform', 'transformAmb']) this.engine.unduck(k, 300);
    this.setPulse(null);
    if (this.proc !== 'none') {
      this.proc = 'none';
      this.engine.bus('musicTrack').setHighShelf(0, 300);
    }
    this.finalRound = false;
    this.restartOnRoundStart = false;
  }

  private resetMatchFlags(reason: string): void {
    this.clearLowHealth(reason);
    this.clearUrgency(reason);
    for (const k of ['roundEnd', 'transform', 'transformAmb', 'finalBlow', 'finalBlowSfx', 'finalBlowAmb']) this.engine.unduck(k, 100);
    this.riser?.stop(40);
    this.riser = null;
    this.transform = null;
    this.stingPlayed = false;
    this.finalRound = false;
    this.restartOnRoundStart = false;
    this.stage = 0;
    this.fallback = false;
    this.proc = 'none';
    this.setPulse(null);
  }

  private schedule(at: number, tag: string, fn: () => void): void {
    this.pending.push({ at, tag, fn });
  }

  private cancelPending(): void {
    this.pending.length = 0;
  }

  private runPending(now: number): void {
    if (!this.pending.length) return;
    const due = this.pending.filter((p) => p.at <= now);
    if (!due.length) return;
    this.pending = this.pending.filter((p) => p.at > now);
    due.sort((a, b) => a.at - b.at);
    for (const p of due) p.fn();
  }

  private setState(to: DirectorState, reason: string): void {
    // A new state cancels a track still waiting to load (the transition asks for its own).
    if (to !== this.st) this.wanted = null;
    this.pushLog(to, reason);
  }

  private pushLog(to: DirectorState, reason: string): void {
    const entry: DirectorLogEntry = {
      t: this.engine.now(),
      wall: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      from: this.st,
      to,
      reason,
      track: this.cur?.id ?? null,
      modifiers: [...this.mods],
    };
    this.st = to;
    this.log.push(entry);
    if (this.log.length > DIRECTOR.logSize) this.log.splice(0, this.log.length - DIRECTOR.logSize);
    if (this.debug) console.debug('[music]', `${entry.from} → ${entry.to}`, reason, entry.track ?? '', entry.modifiers.join(','));
  }
}
