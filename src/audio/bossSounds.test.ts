import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Emitter, type GameEvents } from '../core/events';
import type { Game } from '../core/Game';
import type { BossDef, BossFighter, PowerDef } from '../campaign/levels';
import type { Wizard } from '../wizard/Wizard';
import { FakeEngine, busOnFrom } from './testing/fakeEngine';
import { IDS, bindBossSounds, bossScopeIds } from './bossSounds';
import { ALL_GAME_EVENTS } from './eventCoverage';

const manifest = JSON.parse(readFileSync(new URL('./sound_manifest.json', import.meta.url), 'utf8')) as { sounds: { id: string }[] };
const MANIFEST = new Set(manifest.sounds.map((s) => s.id));

type V = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): V => ({ x, y, z });
const wiz = (index: number, side: 0 | 1, pos = v(0, 0, 0)) => ({ index, side, alive: true, pos }) as unknown as Wizard;
const fighter = (id: string, transform: string): BossFighter => ({ id, transform }) as unknown as BossFighter;

interface FakeHazard { active: boolean; id: number; kind: string; power: PowerDef; owner: Wizard; at: V; angle: number; radius: number; index: number }

function setup(o: { fighters?: [string, string][]; ids?: string[]; durations?: Record<string, number> } = {}) {
  const engine = new FakeEngine({ ids: o.ids ?? [...MANIFEST], durations: o.durations, time: 5 });
  const em = new Emitter<GameEvents>();
  const player = wiz(0, 0);
  const bosses = (o.fighters ?? [['sahil', 'bazaar']]).map((_, i) => wiz(i + 1, 1, v(0, 0, 10 + i)));
  const fighters = (o.fighters ?? [['sahil', 'bazaar']]).map(([id, t]) => fighter(id, t));
  const hazards: FakeHazard[] = [];
  const match = { wins: [0, 0], roundsToWin: 1, single: true };
  const game = {
    stagesOf: (w: Wizard) => {
      const i = bosses.indexOf(w);
      return i >= 0 ? { boss: fighters[i] } : null;
    },
    localSeats: [0],
    wizards: [player, ...bosses],
    enemies: bosses,
    spells: { powers: { hazards } },
    match,
  } as unknown as Game;
  const dispose = bindBossSounds(engine, engine.sfx, game, busOnFrom(em));
  const emit = <K extends keyof GameEvents>(k: K, e: GameEvents[K]) => em.emit(k, e);
  const power = (kind: string, name = `${kind} power`) => ({ kind, name }) as unknown as PowerDef;
  const pw = (w: Wizard, p: PowerDef, phase: GameEvents['bossPower']['phase'], hazard = 0, pos = v(1, 0, 1)) =>
    emit('bossPower', { wizard: w, power: p, phase, pos: pos as never, hazard });
  return { engine, em, emit, player, bosses, hazards, match, dispose, power, pw };
}

