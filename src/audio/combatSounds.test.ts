import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Emitter, type GameEvents } from '../core/events';
import type { Game } from '../core/Game';
import type { Wizard } from '../wizard/Wizard';
import { COMBAT_IDS, ID, IDS, bindCombatSounds, footstepId } from './combatSounds';
import { ALL_GAME_EVENTS } from './eventCoverage';
import { FakeEngine, busOnFrom } from './testing/fakeEngine';

/** A plain wizard with the fields combatSounds reads. */
function wiz(side: 0 | 1, extra: Record<string, unknown> = {}) {
  return {
    side, pos: new Vector3(0, 0, side ? -15 : 0), vel: new Vector3(), sizeScale: 1, staff: null, skins: null,
    alive: true, active: true, grounded: true, dodging: false, flying: false, riding: false, sprinting: false, lockedOn: false,
    cast: null as unknown, shieldTime: 0, stunTime: 0, pumpTime: 0, lockTime: 0, breathTime: 0, blinkTime: 0,
    blinkFrom: new Vector3(), visual: { stepCount: 0 },
    ...extra,
  } as unknown as Wizard & { visual: { stepCount: number }; vel: Vector3; cast: unknown };
}

function setup(opts: { theme?: string; boss?: boolean } = {}) {
  const player = wiz(0, { staff: { id: 'duel_staff_alien_ray' } });
  const enemy = wiz(1);
  const pool: { netId: number; kind: string; skin: string; owner: Wizard; caster: Wizard; group: { position: Vector3 } }[] = [];
  const game = {
    wizards: [player, enemy], localSeats: [0], spells: { pool: { active: pool } }, arena: { theme: opts.theme ?? 'moonlit' },
    boss: opts.boss ? { id: 'sahil' } : null, actionsLocked: false,
  } as unknown as Game;
  const engine = new FakeEngine();
  const bus = new Emitter<GameEvents>();
  const dispose = bindCombatSounds(engine, engine.sfx, game, busOnFrom(bus, () => engine.gameplayMuted));
  const emit = <K extends keyof GameEvents>(k: K, e: GameEvents[K]) => bus.emit(k, e);
  const frame = (n = 1) => {
    for (let i = 0; i < n; i++) engine.advance(1 / 60);
  };
  return { engine, game, player, enemy, pool, emit, frame, dispose };
}

const at = (x = 0, y = 1, z = 0) => new Vector3(x, y, z);

