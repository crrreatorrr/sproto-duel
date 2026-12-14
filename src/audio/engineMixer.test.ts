// @vitest-environment happy-dom
/** Mixer, ducks, voice limits, jitter and node pooling of the real engine over the fake WebAudio. */
import { describe, expect, it } from 'vitest';
import { AUDIO_CONFIG, dbToGain } from './audioConfig';
import { setGain, type EngineVoice } from './engine';
import { FakeAudioContext, type FakeAudioBufferSourceNode, type FakeGainNode, type FakePannerNode } from './testing/fakeAudio';
import { entry, makeHarness } from './testing/engineHarness';

const g = (n: GainNode | undefined) => (n as unknown as FakeGainNode).gain;
const voiceGain = (src: FakeAudioBufferSourceNode) => src.connections[0] as unknown as FakeGainNode;

describe('user volumes', () => {
  it('setBusVolume adds ambience, ui and voice volumes on top of setVolumes', () => {
    const h = makeHarness([]);
    h.engine.unlock();
    h.engine.setVolumes(1, 0.5, 1);
    h.engine.setBusVolume('ambience', 0.5);
    h.engine.setBusVolume('ui', 0.25);
    h.engine.setBusVolume('voice', 0.8);
    const at = (id: Parameters<typeof h.engine.busNodes>[0]) => g(h.engine.busNodes(id)!.out).valueAt(1);
    expect(at('ambience')).toBeCloseTo(dbToGain(AUDIO_CONFIG.buses.ambience) * 0.5 * 0.5, 4);
    expect(at('ui')).toBeCloseTo(dbToGain(AUDIO_CONFIG.buses.ui) * 0.5 * 0.25, 4);
    expect(at('voice')).toBeCloseTo(0.8, 4);
    expect(at('sfx')).toBeCloseTo(0.5, 4);
    // setVolumes leaves the extra volumes alone; bad values are clamped.
    h.engine.setVolumes(1, 1, Number.NaN);
    expect(h.engine.userVolumes()).toMatchObject({ music: 1, ambience: 0.5, ui: 0.25 });
    h.engine.setBusVolume('ui', 7);
    h.engine.setBusVolume('ambience', -1);
    expect(h.engine.userVolumes()).toMatchObject({ ui: 1, ambience: 0 });
    expect(() => h.engine.setBusVolume('nope' as never, 1)).not.toThrow();
  });

  it('volumes set before the context exists apply when it is built', () => {
    const h = makeHarness([]);
    h.engine.setVolumes(0.3, 1, 1);
    h.engine.unlock();
    expect(g(h.engine.busNodes('master')!.out).valueAt(0)).toBeCloseTo(0.3, 4);
  });
});

