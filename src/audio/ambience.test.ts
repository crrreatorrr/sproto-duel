import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { readFileSync } from 'node:fs';
import { Emitter, type GameEvents } from '../core/events';
import type { Game } from '../core/Game';
import type { ArenaShiftDef } from '../campaign/levels';
import { CONFIG } from '../config';
import { FakeEngine, busOnFrom, type FakeVoice } from './testing/fakeEngine';
import {
  AMBIENCE_TUNING, Ambience, BRAZIER_LOOP, IDS, POOL_LOOP, RING_CLOSE, RING_LOOP, SHIFT_RUMBLE, SPRING_HEAL,
  SPRING_LOOP, THEME_SHIFT, VENT_ERUPT, VENT_WARN,
} from './ambience';
import { ALL_GAME_EVENTS } from './eventCoverage';

const A = CONFIG.arena;

function fakeGame() {
  const braziers = Array.from({ length: A.braziers }, (_, i) => {
    const a = ((i + 0.5) / A.braziers) * Math.PI * 2 + Math.PI / A.braziers;
    return new Vector3(Math.sin(a) * (A.wallRadius + 0.45), 2.15, Math.cos(a) * (A.wallRadius + 0.45));
  });
  const arena = {
    theme: 'moonlit',
    fireRadius: A.fireRadius,
    movingCover: [] as { position: Vector3 }[],
    brazierPositions(out: Vector3[] = []) {
      braziers.forEach((b, i) => (out[i] ??= new Vector3()).copy(b));
      return out;
    },
  };
  const shifts = { features: [] as { kind: 'pool' | 'spring' | 'vent'; x: number; z: number }[] };
  const wizards = [{ id: 'p1' }, { id: 'p2' }];
  const game = { arena, shifts, wizards, localSeats: [0], player: wizards[0], match: null, practice: false };
  return { game, braziers, arena, shifts, wizards };
}

function setup(engineOpts: ConstructorParameters<typeof FakeEngine>[0] = {}) {
  const engine = new FakeEngine(engineOpts);
  const em = new Emitter<GameEvents>();
  const g = fakeGame();
  const amb = new Ambience(engine, engine.sfx, g.game as unknown as Game, busOnFrom(em));
  const listen = (x: number, z: number) => {
    engine.listenerState = { ...engine.listenerState, pos: { x, y: 2, z } };
  };
  return { engine, em, amb, listen, ...g };
}

const live = (engine: FakeEngine, id: string) => engine.liveVoices().filter((v) => v.id === id);
const lastOp = (v: FakeVoice, m: 'setGainDb' | 'setPosition' | 'setRate' | 'stop') => v.opsOf(m).at(-1)?.args;