describe('bossSounds: powers', () => {
  it('plays the signature tell and stops it on the first fire; strike fires duck the music', () => {
    const t = setup();
    const boss = t.bosses[0];
    const strike = t.power('strike', 'Magic Carpet Drop');
    t.pw(boss, strike, 'cast');
    const tell = t.engine.playsOf('sfx_boss_sahil_carpet_drop_tell');
    expect(tell).toHaveLength(1);
    expect(tell[0].opts.follow).toBeTypeOf('function');
    // The tell rides the reticle.
    t.hazards.push({ active: true, id: 3, kind: 'zone', power: strike, owner: boss, at: v(4, 0, 6), angle: 0, radius: 2, index: 0 });
    expect(tell[0].opts.follow!()).toEqual(v(4, 0, 6));
    t.pw(boss, strike, 'lock', 3);
    expect(t.engine.playsOf('sfx_boss_sahil_carpet_drop_lock')).toHaveLength(1);
    expect(tell[0].handle!.opsOf('stop')).toHaveLength(0);
    t.pw(boss, strike, 'fire', 3);
    expect(tell[0].handle!.opsOf('stop')).toHaveLength(1);
    const fire = t.engine.playsOf('sfx_boss_sahil_carpet_drop_impact');
    expect(fire).toHaveLength(1);
    expect(fire[0].opts.duck).toBe('impact');
    // A second piece does not stop anything twice.
    t.pw(boss, strike, 'fire', 3);
    expect(tell[0].handle!.opsOf('stop')).toHaveLength(1);
  });

  it('falls back from the per-fighter id to the per-kind one', () => {
    const ids = [...MANIFEST].filter((id) => id !== 'sfx_boss_sahil_carpet_sweep_tell');
    const t = setup({ ids });
    const sweep = t.power('sweep', 'Carpet Sweep');
    t.pw(t.bosses[0], sweep, 'cast');
    expect(t.engine.playedIds()).toEqual(['sfx_power_sweep_tell']);
    t.pw(t.bosses[0], sweep, 'fire', 9);
    expect(t.engine.playedIds()).toContain('sfx_boss_sahil_carpet_sweep_fire');
    // A power kind the fighter has no signature for, and a non-boss caster: per-kind ids.
    t.pw(t.bosses[0], t.power('cone'), 'cast');
    t.pw(t.player, t.power('flash'), 'cast');
    expect(t.engine.playedIds().slice(-2)).toEqual(['sfx_power_cone_tell', 'sfx_power_flash_tell']);
  });

  it('a sweep follows its beam tip; march steps rise a semitone each', () => {
    const t = setup({ fighters: [['obama', 'shill']] });
    const boss = t.bosses[0];
    const march = t.power('march', 'Green Candles');
    t.hazards.push({ active: true, id: 21, kind: 'zone', power: march, owner: boss, at: v(0, 0, 0), angle: 0, radius: 1.5, index: 2 });
    t.pw(boss, march, 'fire', 21);
    const step = t.engine.playsOf('sfx_boss_pumpdump_green_candles_fire')[0];
    expect(step.opts.rate).toBeCloseTo(Math.pow(2, 2 / 12));
    expect(step.opts.exactPitch).toBe(true);

    const t2 = setup({ fighters: [['agent', 'glitch']] });
    const sweep = t2.power('sweep', 'Suppressing Fire');
    const h: FakeHazard = { active: true, id: 4, kind: 'sweep', power: sweep, owner: t2.bosses[0], at: v(0, 0, 0), angle: Math.PI / 2, radius: 10, index: 0 };
    t2.hazards.push(h);
    t2.pw(t2.bosses[0], sweep, 'fire', 4);
    const fire = t2.engine.playsOf('sfx_boss_agent_suppressing_fire_fire')[0];
    const tip = fire.opts.follow!()!;
    expect(tip.x).toBeCloseTo(10);
    expect(tip.z).toBeCloseTo(0);
  });

  it('the toxic-cloud loop follows its hazard and ends with it', () => {
    const t = setup({ fighters: [['broccoli', 'vape']] });
    const boss = t.bosses[0];
    const cloud = t.power('cloud', 'Hotbox');
    const h: FakeHazard = { active: true, id: 11, kind: 'cloud', power: cloud, owner: boss, at: v(2, 0, 3), angle: 0, radius: 4.2, index: 0 };
    t.hazards.push(h);
    t.pw(boss, cloud, 'cast');
    t.pw(boss, cloud, 'fire', 11);
    expect(t.engine.playsOf('sfx_boss_broccoli_hotbox_fire')).toHaveLength(1);
    const loop = t.engine.playsOf('sfx_boss_broccoli_hotbox_loop');
    expect(loop).toHaveLength(1);
    expect(loop[0].opts.loop).toBe(true);
    const follow = loop[0].opts.follow!;
    expect(follow()).toEqual(v(2, 0, 3));
    h.at.x = 5;
    expect(follow()!.x).toBe(5);
    t.hazards.length = 0;
    expect(follow()).toBeNull();
    // A round end stops loops still playing.
    t.hazards.push({ ...h, id: 12, at: v(0, 0, 0) });
    t.pw(boss, cloud, 'fire', 12);
    const loop2 = t.engine.playsOf('sfx_boss_broccoli_hotbox_loop')[1];
    t.emit('roundEnd', { winner: t.player, reason: 'ko' });
    expect(loop2.handle!.opsOf('stop')).toHaveLength(1);
  });

  it('volleys use the fighter\'s own sound, else the generic one', () => {
    const t = setup({ fighters: [['obama', 'shill'], ['midget', 'tantrum']] });
    t.emit('volley', { wizard: t.bosses[0], name: 'Pump & Dump', count: 4, pos: v(0, 0, 0) as never });
    t.emit('volley', { wizard: t.bosses[1], name: 'Moon Shot', count: 3, pos: v(0, 0, 0) as never });
    t.emit('volley', { wizard: t.player, name: '?', count: 1, pos: v(0, 0, 0) as never });
    expect(t.engine.playedIds()).toEqual(['sfx_boss_pumpdump_volley_pump', 'sfx_boss_pumpdump_volley_moon', 'sfx_boss_volley_tell']);
  });
});

