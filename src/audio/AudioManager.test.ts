// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Camera } from 'three';
import { AudioManager, sliderForGain, sliderGain, UNLOCK_EVENTS, type AudioManagerDeps } from './AudioManager';
import { AUDIO_CONFIG, dbToGain } from './audioConfig';
import type { LoaderDeps } from './loader';
import { FakeAudioContext } from './testing/fakeAudio';

/** An EventTarget stand-in that records listeners and their options. */
class Target {
  readonly added: { type: string; opts: unknown }[] = [];
  readonly removed: string[] = [];
  private readonly fns = new Map<string, ((e: unknown) => void)[]>();
  hidden = false;
  addEventListener(type: string, fn: (e: unknown) => void, opts?: unknown): void {
    this.added.push({ type, opts });
    this.fns.set(type, [...(this.fns.get(type) ?? []), fn]);
  }
  removeEventListener(type: string): void {
    this.removed.push(type);
  }
  fire(type: string, e: unknown = {}): void {
    for (const fn of this.fns.get(type) ?? []) fn(e);
  }
}

const noFiles: LoaderDeps = { exists: () => false, url: (p) => p, fetch: () => Promise.reject(new Error('404')), canPlayType: () => '' };
const camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 4, 5, 1] } } as unknown as Camera;

function make(over: AudioManagerDeps = {}) {
  const ctx = new FakeAudioContext();
  const win = new Target();
  const doc = new Target();
  const warnings: string[] = [];
  const audio = new AudioManager({
    loader: noFiles,
    engine: { createContext: () => ctx.asAudioContext(), doc: null, gestures: null, log: () => undefined },
    gestures: win as unknown as EventTarget,
    doc: doc as unknown as Document,
    page: win as unknown as EventTarget,
    warn: (m) => warnings.push(m),
    ...over,
  });
  return { audio, ctx, win, doc, warnings };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('first-gesture unlock (AUDIO_SPEC §9)', () => {
  it('listens for pointerdown, keydown, touchend and click, capture and passive, and never removes them', () => {
    const { audio, ctx, win } = make();
    expect(win.added.filter((a) => (UNLOCK_EVENTS as readonly string[]).includes(a.type)).map((a) => a.type).sort())
      .toEqual(['click', 'keydown', 'pointerdown', 'touchend']);
    for (const a of win.added.filter((x) => x.type !== 'pageshow')) expect(a.opts).toEqual({ capture: true, passive: true });
    expect(audio.engine.ready).toBe(false);
    win.fire('pointerdown');
    expect(audio.engine.ready).toBe(true);
    expect(ctx.state).toBe('running');
    win.fire('keydown');
    win.fire('click');
    expect(win.removed).toEqual([]);
  });

  it('every later gesture resumes a context that is suspended or interrupted (iOS calls, Bluetooth)', () => {
    const { audio, ctx, win } = make();
    win.fire('touchend');
    // iOS refuses resume() outside a gesture: model a resume that does nothing until the next tap.
    ctx.resume = () => {
      ctx.stateCalls.push('resume');
      return Promise.resolve();
    };
    ctx.setState('interrupted');
    const before = ctx.stateCalls.filter((c) => c === 'resume').length;
    win.fire('touchend');
    win.fire('pointerdown');
    expect(ctx.stateCalls.filter((c) => c === 'resume').length).toBeGreaterThanOrEqual(before + 2);
    expect(audio.running).toBe(false);
  });

  it('a gamepad press is a gesture attempt; it asks for a hint only while sound is still off', () => {
    const { audio, ctx } = make();
    ctx.resume = () => Promise.resolve();
    expect(audio.gamepadGesture()).toBe(true);
    expect(audio.engine.ready).toBe(true);
    ctx.setState('running');
    expect(audio.gamepadGesture()).toBe(false);
  });
});

describe('tab hidden, bfcache and pause', () => {
  it('visibilitychange drives engine.setHidden', () => {
    const { audio, doc, win } = make();
    win.fire('pointerdown');
    const spy = vi.spyOn(audio.engine, 'setHidden');
    doc.hidden = true;
    doc.fire('visibilitychange');
    doc.hidden = false;
    doc.fire('visibilitychange');
    expect(spy.mock.calls.map((c) => c[0])).toEqual([true, false]);
  });

  it('pageshow with persisted resumes; a plain pageshow does nothing', () => {
    const { audio, ctx, win } = make();
    win.fire('pointerdown');
    void ctx.suspend();
    const spy = vi.spyOn(audio.engine, 'unlock');
    win.fire('pageshow', { persisted: false });
    expect(spy).not.toHaveBeenCalled();
    win.fire('pageshow', { persisted: true });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(ctx.state).toBe('running');
  });

  it('setPaused reaches the engine and the director', () => {
    const { audio } = make();
    audio.unlock();
    const d = { setPaused: vi.fn() };
    audio.director = d as unknown as typeof audio.director;
    audio.setPaused(true);
    expect(audio.engine.paused).toBe(true);
    expect(d.setPaused).toHaveBeenCalledWith(true);
    audio.setPaused(false);
    expect(audio.engine.paused).toBe(false);
  });
});

describe('no Web Audio', () => {
  it('every public method is a no-op: no throw, no fetch, no listeners', () => {
    const fetch = vi.fn(() => Promise.resolve(new ArrayBuffer(8)));
    const win = new Target();
    const audio = new AudioManager({
      loader: { ...noFiles, exists: () => true, fetch },
      engine: { doc: null, gestures: null, log: () => undefined },
      gestures: win as unknown as EventTarget,
      doc: null,
      page: null,
      warn: () => undefined,
    });
    expect(audio.available).toBe(false);
    expect(win.added).toEqual([]);
    expect(() => {
      audio.prefetchBoot();
      audio.loadAll();
      audio.unlock();
      audio.applySettings({ master: 0.5, music: 0.5, sfx: 0.5, mute: true });
      audio.play('gunshot');
      audio.playMusic('musicMenu');
      audio.screen('menu');
      audio.ui('click');
      audio.setPaused(true);
      audio.frame(1 / 60, camera);
      audio.leaveGauntlet();
      audio.dispose();
    }).not.toThrow();
    expect(audio.play('sfx_blast_cast')).toBeNull();
    expect(audio.gamepadGesture()).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('audio never throws into gameplay', () => {
  it('public methods swallow engine errors and warn once per call site', () => {
    const { audio, warnings } = make();
    audio.unlock();
    const boom = () => {
      throw new Error('boom');
    };
    vi.spyOn(audio.engine, 'play').mockImplementation(boom);
    vi.spyOn(audio.engine, 'setVolumes').mockImplementation(boom);
    vi.spyOn(audio.engine, 'setMuted').mockImplementation(boom);
    vi.spyOn(audio.engine, 'setPaused').mockImplementation(boom);
    vi.spyOn(audio.engine, 'frame').mockImplementation(boom);
    vi.spyOn(audio.engine, 'unloadScope').mockImplementation(boom);
    for (let i = 0; i < 3; i++) {
      expect(audio.play('sfx_blast_cast')).toBeNull();
      expect(() => audio.applySettings({ master: 1, music: 1, sfx: 1, mute: false })).not.toThrow();
      expect(() => audio.setPaused(i % 2 === 0)).not.toThrow();
      expect(() => audio.frame(1 / 60, camera)).not.toThrow();
      expect(() => audio.leaveGauntlet()).not.toThrow();
    }
    expect(warnings.filter((w) => w.includes('play:sfx_blast_cast'))).toHaveLength(1);
    expect(warnings.filter((w) => w.includes('frame failed'))).toHaveLength(1);
  });

  it('warnings are rate-limited across call sites', () => {
    let now = 0;
    const { audio, warnings } = make({ clock: () => now });
    vi.spyOn(audio.engine, 'play').mockImplementation(() => {
      throw new Error('boom');
    });
    for (let i = 0; i < 30; i++) audio.play(`sfx_x${i}`);
    expect(warnings).toHaveLength(8);
    now = 20_000;
    audio.play('sfx_late');
    expect(warnings.some((w) => /22 more audio errors suppressed/.test(w))).toBe(true);
    expect(warnings.at(-1)).toContain('sfx_late');
  });

  it('a binding handler that throws, and a director whose update throws, stay inside audio', () => {
    const { audio } = make();
    audio.unlock();
    audio.director = {
      update: () => {
        throw new Error('director');
      },
    } as unknown as typeof audio.director;
    expect(() => audio.frame(1 / 60, camera)).not.toThrow();
  });

  it('frame copies the camera into the engine listener, reusing one object (no per-frame allocation)', () => {
    const { audio } = make();
    audio.unlock();
    const spy = vi.spyOn(audio.engine, 'setListener');
    audio.frame(1 / 60, camera);
    audio.frame(1 / 60, camera);
    expect(spy.mock.calls[0][0]).toBe(spy.mock.calls[1][0]);
    expect(audio.engine.listener().pos).toMatchObject({ x: 3, y: 4, z: 5 });
  });
});

describe('volumes and mute', () => {
  it('sliders are squared into gain (v²), documented as −12 dB at half way', () => {
    expect(sliderGain(1)).toBe(1);
    expect(sliderGain(0)).toBe(0);
    expect(20 * Math.log10(sliderGain(0.5))).toBeCloseTo(-12.04, 1);
    expect(sliderGain(Number.NaN)).toBe(1);
    expect(sliderGain(2)).toBe(1);
    expect(sliderForGain(sliderGain(0.7))).toBeCloseTo(0.7);
  });

  it('settings applied before the context exists are in the graph the moment it is built', () => {
    const { audio, ctx } = make();
    audio.applySettings({ master: 0.5, music: 0.4, sfx: 0.8, ambience: 0.5, ui: 0.25, mute: true });
    expect(ctx.stateCalls).toEqual([]);
    audio.unlock();
    const out = (id: Parameters<typeof audio.engine.busNodes>[0]) => audio.engine.busNodes(id)!.out.gain.value;
    const B = AUDIO_CONFIG.buses;
    expect(out('master')).toBeCloseTo(dbToGain(B.master) * 0.25);
    expect(out('music')).toBeCloseTo(dbToGain(B.music) * 0.16);
    expect(out('sfx')).toBeCloseTo(dbToGain(B.sfx) * 0.64);
    // Ambience and Interface scale within Effects.
    expect(out('ambience')).toBeCloseTo(dbToGain(B.ambience) * 0.64 * 0.25);
    expect(out('ui')).toBeCloseTo(dbToGain(B.ui) * 0.64 * 0.0625);
    expect(audio.engine.muted).toBe(true);
  });

  it('mute is independent of the volumes', () => {
    const { audio, ctx } = make();
    audio.unlock();
    audio.applySettings({ master: 0.6, music: 0.5, sfx: 0.9, mute: false });
    const before = audio.engine.userVolumes();
    const snapshot = { ...before };
    audio.setMuted(true);
    expect(audio.engine.muted).toBe(true);
    expect({ ...audio.engine.userVolumes() }).toEqual(snapshot);
    audio.setMuted(false);
    ctx.advance(1);
    expect(audio.engine.muted).toBe(false);
    expect({ ...audio.engine.userVolumes() }).toEqual(snapshot);
    expect(snapshot.master).toBeCloseTo(0.36);
  });
});