describe('Ambience: beds, themes and screen levels', () => {
  it('a theme change loads its scope, crossfades the bed and unloads the old scope (moonlit stays)', () => {
    const { engine, amb } = setup();
    amb.setMode('menu');
    amb.setTheme('moonlit');
    expect(engine.callsOf('loadScope').map((c) => c.args[0])).toEqual(['arena:moonlit']);
    const moon = amb.bedVoice as FakeVoice;
    expect(moon.id).toBe('amb_moonlit');
    expect(moon.opts.loop).toBe(true);
    expect(moon.opts.gainDb).toBe(-10);

    amb.setTheme('desert');
    expect(engine.callsOf('unloadScope')).toHaveLength(0); // moonlit is pinned (menus)
    expect(lastOp(moon, 'stop')?.[0]).toBe(AMBIENCE_TUNING.bedFadeOutMs);
    expect((amb.bedVoice as FakeVoice).id).toBe('amb_desert');
    const scope = engine.callsOf('loadScope').at(-1)!;
    expect(scope.args[0]).toBe('arena:desert');
    expect(scope.args[1]).toEqual(expect.arrayContaining(['amb_desert', RING_LOOP, BRAZIER_LOOP, THEME_SHIFT.desert.pool]));

    amb.setTheme('volcano');
    expect(engine.callsOf('unloadScope').map((c) => c.args[0])).toEqual(['arena:desert']);
    expect((amb.bedVoice as FakeVoice).id).toBe('amb_volcano');

    // No bed for grove: silence.
    amb.setTheme('grove');
    expect(amb.bedVoice).toBeNull();
    engine.run(2);
    expect(engine.liveVoices().filter((v) => v.id.startsWith('amb_'))).toHaveLength(0);
  });

  it('follows the arena theme on its own', () => {
    const { engine, amb, arena } = setup();
    amb.setMode('menu');
    amb.frame(1 / 60);
    expect(amb.currentTheme).toBe('moonlit');
    arena.theme = 'city';
    amb.frame(1 / 60);
    expect(amb.currentTheme).toBe('city');
    expect(live(engine, 'amb_city')).toHaveLength(1);
  });

  it('levels the bed per screen: menu −10, prefight −6, match 0, results −14, off stops it', () => {
    const { amb } = setup();
    amb.setTheme('desert');
    expect(amb.bedVoice).toBeNull(); // mode off
    amb.setMode('menu');
    const bed = amb.bedVoice as FakeVoice;
    expect(bed.opts.gainDb).toBe(-10);
    amb.setMode('prefight');
    expect(lastOp(bed, 'setGainDb')?.[0]).toBe(-6);
    amb.setMode('match');
    expect(lastOp(bed, 'setGainDb')?.[0]).toBe(0);
    amb.setMode('results');
    expect(lastOp(bed, 'setGainDb')?.[0]).toBe(-14);
    expect(amb.bedVoice).toBe(bed);
    amb.setMode('off');
    expect(bed.opsOf('stop')).toHaveLength(1);
    expect(amb.bedVoice).toBeNull();
  });

  it('setEnabled(false) silences everything; a refused bed is retried', () => {
    const { engine, amb, listen } = setup();
    engine.refuse.add('amb_moonlit');
    amb.setTheme('moonlit');
    amb.setMode('match');
    listen(5, 0);
    expect(amb.bedVoice).toBeNull();
    engine.refuse.delete('amb_moonlit');
    engine.run(AMBIENCE_TUNING.retrySeconds + 0.1);
    amb.frame(1 / 60);
    expect(live(engine, 'amb_moonlit')).toHaveLength(1);
    amb.frame(1 / 60);
    expect(live(engine, RING_LOOP)).toHaveLength(1);
    amb.setEnabled(false);
    engine.run(2);
    expect(engine.liveVoices()).toHaveLength(0);
  });
});