describe('ducks', () => {
  it('overlapping ducks on one bus take the deepest, never the sum', () => {
    const h = makeHarness([]);
    h.engine.unlock();
    const duck = g(h.engine.busNodes('musicTrack')!.duck);
    h.engine.duck('a', { bus: 'musicTrack', db: -4, attackMs: 30, holdMs: Infinity, releaseMs: 300 });
    h.engine.duck('b', { bus: 'musicTrack', db: -6, attackMs: 30, holdMs: Infinity, releaseMs: 300 });
    h.engine.duck('c', { bus: ['musicTrack', 'ambience'], db: -2, attackMs: 30, holdMs: Infinity, releaseMs: 300 });
    expect(h.engine.duckDepth('musicTrack')).toBe(-6);
    expect(duck.valueAt(2)).toBeCloseTo(dbToGain(-6), 3);
    expect(h.engine.duckDepth('ambience')).toBe(-2);
    h.engine.unduck('b');
    expect(h.engine.duckDepth('musicTrack')).toBe(-4);
    h.engine.unduck('a');
    h.engine.unduck('c');
    expect(h.engine.duckDepth('musicTrack')).toBe(0);
    expect(duck.valueAt(10)).toBeCloseTo(1, 3);
  });

  it('attack glides with the winning duck, release with the leaving one, from the value reached', async () => {
    const h = makeHarness([]);
    h.engine.unlock();
    await Promise.resolve();
    const duck = g(h.engine.busNodes('musicTrack')!.duck);
    h.engine.duck('impact', AUDIO_CONFIG.ducks.impact);
    const att = duck.callsOf('setTargetAtTime').at(-1)!;
    expect(att.args[2]).toBeCloseTo(AUDIO_CONFIG.ducks.impact.attackMs / 3000, 6);
    h.ctx.advance(0.015);
    const before = duck.valueAt(h.ctx.currentTime);
    h.engine.unduck('impact');
    const rel = duck.callsOf('setTargetAtTime').at(-1)!;
    expect(rel.args[2]).toBeCloseTo(AUDIO_CONFIG.ducks.impact.releaseMs / 3000, 6);
    // No jump: the glide starts where the attack had got to.
    expect(duck.callsOf('cancelAndHoldAtTime').length).toBeGreaterThan(0);
    expect(duck.valueAt(h.ctx.currentTime + 1e-6)).toBeCloseTo(before, 4);
    // Never a hard step to the target.
    expect(duck.callsOf('setValueAtTime').some((c) => c.args[0] === dbToGain(-4))).toBe(false);
  });

  it('a 0 ms attack or release still glides (no click)', () => {
    const h = makeHarness([]);
    h.engine.unlock();
    const duck = g(h.engine.busNodes('ambience')!.duck);
    h.engine.duck('snap', { bus: 'ambience', db: -12, attackMs: 0, holdMs: Infinity, releaseMs: 0 });
    expect(duck.callsOf('setTargetAtTime').at(-1)!.args[2]).toBeCloseTo(AUDIO_CONFIG.minDuckRampMs / 3000, 6);
    h.engine.unduck('snap');
    expect(duck.callsOf('setTargetAtTime').at(-1)!.args[2]).toBeCloseTo(AUDIO_CONFIG.minDuckRampMs / 3000, 6);
  });

  it('without cancelAndHoldAtTime (Firefox) a new target still starts from the current value', async () => {
    const ctx = new FakeAudioContext();
    await ctx.resume();
    const node = ctx.createGain();
    (node.gain as unknown as { cancelAndHoldAtTime?: unknown }).cancelAndHoldAtTime = undefined;
    const p = node.gain as unknown as AudioParam;
    setGain(p, 0, 0, 0.1);
    ctx.advance(0.1);
    const mid = node.gain.valueAt(0.1);
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(0.5);
    setGain(p, 1, 0.1, 0.1);
    expect(node.gain.valueAt(0.1 + 1e-6)).toBeCloseTo(mid, 3);
    expect(node.gain.valueAt(2)).toBeCloseTo(1, 3);
    // Non-finite values are ignored rather than thrown.
    ctx.strict = true;
    expect(() => setGain(p, Number.NaN, 0.2, 0.1)).not.toThrow();
  });

  it('finished ducks release on the frame after their hold; the stinger duck holds for the stinger', async () => {
    const h = makeHarness([entry('sting_win', { bus: 'music', group: null })], { durations: { 'sting_win.ogg': 2 } });
    await h.ready();
    expect(h.engine.play('sting_win', { exactPitch: true })).not.toBeNull();
    expect(h.engine.duckDepth('musicTrack')).toBe(AUDIO_CONFIG.ducks.sting.db);
    h.ctx.advance(1.9);
    h.engine.frame(1.9);
    expect(h.engine.duckKeys()).toContain('sting');
    h.ctx.advance(0.2);
    h.engine.frame(0.2);
    expect(h.engine.duckKeys()).not.toContain('sting');
    expect(g(h.engine.busNodes('musicTrack')!.duck).valueAt(10)).toBeCloseTo(1, 3);
  });

  it('final blow: music and ambience −30 dB; enemy, boss and world −12 dB; player and focus untouched', () => {
    const h = makeHarness([]);
    h.engine.unlock();
    const D = AUDIO_CONFIG.ducks;
    h.engine.duck('finalBlow:music', D.finalBlowMusic);
    h.engine.duck('finalBlow:sfx', D.finalBlowSfx);
    expect(h.engine.duckDepth('musicTrack')).toBe(-30);
    expect(h.engine.duckDepth('ambience')).toBe(-30);
    expect(h.engine.duckDepth('sfx')).toBe(0);
    for (const grp of ['enemy', 'boss', 'world'] as const) {
      expect(h.engine.groupDuckDepth(grp)).toBe(-12);
      expect(g(h.engine.groupDuckNode(grp)).valueAt(1)).toBeCloseTo(dbToGain(-12), 3);
    }
    expect(h.engine.groupDuckDepth('player')).toBe(0);
    expect(h.engine.groupDuckDepth('focus')).toBe(0);
    // 10 ms attack + 220 ms hold, then released.
    h.ctx.advance(0.25, true);
    h.engine.frame(0.25);
    expect(h.engine.duckKeys()).toEqual([]);
    expect(h.engine.groupDuckDepth('enemy')).toBe(0);
    expect(g(h.engine.groupDuckNode('enemy')).valueAt(5)).toBeCloseTo(1, 3);
  });
});