describe('combatSounds: casts', () => {
  it('plays each staff its own bolt cast, own 2D and opponent 3D', () => {
    const t = setup();
    t.emit('cast', { wizard: t.player, spell: 'bolt', pos: at() });
    t.emit('cast', { wizard: t.enemy, spell: 'bolt', pos: at(0, 1, -15) });
    const own = t.engine.playsOf('sfx_staff_alien_ray_cast');
    expect(own).toHaveLength(1);
    expect(own[0].opts).toMatchObject({ spatial: 'own', group: 'player' });
    // No staff: the starter's cast, 3D at the caster with HRTF.
    const opp = t.engine.playsOf('sfx_staff_sproto_cast');
    expect(opp).toHaveLength(1);
    expect(opp[0].opts).toMatchObject({ spatial: 'combat', group: 'enemy', hrtf: true, pos: { x: 0, y: 1, z: -15 } });
  });

  it('leaves object-skinned bolts to skinLaunch, which plays the skin (or the Shooter missile)', () => {
    const t = setup();
    (t.player as { staff: unknown }).staff = { id: 'duel_staff_shooter', boltSkin: 'missile' };
    (t.enemy as { skins: unknown }).skins = { bolt: 'bullet', blast: 'grenade' };
    t.emit('cast', { wizard: t.player, spell: 'bolt', pos: at() });
    t.emit('cast', { wizard: t.enemy, spell: 'bolt', pos: at() });
    t.emit('cast', { wizard: t.enemy, spell: 'blast', pos: at() });
    expect(t.engine.playedIds()).toEqual([]);
    t.emit('skinLaunch', { wizard: t.player, kind: 'bolt', skin: 'missile', pos: at() });
    t.emit('skinLaunch', { wizard: t.enemy, kind: 'bolt', skin: 'bullet', pos: at() });
    t.emit('skinLaunch', { wizard: t.enemy, kind: 'bolt', skin: 'bullet', pos: at() }); // same instant: one sound
    expect(t.engine.playedIds()).toEqual(['sfx_staff_shooter_cast', 'sfx_skin_bullet_launch']);
  });

  it('stops the charge on cast, on castCancel, and when the windup vanishes for 2 frames', () => {
    const t = setup();
    t.emit('castStart', { wizard: t.player, spell: 'blast', pos: at() });
    const charge = t.engine.playsOf(ID.blastWindup)[0];
    expect(charge.opts.spatial).toBe('own');
    t.player.cast = { spell: 'blast', elapsed: 0, duration: 0.16 };
    t.emit('cast', { wizard: t.player, spell: 'blast', pos: at() });
    expect(charge.handle!.opsOf('stop')[0].args[0]).toBe(30);
    expect(t.engine.playsOf(ID.blastCast)).toHaveLength(1);

    // Cancelled windup (bug fix): the charge stops with a short fade.
    t.emit('castStart', { wizard: t.enemy, spell: 'stun', pos: at() });
    const stun = t.engine.playsOf(ID.stunWindup)[0];
    expect(stun.opts).toMatchObject({ spatial: 'combat', group: 'enemy' });
    t.emit('castCancel', { wizard: t.enemy, spell: 'stun' });
    expect(stun.handle!.opsOf('stop')[0].args[0]).toBe(60);
    t.frame(5);
    expect(stun.handle!.alive).toBe(false);

    // No event at all (online guest): the guard stops it after 2 frames without w.cast.
    t.player.cast = { spell: 'ultimate', elapsed: 0, duration: 0.3 };
    t.emit('castStart', { wizard: t.player, spell: 'ultimate', pos: at() });
    const ult = t.engine.playsOf(ID.ultWindup)[0];
    t.frame();
    expect(ult.handle!.opsOf('stop')).toHaveLength(0);
    t.player.cast = null;
    t.frame();
    expect(ult.handle!.opsOf('stop')).toHaveLength(0);
    t.frame();
    expect(ult.handle!.opsOf('stop')).toHaveLength(1);
  });

  it('stops a charge when its caster is stunned or the round ends', () => {
    const t = setup();
    t.emit('castStart', { wizard: t.enemy, spell: 'blast', pos: at() });
    t.emit('stunned', { wizard: t.enemy });
    expect(t.engine.playsOf(ID.blastWindup)[0].handle!.opsOf('stop')).toHaveLength(1);
    t.emit('castStart', { wizard: t.player, spell: 'stun', pos: at() });
    t.emit('roundEnd', { winner: null, reason: 'time' });
    expect(t.engine.playsOf(ID.stunWindup)[0].handle!.opsOf('stop')).toHaveLength(1);
  });

  it('rate-limits noMana and notCharged per local wizard, and skips opponents', () => {
    const t = setup();
    for (let i = 0; i < 4; i++) {
      t.emit('noMana', { wizard: t.player });
      t.emit('noMana', { wizard: t.enemy });
      t.frame(10); // 0.17 s apart, like a held bolt
    }
    expect(t.engine.playsOf(ID.wizardNoMana)).toHaveLength(1);
    t.engine.run(0.7);
    t.emit('noMana', { wizard: t.player });
    expect(t.engine.playsOf(ID.wizardNoMana)).toHaveLength(2);
    t.emit('notCharged', { wizard: t.player });
    t.emit('notCharged', { wizard: t.player });
    expect(t.engine.playsOf(ID.ultNotCharged)).toHaveLength(1);
    expect(t.engine.playsOf(ID.ultNotCharged)[0].opts.pos).toBeUndefined();
  });
});

