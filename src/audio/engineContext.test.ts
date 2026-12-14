// @vitest-environment happy-dom
/** Context state, unlock, tab-hidden, pause and "never throws" behaviour of the real engine. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUDIO_CONFIG, dbToGain } from './audioConfig';
import { resetSharedAudioContext, WebAudioEngine } from './engine';
import { AudioLoader } from './loader';
import { Manifest } from './manifest';
import { FakeAudioContext, type FakeGainNode } from './testing/fakeAudio';
import { entry, flush, makeHarness } from './testing/engineHarness';

const emptyEngine = (opts: ConstructorParameters<typeof WebAudioEngine>[2] = {}) => {
  const m = new Manifest({ sounds: [] });
  const deps = { exists: () => false, url: (p: string) => p, fetch: () => Promise.reject(new Error('x')), canPlayType: () => '' };
  return new WebAudioEngine(m, new AudioLoader(m, deps), { doc: null, gestures: null, log: () => undefined, ...opts });
};

function gestureTarget() {
  const fns: Record<string, (() => void)[]> = {};
  return {
    fns,
    addEventListener: (t: string, fn: () => void) => (fns[t] ??= []).push(fn),
    fire: (t: string) => fns[t]?.forEach((f) => f()),
  };
}

describe('no Web Audio', () => {
  let saved: Record<string, unknown>;
  beforeEach(() => {
    const g = globalThis as Record<string, unknown>;
    saved = { AudioContext: g.AudioContext, webkitAudioContext: g.webkitAudioContext };
    delete g.AudioContext;
    delete g.webkitAudioContext;
    resetSharedAudioContext();
  });
  afterEach(() => {
    Object.assign(globalThis, saved);
    resetSharedAudioContext();
  });

  it('becomes a silent engine whose every method is a safe no-op', async () => {
    const e = emptyEngine();
    expect(() => e.unlock()).not.toThrow();
    expect(e.ready).toBe(false);
    expect(e.unavailable).toBe(true);
    e.unlock();
    expect(e.play('sfx_x')).toBeNull();
    expect(e.playTrack('mus_x')).toBeNull();
    expect(() => {
      e.setVolumes(0.5, 0.5, 0.5);
      e.setBusVolume('ambience', 0.2);
      e.setMuted(true);
      e.setPaused(true);
      e.setPaused(false);
      e.setHidden(true);
      e.setHidden(false);
      e.duck('impact', AUDIO_CONFIG.ducks.impact);
      e.unduck('impact');
      e.bus('musicTrack').setGainDb(-3, 100);
      e.bus('musicTrack').setLowpass(800);
      e.setListener({ pos: { x: 1, y: 2, z: 3 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } });
      e.frame(1 / 60);
      e.unloadScope('match');
    }).not.toThrow();
    await expect(e.loadScope('match', [])).resolves.toBeUndefined();
    expect(e.now()).toBe(0);
  });
});

describe('context creation failures', () => {
  it('a throwing constructor leaves the engine silent and lets a later gesture try again', () => {
    let fail = true;
    const ctx = new FakeAudioContext();
    const e = emptyEngine({
      createContext: () => {
        if (fail) throw new Error('NotAllowedError');
        return ctx.asAudioContext();
      },
    });
    expect(() => e.unlock()).not.toThrow();
    expect(e.ready).toBe(false);
    expect(e.play('x')).toBeNull();
    fail = false;
    e.unlock();
    expect(e.ready).toBe(true);
  });

  it('a graph that cannot be built leaves the engine silent, not half-wired', () => {
    const ctx = new FakeAudioContext();
    (ctx as unknown as { createDynamicsCompressor: () => never }).createDynamicsCompressor = () => {
      throw new Error('unsupported');
    };
    const logs: string[] = [];
    const e = emptyEngine({ createContext: () => ctx.asAudioContext(), log: (m) => logs.push(m) });
    expect(() => e.unlock()).not.toThrow();
    expect(e.ready).toBe(false);
    expect(logs.some((l) => l.includes('build'))).toBe(true);
    expect(() => e.frame(0.016)).not.toThrow();
  });
});

describe('unlock and context state', () => {
  it('unlock is idempotent: one context, one set of listeners, every gesture type', () => {
    const gestures = gestureTarget();
    const h = makeHarness([], { engine: { gestures: gestures as unknown as Window } });
    h.engine.unlock();
    h.engine.unlock();
    h.engine.unlock();
    expect(Object.keys(gestures.fns).sort()).toEqual(['click', 'keydown', 'pointerdown', 'touchend']);
    for (const fns of Object.values(gestures.fns)) expect(fns).toHaveLength(1);
    expect(h.ctx.nodesOf('compressor')).toHaveLength(1);
  });

  it('iOS interrupted: resumes on statechange, survives a failing resume, and the next gesture recovers', async () => {
    const gestures = gestureTarget();
    const h = makeHarness([], { engine: { gestures: gestures as unknown as Window } });
    h.engine.unlock();
    await flush();
    expect(h.ctx.state).toBe('running');
    h.ctx.resumeFails = true;
    const resumes = () => h.ctx.stateCalls.filter((c) => c === 'resume').length;
    const before = resumes();
    expect(() => h.ctx.setState('interrupted')).not.toThrow();
    await flush();
    expect(resumes()).toBe(before + 1);
    expect(h.ctx.state as string).toBe('interrupted');
    h.ctx.resumeFails = false;
    gestures.fire('touchend');
    await flush();
    expect(h.ctx.state).toBe('running');
  });

  it('a context the browser suspends on its own is resumed while visible', async () => {
    const h = makeHarness([]);
    h.engine.unlock();
    await flush();
    h.ctx.setState('suspended');
    await flush();
    expect(h.ctx.state).toBe('running');
  });
});

describe('tab hidden', () => {
  it('fades in over 150 ms on return even when the first resume fails', async () => {
    vi.useFakeTimers();
    try {
      const listeners: Record<string, () => void> = {};
      const doc = { hidden: false, addEventListener: (t: string, fn: () => void) => (listeners[t] = fn) };
      const gestures = gestureTarget();
      const h = makeHarness([], { engine: { doc: doc as unknown as Document, gestures: gestures as unknown as Window } });
      h.engine.unlock();
      await vi.advanceTimersByTimeAsync(0);
      const hiddenGain = h.ctx.nodesOf<FakeGainNode>('gain').find((n) => n.isConnectedTo(h.ctx.nodesOf('compressor')[0]))!;
      doc.hidden = true;
      listeners.visibilitychange();
      await vi.advanceTimersByTimeAsync(100);
      expect(h.ctx.state).toBe('suspended');
      // The suspend does not trigger a resume while hidden.
      expect(h.ctx.stateCalls.at(-1)).toBe('suspend');
      h.ctx.resumeFails = true;
      doc.hidden = false;
      listeners.visibilitychange();
      await vi.advanceTimersByTimeAsync(0);
      expect(h.ctx.state).toBe('suspended');
      const fadeIn = hiddenGain.gain.callsOf('setTargetAtTime').at(-1)!;
      expect(fadeIn.args[0]).toBe(1);
      expect(fadeIn.args[2]).toBeCloseTo(AUDIO_CONFIG.visibleFadeInMs / 3000, 6);
      h.ctx.resumeFails = false;
      gestures.fire('pointerdown');
      await vi.advanceTimersByTimeAsync(0);
      expect(h.ctx.state).toBe('running');
      h.ctx.advance(1);
      expect(hiddenGain.gain.value).toBeCloseTo(1, 3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a quick hide/show does not suspend the shown tab', async () => {
    vi.useFakeTimers();
    try {
      const h = makeHarness([]);
      h.engine.unlock();
      await vi.advanceTimersByTimeAsync(0);
      h.engine.setHidden(true);
      h.engine.setHidden(false);
      await vi.advanceTimersByTimeAsync(200);
      expect(h.ctx.state).toBe('running');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('pause', () => {
  it('pause, hide, show and resume keep tracks and loops, and leave no duck behind', async () => {
    vi.useFakeTimers();
    try {
      const h = makeHarness([
        entry('mus_t', { bus: 'music', group: null, loop: true, music: { bpm: 120, beatsPerBar: 4, bars: 8 } }),
        entry('sfx_loop', { loop: true }),
      ], { durations: { 'mus_t.ogg': 16 } });
      await h.ready();
      const track = h.engine.playTrack('mus_t')!;
      const loop = h.engine.play('sfx_loop')!;
      h.engine.setPaused(true);
      h.engine.setHidden(true);
      await vi.advanceTimersByTimeAsync(100);
      h.engine.setHidden(false);
      await vi.advanceTimersByTimeAsync(0);
      h.engine.setPaused(false);
      h.ctx.advance(2);
      h.engine.frame(2);
      expect(track.alive).toBe(true);
      expect(loop.alive).toBe(true);
      expect(h.engine.duckKeys()).toEqual([]);
      for (const b of ['musicTrack', 'sfx', 'ambience'] as const) {
        expect(h.engine.duckDepth(b)).toBe(0);
        expect((h.engine.busNodes(b)!.duck as unknown as FakeGainNode).gain.valueAt(10)).toBeCloseTo(1, 3);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('a pause set before the context exists is applied when it is built', () => {
    const h = makeHarness([]);
    h.engine.setPaused(true);
    h.engine.unlock();
    expect(h.engine.duckDepth('musicTrack')).toBe(AUDIO_CONFIG.ducks.pauseTrack.db);
    expect((h.engine.busNodes('ambience')!.duck as unknown as FakeGainNode).gain.valueAt(1)).toBeCloseTo(dbToGain(-10), 3);
    h.engine.setPaused(false);
    expect(h.engine.duckKeys()).toEqual([]);
  });
});

describe('never throws into the caller', () => {
  it('bad numbers anywhere are ignored, even where WebAudio would throw', async () => {
    const h = makeHarness([entry('sfx_a', { spatial: '3d' }), entry('mus_t', { bus: 'music', group: null, loop: true })]);
    await h.ready();
    h.ctx.strict = true;
    const NaN_ = Number.NaN;
    expect(() => {
      const v = h.engine.play('sfx_a', { gainDb: NaN_, rate: NaN_, when: NaN_, offset: NaN_, fadeInMs: NaN_, pos: { x: 0, y: 0, z: -3 } });
      expect(v).not.toBeNull();
      v!.setGainDb(NaN_, NaN_);
      v!.setRate(NaN_);
      v!.setRate(-1, 50);
      v!.setPosition({ x: NaN_, y: 0, z: 0 });
      v!.stop(NaN_, NaN_);
      h.engine.playTrack('mus_t', { gainDb: NaN_, when: Infinity });
      h.engine.bus('musicTrack').setGainDb(NaN_, NaN_);
      h.engine.bus('musicTrack').setHighShelf(Infinity);
      h.engine.duck('bad', { bus: 'sfx', db: NaN_, attackMs: NaN_, holdMs: NaN_, releaseMs: NaN_ });
      h.engine.duck('bad2', { bus: 'sfx', db: -3, attackMs: -5, holdMs: NaN_, releaseMs: Infinity });
      h.engine.unduck('bad2', NaN_);
      h.engine.setListener({ pos: { x: NaN_, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } });
      h.engine.setVolumes(NaN_, Infinity, -Infinity);
      h.engine.frame(NaN_);
      h.engine.play(undefined as unknown as string, null as unknown as undefined);
    }).not.toThrow();
    expect(h.engine.listener().pos.x).toBe(0);
  });

  it('a play that blows up inside the engine returns null and is logged', async () => {
    const logs: string[] = [];
    const h = makeHarness([entry('sfx_a', { maxInstances: 1 })], { durations: { 'sfx_a.ogg': 5 }, engine: { log: (m) => logs.push(m) } });
    await h.ready();
    const first = h.engine.play('sfx_a')!;
    h.ctx.advance(0.1);
    (h.ctx as unknown as { createBufferSource: () => never }).createBufferSource = () => {
      throw new Error('boom');
    };
    expect(h.engine.play('sfx_a')).toBeNull();
    // The voice it would have stolen keeps playing: victims stop only once the newcomer exists.
    h.ctx.advance(0.1);
    expect(first.alive).toBe(true);
    expect(logs.some((l) => l.includes('play sfx_a') && l.includes('boom'))).toBe(true);
  });
});

describe('onFrame isolation', () => {
  it('a throwing listener neither stops the others nor the frame, and is logged once per interval', () => {
    let now = 0;
    const logs: string[] = [];
    const h = makeHarness([], { engine: { log: (m) => logs.push(m), clock: () => now } });
    h.engine.unlock();
    const seen: string[] = [];
    h.engine.onFrame(() => seen.push('a'));
    h.engine.onFrame(() => {
      throw new Error('listener bug');
    });
    h.engine.onFrame(() => seen.push('c'));
    for (let i = 0; i < 5; i++) expect(() => h.engine.frame(1 / 60)).not.toThrow();
    expect(seen.join('')).toBe('acacacacac');
    expect(logs.filter((l) => l.includes('listener bug'))).toHaveLength(1);
    now += AUDIO_CONFIG.errorLogIntervalMs + 1;
    h.engine.frame(1 / 60);
    expect(logs.filter((l) => l.includes('listener bug'))).toHaveLength(2);
    expect(h.engine.errors).toBe(6);
  });

  it('listeners may unsubscribe themselves or others mid-frame', () => {
    const h = makeHarness([]);
    h.engine.unlock();
    const seen: string[] = [];
    let offB: () => void = () => undefined;
    const offA = h.engine.onFrame(() => {
      seen.push('a');
      offA();
      offB();
    });
    offB = h.engine.onFrame(() => seen.push('b'));
    h.engine.frame(0.016);
    h.engine.frame(0.016);
    // The frame that unsubscribed still finishes its snapshot; later frames run nobody.
    expect(seen).toEqual(['a', 'b']);
  });

  it('a voice whose follow getter throws does not stop the other voices', async () => {
    const h = makeHarness([entry('sfx_l', { loop: true, spatial: '3d', group: 'enemy' }), entry('sfx_m', { loop: true, spatial: '3d', group: 'enemy' })]);
    await h.ready();
    let bad = false;
    h.engine.play('sfx_l', { follow: () => {
      if (bad) throw new Error('getter');
      return { x: 0, y: 0, z: -4 };
    } });
    const p = { x: 0, y: 0, z: -4 };
    h.engine.play('sfx_m', { follow: () => p });
    bad = true;
    p.x = 2;
    expect(() => h.engine.frame(1 / 60)).not.toThrow();
    const panners = h.ctx.nodesOf<{ positionX: { callsOf(m: string): { args: unknown[] }[] } } & FakeGainNode>('panner');
    expect(panners[1].positionX.callsOf('setTargetAtTime').at(-1)!.args[0]).toBe(2);
  });
});
