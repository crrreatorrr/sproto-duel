import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Emitter, type GameEvents } from '../core/events';
import type { BossDef, BossFighter } from '../campaign/levels';
import type { Wizard } from '../wizard/Wizard';
import { FakeEngine, FakeTrack, busOnFrom, type FakeEngineOptions } from './testing/fakeEngine';
import { GAUNTLET_IDS, IDS, STING_IDS, createMusicDirector, isFinalBlow, type MusicDirectorDev } from './director';
import { MUSIC_META } from './musicConfig';
import type { DirectorHost, MatchView } from './types';

const manifest = JSON.parse(readFileSync(new URL('./sound_manifest.json', import.meta.url), 'utf8')) as { sounds: { id: string }[] };
const MANIFEST = new Set(manifest.sounds.map((s) => s.id));
const INTENSE = [...MANIFEST].filter((id) => /^mus_boss_.*_intense$/.test(id));

const player = { index: 0, side: 0 } as unknown as Wizard;
const rival = { index: 1, side: 1 } as unknown as Wizard;
const partner = { index: 2, side: 1 } as unknown as Wizard;
const fighter = (id: string): BossFighter => ({ id, transform: 'bazaar' }) as unknown as BossFighter;
const SAHIL = { id: 'sahil' } as unknown as BossDef;
const TINUBU = { id: 'tinubu' } as unknown as BossDef;
const DUO = { id: 'obama', partner: { id: 'midget' } } as unknown as BossDef;

/** Real-length music (decoded exactly bpm × bars, so the grid is the nominal one), 3 s risers, 2 s stings. */
function durations(): Record<string, number> {
  const d: Record<string, number> = {};
  for (const [id, m] of Object.entries(MUSIC_META)) d[id] = m.loopSeconds;
  for (const id of MANIFEST) {
    if (id.endsWith('_transform_riser')) d[id] = 3;
    else if (id.startsWith('sting_')) d[id] = 2;
  }
  return d;
}

function setup(opts: { intense?: boolean; engine?: FakeEngineOptions } = {}) {
  const ids = opts.intense === false ? [...MANIFEST].filter((id) => !INTENSE.includes(id)) : [...MANIFEST];
  const engine = new FakeEngine({ ids, meta: MUSIC_META, durations: durations(), time: 10, ...opts.engine });
  const em = new Emitter<GameEvents>();
  const h = {
    hp: 1 as number | null,
    wins: [0, 0] as [number, number],
    roundsToWin: 1,
    single: true,
    practice: false,
    furthest: 0,
    live: true,
  };
  const host: DirectorHost = {
    playerHealth: () => h.hp,
    match: (): MatchView => ({ wins: h.wins, roundsToWin: h.roundsToWin, single: h.single, practice: h.practice, localSide: 0 }),
    furthestStage: () => h.furthest,
    bossesAlive: () => 1,
    cinematicsLive: () => h.live,
    isLocal: (w) => w === player,
  };
  const d = createMusicDirector(engine, host, busOnFrom(em));
  const run = (s: number) => {
    let left = s;
    while (left > 1e-9) {
      const dt = Math.min(1 / 60, left);
      engine.advance(dt);
      d.update(dt);
      left -= dt;
    }
  };
  const emit = <K extends keyof GameEvents>(k: K, e: GameEvents[K]) => em.emit(k, e);
  const cine = (beat: GameEvents['bossCinematic']['beat'], stage: number, who = 'sahil', w: Wizard = rival) =>
    emit('bossCinematic', { wizard: w, boss: fighter(who), stage, beat });
  /** One full transformation into `stage` (0-based), with the shared timeline. */
  const transform = (stage: number, who = 'sahil', w: Wizard = rival) => {
    cine('start', stage, who, w);
    const dur = stage === 2 ? 4.4 : 3.2;
    if (stage === 2) {
      run(0.46 * dur * 0.62);
      cine('preburst', stage, who, w);
      run(0.46 * dur * 0.38);
    } else run(0.46 * dur);
    cine('burst', stage, who, w);
    run(dur * 0.54);
    for (let i = 0; i < 3; i++) {
      cine('count', stage, who, w);
      run(0.3);
    }
    cine('resume', stage, who, w);
  };
  const lastTrack = () => engine.tracks[engine.tracks.length - 1];
  const stingCount = (id: string) => engine.playsOf(id).length;
  return { engine, em, h, d, run, emit, cine, transform, lastTrack, stingCount };
}