describe('voice limits', () => {
  it('50 casts of one id in one frame start one voice', async () => {
    const h = makeHarness([entry('sfx_bolt_cast', { group: 'player', maxInstances: 6 })]);
    await h.ready();
    const got = Array.from({ length: 50 }, () => h.engine.play('sfx_bolt_cast'));
    expect(got.filter(Boolean)).toHaveLength(1);
    expect(h.ctx.sources).toHaveLength(1);
    expect(h.engine.pool.dropped.rate).toBe(49);
  });

  it('spell spam across frames stays within maxInstances', async () => {
    const h = makeHarness([entry('sfx_bolt_cast', { group: 'player', maxInstances: 4 })], { durations: { 'sfx_bolt_cast.ogg': 3 } });
    await h.ready();
    const gains = new Set<FakeGainNode>();
    for (let f = 0; f < 50; f++) {
      const v = h.engine.play('sfx_bolt_cast') as EngineVoice | null;
      if (v) gains.add(v.gainNode as unknown as FakeGainNode);
      h.ctx.advance(1 / 60);
      h.engine.frame(1 / 60);
    }
    expect(h.engine.voices().filter((v) => v.alive)).toHaveLength(4);
    // Stolen voices fade out over the steal fade instead of cutting.
    const fades = [...gains].filter((n) => n.gain.callsOf('setTargetAtTime').some((c) => c.args[0] === 0));
    expect(fades.length).toBeGreaterThan(0);
    for (const n of fades) {
      const c = n.gain.callsOf('setTargetAtTime').find((x) => x.args[0] === 0)!;
      expect(c.args[2]).toBeCloseTo(AUDIO_CONFIG.voices.stealFadeMs / 3000, 6);
    }
  });

  it('a burst of 50 different sounds in one frame respects group, sfx and global caps', async () => {
    const groups = ['player', 'enemy', 'boss', 'world'] as const;
    const ids = Array.from({ length: 50 }, (_, i) => `sfx_burst_${i}`);
    const amb = Array.from({ length: 12 }, (_, i) => `amb_bed_${i}`);
    const h = makeHarness([
      ...ids.map((id, i) => entry(id, { group: groups[i % 4], priority: 50 + (i % 4) * 10 })),
      ...amb.map((id) => entry(id, { bus: 'ambience', group: null, loop: true, priority: 40 })),
    ]);
    await h.ready();
    for (const id of amb) h.engine.play(id);
    for (const id of ids) h.engine.play(id);
    const live = h.engine.voices().filter((v) => h.engine.pool.all().includes(v));
    expect(live.length).toBeLessThanOrEqual(AUDIO_CONFIG.voices.globalCap);
    expect(live.filter((v) => v.bus === 'sfx').length).toBeLessThanOrEqual(AUDIO_CONFIG.voices.sfxCap);
    for (const grp of groups) expect(live.filter((v) => v.group === grp).length).toBeLessThanOrEqual(AUDIO_CONFIG.voices.groups[grp].cap);
    // The lowest priority goes first: the beds (40) were stolen before any sfx.
    expect(live.filter((v) => v.bus === 'ambience').length).toBeLessThan(amb.length);
  });
});

