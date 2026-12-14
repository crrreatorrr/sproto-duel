// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUDIO_CONFIG, dbToGain } from './audioConfig';
import { resetSharedAudioContext, WebAudioEngine } from './engine';
import { AudioLoader } from './loader';
import { Manifest } from './manifest';
import { FakeAudioContext, installFakeAudio, type FakeDynamicsCompressorNode, type FakeGainNode } from './testing/fakeAudio';
import { entry, flush, makeHarness } from './testing/engineHarness';

const gainAt = (n: GainNode | undefined, t: number) => (n as unknown as FakeGainNode).gain.valueAt(t);

describe('context', () => {
  let uninstall: () => void;
  beforeEach(() => {
    uninstall = installFakeAudio();
    resetSharedAudioContext();
  });
  afterEach(() => {
    uninstall();
    resetSharedAudioContext();
  });

  it('one AudioContext for the page, across repeated unlocks and engines', () => {
    const m = new Manifest({ sounds: [] });
    const deps = { exists: () => false, url: (p: string) => p, fetch: () => Promise.reject(new Error('x')), canPlayType: () => '' };
    const a = new WebAudioEngine(m, new AudioLoader(m, deps), { doc: null, gestures: null });
    const b = new WebAudioEngine(m, new AudioLoader(m, deps), { doc: null, gestures: null });
    expect(a.ready).toBe(false);
    a.unlock();
    a.unlock();
    b.unlock();
    expect(FakeAudioContext.created).toBe(1);
    expect(a.ctx).toBe(b.ctx);
    expect((a.ctx as unknown as FakeAudioContext).options?.latencyHint).toBe('interactive');
    expect(a.ctx?.state).toBe('running');
  });
});

describe('bus graph', () => {
  it('master → mute → hidden → limiter → destination, with the AUDIO_SPEC limiter', () => {
    const h = makeHarness([]);
    h.engine.unlock();
    const lim = h.ctx.nodesOf<FakeDynamicsCompressorNode>('compressor')[0];
    expect(lim.isConnectedTo(h.ctx.destination)).toBe(true);
    expect([lim.threshold.value, lim.knee.value, lim.ratio.value, lim.attack.value, lim.release.value]).toEqual([-6, 0, 8, 0.003, 0.25]);
    // Nothing but the limiter feeds the destination.
    const feeders = h.ctx.nodes.filter((n) => n.isConnectedTo(h.ctx.destination));
    expect(feeders).toEqual([lim]);
    const master = h.engine.busNodes('master')!;
    const sfx = h.engine.busNodes('sfx')!;
    const music = h.engine.busNodes('music')!;
    expect((sfx.out as unknown as FakeGainNode).isConnectedTo(master.in as unknown as FakeGainNode)).toBe(true);
    expect((h.engine.busNodes('musicTrack')!.out as unknown as FakeGainNode).isConnectedTo(music.in as unknown as FakeGainNode)).toBe(true);
    expect((h.engine.busNodes('musicSting')!.out as unknown as FakeGainNode).isConnectedTo(music.in as unknown as FakeGainNode)).toBe(true);
    // Focus skips the sfx duck.
    expect((sfx.focusIn as unknown as FakeGainNode).isConnectedTo(sfx.out as unknown as FakeGainNode)).toBe(true);
  });

  it('sliders and trims map to bus gains; mute keeps slider values', () => {
    const h = makeHarness([]);
    h.engine.unlock();
    h.engine.setVolumes(0.5, 0.8, 0.25);
    const t = 1;
    expect(gainAt(h.engine.busNodes('master')!.out, t)).toBeCloseTo(0.5, 3);
    expect(gainAt(h.engine.busNodes('sfx')!.out, t)).toBeCloseTo(0.8, 3);
    expect(gainAt(h.engine.busNodes('music')!.out, t)).toBeCloseTo(0.25, 3);
    expect(gainAt(h.engine.busNodes('ambience')!.out, t)).toBeCloseTo(0.8 * dbToGain(-4), 3);
    expect(gainAt(h.engine.busNodes('ui')!.out, t)).toBeCloseTo(0.8 * dbToGain(-2), 3);
    h.engine.setMuted(true);
    const mute = h.ctx.nodesOf<FakeGainNode>('gain').find((g) => g.gain.callsOf('setTargetAtTime').some((c) => c.args[0] === 0));
    expect(mute?.gain.valueAt(1)).toBeCloseTo(0, 3);
    expect(gainAt(h.engine.busNodes('master')!.out, t)).toBeCloseTo(0.5, 3);
    h.engine.setMuted(false);
    expect(mute?.gain.valueAt(2)).toBeCloseTo(1, 3);
  });

  it('BusControl drives the musicTrack gain, lowpass and shelf', () => {
    const h = makeHarness([]);
    h.engine.unlock();
    const b = h.engine.bus('musicTrack');
    b.setGainDb(-10);
    b.setLowpass(700, 300);
    b.setHighShelf(2.5);
    const n = h.engine.busNodes('musicTrack')!;
    expect(gainAt(n.in, 0.01)).toBeCloseTo(dbToGain(-10), 4);
    expect((n.lpf as unknown as { frequency: { valueAt(t: number): number } }).frequency.valueAt(2)).toBeCloseTo(700, 0);
    expect((n.shelf as unknown as { gain: { valueAt(t: number): number } }).gain.valueAt(0.01)).toBeCloseTo(2.5);
  });
});

