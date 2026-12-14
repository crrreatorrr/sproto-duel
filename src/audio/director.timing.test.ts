/**
 * Director timing: the decoded-loop bar grid across wraps, quantised changes (AUDIO_SPEC §9), the
 * runtime intensity of boss stages 2–3 (lookahead pulses, sweep, risers, late intense file),
 * pause/victory stops, the final blow, stinger ducks, error containment and per-frame allocation.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Emitter, type GameEvents } from '../core/events';
import type { BossDef, BossFighter } from '../campaign/levels';
import type { Wizard } from '../wizard/Wizard';
import { FakeEngine, type FakeEngineOptions, type FakeTrack, busOnFrom } from './testing/fakeEngine';
import { createMusicDirector, loopGrid } from './director';
import { DIRECTOR, MUSIC_META } from './musicConfig';
import type { DirectorHost, MatchView, MusicMeta } from './types';

const manifest = JSON.parse(readFileSync(new URL('./sound_manifest.json', import.meta.url), 'utf8')) as { sounds: { id: string }[] };
const MANIFEST = [...new Set(manifest.sounds.map((s) => s.id))];
const INTENSE = MANIFEST.filter((id) => /^mus_boss_.*_intense$/.test(id));

const player = { index: 0, side: 0 } as unknown as Wizard;
const rival = { index: 1, side: 1 } as unknown as Wizard;
const fighter = (id: string): BossFighter => ({ id, transform: 'bazaar' }) as unknown as BossFighter;
const SAHIL = { id: 'sahil' } as unknown as BossDef;
const TINUBU = { id: 'tinubu' } as unknown as BossDef;
const meta = (bpm: number, bars: number, beatsPerBar = 4): MusicMeta => ({ bpm, beatsPerBar, loopBars: bars, loopSeconds: (bars * beatsPerBar * 60) / bpm });

function durations(): Record<string, number> {
  const d: Record<string, number> = {};
  for (const [id, m] of Object.entries(MUSIC_META)) d[id] = m.loopSeconds;
  for (const id of MANIFEST) {
    if (id.endsWith('_transform_riser')) d[id] = 4; // the shared riser is 4.0 s, ending on a hard stop
    else if (id.startsWith('sting_')) d[id] = 2;
  }
  return d;
}

function setup(opts: { intense?: boolean; engine?: FakeEngineOptions } = {}) {
  const ids = opts.intense === false ? MANIFEST.filter((id) => !INTENSE.includes(id)) : MANIFEST;
  const engine = new FakeEngine({ ids, meta: MUSIC_META, durations: durations(), time: 10, ...opts.engine });
  const em = new Emitter<GameEvents>();
  const h = { hp: 1 as number | null, wins: [0, 0] as [number, number], roundsToWin: 1, single: true, furthest: 0, live: true };
  const host: DirectorHost = {
    playerHealth: () => h.hp,
    match: (): MatchView => ({ wins: h.wins, roundsToWin: h.roundsToWin, single: h.single, practice: false, localSide: 0 }),
    furthestStage: () => h.furthest,
    bossesAlive: () => 1,
    cinematicsLive: () => h.live,
    isLocal: (w) => w === player,
  };
  const d = createMusicDirector(engine, host, busOnFrom(em));
  const run = (s: number, step = 1 / 60) => {
    let left = s;
    while (left > 1e-9) {
      const dt = Math.min(step, left);
      engine.advance(dt);
      d.update(dt);
      left -= dt;
    }
  };
  const emit = <K extends keyof GameEvents>(k: K, e: GameEvents[K]) => em.emit(k, e);
  const cine = (beat: GameEvents['bossCinematic']['beat'], stage: number, who = 'sahil') =>
    emit('bossCinematic', { wizard: rival, boss: fighter(who), stage, beat });
  const lastTrack = () => engine.tracks[engine.tracks.length - 1];
  return { engine, em, h, d, run, emit, cine, lastTrack };
}
type T = ReturnType<typeof setup>;

function intoBossFight(t: T, boss: BossDef): number {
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

function intoDuel(t: T): number {
  t.h.single = false;
  t.h.roundsToWin = 2;
  t.d.screen('menu');
  t.run(1);
  t.d.matchBegin({ mode: 'quick', boss: null, staffs: [] });
  t.run(5.4);
  const at = t.engine.now();
  t.emit('roundStart', { round: 1 });
  return at;
}

/** A full cinematic into `stage`, with the shared timeline (count beats 0.3 s apart, resume 0.9 s after the first). */
function transform(t: T, stage: number, onCount?: () => void): void {
  t.cine('start', stage);
  t.run(0.46 * (stage === 2 ? 4.4 : 3.2));
  t.cine('burst', stage);
  t.run(1.5);
  for (let i = 0; i < 3; i++) {
    t.cine('count', stage);
    if (i === 0) onCount?.();
    t.run(0.3);
  }
  t.cine('resume', stage);
}