function expectAllInManifest(engine: FakeEngine): void {
  const missing = engine.playedIds().filter((id) => !MANIFEST.has(id));
  expect(missing).toEqual([]);
}

/** Menu → boss card → match begin → "Duel!" for `boss`. Returns the time of roundStart. */
function intoBossFight(t: ReturnType<typeof setup>, boss: BossDef): number {
  t.d.screen('menu');
  t.run(1);
  t.d.screen('prefight', { boss });
  t.run(2);
  t.emit('roundIntro', { round: 1 });
  t.d.matchBegin({ mode: 'gauntlet', boss, staffs: [] });
  t.run(5.4);
  const at = t.engine.now();
  t.emit('roundStart', { round: 1 });
  return at;
}

describe('isFinalBlow', () => {
  const m = (wins: [number, number], roundsToWin = 2): MatchView => ({ wins, roundsToWin, single: false, practice: false, localSide: 0 });
  it('is only a KO that decides the match', () => {
    expect(isFinalBlow({ winner: player, reason: 'ko' }, m([1, 0]))).toBeNull();
    expect(isFinalBlow({ winner: player, reason: 'ko' }, m([2, 0]))).toBe('win');
    expect(isFinalBlow({ winner: rival, reason: 'ko' }, m([1, 2]))).toBe('loss');
    expect(isFinalBlow({ winner: null, reason: 'ko' }, m([2, 2]))).toBe('draw');
    expect(isFinalBlow({ winner: player, reason: 'time' }, m([2, 0]))).toBeNull();
  });
});