describe('ducks', () => {
  it('deepest duck wins, re-trigger extends the hold, expiry releases', async () => {
    const h = makeHarness([]);
    h.engine.unlock();
    await flush();
    const duck = h.engine.busNodes('musicTrack')!.duck;
    h.engine.duck('impact', AUDIO_CONFIG.ducks.impact);
    h.engine.duck('sting', { ...AUDIO_CONFIG.ducks.sting, holdMs: 100 });
    expect(gainAt(duck, 0.5)).toBeCloseTo(dbToGain(AUDIO_CONFIG.ducks.sting.db), 2);
    // Sting ends first (0.05 + 0.1 s): the impact duck (−4 dB) remains.
    h.ctx.advance(0.2);
    h.engine.frame(0.2);
    expect(h.engine.duckKeys()).toEqual(['impact']);
    expect(gainAt(duck, 0.2 + 2)).toBeCloseTo(dbToGain(-4), 2);
    // Re-trigger at 0.2 s extends impact to 0.2 + 0.28 s.
    h.engine.duck('impact', AUDIO_CONFIG.ducks.impact);
    h.ctx.advance(0.2);
    h.engine.frame(0.2);
    expect(h.engine.duckKeys()).toEqual(['impact']);
    h.ctx.advance(0.2);
    h.engine.frame(0.2);
    expect(h.engine.duckKeys()).toEqual([]);
    expect(gainAt(duck, 5)).toBeCloseTo(1, 2);
  });

  it('a stinger ducks the track for its length; lowpass ducks close the track filter', async () => {
    const h = makeHarness([entry('sting_x', { bus: 'music', group: null, scope: 'match' })], { durations: { 'sting_x.ogg': 2 } });
    await h.ready();
    expect(h.engine.play('sting_x')).not.toBeNull();
    expect(h.engine.duckKeys()).toContain('sting');
    h.engine.unduck('sting');
    h.engine.duck('low', { bus: 'musicTrack', db: -3, attackMs: 150, holdMs: Infinity, releaseMs: 400, lowpassHz: 1200 });
    const lpf = h.engine.busNodes('musicTrack')!.duckLpf as unknown as { frequency: { valueAt(t: number): number } };
    expect(lpf.frequency.valueAt(3)).toBeCloseTo(1200, 0);
  });
});

