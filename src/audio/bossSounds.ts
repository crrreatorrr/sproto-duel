/**
 * Boss power tells, fires and hazard loops; cinematic beats and cues; volleys; boss deaths and the
 * partner-down tag (SOUND_ARCHITECTURE.md §7, §11.3). Owned by WP2.
 *
 * Ownership with the director: the director plays the music-timed transform sounds (the riser,
 * timed to peak on the burst, the burst hit, the headless evolve) and every stinger on the music
 * bus. This module plays the stage-3 false burst (`preburst`), the slam, the resume count and "Fight!",
 * and the style cues. Ids are signature (per fighter) first, then the per-kind `sfx_power_*` /
 * generic `sfx_boss_*` fallbacks through `engine.firstOf`.
 */
import type { Game } from '../core/Game';
import type { GameEvents } from '../core/events';
import type { BossDef, BossFighter, PowerDef } from '../campaign/levels';
import type { AudioEngine, BusOn, Disposer, MatchView, PlayOpts, SfxPort, SoundId, Vec3Like, VoiceHandle } from './types';
import { bossMusicId, isFinalBlow } from './director';
import { isLocal } from './projectileSounds';
import {
  BOSS_IDS, BOSS_MUSIC_IDS, BOSS_TENSION, CINE_CUES, COUNT_RATES, CUE_FALLBACK, DIRECTOR, GENERIC, MUSIC, POWER_IDS,
  POWER_KINDS, SHIFT_IDS, STING, STYLE_CUES, VOLLEY_IDS, cueId, fighterMusicId, genericPowerIds, type PowerIds,
} from './musicConfig';

const uniq = (ids: readonly (SoundId | undefined)[]): SoundId[] => [...new Set(ids.filter((x): x is SoundId => !!x))];
const powerSlots = (p: PowerIds | undefined): (SoundId | undefined)[] => (p ? [p.tell, p.lock, p.fire, p.end, p.loop] : []);
const fightersOf = (boss: BossDef): BossFighter[] => (boss.partner ? [boss, boss.partner] : [boss]);

/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = uniq([
  ...Object.values(POWER_IDS).flatMap((byKind) => Object.values(byKind).flatMap(powerSlots)),
  ...POWER_KINDS.flatMap((k) => powerSlots(genericPowerIds(k))),
  ...Object.values(VOLLEY_IDS), GENERIC.volley, GENERIC.death, GENERIC.burst, GENERIC.slam,
  ...BOSS_MUSIC_IDS.flatMap((b) => [BOSS_IDS.death(b), BOSS_IDS.burst(b), BOSS_IDS.slam(b)]),
  BOSS_IDS.partnerDown, BOSS_IDS.infectionDrain,
  ...CINE_CUES.flatMap((c) => [cueId(c), ...CUE_FALLBACK[c]]),
  STING.tick, STING.go,
]);

/** Ids of the `boss:<id>` scope for this boss (§4): music, stings, signature powers, cues, death, pulse, shift sounds. */
export function bossScopeIds(boss: BossDef): SoundId[] {
  const bm = bossMusicId(boss);
  const ids: (SoundId | undefined)[] = [
    MUSIC.base(bm), MUSIC.intense(bm), BOSS_TENSION[bm].introTag, BOSS_TENSION[bm].pulseId,
    BOSS_IDS.riser(bm), BOSS_IDS.burst(bm), BOSS_IDS.slam(bm), BOSS_IDS.death(bm),
    ...SHIFT_IDS[bm],
  ];
  if (bm === 'pumpdump') ids.push(BOSS_IDS.partnerDown);
  if (bm === 'tinubu') ids.push(BOSS_IDS.infectionDrain);
  for (const f of fightersOf(boss)) {
    ids.push(...Object.values(POWER_IDS[f.id]).flatMap(powerSlots), VOLLEY_IDS[f.id]);
    ids.push(...(STYLE_CUES[f.transform] ?? []).map(cueId));
  }
  return uniq(ids);
}

/** The disposer, plus `stats()` (tracked tells and hazard loops) for leak checks. */
export type BossSoundsBinding = Disposer & { stats(): { tells: number; loops: number } };