const whens = (t: T, id: string) => t.engine.playsOf(id).map((p) => p.opts.when!);
const onGrid = (x: number, t0: number, unit: number) => Math.abs((x - t0) / unit - Math.round((x - t0) / unit)) < 1e-6;

afterEach(() => vi.restoreAllMocks());

describe('loopGrid: the decoded length is the bar grid', () => {
  const m = meta(132, 40); // 72.7272… s nominal
  it('uses the decoded length when it is the loop at a slightly different tempo (either side)', () => {
    expect(loopGrid(m, 73.05)!.bar).toBeCloseTo(73.05 / 40, 9);
    expect(loopGrid(m, 72.5)!.bar).toBeCloseTo(72.5 / 40, 9);
    expect(loopGrid(m, 73.05)!.beat).toBeCloseTo(73.05 / 160, 9);
    expect(loopGrid(m, 73.05)!.loop).toBe(73.05);
  });
  it('keeps the nominal grid for a long tail the engine trims, follows a much shorter file, and has none without meta', () => {
    expect(loopGrid(m, 80)!.bar).toBeCloseTo((60 / 132) * 4, 9);
    expect(loopGrid(m, 60)!.bar).toBeCloseTo(60 / 40, 9);
    expect(loopGrid(m, null)!.bar).toBeCloseTo((60 / 132) * 4, 9);
    expect(loopGrid(null, 70)).toBeNull();
  });
});