describe('music director: gauntlet', () => {
  it('menu → prefight → boss_intro → p1 → transform → p2 (intense) → p3 → final blow → victory → results', () => {
    const t = setup();
    const { engine, d } = t;
    t.d.screen('menu');
    expect(d.state).toBe('menu');
    expect(d.trackId).toBe('mus_menu');
    t.run(1);
    d.screen('prefight', { boss: SAHIL });
    expect(d.state).toBe('prefight');
    expect(d.trackId).toBe('mus_boss_sahil_base');
    expect(engine.bus('musicTrack').calls.some((c) => c.method === 'setLowpass' && c.args[0] === 700)).toBe(true);
    const stripped = t.lastTrack();
    expect(stripped.trackOpts.gainDb).toBe(-10);
    t.run(2);

    // App starts the match (round 1's intro) and then calls matchBegin.
    t.emit('roundIntro', { round: 1 });
    const mb = engine.now();
    d.matchBegin({ mode: 'gauntlet', boss: SAHIL, staffs: [] });
    expect(d.state).toBe('boss_intro');
    expect(stripped.opsOf('setGainDb').at(-1)?.args[0]).toBe(-18);
    const intro = engine.playsOf('sting_boss_sahil_intro');
    expect(intro).toHaveLength(1);
    expect(intro[0].opts.when).toBeCloseTo(mb + 0.1);
    expect(intro[0].opts.bus).toBe('musicSting');
    expect(engine.playsOf('sfx_boss_transform_slam')[0].opts.gainDb).toBe(-6);
    expect(engine.ducks.has('sting')).toBe(false); // the engine ducks under musicSting plays itself

    t.run(5.4);
    const duel = engine.now();
    t.emit('roundStart', { round: 1 });
    expect(d.state).toBe('boss_p1');
    const p1 = t.lastTrack();
    expect(p1.id).toBe('mus_boss_sahil_base');
    expect(p1).not.toBe(stripped);
    expect(p1.t0).toBeCloseTo(duel); // bar 0 on "Duel!"
    expect(stripped.stoppedAt ?? stripped.endTime).toBeLessThanOrEqual(duel + 0.1);
    expect(engine.playsOf('sting_countdown_go')).toHaveLength(0); // "Duel!" is uiSounds'

    // Stage 2: duck, riser peaking on the burst, hit, intense on "Fight!".
    t.run(40);
    t.h.furthest = 1;
    t.cine('start', 1);
    expect(d.state).toBe('transform');
    expect(engine.ducks.get('transform')?.lowpassHz).toBe(1200);
    const riser = engine.playsOf('sfx_boss_sahil_transform_riser')[0];
    expect(riser.opts.offset).toBeCloseTo(3 - 0.46 * 3.2);
    t.run(0.46 * 3.2);
    t.cine('burst', 1);
    expect(riser.handle!.opsOf('stop')).toHaveLength(1);
    expect(engine.playsOf('sfx_boss_sahil_transform_burst')[0].opts.duck).toBe('impact');
    expect(p1.opsOf('stop')).toHaveLength(1);
    t.run(2);
    const fight = engine.now();
    t.cine('resume', 1);
    expect(d.state).toBe('boss_p2');
    const p2 = t.lastTrack();
    expect(p2.id).toBe('mus_boss_sahil_intense');
    expect(p2.t0).toBeCloseTo(fight);
    expect(d.intenseFallback).toBe(false);
    expect(d.processing).toBe('none');
    expect(engine.ducks.has('transform')).toBe(false);

    // Stage 3: Sahil's tape stop on the burst, intense again from bar 0, p3 processing with pulses on bars.
    t.run(60);
    t.h.furthest = 2;
    t.cine('start', 2);
    expect(engine.playsOf('sfx_boss_sahil_transform_riser')[1].opts.offset).toBeCloseTo(3 - 0.46 * 4.4);
    t.run(1.2);
    t.cine('preburst', 2);
    t.run(0.8);
    t.cine('burst', 2);
    expect(p2.opsOf('setRate')[0].args.slice(0, 2)).toEqual([0.3, 400]);
    t.run(2.4);
    const fight3 = engine.now();
    t.cine('resume', 2);
    expect(d.state).toBe('boss_p3');
    const p3 = t.lastTrack();
    expect(p3.id).toBe('mus_boss_sahil_intense');
    expect(p3).not.toBe(p2);
    expect(d.processing).toBe('p3');
    expect(engine.bus('musicTrack').calls.some((c) => c.method === 'setHighShelf' && c.args[0] === 2.5)).toBe(true);
    t.run(8.1);
    const pulses = engine.playsOf('sfx_pulse_sahil').map((p) => p.opts.when!);
    expect(pulses.length).toBeGreaterThanOrEqual(4);
    pulses.forEach((w, i) => expect(w).toBeCloseTo(fight3 + i * 2.0)); // 120 BPM: a bar is 2 s
    expect(engine.playsOf('sfx_pulse_sahil')[0].opts.bus).toBe('musicTrack');

    // Final blow: near-silence, the track stops at +0.2, the victory sting at +0.6; matchEnd adds nothing.
    t.h.wins = [1, 0];
    const ko = engine.now();
    t.emit('ko', { loser: rival, winner: player });
    t.emit('roundEnd', { winner: player, reason: 'ko' });
    expect(d.state).toBe('victory');
    expect(engine.ducks.get('finalBlow')?.db).toBe(-30);
    expect(engine.ducks.get('finalBlowSfx')?.bus).toBe('sfx');
    expect(p3.opsOf('stop')[0].args[1]).toBeCloseTo(ko + 0.2);
    const vic = engine.playsOf('sting_victory');
    expect(vic).toHaveLength(1);
    expect(vic[0].opts.when).toBeCloseTo(ko + 0.6);
    const pulsesAtKo = engine.playsOf('sfx_pulse_sahil').length;
    t.run(3.2);
    t.emit('matchEnd', { winner: player });
    expect(t.stingCount('sting_victory')).toBe(1);
    expect(t.stingCount('sting_round_won')).toBe(0);
    expect(engine.playsOf('sfx_pulse_sahil').length).toBe(pulsesAtKo); // no battle music under victory
    expect(engine.liveVoices().some((v) => v.id.startsWith('mus_boss_'))).toBe(false);

    t.run(2.2);
    d.screen('results');
    expect(d.trackId).toBe('mus_menu');
    expect(t.lastTrack().trackOpts.gainDb).toBe(-6);

    const states = d.log.map((e) => e.to).filter((s, i, a) => s !== a[i - 1]);
    expect(states).toEqual(['menu', 'prefight', 'boss_intro', 'boss_p1', 'transform', 'boss_p2', 'transform', 'boss_p3', 'victory']);
    // AUDIO_SPEC §9 log shape: { t, from, to, reason }.
    expect(d.log.every((e) => Object.keys(e).sort().join() === 'from,reason,t,to' && typeof e.t === 'number')).toBe(true);
    expectAllInManifest(engine);
  });

  it('falls back to the base theme with runtime intensity when the intense file is missing', () => {
    const t = setup({ intense: false });
    const { engine, d } = t;
    intoBossFight(t, SAHIL);
    t.run(30);
    t.h.furthest = 1;
    t.transform(1);
    const fight = engine.now();
    expect(d.state).toBe('boss_p2');
    const p2 = t.lastTrack();
    expect(p2.id).toBe('mus_boss_sahil_base');
    expect(p2.t0).toBeCloseTo(fight);
    expect(d.intenseFallback).toBe(true);
    expect(d.processing).toBe('p2fallback');
    expect(p2.trackOpts.gainDb).toBe(1.5);
    const bus = engine.bus('musicTrack').calls.filter((c) => c.t >= fight - 1e-6);
    expect(bus.some((c) => c.method === 'setHighShelf' && c.args[0] === 2.5)).toBe(true);
    // The low-pass opens from 7 kHz on "Fight!" over 2 bars (2 s each at 120 BPM).
    const lp = bus.filter((c) => c.method === 'setLowpass');
    expect(lp.at(-2)!.args).toEqual([7000, 0, fight]);
    expect(lp.at(-1)!.args[0]).toBeNull();
    expect(lp.at(-1)!.args[1]).toBe(4000);
    t.run(4.1);
    // A quiet pulse on every beat, the downbeats a little louder.
    const beats = engine.playsOf('sfx_pulse_sahil');
    expect(beats.map((p) => Math.round((p.opts.when! - fight) * 100) / 100)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]);
    expect(beats.map((p) => p.opts.gainDb)).toEqual([-14, -16, -16, -16, -14, -16, -16, -16, -14]);
    expect(beats.every((p) => p.opts.bus === 'musicTrack')).toBe(true);

    // Stage 3: more of the same: every beat with accents, a second layer (the generic pulse) on the off-beats.
    t.h.furthest = 2;
    engine.clearLog();
    t.transform(2);
    const fight3 = engine.now();
    expect(d.state).toBe('boss_p3');
    expect(t.lastTrack().id).toBe('mus_boss_sahil_base');
    expect(d.processing).toBe('p3fallback');
    expect(t.lastTrack().trackOpts.gainDb).toBe(2.5);
    expect(engine.bus('musicTrack').calls.some((c) => c.method === 'setHighShelf' && c.args[0] === 4)).toBe(true);
    t.run(2.05);
    const rel = (id: string) => engine.playsOf(id).filter((p) => p.opts.when! >= fight3 - 1e-6).map((p) => [Math.round((p.opts.when! - fight3) * 100) / 100, p.opts.gainDb]);
    expect(rel('sfx_pulse_sahil')).toEqual([[0, -9], [0.5, -14], [1, -14], [1.5, -14], [2, -9]]);
    expect(rel('sfx_pulse_hit')).toEqual([[0.25, -19], [0.75, -19], [1.25, -19], [1.75, -19]]);
    expect(engine.playedIds().some((id) => id.endsWith('_intense'))).toBe(false);
    expectAllInManifest(engine);
  });

  it('treats a short placeholder standing in for the intense file as missing', () => {
    const t = setup({ engine: { durations: { ...durations(), mus_boss_agent_intense: 16 } } });
    intoBossFight(t, { id: 'agent' } as unknown as BossDef);
    t.h.furthest = 1;
    t.transform(1, 'agent');
    expect(t.lastTrack().id).toBe('mus_boss_agent_base');
    expect(t.d.intenseFallback).toBe(true);
  });

  it('headless evolve: the hit now, the intense theme on the current track\'s next bar', () => {
    const t = setup();
    const { engine, d } = t;
    intoBossFight(t, SAHIL);
    t.h.live = false;
    t.run(3.3);
    const base = t.lastTrack();
    const bar = base.t0 + Math.ceil((engine.now() + 0.1 - base.t0) / 2) * 2; // the next bar ≥ 0.1 s ahead
    t.h.furthest = 1;
    t.emit('bossEvolve', { wizard: rival, boss: fighter('sahil'), stage: 1, from: 0, pos: { x: 0, y: 0, z: 0 } as never });
    expect(engine.playsOf('sfx_boss_sahil_transform_burst')).toHaveLength(1);
    expect(d.state).toBe('boss_p2');
    const intense = t.lastTrack();
    expect(intense.id).toBe('mus_boss_sahil_intense');
    expect(intense.startTime).toBeCloseTo(bar);
    expect(base.opsOf('stop')[0].args[1]).toBeCloseTo(bar);
    expect((bar - base.t0) / 2).toBeCloseTo(Math.round((bar - base.t0) / 2)); // on a bar line
  });

  it('double fight follows the furthest stage: obama→1 switches, midget→1 restores, obama→2 goes to p3', () => {
    const t = setup();
    const { engine, d } = t;
    intoBossFight(t, DUO);
    expect(t.lastTrack().id).toBe('mus_boss_pumpdump_base');
    t.run(20);
    t.h.furthest = 1;
    t.transform(1, 'obama', rival);
    expect(d.state).toBe('boss_p2');
    const p2 = t.lastTrack();
    expect(p2.id).toBe('mus_boss_pumpdump_intense');
    const tracks = engine.tracks.length;
    t.run(20);
    // The Midget catches up: furthest stays 1. Duck, riser and hit, but no track change.
    t.cine('start', 1, 'midget', partner);
    expect(d.state).toBe('transform');
    expect(engine.ducks.has('transform')).toBe(true);
    expect(engine.playsOf('sfx_boss_pumpdump_transform_riser')).toHaveLength(2);
    t.run(1.5);
    t.cine('burst', 1, 'midget', partner);
    expect(p2.opsOf('stop')).toHaveLength(0);
    t.run(2);
    t.cine('resume', 1, 'midget', partner);
    expect(d.state).toBe('boss_p2');
    expect(engine.tracks.length).toBe(tracks);
    expect(engine.callsOf('unduck').some((c) => c.args[0] === 'transform' && c.args[1] === 400)).toBe(true);
    expect(p2.alive).toBe(true);
    t.run(20);
    t.h.furthest = 2;
    t.transform(2, 'obama', rival);
    expect(d.state).toBe('boss_p3');
    expect(t.lastTrack()).not.toBe(p2);
    expect(d.musicStage).toBe(2);
    // Pump & Dump's pitch dive on the way into the final form.
    expect(p2.opsOf('setRate')[0].args.slice(0, 2)).toEqual([0.3, 600]);
  });

  it('gives Tinubu 0.4 s more silence before the end', () => {
    const t = setup();
    intoBossFight(t, TINUBU);
    t.run(10);
    t.h.wins = [1, 0];
    const ko = t.engine.now();
    const track = t.lastTrack();
    t.emit('roundEnd', { winner: player, reason: 'ko' });
    expect(track.opsOf('stop')[0].args[1]).toBeCloseTo(ko + 0.6);
    expect(t.engine.playsOf('sting_victory')[0].opts.when).toBeCloseTo(ko + 1.0);
  });

  it('a defeat plays only the defeat sting; a checkpoint restarts the phase track at roundStart', () => {
    const t = setup();
    const { engine, d } = t;
    intoBossFight(t, SAHIL);
    t.h.furthest = 1;
    t.transform(1);
    const p2 = t.lastTrack();
    t.run(10);
    t.emit('checkpoint', { stage: 1, packs: 2 });
    expect(engine.playsOf('sting_checkpoint')).toHaveLength(1);
    expect(p2.opsOf('stop')[0].args[0]).toBe(400);
    t.run(3);
    const again = engine.now();
    t.emit('roundStart', { round: 1 });
    const restarted = t.lastTrack();
    expect(restarted).not.toBe(p2);
    expect(restarted.id).toBe('mus_boss_sahil_intense');
    expect(restarted.t0).toBeCloseTo(again);
    expect(d.state).toBe('boss_p2');
    t.run(5);
    t.h.wins = [0, 1];
    t.emit('roundEnd', { winner: rival, reason: 'ko' });
    t.emit('matchEnd', { winner: rival });
    expect(d.state).toBe('defeat');
    expect(t.stingCount('sting_defeat')).toBe(1);
    expect(t.stingCount('sting_round_lost')).toBe(0);
  });
});