export function bindBossSounds(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn): BossSoundsBinding {
  const b = new BossSounds(engine, sfx, game, on);
  return Object.assign(() => b.dispose(), { stats: () => b.stats() });
}

type Vec = { x: number; y: number; z: number };
const vec = (p: Vec3Like): Vec => ({ x: p.x, y: p.y, z: p.z });

/** A voice tied to a boss wizard (stopped when he transforms, is KO'd, or the round ends). */
interface Owned { owner: number; h: VoiceHandle }

class BossSounds {
  private readonly unsubs: (() => void)[] = [];
  /** Power tells by `<wizard index>:<power name>`, stopped on the power's first `fire`. */
  private readonly tells = new Map<string, Owned>();
  /** Hazard loops (the toxic cloud) by hazard id. */
  private readonly loops = new Map<number, Owned>();
  /** Resume-count ticks heard this cinematic, per boss wizard. */
  private readonly counts = new Map<number, number>();
  private lastKo: { loser: number; bm: ReturnType<typeof fighterMusicId>; pos: Vec | undefined; t: number } | null = null;

  constructor(private readonly engine: AudioEngine, private readonly sfx: SfxPort, private readonly game: Game, on: BusOn) {
    this.unsubs.push(
      on('bossPower', (e) => this.onPower(e)),
      on('volley', (e) => this.onVolley(e)),
      on('bossCinematic', (e) => this.onBeat(e)),
      on('bossCinematicCue', (e) => this.onCue(e)),
      on('infected', (e) => this.onInfected(e)),
      on('ko', (e) => this.onKo(e)),
      on('roundEnd', (e) => this.onRoundEnd(e)),
      on('checkpoint', () => this.stopAll()),
    );
  }

  dispose(): void {
    for (const u of this.unsubs.splice(0)) u();
    this.stopAll();
  }

  stats(): { tells: number; loops: number } {
    return { tells: this.tells.size, loops: this.loops.size };
  }

  // ---------------------------------------------------------------- powers

  private onPower(e: GameEvents['bossPower']): void {
    if (!e.wizard || !e.power) return;
    const f = this.fighterOf(e.wizard);
    const kind = e.power.kind;
    const own = f ? POWER_IDS[f.id]?.[kind] : undefined;
    const gen = genericPowerIds(kind);
    const pick = (slot: keyof PowerIds): SoundId | null => this.engine.firstOf(...uniq([own?.[slot], gen[slot]]));
    const key = `${e.wizard.index}:${e.power.name}`;
    switch (e.phase) {
      case 'cast': {
        this.stopTell(key, 30);
        this.pruneEnded();
        const id = pick('tell');
        if (!id) return;
        // A strike's tell rides the reticle while it tracks the player.
        const follow = kind === 'strike' && e.pos ? this.followPower(e.wizard.index, e.power, e.pos) : undefined;
        const h = this.sfx.play(id, { pos: e.pos, follow, priority: 95 });
        if (h) this.tells.set(key, { owner: e.wizard.index, h });
        return;
      }
      case 'lock': {
        const id = pick('lock');
        if (id) this.sfx.play(id, { pos: e.pos, priority: 95 });
        return;
      }
      case 'fire': {
        // The tell ends as the power lands (seekers have no warning: their tell is the launch itself).
        if (kind !== 'seekers') this.stopTell(key, 60);
        const id = pick('fire');
        const opts: PlayOpts = { pos: e.pos };
        if (kind === 'strike' || kind === 'cone' || kind === 'flash') opts.duck = 'impact';
        if (kind === 'sweep' && e.pos) opts.follow = this.followHazard(e.hazard, e.pos, 'tip');
        if (kind === 'seekers' && e.pos) opts.follow = this.followHazard(e.hazard, e.pos, 'at');
        if (kind === 'march') {
          // Each eruption a semitone up the line (Green Candles; any march).
          const i = Math.min(12, this.hazardOf(e.hazard)?.index ?? 0);
          opts.rate = Math.pow(2, i / 12);
          opts.exactPitch = true;
        }
        if (id) this.sfx.play(id, opts);
        if (kind === 'cloud' && e.pos && own?.loop && this.engine.has(own.loop) && !this.loops.has(e.hazard)) {
          const h = this.sfx.play(own.loop, { pos: e.pos, loop: true, fadeInMs: 200, follow: this.followHazard(e.hazard, e.pos, 'at', true) });
          if (h) this.loops.set(e.hazard, { owner: e.wizard.index, h });
        }
        return;
      }
      case 'end': {
        const id = pick('end');
        if (id) this.sfx.play(id, { pos: e.pos });
        const loop = this.loops.get(e.hazard);
        if (loop) {
          loop.h.stop(300);
          this.loops.delete(e.hazard);
        }
      }
    }
  }