describe('bossSounds: cinematic, deaths', () => {
  it('false burst, slam, count rates and "Fight!"; cues with per-cue fallback', () => {
    const ids = [...MANIFEST].filter((id) => id !== 'sfx_cine_coins');
    const t = setup({ ids });
    const boss = t.bosses[0];
    const beat = (b: GameEvents['bossCinematic']['beat']) => t.emit('bossCinematic', { wizard: boss, boss: fighter('sahil', 'bazaar'), stage: 2, beat: b });
    beat('start');
    expect(t.engine.plays).toHaveLength(0); // the riser is the director's
    beat('preburst');
    expect(t.engine.plays[0]).toMatchObject({ id: 'sfx_boss_sahil_transform_burst', opts: { gainDb: -8, rate: 1.1 } });
    beat('burst');
    expect(t.engine.plays).toHaveLength(1); // the burst hit is the director's
    beat('slam');
    expect(t.engine.playsOf('sfx_boss_sahil_transform_slam')[0].opts.duck).toBe('impact');
    beat('count');
    beat('count');
    beat('count');
    expect(t.engine.playsOf('sting_countdown_tick').map((p) => p.opts.rate)).toEqual([1, 1.12, 1.26]);
    beat('resume');
    expect(t.engine.playsOf('sting_countdown_go')[0].opts.bus).toBe('musicSting');
    t.emit('bossCinematicCue', { wizard: boss, style: 'bazaar', cue: 'whoosh', rate: 0.8 });
    t.emit('bossCinematicCue', { wizard: boss, style: 'bazaar', cue: 'coins', rate: 1 });
    expect(t.engine.playedIds().slice(-2)).toEqual(['sfx_cine_whoosh', 'sfx_cine_whoosh']);
    expect(t.engine.playsOf('sfx_cine_whoosh')[0].opts.rate).toBe(0.8);
  });

  it('a transformation stops that boss\'s tells', () => {
    const t = setup();
    const boss = t.bosses[0];
    t.pw(boss, t.power('barrage', 'Bazaar Rain'), 'cast');
    const tell = t.engine.playsOf('sfx_boss_sahil_bazaar_rain_tell')[0];
    t.emit('bossCinematic', { wizard: boss, boss: fighter('sahil', 'bazaar'), stage: 1, beat: 'start' });
    expect(tell.handle!.opsOf('stop')).toHaveLength(1);
  });

  it('defers the boss death on the final blow (Tinubu waits 0.4 s longer)', () => {
    for (const [id, delay] of [['sahil', 0.2], ['tinubu', 0.6]] as const) {
      const t = setup({ fighters: [[id, id === 'sahil' ? 'bazaar' : 'hellfire']] });
      const boss = t.bosses[0];
      (boss as unknown as { alive: boolean }).alive = false;
      t.match.wins = [1, 0];
      const now = t.engine.now();
      t.emit('ko', { loser: boss, winner: t.player });
      expect(t.engine.plays).toHaveLength(0);
      t.emit('roundEnd', { winner: t.player, reason: 'ko' });
      const death = t.engine.playsOf(`sfx_boss_${id}_death`);
      expect(death).toHaveLength(1);
      expect(death[0].opts.when).toBeCloseTo(now + delay);
      expect(death[0].opts.pos).toEqual(v(0, 0, 10));
    }
  });

  it('double fight: the first boss down plays his death and the partner-down tag at once', () => {
    const t = setup({ fighters: [['obama', 'shill'], ['midget', 'tantrum']] });
    const [obama, midget] = t.bosses;
    (midget as unknown as { alive: boolean }).alive = false;
    t.emit('ko', { loser: midget, winner: t.player });
    expect(t.engine.playedIds()).toEqual(['sfx_boss_pumpdump_death', 'sfx_boss_pumpdump_partner_down']);
    expect(t.engine.plays[0].opts.when).toBeUndefined();
    // The player falling is not a boss death.
    t.emit('ko', { loser: t.player, winner: obama });
    expect(t.engine.plays).toHaveLength(2);
  });

  it('plays the infection drain only for the local player; dispose unsubscribes', () => {
    const t = setup({ fighters: [['tinubu', 'hellfire']] });
    t.emit('infected', { wizard: t.bosses[0], pos: v(0, 0, 0) as never });
    t.emit('infected', { wizard: t.player, pos: v(0, 0, 0) as never });
    expect(t.engine.playedIds()).toEqual(['sfx_boss_tinubu_infection_drain']);
    t.dispose();
    t.emit('infected', { wizard: t.player, pos: v(0, 0, 0) as never });
    expect(t.engine.plays).toHaveLength(1);
  });
});