describe('bar grid across loop wraps (non-integer bpm, decoded length off bpm × bars)', () => {
  // 131.7 BPM nominal (72.893 s for 40 bars), decoded 73.05 s: the bar is 73.05 / 40 = 1.82625 s.
  const M = meta(131.7, 40);
  const DECODED = 73.05;
  const BAR = DECODED / 40;
  const mk = () => setup({ engine: { meta: { ...MUSIC_META, mus_duel_moonlit: M }, durations: { ...durations(), mus_duel_moonlit: DECODED } } });

  it('pulses stay on the decoded grid through three wraps, each line once', () => {
    const t = mk();
    const r1 = intoDuel(t);
    const track = t.lastTrack();
    expect(track.t0).toBeCloseTo(r1);
    t.run(1);
    t.emit('suddenDeath', {}); // urgency: a pulse on every bar from the next bar
    t.run(3 * DECODED + 5, 1 / 30);
    const w = whens(t, 'sfx_pulse_hit');
    expect(w.length).toBeGreaterThan(120);
    for (const x of w) expect(onGrid(x, track.t0, BAR)).toBe(true);
    for (let i = 1; i < w.length; i++) expect(w[i] - w[i - 1]).toBeCloseTo(BAR, 6);
    // Bar 40 is bar 0 of the second pass: the loop point is a grid line.
    expect(w.some((x) => Math.abs(x - (track.t0 + DECODED)) < 1e-6)).toBe(true);
    expect(w.some((x) => Math.abs(x - (track.t0 + 3 * DECODED)) < 1e-6)).toBe(true);
    // The nominal (bpm) grid would be ~0.16 s off by the end of pass three.
    const nominalBar = (60 / 131.7) * 4;
    expect(Math.abs((w.at(-1)! - track.t0) / nominalBar - Math.round((w.at(-1)! - track.t0) / nominalBar))).toBeGreaterThan(0.01);
  });

  it('a quantised change after two wraps lands on the decoded grid, at least 0.1 s ahead', () => {
    const t = mk();
    intoDuel(t);
    const track = t.lastTrack();
    // Run to 0.07 s before a bar line in the third pass: that line is too close, the next one is used.
    const target = track.t0 + 2 * DECODED + 7 * BAR;
    t.run(target - 0.07 - t.engine.now(), 1 / 120);
    t.emit('suddenDeath', {});
    t.run(3);
    const first = whens(t, 'sfx_pulse_hit')[0];
    expect(first).toBeCloseTo(target + BAR, 6);
    const shelf = t.engine.bus('musicTrack').calls.find((c) => c.method === 'setHighShelf' && c.args[0] === 2.5)!;
    expect(shelf.args[2]).toBeCloseTo(target + BAR, 6);
  });

  it('a bar longer than 2.5 s quantises to the next beat', () => {
    const slow = meta(80, 20); // bar 3 s, beat 0.75 s
    const t = setup({ engine: { meta: { ...MUSIC_META, mus_duel_moonlit: slow }, durations: { ...durations(), mus_duel_moonlit: slow.loopSeconds } } });
    intoDuel(t);
    const track = t.lastTrack();
    t.run(1.0); // 1.0 s in: next beat ≥ 0.1 s ahead is 1.5 s
    t.emit('suddenDeath', {});
    t.run(0.6);
    const shelf = t.engine.bus('musicTrack').calls.find((c) => c.method === 'setHighShelf' && c.args[0] === 2.5)!;
    expect(shelf.args[2]).toBeCloseTo(track.t0 + 1.5, 6);
  });

  it('a late start joins the decoded grid with the offset wrapped into the loop', () => {
    const t = mk();
    t.engine.refuse.add('mus_duel_moonlit');
    const r1 = intoDuel(t);
    t.run(2 * DECODED + 1); // the file decodes two passes late
    t.engine.refuse.delete('mus_duel_moonlit');
    t.run(0.3);
    const track = t.lastTrack() as FakeTrack;
    expect(track.id).toBe('mus_duel_moonlit');
    expect(onGrid(track.startTime, r1, BAR)).toBe(true);
    expect(track.trackOpts.offset!).toBeLessThan(DECODED);
    expect(track.trackOpts.offset!).toBeCloseTo((track.startTime - r1) % DECODED, 6);
  });
});