  private onVolley(e: GameEvents['volley']): void {
    if (!e.wizard) return;
    const f = this.fighterOf(e.wizard);
    const id = this.engine.firstOf(...uniq([f ? VOLLEY_IDS[f.id] : undefined, GENERIC.volley]));
    if (id) this.sfx.play(id, { pos: e.pos });
  }

  // ---------------------------------------------------------------- cinematic

  private onBeat(e: GameEvents['bossCinematic']): void {
    if (!e.wizard || !e.boss) return;
    const bm = fighterMusicId(e.boss.id);
    const w = e.wizard.index;
    switch (e.beat) {
      case 'start':
        // The transforming boss's hazards are called off: so are their sounds.
        this.stopOwner(w);
        this.counts.set(w, 0);
        return;
      case 'preburst': {
        // The final form's false burst (BossCinematic): the burst, quieter and higher.
        const id = this.engine.firstOf(BOSS_IDS.burst(bm), GENERIC.burst);
        if (id) this.sfx.play(id, { gainDb: -8, rate: 1.1, exactPitch: true });
        return;
      }
      case 'slam': {
        const id = this.engine.firstOf(BOSS_IDS.slam(bm), GENERIC.slam);
        if (id) this.sfx.play(id, { exactPitch: true, duck: 'impact' });
        return;
      }
      case 'count': {
        const n = this.counts.get(w) ?? 0;
        this.counts.set(w, n + 1);
        this.sfx.play(STING.tick, { bus: 'musicSting', rate: COUNT_RATES[Math.min(n, COUNT_RATES.length - 1)], exactPitch: true, noGainJitter: true });
        return;
      }
      case 'resume':
        this.sfx.play(STING.go, { bus: 'musicSting', exactPitch: true, noGainJitter: true });
        this.counts.delete(w);
        return;
      // start's riser and the burst hit are the director's (timed to the music); `end` is silent.
    }
  }

  private onCue(e: GameEvents['bossCinematicCue']): void {
    const id = this.engine.firstOf(cueId(e.cue), ...(CUE_FALLBACK[e.cue] ?? []));
    if (id) this.sfx.play(id, { rate: e.rate, exactPitch: true });
  }

  // ---------------------------------------------------------------- hits and KOs

  private onInfected(e: GameEvents['infected']): void {
    if (!e.wizard || !this.isLocal(e.wizard)) return;
    const id = this.engine.firstOf(BOSS_IDS.infectionDrain);
    if (id) this.sfx.play(id);
  }

  private onKo(e: GameEvents['ko']): void {
    if (!e.loser) return;
    const f = this.fighterOf(e.loser);
    if (!f) return;
    this.stopOwner(e.loser.index);
    const bm = fighterMusicId(f.id);
    const partnerFights = (this.game.enemies ?? []).some((w) => !!w && w !== e.loser && w.alive);
    if (partnerFights) {
      // A double fight's first fall: his death now and the partner-down tag (the round goes on).
      const death = this.engine.firstOf(BOSS_IDS.death(bm), GENERIC.death);
      if (death) this.sfx.play(death, { pos: e.loser.pos });
      if (bm === 'pumpdump') {
        const tag = this.engine.firstOf(BOSS_IDS.partnerDown);
        if (tag) this.sfx.play(tag);
      }
      return;
    }
    // The last boss down: the death waits for the final-blow silence (roundEnd, same tick).
    this.lastKo = { loser: e.loser.index, bm, pos: e.loser.pos ? vec(e.loser.pos) : undefined, t: this.engine.now() };
  }

