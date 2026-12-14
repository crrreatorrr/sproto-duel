import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Game } from '../core/Game';
import { ONE } from '../sim-core/fixed';
import type { Wizard } from '../wizard/Wizard';
import { FakeEngine } from './testing/fakeEngine';
import {
  FLYBY, IDS, MAX_TRAVEL_LOOPS, ProjectileVoices, ULT_WAVE_LOOP, travelIdOf,
} from './projectileSounds';

interface FakeProjectile {
  netId: number;
  kind: 'bolt' | 'blast';
  skin: string;
  owner: Wizard;
  caster: Wizard;
  group: { position: { x: number; y: number; z: number } };
}

function setup() {
  const player = { side: 0, staff: { id: 'duel_staff_nobu' } } as unknown as Wizard;
  const enemy = { side: 1, staff: null } as unknown as Wizard;
  const active: FakeProjectile[] = [];
  const waves: { id: number; owner: { index: number }; x: number; z: number; radius: number }[] = [];
  const game = {
    wizards: [player, enemy],
    localSeats: [0],
    spells: { pool: { active } },
    sim: { world: { spells: { waves } }, seats: [player, enemy] },
  } as unknown as Game;
  const engine = new FakeEngine();
  const voices = new ProjectileVoices(engine, engine.sfx, game);
  const spawn = (netId: number, owner: Wizard, x: number, z: number, kind: 'bolt' | 'blast' = 'bolt', skin = 'orb'): FakeProjectile => {
    const p = { netId, kind, skin, owner, caster: owner, group: { position: { x, y: 1.2, z } } };
    active.push(p);
    return p;
  };
  const release = (p: FakeProjectile) => active.splice(active.indexOf(p), 1);
  const frame = () => {
    engine.advance(1 / 60);
    voices.frame(1 / 60);
  };
  return { engine, voices, game, player, enemy, active, waves, spawn, release, frame };
}

