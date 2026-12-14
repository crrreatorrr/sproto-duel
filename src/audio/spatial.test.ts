// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AUDIO_CONFIG } from './audioConfig';
import { Spatializer, airCutoff, dopplerFactor, listenerFromMatrix, ownPan, presetGainDb } from './spatial';
import { FakeAudioContext, type FakePannerNode, type FakeStereoPannerNode } from './testing/fakeAudio';
import { entry, flush, makeHarness } from './testing/engineHarness';

describe('listener', () => {
  it('takes position, forward (−Z) and up (Y) from the camera matrix', () => {
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(1, 2, 3);
    cam.lookAt(1, 2, -10);
    cam.updateMatrixWorld();
    const l = listenerFromMatrix(cam.matrixWorld.elements);
    expect(l.pos).toEqual({ x: 1, y: 2, z: 3 });
    expect(l.forward.z).toBeCloseTo(-1);
    expect(l.up.y).toBeCloseTo(1);
    cam.lookAt(10, 2, 3);
    cam.updateMatrixWorld();
    expect(listenerFromMatrix(cam.matrixWorld.elements).forward.x).toBeCloseTo(1);
  });

  it('writes listener params with smoothing', () => {
    const ctx = new FakeAudioContext();
    const sp = new Spatializer(ctx as unknown as BaseAudioContext, 12);
    sp.setListener({ pos: { x: 5, y: 1, z: 0 }, forward: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } });
    expect(ctx.listener.positionX.callsOf('setTargetAtTime')[0].args).toEqual([5, 0, AUDIO_CONFIG.listenerTau]);
    expect(ctx.listener.forwardX.valueAt(1)).toBeCloseTo(1);
  });
});

describe('presets', () => {
  it('match the §6.3 gains at 10/20/40 m (within the table\'s rounding)', () => {
    const at = (p: Parameters<typeof presetGainDb>[0]) => [10, 20, 40].map((d) => presetGainDb(p, d));
    const near = (got: number[], want: number[]) => got.forEach((g, i) => expect(Math.abs(g - want[i])).toBeLessThan(1.1));
    near(at('combat'), [-3.6, -8.8, -14]);
    near(at('projectile'), [-11.6, -17, -23]);
    near(at('boss'), [-1.2, -6, -11]);
    near(at('world'), [-8.8, -15, -21]);
    near(at('emitter').slice(0, 2), [-17, -23]);
  });

  it('builds panners with the preset settings; one HRTF budget of 8 with a boss reserve', () => {
    const ctx = new FakeAudioContext();
    const sp = new Spatializer(ctx as unknown as BaseAudioContext, AUDIO_CONFIG.hrtfBudget);
    const near = { x: 0, y: 0, z: -5 };
    const nonBoss = AUDIO_CONFIG.hrtfBudget - AUDIO_CONFIG.hrtfBossReserve;
    const chains = Array.from({ length: nonBoss + 1 }, () => sp.create('combat', near)!);
    expect(chains.map((c) => c.hrtf)).toEqual([...Array(nonBoss).fill(true), false]);
    const p0 = ctx.nodesOf<FakePannerNode>('panner')[0];
    expect([p0.distanceModel, p0.refDistance, p0.rolloffFactor]).toEqual(['inverse', 6, 0.75]);
    // Far combat voices are equalpower even with budget left.
    chains[0].release();
    expect(sp.create('combat', { x: 0, y: 0, z: -40 })!.hrtf).toBe(false);
    // Boss voices get the reserved slots, then nothing: never more than 8 HRTF panners.
    const boss = Array.from({ length: AUDIO_CONFIG.hrtfBossMax }, () => sp.create('boss', { x: 0, y: 0, z: -60 })!);
    expect(boss.filter((c) => c.hrtf)).toHaveLength(AUDIO_CONFIG.hrtfBudget - (nonBoss - 1));
    expect(sp.hrtfUsed + sp.hrtfBossUsed).toBeLessThanOrEqual(8);
    expect(sp.create('world', near)!.hrtf).toBe(false);
  });

  it('never more than 8 HRTF panners, however many voices ask', () => {
    const ctx = new FakeAudioContext();
    const sp = new Spatializer(ctx as unknown as BaseAudioContext, AUDIO_CONFIG.hrtfBudget);
    for (let i = 0; i < 30; i++) sp.create(i % 3 === 0 ? 'boss' : 'combat', { x: 0, y: 0, z: -3 }, true);
    expect(ctx.nodesOf<FakePannerNode>('panner').filter((p) => p.panningModel === 'HRTF')).toHaveLength(8);
  });

  it('culls beyond the preset distance and below −40 dB', () => {
    const sp = new Spatializer(new FakeAudioContext() as unknown as BaseAudioContext, 12);
    expect(sp.culled('emitter', { x: 0, y: 0, z: 25 })).toBe(true);
    expect(sp.culled('emitter', { x: 0, y: 0, z: 10 })).toBe(false);
    expect(sp.culled('combat', { x: 0, y: 0, z: 61 })).toBe(true);
    expect(sp.culled('own', { x: 0, y: 0, z: 500 })).toBe(false);
  });

  it('own voices pan by listener-local x, 0.25 wide', () => {
    const l = { pos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } };
    expect(ownPan(l, { x: 3, y: 0, z: 0 })).toBeCloseTo(0.25);
    expect(ownPan(l, { x: -3, y: 0, z: 0 })).toBeCloseTo(-0.25);
    expect(ownPan(l, { x: 0, y: 0, z: -3 })).toBeCloseTo(0);
    const ctx = new FakeAudioContext();
    new Spatializer(ctx as unknown as BaseAudioContext, 12).create('own', { x: 2, y: 0, z: 0 });
    expect(ctx.nodesOf<FakeStereoPannerNode>('stereoPanner')[0].pan.valueAt(0)).toBeCloseTo(0.25);
  });

  it('air absorption and the Doppler clamp', () => {
    expect(airCutoff(5)).toBe(18000);
    expect(airCutoff(50)).toBeCloseTo(5000);
    expect(airCutoff(30)).toBeLessThan(18000);
    expect(dopplerFactor(0)).toBe(1);
    expect(dopplerFactor(-20)).toBeCloseTo(1 + (20 / 343) * 0.5);
    expect(dopplerFactor(-52)).toBeCloseTo(1.06);
    expect(dopplerFactor(-1000)).toBeCloseTo(1.06);
    expect(dopplerFactor(1000)).toBeCloseTo(0.94);
  });
});