describe('combatSounds: damage and match end', () => {
  it('plays sfx_hit_immune and no hurt for a 0-damage hit', () => {
    const t = setup();
    t.emit('damage', { target: t.enemy, source: t.player, amount: 0, point: at(0, 1, -15), kind: 'bolt' });
    expect(t.engine.playedIds()).toEqual([ID.hitImmune]);
    expect(t.engine.plays[0].opts.pos).toBeDefined();
  });

  it("does not add the bolt's wizard impact to a 0-damage hit (the sim sends damage, then impact)", () => {
    const t = setup();
    t.emit('damage', { target: t.enemy, source: t.player, amount: 0, point: at(0, 1, -15), kind: 'bolt' });
    t.emit('impact', { pos: at(0, 1, -15), spell: 'bolt', surface: 'wizard' });
    expect(t.engine.playedIds()).toEqual([ID.hitImmune]);
    t.engine.run(0.1);
    t.emit('damage', { target: t.enemy, source: t.player, amount: 10, point: at(0, 1, -15), kind: 'bolt' });
    t.emit('impact', { pos: at(0, 1, -15), spell: 'bolt', surface: 'wizard' });
    expect(t.engine.playedIds().filter((id) => id.includes('impact'))).toHaveLength(1);
  });

  it('splits own hurt (2D) from opponent hurt (3D) with a hit confirm for the attacker', () => {
    const t = setup();
    t.emit('damage', { target: t.player, source: t.enemy, amount: 8, point: at(), kind: 'bolt' });
    const hurt = t.engine.playsOf(ID.wizardHurt);
    expect(hurt).toHaveLength(1);
    expect(hurt[0].opts.pos).toBeUndefined();
    t.emit('damage', { target: t.enemy, source: t.player, amount: 24, point: at(0, 1, -15), kind: 'bolt' });
    t.emit('damage', { target: t.enemy, source: t.player, amount: 24, point: at(0, 1, -15), kind: 'bolt' });
    const opp = t.engine.playsOf(ID.opponentHurt);
    expect(opp).toHaveLength(2);
    expect(opp[0].opts).toMatchObject({ spatial: 'combat', gainDb: 2 });
    const confirm = t.engine.playsOf(ID.hitConfirm);
    expect(confirm).toHaveLength(2);
    expect(confirm[1].opts.rate!).toBeGreaterThan(confirm[0].opts.rate!);
    // Hazard ticks: the light DoT hurt, rate-limited.
    t.emit('damage', { target: t.player, source: null, amount: 2, point: at(), kind: 'toxic' });
    t.emit('damage', { target: t.player, source: null, amount: 2, point: at(), kind: 'toxic' });
    expect(t.engine.playsOf(ID.wizardHurtDot)).toHaveLength(1);
    // Fire ring damage sounds through 'burn', never as a hurt.
    t.emit('damage', { target: t.player, source: null, amount: 5, point: at(), kind: 'fire' });
    expect(t.engine.playsOf(ID.wizardHurt)).toHaveLength(1);
  });

  it('never plays a match stinger: a draw is not a defeat here', () => {
    const t = setup();
    t.emit('roundEnd', { winner: null, reason: 'time' });
    t.emit('matchEnd', { winner: null });
    t.emit('matchEnd', { winner: t.enemy });
    expect(t.engine.playedIds().filter((id) => id.startsWith('sting_'))).toEqual([]);
  });

  it('plays the KO hit only for the KO that ends the round', () => {
    const t = setup();
    (t.enemy as { alive: boolean }).alive = false;
    t.emit('ko', { loser: t.enemy, winner: t.player });
    expect(t.engine.playsOf(ID.opponentKo)).toHaveLength(1);
    const hit = t.engine.playsOf(ID.koHit);
    expect(hit).toHaveLength(1);
    expect(hit[0].opts.group).toBe('focus');
    // A boss's final KO: bossSounds plays the death, combat only the hit.
    const b = setup({ boss: true });
    (b.enemy as { alive: boolean }).alive = false;
    b.emit('ko', { loser: b.enemy, winner: b.player });
    expect(b.engine.playedIds()).toEqual([ID.koHit]);
  });
});