describe('ProjectileVoices', () => {
  it('starts a travel loop per netId, follows it and stops it when the id leaves the pool', () => {
    const t = setup();
    const p = t.spawn(7, t.enemy, 0, -20);
    t.frame();
    const plays = t.engine.playsOf('sfx_staff_sproto_travel_loop');
    expect(plays).toHaveLength(1);
    const opts = plays[0].opts;
    expect(opts.loop).toBe(true);
    expect(opts.spatial).toBe('projectile');
    expect(opts.group).toBe('enemy');
    expect(opts.hrtf).toBe(true);
    // The follow getter tracks the projectile's interpolated position.
    p.group.position.z = -10;
    t.frame();
    expect(opts.follow!()).toMatchObject({ x: 0, z: -10 });
    t.release(p);
    t.frame();
    expect(opts.follow!()).toBeNull();
    const voice = plays[0].handle!;
    expect(voice.opsOf('stop')).toHaveLength(1);
    expect(voice.opsOf('stop')[0].args[0]).toBeLessThanOrEqual(80);
  });

  it('swaps the loop when a pooled object comes back with a new netId', () => {
    const t = setup();
    const p = t.spawn(1, t.enemy, 0, -20);
    t.frame();
    const first = t.engine.playsOf('sfx_staff_sproto_travel_loop')[0];
    // Same object, reused for the player's next bolt.
    p.netId = 2;
    p.owner = p.caster = t.player;
    t.frame();
    expect(first.handle!.opsOf('stop')).toHaveLength(1);
    const second = t.engine.playsOf('sfx_staff_nobu_travel_loop');
    expect(second).toHaveLength(1);
    // Own projectiles: player group, under the cast, faded in.
    expect(second[0].opts).toMatchObject({ group: 'player', gainDb: -6, fadeInMs: 120 });
    expect(t.voices.voiceOf(2)).toBe(second[0].handle);
  });

  it('picks the loop by skin, blast and staff', () => {
    const t = setup();
    expect(travelIdOf({ kind: 'bolt', skin: 'bullet', caster: t.enemy })).toBe('sfx_skin_bullet_travel_loop');
    expect(travelIdOf({ kind: 'bolt', skin: 'missile', caster: t.player })).toBe('sfx_staff_shooter_travel_loop');
    expect(travelIdOf({ kind: 'blast', skin: 'orb', caster: t.player })).toBe('sfx_blast_travel_loop');
    expect(travelIdOf({ kind: 'blast', skin: 'pig', caster: t.enemy })).toBe('sfx_skin_pig_travel_loop');
  });

  it('caps the loops to the nearest, and re-ranks as they move', () => {
    const t = setup();
    const list: FakeProjectile[] = [];
    for (let i = 0; i < MAX_TRAVEL_LOOPS + 4; i++) list.push(t.spawn(100 + i, t.enemy, 0, -(5 + i * 3)));
    t.frame();
    // Voices not asked to stop (a culled one fades out over 80 ms).
    const live = () => t.engine.liveVoices().filter((v) => v.id.endsWith('_travel_loop') && v.opsOf('stop').length === 0).length;
    expect(live()).toBe(MAX_TRAVEL_LOOPS);
    // The farthest one is silent; bring it closest and it takes a slot from the then farthest.
    const far = list[list.length - 1];
    expect(t.voices.voiceOf(far.netId)).toBeNull();
    far.group.position.z = -1;
    for (let i = 0; i < 8; i++) t.frame();
    expect(t.voices.voiceOf(far.netId)?.alive).toBe(true);
    expect(live()).toBe(MAX_TRAVEL_LOOPS);
  });

  it('plays one flyby when an opponent projectile passes close to the listener', () => {
    const t = setup();
    const p = t.spawn(5, t.enemy, 0.5, -6);
    for (const z of [-6, -3, -1, 0, 1, 3, 6]) {
      p.group.position.z = z;
      t.frame();
    }
    expect(t.engine.playsOf(FLYBY)).toHaveLength(1);
    expect(t.engine.playsOf(FLYBY)[0].opts).toMatchObject({ hrtf: true, group: 'enemy' });
    // Own projectiles never fly by.
    const own = t.spawn(6, t.player, 0.5, -6);
    for (const z of [-6, -1, 0, 1, 6]) {
      own.group.position.z = z;
      t.frame();
    }
    expect(t.engine.playsOf(FLYBY)).toHaveLength(1);
  });

  it('puts the ult wave loop at the ring point nearest the listener', () => {
    const t = setup();
    t.engine.listenerState.pos = { x: 10, y: 1.6, z: 0 };
    t.waves.push({ id: 3, owner: { index: 1 }, x: 0, z: 0, radius: 4 * ONE });
    t.frame();
    const play = t.engine.playsOf(ULT_WAVE_LOOP)[0];
    expect(play.opts.follow!()).toMatchObject({ x: 4, z: 0 });
    t.waves[0].radius = 8 * ONE;
    t.frame();
    expect(play.opts.follow!()).toMatchObject({ x: 8, z: 0 });
    t.waves.length = 0;
    t.frame();
    expect(play.handle!.opsOf('stop')).toHaveLength(1);
    expect(play.opts.follow!()).toBeNull();
  });

  it('stops everything on stopAll and while gameplay is muted', () => {
    const t = setup();
    t.spawn(1, t.enemy, 0, -10);
    t.frame();
    t.engine.gameplayMuted = true;
    t.frame();
    t.engine.advance(0.1);
    expect(t.engine.liveVoices()).toHaveLength(0);
    expect(t.voices.trackCount).toBe(0);
  });

  it('requests only manifest ids', () => {
    const m = JSON.parse(readFileSync(new URL('./sound_manifest.json', import.meta.url), 'utf8')) as { sounds: { id: string }[] };
    const known = new Set(m.sounds.map((s) => s.id));
    expect(IDS.filter((id) => !known.has(id))).toEqual([]);
  });
});