describe('runtime intensity: scheduling', () => {
  it('never stacks pulses: slow updates and a frozen tab skip missed lines instead of catching up', () => {
    const t = setup({ intense: false });
    intoBossFight(t, SAHIL);
    t.h.furthest = 2;
    transform(t, 2);
    const fight = t.engine.now();
    t.run(3, 0.4); // 2.5 fps
    t.engine.time += 5; // a hidden tab: no updates for 5 s
    t.run(2, 1 / 60);
    const plays = t.engine.playsOf('sfx_pulse_sahil').filter((p) => p.opts.when! >= fight - 1e-6);
    // Never scheduled in the past, never twice for one line, always on the 0.5 s beat grid.
    for (const p of plays) expect(p.opts.when!).toBeGreaterThanOrEqual(p.t - 0.002 - 1e-9);
    const w = plays.map((p) => p.opts.when!);
    expect(new Set(w.map((x) => x.toFixed(6))).size).toBe(w.length);
    for (const x of w) expect(onGrid(x, fight, 0.5)).toBe(true);
    // Each update schedules at most what fits in the 150 ms lookahead.
    const perUpdate = new Map<number, number>();
    for (const p of plays) perUpdate.set(p.t, (perUpdate.get(p.t) ?? 0) + 1);
    expect(Math.max(...perUpdate.values())).toBeLessThanOrEqual(1);
    for (const p of plays) expect(p.opts.when! - p.t).toBeLessThanOrEqual(DIRECTOR.lookahead + 1e-9);
  });

  it('re-applying the same step (urgency during stage 3) does not schedule a line twice', () => {
    const t = setup({ intense: false });
    intoBossFight(t, SAHIL);
    t.h.furthest = 2;
    transform(t, 2);
    t.run(1.03);
    t.emit('suddenDeath', {});
    t.run(4);
    const w = whens(t, 'sfx_pulse_sahil');
    expect(new Set(w.map((x) => x.toFixed(6))).size).toBe(w.length);
    expect(t.d.processing).toBe('p3fallback'); // urgency does not downgrade the fallback step
  });

  it('pause stops the pulses, the scheduled ones and the heartbeat; resume rejoins the grid without catch-up', () => {
    const t = setup({ intense: false });
    intoBossFight(t, SAHIL);
    t.h.furthest = 1;
    transform(t, 1);
    const fight = t.engine.now();
    t.h.hp = 0.2;
    t.run(1.42); // the beat at +1.5 is inside the lookahead
    expect(t.d.modifiers.has('low_health')).toBe(true);
    const ahead = t.engine.playsOf('sfx_pulse_sahil').filter((p) => p.opts.when! > t.engine.now());
    expect(ahead.length).toBeGreaterThan(0);
    t.d.setPaused(true);
    for (const p of ahead) expect(p.handle!.opsOf('stop')).toHaveLength(1);
    expect(t.d.modifiers.has('low_health')).toBe(false);
    expect(t.engine.playsOf('sfx_wizard_low_health_loop')[0].handle!.opsOf('stop')).toHaveLength(1);
    const n = t.engine.playsOf('sfx_pulse_sahil').length;
    t.run(3);
    expect(t.engine.playsOf('sfx_pulse_sahil')).toHaveLength(n);
    expect(t.d.modifiers.has('low_health')).toBe(false); // not while paused
    const back = t.engine.now();
    t.d.setPaused(false);
    t.run(1.2);
    const after = t.engine.playsOf('sfx_pulse_sahil').slice(n).map((p) => p.opts.when!);
    expect(after[0]).toBeGreaterThanOrEqual(back);
    expect(after[0] - back).toBeLessThanOrEqual(0.5);
    for (const x of after) expect(onGrid(x, fight, 0.5)).toBe(true);
    expect(t.d.modifiers.has('low_health')).toBe(true); // health is still low
  });
});