describe('music director: duel', () => {
  function duelSetup() {
    const t = setup();
    t.h.single = false;
    t.h.roundsToWin = 2;
    t.d.screen('menu');
    t.run(2);
    const menu = t.lastTrack();
    t.emit('roundIntro', { round: 1 });
    t.d.matchBegin({ mode: 'quick', boss: null, staffs: [] });
    return { ...t, menu };
  }

  it('match point, final round on the next bar at 132 BPM, round stings, no new track between rounds', () => {
    const t = duelSetup();
    const { engine, d } = t;
    expect(t.menu.opsOf('stop')[0].args[0]).toBe(1500);
    expect(t.stingCount('sting_round_intro')).toBe(1); // round 1's intro came before matchBegin
    t.run(5.4);
    const r1 = engine.now();
    t.emit('roundStart', { round: 1 });
    expect(d.state).toBe('duel');
    const track = t.lastTrack();
    expect(track.id).toBe('mus_duel_moonlit');
    expect(track.t0).toBeCloseTo(r1);
    t.run(30);
    t.h.wins = [1, 0];
    t.emit('roundEnd', { winner: player, reason: 'ko' });
    expect(t.stingCount('sting_round_won')).toBe(1);
    expect(engine.ducks.get('roundEnd')?.db).toBe(-9);
    t.run(3);
    t.emit('roundIntro', { round: 2 });
    expect(t.stingCount('sting_match_point')).toBe(1);
    t.run(5.4);
    t.emit('roundStart', { round: 2 });
    expect(engine.ducks.has('roundEnd')).toBe(false);
    expect(t.lastTrack()).toBe(track);
    t.run(30);
    t.h.wins = [1, 1];
    t.emit('roundEnd', { winner: rival, reason: 'time' });
    expect(t.stingCount('sting_time_up')).toBe(1);
    expect(engine.playsOf('sting_round_lost')[0].opts.when).toBeCloseTo(engine.now() + 2);
    t.run(3);
    t.emit('roundIntro', { round: 3 });
    expect(t.stingCount('sting_final_round')).toBe(1);
    t.run(5.4);
    const r3 = engine.now();
    t.emit('roundStart', { round: 3 });
    expect(d.state).toBe('duel_final_round');
    const bar = (4 * 60) / 132;
    const expected = track.t0 + Math.ceil((r3 + 0.1 - track.t0) / bar) * bar; // the next bar ≥ 0.1 s ahead
    expect(d.processing).toBe('none'); // not until (just before) the bar line
    t.run(expected - r3 - 0.2);
    expect(d.processing).toBe('none');
    t.run(0.25);
    expect(d.processing).toBe('p3');
    const shelf = engine.bus('musicTrack').calls.find((c) => c.method === 'setHighShelf' && c.args[0] === 2.5)!;
    expect(shelf.args[2]).toBeCloseTo(expected); // automation scheduled on the bar line
    expect(shelf.t).toBeLessThan(expected);
    expect(engine.playsOf('sfx_pulse_hit')[0].opts.when).toBeCloseTo(expected);
    expect(t.lastTrack()).toBe(track);
    expectAllInManifest(engine);
  });

  it('sudden death adds urgency on the next bar until the round ends; a drawn match plays sting_draw', () => {
    const t = duelSetup();
    const { engine, d } = t;
    t.run(5.4);
    t.emit('roundStart', { round: 1 });
    t.run(50);
    t.emit('suddenDeath', {});
    expect(t.stingCount('sting_sudden_death')).toBe(1);
    expect(d.modifiers.has('urgency')).toBe(true);
    t.run(2);
    expect(d.processing).toBe('p3');
    t.h.wins = [2, 2];
    t.emit('roundEnd', { winner: null, reason: 'time' });
    expect(d.modifiers.has('urgency')).toBe(false);
    expect(engine.liveVoices().some((v) => v.id === 'mus_duel_moonlit' && v.endTime === Infinity)).toBe(false);
    t.emit('matchEnd', { winner: null });
    expect(d.state).toBe('draw');
    expect(t.stingCount('sting_draw')).toBe(1);
    expect(t.stingCount('sting_defeat')).toBe(0);
  });

  it('low health (AUDIO_SPEC §9): 0.24 enters, 0.28 holds, 0.31 exits; the heartbeat speeds up as health drops', () => {
    const t = duelSetup();
    const { engine, d } = t;
    t.run(5.4);
    t.emit('roundStart', { round: 1 });
    t.h.hp = 0.27;
    t.run(0.1);
    expect(d.modifiers.has('low_health')).toBe(false);
    t.h.hp = 0.24;
    t.run(0.1);
    expect(d.modifiers.has('low_health')).toBe(true);
    expect(engine.ducks.get('lowHealth')).toMatchObject({ bus: 'musicTrack', lowpassHz: 1200, attackMs: 200, releaseMs: 500 });
    const loop = engine.playsOf('sfx_wizard_low_health_loop');
    expect(loop).toHaveLength(1);
    expect(loop[0].opts.loop).toBe(true); // −8 dB is the manifest's
    const rates = () => loop[0].handle!.opsOf('setRate').map((o) => Math.round((o.args[0] as number) * 100) / 100);
    expect(rates()).toEqual([]); // 0.24 is just under the line: still 1×
    t.h.hp = 0.28;
    t.run(0.5);
    expect(d.modifiers.has('low_health')).toBe(true);
    t.h.hp = 0.15;
    t.run(0.2);
    expect(rates()).toEqual([1.1]);
    t.h.hp = 0.05;
    t.run(0.5);
    expect(rates()).toEqual([1.1, 1.25]);
    const n = rates().length;
    t.run(1); // no retune while the step holds
    expect(rates()).toHaveLength(n);
    expect(engine.playsOf('sfx_wizard_low_health_loop')).toHaveLength(1);
    t.h.hp = 0.31;
    t.run(0.1);
    expect(d.modifiers.has('low_health')).toBe(false);
    expect(engine.ducks.has('lowHealth')).toBe(false);
    expect(loop[0].handle!.opsOf('stop')).toHaveLength(1);
    // A KO of the local player clears it too.
    t.h.hp = 0.2;
    t.run(0.1);
    expect(d.modifiers.has('low_health')).toBe(true);
    t.emit('ko', { loser: player, winner: rival });
    expect(d.modifiers.has('low_health')).toBe(false);
  });

  it('ignores the muted attract duel and logs pause', () => {
    const t = setup();
    t.d.screen('menu');
    t.engine.gameplayMuted = true;
    t.emit('roundStart', { round: 1 });
    t.emit('roundEnd', { winner: player, reason: 'ko' });
    expect(t.d.state).toBe('menu');
    expect(t.engine.tracks).toHaveLength(1);
    t.d.setPaused(true);
    expect(t.d.modifiers.has('paused')).toBe(true);
    expect(t.engine.ducks.size).toBe(0); // the pause ducks are the engine's (engine.setPaused)
    t.d.setPaused(false);
    expect(t.d.modifiers.has('paused')).toBe(false);
    expect(t.d.log.filter((e) => e.reason.startsWith('setPaused'))).toHaveLength(2);
  });
});