describe('Ambience: fire ring', () => {
  it('sits at the ring point nearest the listener, only in a match', () => {
    const { engine, amb, listen } = setup();
    amb.setTheme('moonlit');
    amb.setMode('menu');
    listen(10, 0);
    amb.frame(1 / 60);
    expect(live(engine, RING_LOOP)).toHaveLength(0);

    amb.setMode('match');
    amb.frame(1 / 60);
    const ring = amb.ringVoice as FakeVoice;
    expect(ring.id).toBe(RING_LOOP);
    expect(ring.opts.loop).toBe(true);
    expect(ring.opts.pos!.x).toBeCloseTo(A.fireRadius);
    expect(ring.opts.pos!.z).toBeCloseTo(0);

    listen(0, -5);
    amb.frame(1 / 60);
    const p = lastOp(ring, 'setPosition')![0] as { x: number; y: number; z: number };
    expect(p.x).toBeCloseTo(0);
    expect(p.z).toBeCloseTo(-A.fireRadius);

    listen(-3, 4);
    amb.frame(1 / 60);
    expect(amb.ringPos.x).toBeCloseTo((-3 / 5) * A.fireRadius);
    expect(amb.ringPos.z).toBeCloseTo((4 / 5) * A.fireRadius);
    // Distance to the emitter = ring radius minus the listener's distance from the centre.
    expect(Math.hypot(amb.ringPos.x + 3, amb.ringPos.z - 4)).toBeCloseTo(A.fireRadius - 5);

    amb.setMode('results');
    expect(ring.opsOf('stop')).toHaveLength(1);
  });

  it('swells as the ring closes, plus a decaying swell and the close sound on suddenDeath', () => {
    const { engine, em, amb, arena, listen } = setup();
    amb.setTheme('moonlit');
    amb.setMode('match');
    listen(1, 0);
    amb.frame(1 / 60);
    const ring = amb.ringVoice as FakeVoice;
    expect(amb.ringGainDb).toBeCloseTo(0);

    em.emit('suddenDeath', {});
    expect(engine.playsOf(RING_CLOSE)).toHaveLength(1);
    amb.frame(1 / 60);
    expect(amb.ringGainDb).toBeGreaterThan(AMBIENCE_TUNING.swellDb - 0.1);
    expect(lastOp(ring, 'setGainDb')![0]).toBeCloseTo(amb.ringGainDb);

    // Halfway closed, after the swell has decayed: half the closed boost, faster rate.
    arena.fireRadius = (A.fireRadius + A.suddenDeathMinRadius) / 2;
    for (let i = 0; i < 200; i++) amb.frame(1 / 60);
    expect(Math.abs(amb.ringGainDb - AMBIENCE_TUNING.ringClosedDb / 2)).toBeLessThan(0.1);
    expect(lastOp(ring, 'setRate')![0]).toBeCloseTo(1 + (AMBIENCE_TUNING.ringClosedRate - 1) / 2, 2);

    arena.fireRadius = A.suddenDeathMinRadius;
    em.emit('fightCap', {});
    amb.frame(1 / 60);
    expect(engine.playsOf(RING_CLOSE)).toHaveLength(2);
    expect(amb.ringGainDb).toBeCloseTo(AMBIENCE_TUNING.ringClosedDb + AMBIENCE_TUNING.swellDb, 0);
  });

  it('the menus attract duel (gameplay muted) gets no close sound', () => {
    const { engine, em, amb } = setup();
    amb.setMode('match');
    engine.gameplayMuted = true;
    em.emit('suddenDeath', {});
    expect(engine.playsOf(RING_CLOSE)).toHaveLength(0);
  });
});