describe('runtime intensity: phase changes', () => {
  it('headless evolve into the fallback: a riser ends exactly on the bar line where the intensity starts', () => {
    const t = setup({ intense: false });
    intoBossFight(t, SAHIL);
    t.h.live = false;
    t.run(3.3);
    const base = t.lastTrack();
    const now = t.engine.now();
    const at = base.t0 + Math.ceil((now + 0.1 - base.t0) / 2) * 2;
    t.h.furthest = 1;
    t.emit('bossEvolve', { wizard: rival, boss: fighter('sahil'), stage: 1, from: 0, pos: { x: 0, y: 0, z: 0 } as never });
    expect(t.d.state).toBe('boss_p2');
    expect(t.lastTrack()).toBe(base);
    const riser = t.engine.playsOf('sfx_boss_sahil_transform_riser');
    expect(riser).toHaveLength(1);
    expect(riser[0].handle!.endTime).toBeCloseTo(at, 6); // ends on the downbeat
    expect(onGrid(riser[0].opts.when!, base.t0, 0.5)).toBe(true); // starts on a beat
    expect(riser[0].opts.gainDb).toBe(-6);
    t.run(at - now + 0.6);
    expect(t.d.processing).toBe('p2fallback');
    const lp = t.engine.bus('musicTrack').calls.filter((c) => c.method === 'setLowpass');
    expect(lp.at(-2)!.args).toEqual([7000, 0, at]);
    expect(whens(t, 'sfx_pulse_sahil')[0]).toBeCloseTo(at, 6);
  });

  it('headless evolve onto the intense file: next bar, play offset carried modulo its loop, 0.4 s crossfade', () => {
    const t = setup({ engine: { durations: { ...durations(), mus_boss_broccoli_intense: MUSIC_META.mus_boss_broccoli_intense.loopSeconds } } });
    intoBossFight(t, { id: 'broccoli' } as unknown as BossDef);
    t.h.live = false;
    t.run(80); // past one pass of the 36-bar base loop
    const base = t.lastTrack();
    const bar = (60 / 140) * 4;
    const at = base.t0 + Math.ceil((t.engine.now() + 0.1 - base.t0) / bar) * bar;
    t.h.furthest = 1;
    t.emit('bossEvolve', { wizard: rival, boss: fighter('broccoli'), stage: 1, from: 0, pos: { x: 0, y: 0, z: 0 } as never });
    const intense = t.lastTrack();
    expect(intense.id).toBe('mus_boss_broccoli_intense');
    expect(intense.startTime).toBeCloseTo(at, 6);
    const loop = MUSIC_META.mus_boss_broccoli_intense.loopSeconds; // 40 bars
    expect(intense.trackOpts.offset).toBeCloseTo((at - base.t0) % loop, 6);
    expect(intense.trackOpts.fadeInMs).toBe(400);
    expect(base.opsOf('stop')[0].args[0]).toBe(400);
    expect(base.opsOf('stop')[0].args[1]).toBeCloseTo(at, 6);
  });

  it('cinematic into the fallback: a riser from the first count ends on "Fight!"; none when the intense file is there', () => {
    const t = setup({ intense: false });
    intoBossFight(t, SAHIL);
    t.run(10);
    t.h.furthest = 1;
    let predicted = 0;
    transform(t, 1, () => (predicted = t.engine.now() + 0.9));
    const fight = t.engine.now();
    const risers = t.engine.playsOf('sfx_boss_sahil_transform_riser');
    expect(risers).toHaveLength(2); // into the burst, then into "Fight!"
    expect(risers[1].handle!.endTime).toBeLessThanOrEqual(fight + 0.04 + 1e-6);
    expect(Math.abs(risers[1].handle!.endTime - predicted)).toBeLessThan(0.05);
    expect(t.lastTrack().t0).toBeCloseTo(fight);

    const u = setup();
    intoBossFight(u, SAHIL);
    u.run(10);
    u.h.furthest = 1;
    transform(u, 1);
    expect(u.engine.playsOf('sfx_boss_sahil_transform_riser')).toHaveLength(1);
  });

  it('an intense file that loads later replaces the runtime intensity on the next bar line', () => {
    const ids = MANIFEST.filter((id) => id !== 'mus_boss_sahil_intense');
    const t = setup({ engine: { allLoaded: false } });
    void t.engine.loadScope('match', ids);
    intoBossFight(t, SAHIL);
    t.run(10);
    t.h.furthest = 1;
    transform(t, 1);
    const base = t.lastTrack();
    expect(base.id).toBe('mus_boss_sahil_base');
    expect(t.d.intenseFallback).toBe(true);
    t.run(5.3);
    void t.engine.loadScope('boss:sahil', ['mus_boss_sahil_intense']);
    t.run(0.3);
    const intense = t.lastTrack();
    expect(intense.id).toBe('mus_boss_sahil_intense');
    expect(t.d.intenseFallback).toBe(false);
    const at = intense.startTime;
    expect(onGrid(at, base.t0, 2)).toBe(true);
    expect(base.opsOf('stop').at(-1)!.args[0]).toBe(400);
    expect(base.opsOf('stop').at(-1)!.args[1]).toBeCloseTo(at, 6);
    t.run(4);
    expect(t.d.processing).toBe('none');
    // The base theme's pulses run up to the bar line, none after it.
    const w = whens(t, 'sfx_pulse_sahil');
    expect(w.at(-1)!).toBeLessThan(at - 1e-6);
    expect(w.at(-1)!).toBeGreaterThan(at - 0.6);
  });
});