describe('music director: screens', () => {
  it('reward ducks the menu, plays the spell sting and tag, then lifts; complete plays its sting', () => {
    const t = setup();
    const { engine, d } = t;
    d.screen('menu');
    t.run(1);
    const menu = t.lastTrack();
    d.screen('reward', { spell: 'carpet' });
    expect(d.state).toBe('reward');
    expect(menu.opsOf('setGainDb').at(-1)?.args[0]).toBe(-14);
    expect(engine.playsOf('sting_spell_learned')).toHaveLength(1);
    t.run(1.3);
    expect(engine.playsOf('sfx_reward_carpet_summon')).toHaveLength(1);
    t.run(1);
    expect(menu.opsOf('setGainDb').at(-1)?.args[0]).toBe(-4);
    d.screen('complete');
    expect(d.state).toBe('complete');
    expect(engine.playsOf('sting_gauntlet_complete')).toHaveLength(1);
    expect(t.lastTrack()).toBe(menu);
  });

  it('a newer screen cancels pending changes; story muffles the same track', () => {
    const t = setup();
    const { engine, d } = t;
    d.screen('menu');
    d.screen('reward', { spell: 'vape' });
    d.screen('story');
    t.run(3);
    expect(engine.playsOf('sfx_reward_vape_drop')).toHaveLength(0);
    expect(engine.bus('musicTrack').calls.at(-1)).toMatchObject({ method: 'setLowpass', args: [2500, 1000, undefined] });
    expect(engine.tracks).toHaveLength(1);
    expect(t.lastTrack()).toBeInstanceOf(FakeTrack);
  });
});