describe('variants and jitter', () => {
  it('pitch and gain jitter come from the manifest and can be switched off', async () => {
    const h = makeHarness([entry('sfx_hit', { pitchJitter: 0.06, gainDb: -3 }), entry('sfx_exact', { pitchJitter: 0 })], {
      engine: { rand: () => 0.999999 },
    });
    await h.ready();
    h.engine.play('sfx_hit');
    const src0 = h.ctx.sources[0];
    expect(src0.playbackRate.valueAt(0)).toBeCloseTo(1.06, 4);
    expect(voiceGain(src0).gain.valueAt(0)).toBeCloseTo(dbToGain(-3 + AUDIO_CONFIG.voices.gainJitterDb), 3);
    h.ctx.advance(0.05);
    h.engine.play('sfx_hit', { exactPitch: true, noGainJitter: true });
    const src1 = h.ctx.sources[1];
    expect(src1.playbackRate.valueAt(1)).toBeCloseTo(1, 6);
    expect(voiceGain(src1).gain.valueAt(1)).toBeCloseTo(dbToGain(-3), 4);
    // pitchJitter 0: exact on both counts.
    h.engine.play('sfx_exact');
    const src2 = h.ctx.sources[2];
    expect(src2.playbackRate.valueAt(1)).toBe(1);
    expect(voiceGain(src2).gain.valueAt(1)).toBeCloseTo(1, 6);
  });

  it('jitter varies from play to play within the manifest range', async () => {
    let seed = 3;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const h = makeHarness([entry('sfx_step', { pitchJitter: 0.03, variants: 3 })], { engine: { rand } });
    await h.ready();
    for (let i = 0; i < 30; i++) {
      h.engine.play('sfx_step');
      h.ctx.advance(0.05);
    }
    const rates = h.ctx.sources.map((s) => s.playbackRate.callsOf('setValueAtTime')[0].args[0] as number);
    expect(new Set(rates.map((r) => r.toFixed(5))).size).toBeGreaterThan(20);
    for (const r of rates) expect(Math.abs(r - 1)).toBeLessThanOrEqual(0.03 + 1e-9);
    // Round-robin variants with no immediate repeat.
    const bufs = h.ctx.sources.map((s) => s.buffer);
    for (let i = 1; i < bufs.length; i++) expect(bufs[i]).not.toBe(bufs[i - 1]);
    expect(new Set(bufs).size).toBe(3);
  });
});

describe('node pooling and per-frame work', () => {
  it('reuses voice gain, panner and filter nodes after voices end', async () => {
    const h = makeHarness([entry('sfx_imp', { spatial: '3d', group: 'enemy' })], { durations: { 'sfx_imp.ogg': 0.1 } });
    await h.ready();
    const created = () => h.ctx.nodes.length;
    h.engine.play('sfx_imp', { pos: { x: 2, y: 0, z: -5 } });
    h.ctx.advance(0.2);
    const after1 = created();
    let last: EngineVoice | null = null;
    for (let i = 0; i < 20; i++) {
      last = h.engine.play('sfx_imp', { pos: { x: i, y: 0, z: -5 } }) as EngineVoice;
      h.ctx.advance(0.2);
    }
    // Only the single-use sources are new.
    expect(created() - after1).toBe(20);
    expect(h.engine.nodes!.reused).toBeGreaterThanOrEqual(60);
    const panners = h.ctx.nodesOf<FakePannerNode>('panner');
    expect(panners).toHaveLength(1);
    expect(panners[0].positionX.valueAt(h.ctx.currentTime)).toBe(19);
    // A reused voice gain starts clean at its new level, not at the old fade.
    expect((last!.gainNode as unknown as FakeGainNode).gain.callsOf('cancelScheduledValues').length).toBeGreaterThan(0);
  });

  it('frame() and setListener keep their objects (no per-frame allocation of state)', async () => {
    const h = makeHarness([entry('sfx_loop', { loop: true, spatial: '3d', group: 'enemy' })]);
    await h.ready();
    const p = { x: 0, y: 0, z: -5 };
    h.engine.play('sfx_loop', { follow: () => p, spatial: 'combat' });
    const L = h.engine.listener();
    const pos = L.pos;
    const nodes = h.ctx.nodes.length;
    for (let i = 0; i < 100; i++) {
      p.x = Math.sin(i);
      h.engine.setListener({ pos: { x: i, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } });
      h.engine.frame(1 / 60);
    }
    expect(h.engine.listener().pos).toBe(pos);
    expect(pos.x).toBe(99);
    expect(h.ctx.nodes.length).toBe(nodes);
  });
});