describe('final blow (AUDIO_SPEC §9 near-silence)', () => {
  function expectNearSilence(t: T, ko: number, holdMs: number, extra = 0) {
    expect(t.engine.ducks.get('finalBlow')).toEqual({ bus: ['musicTrack', 'ambience'], db: -30, attackMs: 10, holdMs, releaseMs: 300 });
    expect(t.engine.ducks.get('finalBlowSfx')).toEqual({ bus: 'sfx', groups: ['enemy', 'boss', 'world'], db: -12, attackMs: 10, holdMs, releaseMs: 300 });
    const sting = t.engine.plays.find((p) => p.id === 'sting_victory')!;
    expect(sting.opts.bus).toBe('musicSting');
    expect(sting.opts.when).toBeCloseTo(ko + 0.6 + extra);
    expect(t.engine.callsOf('duck').filter((c) => c.t >= ko && c.args[0] === 'sting')).toHaveLength(0);
  }

  it('duel: duck, track out at +0.2, the victory sting at +0.6 with no music under it', () => {
    const t = setup();
    intoDuel(t);
    t.run(10);
    t.emit('suddenDeath', {});
    t.run(3);
    const track = t.lastTrack();
    t.h.wins = [2, 1];
    const ko = t.engine.now();
    const ahead = t.engine.playsOf('sfx_pulse_hit').filter((p) => p.opts.when! > ko);
    t.emit('roundEnd', { winner: player, reason: 'ko' });
    expect(t.d.state).toBe('victory');
    expectNearSilence(t, ko, 220);
    expect(track.opsOf('stop')[0].args[1]).toBeCloseTo(ko + 0.2);
    for (const p of ahead) expect(p.handle!.opsOf('stop')).toHaveLength(1);
    const n = t.engine.playsOf('sfx_pulse_hit').length;
    t.run(0.65);
    expect(t.engine.liveVoices().some((v) => v.id.startsWith('mus_'))).toBe(false);
    t.run(2);
    expect(t.engine.playsOf('sfx_pulse_hit')).toHaveLength(n);
    expect(t.engine.liveVoices().some((v) => v.id.startsWith('mus_'))).toBe(false);
    t.emit('matchEnd', { winner: player });
    expect(t.engine.playsOf('sting_victory')).toHaveLength(1);
  });

  it('gauntlet: the stage-3 intensity stops at once; Tinubu holds 0.4 s longer', () => {
    const t = setup({ intense: false });
    intoBossFight(t, TINUBU);
    t.h.furthest = 2;
    transform(t, 2);
    t.run(3.5); // 100 BPM: the beat at +3.6 is inside the lookahead
    const ko = t.engine.now();
    const track = t.lastTrack();
    const ahead = t.engine.playsOf('sfx_pulse_tinubu').filter((p) => p.opts.when! > ko);
    expect(ahead.length).toBeGreaterThan(0);
    t.h.wins = [1, 0];
    t.emit('roundEnd', { winner: player, reason: 'ko' });
    expectNearSilence(t, ko, 620, 0.4);
    expect(track.opsOf('stop')[0].args[1]).toBeCloseTo(ko + 0.6);
    for (const p of ahead) expect(p.handle!.opsOf('stop')).toHaveLength(1);
    const n = t.engine.playsOf('sfx_pulse_tinubu').length + t.engine.playsOf('sfx_pulse_hit').length;
    t.run(3);
    expect(t.engine.playsOf('sfx_pulse_tinubu').length + t.engine.playsOf('sfx_pulse_hit').length).toBe(n);
    expect(t.engine.liveVoices().some((v) => v.id.startsWith('mus_'))).toBe(false);
  });

  it('stingers add no duck of their own (the engine ducks under every musicSting play)', () => {
    const t = setup();
    intoDuel(t);
    t.run(3);
    t.h.wins = [1, 0];
    t.emit('roundEnd', { winner: player, reason: 'ko' });
    expect(t.engine.playsOf('sting_round_won')[0].opts.bus).toBe('musicSting');
    expect(t.engine.ducks.has('sting')).toBe(false);
  });
});