describe('bossSounds: ids', () => {
  it('IDS and every boss scope are manifest ids; the duo scope covers both fighters and their cues', () => {
    for (const id of IDS) expect(MANIFEST.has(id), id).toBe(true);
    const duo = { id: 'obama', transform: 'shill', partner: { id: 'midget', transform: 'tantrum' } } as unknown as BossDef;
    const scope = bossScopeIds(duo);
    for (const id of scope) expect(MANIFEST.has(id), id).toBe(true);
    expect(scope).toEqual(expect.arrayContaining([
      'mus_boss_pumpdump_base', 'mus_boss_pumpdump_intense', 'sting_boss_pumpdump_intro', 'sfx_pulse_pumpdump',
      'sfx_boss_pumpdump_green_candles_tell', 'sfx_boss_pumpdump_to_the_moon_lock', 'sfx_boss_pumpdump_volley_moon',
      'sfx_boss_pumpdump_partner_down', 'sfx_cine_candle', 'sfx_cine_hop', 'sfx_boss_pumpdump_death',
    ]));
    for (const [id, t] of [['sahil', 'bazaar'], ['broccoli', 'vape'], ['agent', 'glitch'], ['tinubu', 'hellfire']]) {
      const ids = bossScopeIds({ id, transform: t } as unknown as BossDef);
      for (const x of ids) expect(MANIFEST.has(x), x).toBe(true);
      expect(ids).toContain(`sfx_boss_${id}_death`);
    }
  });
});

describe('bossSounds: per-frame soak and robustness', () => {
  it('follow getters run every frame without allocating, and tells do not pile up', () => {
    const t = setup({ fighters: [['agent', 'glitch']] });
    const boss = t.bosses[0];
    const strike = t.power('strike', 'Strike');
    const sweep = t.power('sweep', 'Suppressing Fire');
    t.hazards.push({ active: true, id: 4, kind: 'sweep', power: sweep, owner: boss, at: v(0, 0, 0), angle: 0, radius: 10, index: 0 });
    t.hazards.push({ active: true, id: 5, kind: 'zone', power: strike, owner: boss, at: v(1, 0, 1), angle: 0, radius: 2, index: 0 });
    t.pw(boss, strike, 'cast');
    t.pw(boss, sweep, 'fire', 4);
    const follows = t.engine.plays.map((p) => p.opts.follow).filter((f): f is NonNullable<typeof f> => !!f);
    expect(follows).toHaveLength(2);
    const points = follows.map((f) => f());
    const plays = t.engine.plays.length;
    for (let i = 0; i < 1200; i++) {
      t.hazards[0].angle += 0.01;
      t.hazards[1].at.x += 0.001;
      t.engine.advance(1 / 60);
      follows.forEach((f, j) => expect(f()).toBe(points[j]));
    }
    expect(t.engine.plays.length).toBe(plays);
    // Many casts of one-shot tells that never fire: dead ones are forgotten.
    for (let i = 0; i < 40; i++) {
      t.pw(boss, t.power('cone', `cone ${i}`), 'cast');
      t.engine.run(1.5);
    }
    expect(t.dispose.stats().tells).toBeLessThanOrEqual(2);
    t.emit('roundEnd', { winner: null, reason: 'time' });
    expect(t.dispose.stats()).toEqual({ tells: 0, loops: 0 });
  });

  it('dispose stops every tell and hazard loop', () => {
    const t = setup({ fighters: [['broccoli', 'vape']] });
    const boss = t.bosses[0];
    t.hazards.push({ active: true, id: 7, kind: 'cloud', power: t.power('cloud', 'Hotbox'), owner: boss, at: v(2, 0, 2), angle: 0, radius: 3, index: 0 });
    t.pw(boss, t.power('strike', 'Strike'), 'cast');
    t.pw(boss, t.power('cloud', 'Hotbox'), 'fire', 7);
    const loops = t.engine.plays.filter((p) => p.opts.loop || p.opts.follow);
    expect(loops.map((p) => p.id)).toEqual(['sfx_power_strike_tell', 'sfx_boss_broccoli_hotbox_loop']);
    t.dispose();
    for (const p of loops) expect(p.handle!.opsOf('stop'), p.id).toHaveLength(1);
    expect(t.dispose.stats()).toEqual({ tells: 0, loops: 0 });
  });

  it('never throws on null wizards, missing powers or positions', () => {
    const t = setup();
    for (const k of ALL_GAME_EVENTS) {
      expect(() => t.emit(k, {} as never), k).not.toThrow();
      for (const phase of ['cast', 'lock', 'fire', 'end', 'start', 'preburst', 'slam', 'count', 'resume']) {
        const e = { wizard: null, loser: null, boss: null, power: t.power('strike'), phase, beat: phase, pos: undefined, hazard: 1, cue: 'rise' };
        expect(() => t.emit(k, e as never), k).not.toThrow();
        const own = { ...e, wizard: t.bosses[0], loser: t.bosses[0], boss: { id: 'sahil' } };
        expect(() => t.emit(k, own as never), `${k} ${phase}`).not.toThrow();
      }
    }
    (t.bosses[0] as unknown as { pos: unknown }).pos = undefined;
    t.hazards.push(null as never);
    expect(() => {
      t.emit('ko', { loser: t.bosses[0], winner: t.player });
      t.emit('roundEnd', { winner: t.player, reason: 'ko' });
      t.engine.run(1);
    }).not.toThrow();
  });
});