describe('pause and tab hidden', () => {
  it('pause stops one-shots, keeps loops, skips onFrame; UI still plays', async () => {
    const h = makeHarness([
      entry('sfx_shot', { durations: undefined } as never),
      entry('sfx_loop', { loop: true }),
      entry('ui_click', { bus: 'ui', group: null }),
    ], { durations: { 'sfx_shot.ogg': 3 } });
    await h.ready();
    const shot = h.engine.play('sfx_shot')!;
    const loop = h.engine.play('sfx_loop')!;
    let frames = 0;
    h.engine.onFrame(() => frames++);
    h.engine.setPaused(true);
    h.engine.frame(1 / 60);
    expect(frames).toBe(0);
    h.ctx.advance(0.2);
    expect(shot.alive).toBe(false);
    expect(loop.alive).toBe(true);
    expect(h.engine.play('sfx_shot')).toBeNull();
    expect(h.engine.play('ui_click')).not.toBeNull();
    expect(gainAt(h.engine.busNodes('sfx')!.duck, 1)).toBeCloseTo(0, 3);
    h.engine.setPaused(false);
    h.engine.frame(1 / 60);
    expect(frames).toBe(1);
    expect(gainAt(h.engine.busNodes('sfx')!.duck, 2)).toBeCloseTo(1, 3);
  });

  it('visibilitychange fades out and suspends, then resumes and fades in', async () => {
    vi.useFakeTimers();
    try {
      const listeners: Record<string, () => void> = {};
      const doc = { hidden: false, addEventListener: (t: string, fn: () => void) => (listeners[t] = fn) };
      const h = makeHarness([], { engine: { doc: doc as unknown as Document } });
      h.engine.unlock();
      await vi.advanceTimersByTimeAsync(0);
      doc.hidden = true;
      listeners.visibilitychange();
      await vi.advanceTimersByTimeAsync(100);
      expect(h.ctx.state).toBe('suspended');
      doc.hidden = false;
      listeners.visibilitychange();
      await vi.advanceTimersByTimeAsync(0);
      expect(h.ctx.state).toBe('running');
      expect(h.ctx.stateCalls.slice(-2)).toEqual(['suspend', 'resume']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('play', () => {
  it('returns null before unlock and for unknown ids', async () => {
    const h = makeHarness([entry('sfx_a')]);
    expect(h.engine.play('sfx_a')).toBeNull();
    await h.ready();
    expect(h.engine.play('nope')).toBeNull();
    expect(h.engine.play('sfx_a')).not.toBeNull();
  });

  it('routes by bus and group, applies manifest gain and opts', async () => {
    const h = makeHarness([entry('sfx_boss_x', { group: 'boss', gainDb: -6 })]);
    await h.ready();
    const v = h.engine.play('sfx_boss_x', { gainDb: -3, rate: 1.5, noGainJitter: true })!;
    const src = h.ctx.sources[0];
    expect(src.playbackRate.valueAt(0)).toBeCloseTo(1.5);
    const vg = src.connections[0] as unknown as FakeGainNode;
    expect(vg.gain.valueAt(0)).toBeCloseTo(dbToGain(-9), 4);
    expect(v.endTime).toBeCloseTo(1 / 1.5, 3);
  });

  it('3D voices below −40 dB or past the cull distance never start', async () => {
    const h = makeHarness([entry('sfx_far', { spatial: '3d', group: 'world' })]);
    await h.ready();
    expect(h.engine.play('sfx_far', { pos: { x: 0, y: 0, z: -80 } })).toBeNull();
    expect(h.engine.play('sfx_far', { pos: { x: 0, y: 0, z: -8 } })).not.toBeNull();
  });

  it('tracks loop on the bar grid and report t0 / nextBoundary', async () => {
    const h = makeHarness([entry('mus_t', { bus: 'music', group: null, loop: true, music: { bpm: 120, beatsPerBar: 4, bars: 8 } })], { durations: { 'mus_t.ogg': 17 } });
    await h.ready();
    const t = h.engine.playTrack('mus_t', { when: 0.5 })!;
    expect(t.meta?.loopSeconds).toBe(16);
    const src = h.ctx.sources[0];
    expect([src.loop, src.loopStart, src.loopEnd]).toEqual([true, 0, 16]);
    expect(t.t0).toBe(0.5);
    expect(t.nextBoundary('bar', 0.6)).toBeCloseTo(2.5);
    expect(t.nextBoundary('beat', 0.6)).toBeCloseTo(1);
    t.stop(100);
    h.ctx.advance(0.5);
    expect(t.alive).toBe(false);
  });
});

describe('music placeholders', () => {
  it('a track on its placeholder is not reported by has() or duration()', async () => {
    const PH = 'audio/placeholder/musicBattle.mp3';
    const h = makeHarness([
      entry('mus_boss_x_intense', { bus: 'music', group: null, loop: true, fallback: 'musicBattle', music: { bpm: 120, beatsPerBar: 4, bars: 8 } }),
      entry('sfx_y', { fallback: 'musicBattle' }),
    ], { files: [PH] });
    await h.ready();
    expect(h.loader.get('mus_boss_x_intense')?.fallback).toBe('musicBattle');
    expect(h.engine.has('mus_boss_x_intense')).toBe(false);
    expect(h.engine.duration('mus_boss_x_intense')).toBeNull();
    expect(h.engine.meta('mus_boss_x_intense')).toBeNull();
    expect(h.engine.has('sfx_y')).toBe(true);
  });

  it('focus voices on the sfx bus skip the sfx duck', async () => {
    const h = makeHarness([entry('sfx_ko', { group: 'focus' })]);
    await h.ready();
    h.engine.play('sfx_ko');
    const vg = h.ctx.sources[0].connections[0] as unknown as FakeGainNode;
    const sfx = h.engine.busNodes('sfx')!;
    // voice gain → focus trim → focus group duck → sfx.focusIn (past the sfx duck).
    const trim = vg.connections[0] as unknown as FakeGainNode;
    expect(trim).not.toBe(sfx.in as unknown as FakeGainNode);
    const gduck = trim.connections[0] as unknown as FakeGainNode;
    expect(gduck).toBe(h.engine.groupDuckNode('focus') as unknown as FakeGainNode);
    expect(gduck.isConnectedTo(sfx.focusIn as unknown as FakeGainNode)).toBe(true);
  });
});