describe('robustness', () => {
  it('never throws: a failing host, engine call or handler logs once and the game goes on', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup();
    intoDuel(t);
    t.h.hp = 0.1;
    const host = t.d as unknown as { host: DirectorHost };
    host.host.playerHealth = () => {
      throw new Error('boom');
    };
    expect(() => t.run(1)).not.toThrow();
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('update.health'))).toHaveLength(1);
    const play = t.engine.play.bind(t.engine);
    vi.spyOn(t.engine, 'play').mockImplementation((id, o) => {
      if (id.startsWith('sting_')) throw new Error('decode');
      return play(id, o);
    });
    t.h.wins = [1, 0];
    expect(() => t.emit('roundEnd', { winner: player, reason: 'ko' })).not.toThrow();
    expect(() => t.d.screen('results')).not.toThrow();
    expect(() => t.run(1)).not.toThrow();
    vi.spyOn(t.engine, 'bus').mockImplementation(() => {
      throw new Error('bus');
    });
    expect(() => t.d.screen('menu')).not.toThrow();
    expect(() => t.d.setPaused(true)).not.toThrow();
    expect(() => t.d.matchBegin({ mode: 'quick', boss: null, staffs: [] })).not.toThrow();
    expect(() => t.d.stop()).not.toThrow();
    expect(() => t.d.dispose()).not.toThrow();
  });

  it('one-shots go through an optional SfxPort (the QA play patch sees them); tracks stay on the engine', () => {
    const engine = new FakeEngine({ ids: MANIFEST, meta: MUSIC_META, durations: durations(), time: 10 });
    const em = new Emitter<GameEvents>();
    const seen: string[] = [];
    const port = { play: (id: string, o?: Parameters<FakeEngine['play']>[1]) => (seen.push(id), engine.play(id, o)) };
    const host: DirectorHost = {
      playerHealth: () => 1, match: () => ({ wins: [0, 0], roundsToWin: 1, single: true, practice: false, localSide: 0 }),
      furthestStage: () => 0, bossesAlive: () => 1, cinematicsLive: () => true, isLocal: (w) => w === player,
    };
    const d = createMusicDirector(engine, host, busOnFrom(em), port);
    d.screen('prefight', { boss: SAHIL });
    d.matchBegin({ mode: 'gauntlet', boss: SAHIL, staffs: [] });
    expect(seen).toEqual(expect.arrayContaining(['sting_boss_sahil_intro', 'sfx_boss_transform_slam']));
    expect(seen.some((id) => id.startsWith('mus_'))).toBe(false);
    expect(engine.tracks.length).toBeGreaterThan(0);
  });

  it('update() allocates no arrays on a busy steady-state frame', () => {
    const t = setup({ intense: false });
    intoBossFight(t, SAHIL);
    t.h.furthest = 2;
    transform(t, 2);
    t.h.hp = 0.1;
    t.run(1);
    t.emit('suddenDeath', {}); // a pending change on the next bar line
    expect(t.d.modifiers.has('low_health')).toBe(true);
    const pulsesBefore = t.engine.playsOf('sfx_pulse_sahil').length;
    const methods = ['filter', 'map', 'slice', 'splice', 'concat', 'flatMap', 'flat', 'reduce', 'forEach'] as const;
    const proto = Array.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const spies = methods.map((m) => vi.spyOn(proto, m));
    const from = vi.spyOn(Array, 'from');
    for (let i = 0; i < 120; i++) {
      t.engine.time += 1 / 60;
      t.d.update(1 / 60);
    }
    const counts = [from.mock.calls.length];
    for (const s of spies) counts.push(s.mock.calls.length);
    for (const s of spies) s.mockRestore();
    from.mockRestore();
    expect(counts.every((n) => n === 0)).toBe(true);
    expect(t.engine.playsOf('sfx_pulse_sahil').length).toBeGreaterThan(pulsesBefore); // the scheduler did run
  });
});