describe('combatSounds: impacts', () => {
  it('attributes a bolt impact to the staff of the projectile that just left the pool', () => {
    const t = setup();
    const moon = wiz(0, { staff: { id: 'duel_staff_moonward' } });
    t.pool.push({ netId: 4, kind: 'bolt', skin: 'orb', owner: moon, caster: moon, group: { position: new Vector3(0, 1, -14) } });
    t.frame();
    t.pool.length = 0;
    t.emit('impact', { pos: at(0, 1, -14.5), spell: 'bolt', surface: 'wizard' });
    expect(t.engine.playedIds()).toEqual(['sfx_staff_moonward_impact']);
    t.emit('impact', { pos: at(30, 1, 0), spell: 'bolt', surface: 'floor' });
    expect(t.engine.playedIds()).toContain(ID.boltFizzle);
  });

  it('plays a bolt-on-cover impact once, and cover hits from anything else', () => {
    const t = setup();
    t.emit('pillarHit', { pos: at(3, 1, 3) });
    t.emit('impact', { pos: at(3, 1, 3), spell: 'bolt', surface: 'pillar' });
    t.frame();
    expect(t.engine.playsOf(ID.boltImpactCover)).toHaveLength(1);
    expect(t.engine.playsOf(ID.coverHit)).toHaveLength(0);
    t.emit('pillarHit', { pos: at(-3, 1, 3) });
    t.frame();
    expect(t.engine.playsOf(ID.coverHit)).toHaveLength(1);
  });

  it('plays a stun beam end only when the beam hit nothing', () => {
    const t = setup();
    t.emit('beam', { wizard: t.player, from: at(), to: at(0, 1, -15) });
    t.emit('impact', { pos: at(0, 1, -15), spell: 'stun', surface: 'wizard' });
    t.emit('stunned', { wizard: t.enemy });
    t.frame();
    expect(t.engine.playsOf(ID.stunBeamEnd)).toHaveLength(0);
    expect(t.engine.playsOf(ID.stunHit)).toHaveLength(1);
    t.emit('beam', { wizard: t.player, from: at(), to: at(20, 1, 0) });
    t.frame();
    expect(t.engine.playsOf(ID.stunBeamEnd)).toHaveLength(1);
  });

  it('swaps the roll for the blink on a Momentum Blink Dash', () => {
    const t = setup();
    (t.player as { blinkTime: number }).blinkTime = 0.2;
    t.emit('dodge', { wizard: t.player });
    t.emit('blink', { wizard: t.player, color: 0, width: 1, dps: 10, life: 1.5 });
    expect(t.engine.playedIds()).toEqual([ID.blink, ID.blinkTrail]);
    t.engine.run(2);
    expect(t.engine.playsOf(ID.blinkTrail)[0].handle!.alive).toBe(false);
  });
});

describe('combatSounds: footsteps and loops', () => {
  it('plays one footstep per step-counter change while walking', () => {
    const t = setup();
    t.player.vel.set(5, 0, 0);
    t.enemy.vel.set(0, 0, 5);
    t.frame();
    for (let i = 0; i < 6; i++) {
      t.player.visual.stepCount++;
      if (i % 2 === 0) t.enemy.visual.stepCount++;
      t.frame(10);
    }
    const steps = t.engine.playsOf('sfx_wizard_footstep_stone');
    const own = steps.filter((s) => s.opts.pos === undefined);
    const opp = steps.filter((s) => s.opts.pos !== undefined);
    expect(own).toHaveLength(6);
    expect(own[0].opts.gainDb).toBe(-8);
    expect(opp).toHaveLength(3);
    expect(opp[0].opts).toMatchObject({ spatial: 'combat', group: 'enemy' });
    // Standing still or airborne: no steps even if the counter moves.
    t.player.vel.set(0, 0, 0);
    t.player.visual.stepCount++;
    t.frame();
    (t.enemy as { grounded: boolean }).grounded = false;
    t.enemy.visual.stepCount++;
    t.frame();
    expect(t.engine.playsOf('sfx_wizard_footstep_stone')).toHaveLength(9);
    // A big jump (look swap) is not a burst of steps.
    t.player.vel.set(5, 0, 0);
    t.player.visual.stepCount += 40;
    t.frame();
    expect(t.engine.playsOf('sfx_wizard_footstep_stone')).toHaveLength(9);
  });

  it('walks on the arena theme surface', () => {
    expect(footstepId('desert')).toBe('sfx_wizard_footstep_sand');
    expect(footstepId('office')).toBe('sfx_wizard_footstep_tile');
    expect(footstepId('void')).toBe('sfx_wizard_footstep_metal');
    expect(footstepId('glacier')).toBe('sfx_wizard_footstep_stone');
    const t = setup({ theme: 'void' });
    t.player.vel.set(5, 0, 0);
    t.frame();
    t.player.visual.stepCount++;
    t.frame();
    expect(t.engine.playedIds()).toEqual(['sfx_wizard_footstep_metal']);
  });

  it('runs the carpet ride loop while riding and the breath loop for the channel', () => {
    const t = setup();
    const p = t.player as unknown as { riding: boolean; breathTime: number };
    t.emit('rewardCast', { wizard: t.player, spell: 'carpet', pos: at() });
    p.riding = true;
    t.frame();
    const ride = t.engine.playsOf(ID.carpetRide)[0];
    expect(ride.opts.loop).toBe(true);
    p.riding = false;
    t.frame();
    expect(ride.handle!.opsOf('stop')).toHaveLength(1);
    t.emit('rewardEnd', { wizard: t.player, spell: 'carpet' });
    expect(t.engine.playsOf(ID.carpetLand)).toHaveLength(1);

    p.breathTime = 2;
    t.emit('rewardCast', { wizard: t.player, spell: 'breath', pos: at() });
    const breath = t.engine.playsOf(ID.breathLoop)[0];
    t.frame(3);
    expect(breath.handle!.opsOf('stop')).toHaveLength(0);
    t.emit('rewardEnd', { wizard: t.player, spell: 'breath' });
    expect(breath.handle!.opsOf('stop')).toHaveLength(1);
    expect(t.engine.playsOf(ID.breathEnd)).toHaveLength(1);
  });

  it('plays Pump and Lock-On end tails when their timers run out', () => {
    const t = setup();
    const p = t.player as unknown as { pumpTime: number; lockTime: number; lockedOn: boolean };
    p.pumpTime = 6;
    p.lockTime = 6;
    t.emit('rewardCast', { wizard: t.player, spell: 'pump', pos: at() });
    t.emit('rewardCast', { wizard: t.player, spell: 'lockon', pos: at() });
    t.frame();
    p.lockedOn = true;
    t.emit('cast', { wizard: t.player, spell: 'bolt', pos: at() });
    expect(t.engine.playsOf(ID.lockonBeep)).toHaveLength(1);
    p.pumpTime = 0;
    p.lockTime = 0;
    t.frame();
    expect(t.engine.playsOf(ID.pumpEnd)).toHaveLength(1);
    expect(t.engine.playsOf(ID.lockonEnd)).toHaveLength(1);
  });

  it('is silent while gameplay is muted and after dispose', () => {
    const t = setup();
    t.engine.gameplayMuted = true;
    t.emit('cast', { wizard: t.player, spell: 'bolt', pos: at() });
    t.frame();
    expect(t.engine.plays).toHaveLength(0);
    t.engine.gameplayMuted = false;
    t.dispose();
    t.emit('cast', { wizard: t.player, spell: 'bolt', pos: at() });
    t.frame();
    expect(t.engine.plays).toHaveLength(0);
  });

  it('requests only manifest ids', () => {
    const m = JSON.parse(readFileSync(new URL('./sound_manifest.json', import.meta.url), 'utf8')) as { sounds: { id: string }[] };
    const known = new Set(m.sounds.map((s) => s.id));
    expect([...IDS, ...COMBAT_IDS].filter((id) => !known.has(id))).toEqual([]);
  });
});