describe('music director: files still loading', () => {
  const started = (t: ReturnType<typeof setup>, id: string) => t.engine.playsOf(id).filter((p) => p.handle);

  it('retries a boss theme that was not decoded at roundStart and joins its grid on a later bar', () => {
    const t = setup();
    const base = 'mus_boss_sahil_base';
    t.engine.refuse.add(base);
    const at = intoBossFight(t, SAHIL);
    expect(t.d.state).toBe('boss_p1');
    expect(started(t, base)).toHaveLength(0);
    t.run(1);
    expect(started(t, base)).toHaveLength(0);
    t.engine.refuse.delete(base);
    t.run(0.3);
    const [late] = started(t, base);
    expect(late).toBeDefined();
    const track = late.handle as FakeTrack;
    const bar = (60 / MUSIC_META[base].bpm) * MUSIC_META[base].beatsPerBar;
    // Bar 0 stays where "Duel!" put it: the track enters on a later bar line, offset to match, with a short fade.
    expect(track.t0).toBeCloseTo(at);
    expect(((track.startTime - at) / bar) % 1).toBeCloseTo(0);
    expect(track.startTime).toBeGreaterThan(at + 1);
    expect(track.trackOpts.fadeInMs).toBe(150);
    expect(t.d.trackId).toBe(base);
    t.run(2);
    expect(started(t, base)).toHaveLength(1);
  });

  it('a state change cancels a track still waiting to load', () => {
    const t = setup();
    t.h.single = false;
    t.h.roundsToWin = 2;
    t.d.screen('menu');
    t.run(1);
    t.d.matchBegin({ mode: 'quick', boss: null, staffs: [] });
    t.run(5);
    t.engine.refuse.add('mus_duel_moonlit');
    t.emit('roundStart', { round: 1 });
    t.run(0.5);
    expect(started(t, 'mus_duel_moonlit')).toHaveLength(0);
    t.d.screen('menu');
    t.engine.refuse.delete('mus_duel_moonlit');
    t.run(2);
    expect(started(t, 'mus_duel_moonlit')).toHaveLength(0);
    expect(t.d.trackId).toBe('mus_menu');
  });

  it('retries a stinger for 0.3 s, then drops it', () => {
    const t = setup();
    t.h.single = false;
    t.h.roundsToWin = 2;
    t.d.screen('menu');
    t.run(1);
    t.d.matchBegin({ mode: 'quick', boss: null, staffs: [] });
    t.run(5);
    t.emit('roundStart', { round: 1 });
    t.run(2);
    t.engine.refuse.add('sting_round_intro');
    t.emit('roundIntro', { round: 2 });
    t.run(0.15);
    t.engine.refuse.delete('sting_round_intro');
    t.run(0.1);
    expect(started(t, 'sting_round_intro')).toHaveLength(1);

    t.engine.refuse.add('sting_round_intro');
    t.emit('roundIntro', { round: 3 });
    t.run(0.4);
    t.engine.refuse.delete('sting_round_intro');
    t.run(0.5);
    expect(started(t, 'sting_round_intro')).toHaveLength(1);
  });
});

describe('director ids', () => {
  it('every id the director exports is in the manifest', () => {
    for (const id of [...IDS, ...STING_IDS, ...GAUNTLET_IDS]) expect(MANIFEST.has(id), id).toBe(true);
  });
});

export type { MusicDirectorDev };