  private onRoundEnd(e: GameEvents['roundEnd']): void {
    this.stopAll();
    const ko = this.lastKo;
    this.lastKo = null;
    const m = this.game.match;
    if (!ko || !m || this.engine.now() - ko.t > 0.5) return;
    const view: MatchView = { wins: [m.wins[0], m.wins[1]], roundsToWin: m.roundsToWin, single: m.single, practice: false, localSide: 0 };
    if (!isFinalBlow(e, view)) return;
    // §7.5: the music stops at +0.2 s (plus the boss's extra silence), then the death.
    const F = DIRECTOR.finalBlow;
    const when = this.engine.now() + F.stopAt + BOSS_TENSION[ko.bm].extraSilenceMs / 1000;
    const id = this.engine.firstOf(BOSS_IDS.death(ko.bm), GENERIC.death);
    if (id) this.sfx.play(id, { pos: ko.pos, when, priority: 99 });
  }

  // ---------------------------------------------------------------- helpers

  private fighterOf(w: GameEvents['bossPower']['wizard'] | null | undefined): BossFighter | null {
    return w ? this.game.stagesOf(w)?.boss ?? null : null;
  }

  private isLocal(w: GameEvents['infected']['wizard']): boolean {
    return isLocal(this.game, w);
  }

  /** Called by `follow` getters every frame: an indexed scan, no iterator. */
  private hazardOf(id: number): { at: Vec3Like; angle: number; radius: number; index: number; kind: string } | null {
    const list = this.game.spells?.powers?.hazards;
    if (!list) return null;
    for (let i = 0; i < list.length; i++) {
      const h = list[i];
      if (h?.active && h.id === id && h.at) return h;
    }
    return null;
  }

  /**
   * A follow for hazard `id`: its centre (`at`) or a sweep's beam tip. Before the hazard shows up
   * (a sim mirror can lag a tick) it holds `start`; `endWhenGone` ends the voice once the hazard
   * has been seen and is gone (a loop), or a second after it never showed.
   */
  private followHazard(id: number, start: Vec3Like, where: 'at' | 'tip', endWhenGone = false): () => Vec3Like | null {
    const v = vec(start);
    let seen = false;
    const t0 = this.engine.now();
    return () => {
      const h = this.hazardOf(id);
      if (!h) {
        if (endWhenGone && (seen || this.engine.now() - t0 > 1)) return null;
        return v;
      }
      seen = true;
      if (where === 'tip') {
        v.x = h.at.x + Math.sin(h.angle) * h.radius;
        v.y = h.at.y + 0.5;
        v.z = h.at.z + Math.cos(h.angle) * h.radius;
      } else {
        v.x = h.at.x;
        v.y = h.at.y;
        v.z = h.at.z;
      }
      return v;
    };
  }

  /** Follows the reticle of `owner`'s `power` while it exists; holds its last place after. */
  private followPower(owner: number, power: PowerDef, start: Vec3Like): () => Vec3Like | null {
    const v = vec(start);
    return () => {
      const list = this.game.spells?.powers?.hazards;
      if (list) {
        for (let i = 0; i < list.length; i++) {
          const h = list[i];
          if (h?.active && h.power === power && h.owner?.index === owner && h.at) {
            v.x = h.at.x;
            v.y = h.at.y;
            v.z = h.at.z;
            break;
          }
        }
      }
      return v;
    };
  }

  /** Forgets tells whose voice already ended without a `fire` (one-shot tells, cancelled powers). */
  private pruneEnded(): void {
    for (const [k, t] of this.tells) if (!t.h.alive) this.tells.delete(k);
  }

  private stopTell(key: string, fadeMs: number): void {
    const t = this.tells.get(key);
    if (!t) return;
    t.h.stop(fadeMs);
    this.tells.delete(key);
  }

  private stopOwner(owner: number): void {
    for (const [k, t] of this.tells) if (t.owner === owner) {
      t.h.stop(60);
      this.tells.delete(k);
    }
    for (const [k, l] of this.loops) if (l.owner === owner) {
      l.h.stop(300);
      this.loops.delete(k);
    }
  }

  private stopAll(): void {
    for (const t of this.tells.values()) t.h.stop(60);
    for (const l of this.loops.values()) l.h.stop(300);
    this.tells.clear();
    this.loops.clear();
    this.counts.clear();
  }
}