describe('Ambience: braziers and shift layers', () => {
  it('plays the nearest braziers only, and swaps them as the listener moves', () => {
    const { engine, amb, braziers, listen } = setup();
    amb.setMode('match');
    const near = (x: number, z: number) => [...braziers.keys()]
      .sort((a, b) => Math.hypot(braziers[a].x - x, braziers[a].z - z) - Math.hypot(braziers[b].x - x, braziers[b].z - z))
      .slice(0, AMBIENCE_TUNING.braziers);
    const playing = () => live(engine, BRAZIER_LOOP).map((v) => braziers.findIndex((b) => b.x === v.opts.pos!.x && b.z === v.opts.pos!.z)).sort();

    listen(braziers[0].x * 0.8, braziers[0].z * 0.8);
    amb.frame(1 / 60);
    expect(live(engine, BRAZIER_LOOP)).toHaveLength(AMBIENCE_TUNING.braziers);
    expect(playing()).toEqual(near(braziers[0].x * 0.8, braziers[0].z * 0.8).sort());
    expect(live(engine, BRAZIER_LOOP).every((v) => v.opts.loop && v.opts.spatial === 'emitter')).toBe(true);

    listen(braziers[5].x * 0.8, braziers[5].z * 0.8);
    amb.frame(1 / 60);
    engine.run(1);
    expect(playing()).toEqual(near(braziers[5].x * 0.8, braziers[5].z * 0.8).sort());
    expect(live(engine, BRAZIER_LOOP)).toHaveLength(AMBIENCE_TUNING.braziers);
  });

  it('pools (the boss arena\'s own loop), springs, rumble, vents and spring heals', () => {
    const { engine, em, amb, arena, shifts, wizards, listen } = setup();
    arena.theme = 'desert';
    amb.setTheme('desert');
    amb.setMode('match');
    listen(0, 0);
    shifts.features.push(
      { kind: 'pool', x: 3, z: 0 }, { kind: 'pool', x: -3, z: 0 }, { kind: 'pool', x: 0, z: 3 }, { kind: 'pool', x: 0, z: -20 },
      { kind: 'spring', x: 5, z: 5 }, { kind: 'vent', x: 8, z: 8 },
    );
    em.emit('arenaShift', { stage: 1, shift: {} as ArenaShiftDef });
    expect(engine.playsOf(SHIFT_RUMBLE)).toHaveLength(1);
    expect(engine.playsOf(RING_CLOSE)).toHaveLength(1);
    amb.frame(1 / 60);
    const pools = live(engine, THEME_SHIFT.desert.pool);
    expect(pools).toHaveLength(AMBIENCE_TUNING.pools);
    expect(pools.some((v) => v.opts.pos!.z === -20)).toBe(false);
    expect(live(engine, SPRING_LOOP)).toHaveLength(1);

    const pos = new Vector3(8, 0, 8);
    em.emit('ventWarn', { pos, color: 0 });
    em.emit('ventErupt', { pos, color: 0 });
    expect(engine.playsOf(VENT_WARN)[0].opts.pos).toBe(pos);
    expect(engine.playsOf(THEME_SHIFT.desert.erupt)).toHaveLength(1);

    em.emit('springHeal', { wizard: wizards[1] as never, amount: 4, pos });
    expect(engine.playsOf(SPRING_HEAL)).toHaveLength(0);
    em.emit('springHeal', { wizard: wizards[0] as never, amount: 4, pos });
    expect(engine.playsOf(SPRING_HEAL)).toHaveLength(1);

    // Features cleared (new round): their loops fade.
    shifts.features.length = 0;
    amb.frame(1 / 60);
    engine.run(1);
    expect(live(engine, THEME_SHIFT.desert.pool)).toHaveLength(0);
    expect(live(engine, SPRING_LOOP)).toHaveLength(0);
  });

  it('moonlit has no arena layers of its own: generic pool loop and vent erupt', () => {
    const { engine, em, amb, shifts } = setup();
    amb.setTheme('moonlit');
    amb.setMode('match');
    shifts.features.push({ kind: 'pool', x: 1, z: 1 });
    amb.frame(1 / 60);
    expect(live(engine, POOL_LOOP)).toHaveLength(1);
    em.emit('ventErupt', { pos: new Vector3(), color: 0 });
    expect(engine.playsOf(VENT_ERUPT)).toHaveLength(1);
  });

  it('void: a sliding block sounds while it moves', () => {
    const { engine, amb, arena } = setup();
    arena.theme = 'void';
    const block = { position: new Vector3(4, 0, 0) };
    arena.movingCover.push(block);
    amb.setMode('match');
    amb.frame(1 / 60);
    expect(live(engine, 'sfx_boss_pumpdump_block_slide_loop')).toHaveLength(0);
    for (let i = 0; i < 10; i++) {
      block.position.x += 0.05;
      amb.frame(1 / 60);
    }
    expect(live(engine, 'sfx_boss_pumpdump_block_slide_loop')).toHaveLength(1);
    for (let i = 0; i < 30; i++) amb.frame(1 / 60);
    engine.run(1);
    expect(live(engine, 'sfx_boss_pumpdump_block_slide_loop')).toHaveLength(0);
  });
});

describe('Ambience ids', () => {
  it('every id it can request is in the manifest', () => {
    const manifest = JSON.parse(readFileSync(new URL('./sound_manifest.json', import.meta.url), 'utf8')) as { sounds: { id: string }[] };
    const known = new Set(manifest.sounds.map((s) => s.id));
    const amb = setup().amb;
    const all = new Set([...IDS, ...['moonlit', 'desert', 'void', 'city', 'office', 'volcano', 'grove', 'glacier'].flatMap((t) => amb.scopeIds(t))]);
    expect([...all].filter((id) => !known.has(id))).toEqual([]);
  });
});