describe('follow emitters', () => {
  it('moves the panner each frame and ends the voice when the getter returns null', async () => {
    const h = makeHarness([entry('sfx_loop', { loop: true, spatial: '3d', group: 'enemy' })]);
    await h.ready();
    let p: { x: number; y: number; z: number } | null = { x: 0, y: 0, z: -5 };
    const v = h.engine.play('sfx_loop', { follow: () => p, spatial: 'projectile' })!;
    expect(v).not.toBeNull();
    const panner = h.ctx.nodesOf<FakePannerNode>('panner')[0];
    p = { x: 3, y: 0, z: -5 };
    h.engine.frame(1 / 60);
    expect(panner.positionX.callsOf('setTargetAtTime').at(-1)!.args[0]).toBe(3);
    p = null;
    h.engine.frame(1 / 60);
    h.ctx.advance(0.2);
    await flush();
    expect(v.alive).toBe(false);
    expect(h.engine.voices()).toHaveLength(0);
  });

  it('applies Doppler to a projectile moving toward the listener', async () => {
    const h = makeHarness([entry('sfx_travel', { loop: true, spatial: '3d', group: 'enemy' })]);
    await h.ready();
    let z = -40;
    const v = h.engine.play('sfx_travel', { follow: () => ({ x: 0, y: 0, z }), spatial: 'projectile' });
    expect(v).not.toBeNull();
    for (let i = 0; i < 20; i++) {
      z += 52 / 60;
      h.engine.frame(1 / 60);
    }
    const src = h.ctx.sources[0];
    const last = src.playbackRate.callsOf('setTargetAtTime').at(-1)!.args[0] as number;
    expect(last).toBeGreaterThan(1.03);
    expect(last).toBeLessThanOrEqual(1.06);
  });
});