describe('combatSounds: per-frame soak and robustness', () => {
  type Proj = { netId: number; kind: string; skin: string; owner: Wizard; caster: Wizard; group: { position: Vector3 } };

  it('a long steady fight starts no new voices and keeps its tracking state flat', () => {
    const t = setup();
    const p = t.player as unknown as { riding: boolean; breathTime: number; cast: unknown };
    // Loops and a held windup: the carpet ride, the breath channel, an enemy's blast charge.
    t.emit('rewardCast', { wizard: t.player, spell: 'carpet', pos: at() });
    p.riding = true;
    p.breathTime = 1e9;
    t.emit('rewardCast', { wizard: t.player, spell: 'breath', pos: at() });
    (t.enemy as unknown as { cast: unknown }).cast = { spell: 'blast' };
    t.emit('castStart', { wizard: t.enemy, spell: 'blast', pos: at(0, 1, -15) });
    t.pool.push({ netId: 1, kind: 'bolt', skin: 'orb', owner: t.enemy, caster: t.enemy, group: { position: new Vector3(0, 1, -10) } });
    t.frame(120); // one-shots (and the 1 s fake windup) finish; the loops keep going
    const plays = t.engine.plays.length;
    const live = t.engine.liveVoices().length;
    const stats = t.dispose.stats();
    expect(t.engine.liveVoices().map((v) => v.id).sort()).toEqual([ID.breathLoop, ID.carpetRide]);
    const breath = t.engine.playsOf(ID.breathLoop)[0];
    const chest = breath.opts.follow!();
    for (let i = 0; i < 1200; i++) {
      t.pool[0].group.position.z += 0.001;
      t.frame();
    }
    expect(t.engine.plays.length).toBe(plays);
    expect(t.engine.liveVoices().length).toBe(live);
    expect(t.dispose.stats()).toEqual(stats);
    expect(stats).toMatchObject({ charges: 0, wizards: 2, seen: 1, pendingCover: 0, pendingBeams: 0 });
    // The breath follow getter rewrites one object instead of allocating a point per frame.
    expect(breath.opts.follow!()).toBe(chest);
  });

  it('forgets despawned projectiles and dead charges (no growth over many spawns)', () => {
    const t = setup();
    for (let n = 0; n < 300; n++) {
      t.pool.push({ netId: 1000 + n, kind: 'bolt', skin: 'orb', owner: t.enemy, caster: t.enemy, group: { position: new Vector3(0, 1, -n % 15) } } as Proj);
      if (t.pool.length > 4) t.pool.shift();
      t.frame();
      expect(t.dispose.stats().seen).toBe(t.pool.length);
    }
    t.pool.length = 0;
    t.frame();
    expect(t.dispose.stats().seen).toBe(0);
    // Windups that end on their own leave nothing behind.
    for (let n = 0; n < 50; n++) {
      (t.enemy as unknown as { cast: unknown }).cast = n % 2 ? { spell: 'stun' } : null;
      t.emit('castStart', { wizard: t.enemy, spell: 'stun', pos: at(0, 1, -15) });
      t.frame(3);
    }
    t.engine.run(1);
    expect(t.dispose.stats().charges).toBeLessThanOrEqual(1);
  });

  it('stops every loop and charge when gameplay is muted, at roundEnd and on dispose', () => {
    const t = setup();
    const p = t.player as unknown as { riding: boolean; breathTime: number };
    const start = () => {
      p.riding = true;
      p.breathTime = 5;
      t.emit('rewardCast', { wizard: t.player, spell: 'breath', pos: at() });
      t.emit('rewardCast', { wizard: t.player, spell: 'vape', pos: at() });
      t.emit('ticketSpawn', { id: 1, pos: at(2, 1, 2) });
      t.emit('castStart', { wizard: t.player, spell: 'ultimate', pos: at() });
      (t.player as unknown as { cast: unknown }).cast = { spell: 'ultimate' };
      t.frame();
    };
    const settled = () => {
      t.engine.run(1.5);
      return t.engine.liveVoices().filter((v) => v.opts.loop || v.id === ID.ultWindup);
    };
    start();
    expect(settled().length).toBeGreaterThan(0);
    t.emit('roundEnd', { winner: null, reason: 'time' });
    p.riding = false;
    expect(settled()).toEqual([]);
    p.riding = true;
    start();
    t.engine.gameplayMuted = true;
    for (let i = 0; i < 120; i++) t.frame(); // muted frames: cleared once, then nothing to do
    expect(settled()).toEqual([]);
    expect(t.dispose.stats()).toMatchObject({ charges: 0, seen: 0, hover: 0, clouds: 0 });
    t.engine.gameplayMuted = false;
    start();
    t.dispose();
    expect(settled()).toEqual([]);
    const plays = t.engine.plays.length;
    t.frame(10);
    expect(t.engine.plays.length).toBe(plays);
  });

  it('never throws on null wizards, despawned projectiles or a missing pos', () => {
    const t = setup();
    // Every event with an empty payload, then with null actors and no position.
    for (const k of ALL_GAME_EVENTS) {
      expect(() => t.emit(k, {} as never), k).not.toThrow();
      const nulls = { wizard: null, target: null, source: null, loser: null, owner: null, winner: null, pos: undefined, point: undefined, to: undefined };
      for (const spell of ['bolt', 'blast', 'stun', 'ultimate', 'carpet', 'breath', 'vape', 'pump', 'lockon']) {
        expect(() => t.emit(k, { ...nulls, spell, kind: spell, amount: 5, surface: 'wizard', skin: 'bullet', id: 1 } as never), k).not.toThrow();
      }
    }
    // A pool with a null slot and a projectile with no scene object; a null seat; no arena.
    t.pool.push(null as never, { netId: 9, kind: 'bolt', skin: 'orb', owner: null, caster: null, group: null } as never);
    (t.game as unknown as { wizards: unknown[] }).wizards.push(null);
    (t.game as unknown as { arena: unknown }).arena = null;
    expect(() => t.frame(3)).not.toThrow();
    expect(() => t.emit('impact', { pos: at(0, 1, -14), spell: 'bolt', surface: 'wizard' })).not.toThrow();
  });
});