describe('Ambience: per-frame soak and robustness', () => {
  it('a long match with every emitter: no new voices, no repositioning while still, flat state', () => {
    const { engine, amb, arena, shifts, listen } = setup();
    arena.theme = 'void';
    amb.setMode('match');
    listen(1, 1);
    shifts.features.push({ kind: 'pool', x: 3, z: 0 }, { kind: 'pool', x: -3, z: 0 }, { kind: 'spring', x: 5, z: 5 });
    for (let i = 0; i < 5; i++) shifts.features.push({ kind: 'pool', x: 10 + i, z: 10 });
    const block = { position: new Vector3(4, 0, 0) };
    arena.movingCover.push(block);
    const step = () => {
      engine.advance(1 / 60);
      amb.frame(1 / 60);
    };
    for (let i = 0; i < 10; i++) {
      block.position.x += 0.05;
      step();
    }
    const plays = engine.plays.length;
    const liveCount = engine.liveVoices().length;
    const sizes = () => [amb.braziers.size, amb.pools.size, amb.springs.size, amb.movers.size];
    const before = sizes();
    expect(before).toEqual([AMBIENCE_TUNING.braziers, AMBIENCE_TUNING.pools, 1, 1]);
    const MOVER = 'sfx_boss_pumpdump_block_slide_loop';
    const moved = () => engine.liveVoices().filter((v) => v.id !== MOVER).reduce((n, v) => n + v.opsOf('setPosition').length, 0);
    const movedBefore = moved();
    for (let i = 0; i < 1200; i++) {
      block.position.x += i % 2 ? 0.05 : -0.05; // keeps sliding
      step();
    }
    expect(engine.plays.length).toBe(plays);
    expect(engine.liveVoices().length).toBe(liveCount);
    expect(sizes()).toEqual(before);
    // Only the sliding block moves: still emitters and the ring (listener still) are never re-placed.
    const ring = amb.ringVoice as FakeVoice;
    expect(ring.opsOf('setPosition')).toHaveLength(0);
    expect(moved()).toBe(movedBefore);
    expect(live(engine, MOVER)[0].opsOf('setPosition').length).toBeGreaterThan(1000);
    // Everything ends with the match.
    amb.setMode('results');
    engine.run(2);
    expect(sizes()).toEqual([0, 0, 0, 0]);
    expect(engine.liveVoices().filter((v) => v.id !== 'amb_void')).toHaveLength(0);
    amb.dispose();
    engine.run(2);
    expect(engine.liveVoices()).toHaveLength(0);
  });

  it('keeps the nearest emitters as the listener circles, with no stale voices', () => {
    const { engine, amb, braziers, listen } = setup();
    amb.setMode('match');
    for (let i = 0; i < 720; i++) {
      const a = (i / 720) * Math.PI * 4;
      listen(Math.sin(a) * 10, Math.cos(a) * 10);
      engine.advance(1 / 60);
      amb.frame(1 / 60);
      expect(amb.braziers.size).toBe(AMBIENCE_TUNING.braziers);
    }
    engine.run(1);
    expect(live(engine, BRAZIER_LOOP)).toHaveLength(AMBIENCE_TUNING.braziers);
    expect(braziers.length).toBeGreaterThan(AMBIENCE_TUNING.braziers);
  });

  it('never throws on empty events, null features or a missing arena', () => {
    const { em, amb, game, shifts } = setup();
    amb.setMode('match');
    for (const k of ALL_GAME_EVENTS) {
      expect(() => em.emit(k, {} as never), k).not.toThrow();
      expect(() => em.emit(k, { wizard: null, pos: undefined, stage: 1 } as never), k).not.toThrow();
    }
    shifts.features.push(null as never);
    expect(() => amb.frame(1 / 60)).not.toThrow();
    (game as { arena: unknown }).arena = null;
    (game as { shifts: unknown }).shifts = undefined;
    expect(() => amb.frame(1 / 60)).not.toThrow();
  });
});
