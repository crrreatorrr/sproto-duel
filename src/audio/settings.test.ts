// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { loadSettings, saveSettings } from '../ui/Menus';
import { AudioManager, sliderGain } from './AudioManager';
import { FakeAudioContext } from './testing/fakeAudio';

/** App's boot order: loadSettings → new AudioManager → applySettings → (first gesture) unlock. */
function boot() {
  const ctx = new FakeAudioContext();
  const audio = new AudioManager({
    loader: { exists: () => false, url: (p) => p, fetch: () => Promise.reject(new Error('404')), canPlayType: () => '' },
    engine: { createContext: () => ctx.asAudioContext(), doc: null, gestures: null, log: () => undefined },
    gestures: null,
    doc: null,
    page: null,
    warn: () => undefined,
  });
  audio.applySettings(loadSettings());
  return { audio, ctx };
}

describe('audio settings at boot', () => {
  beforeEach(() => localStorage.clear());

  it('defaults sound as the old linear defaults did (CONFIG.audio, within half a dB)', () => {
    const { audio } = boot();
    const v = audio.engine.userVolumes();
    for (const k of ['master', 'music', 'sfx'] as const) {
      expect(Math.abs(20 * Math.log10(v[k] / CONFIG.audio[k])), k).toBeLessThan(0.5);
    }
    expect([v.ambience, v.ui]).toEqual([1, 1]);
    expect(audio.engine.muted).toBe(false);
  });

  it('saved volumes and mute are in the engine before the context exists, and in the graph when it is built', () => {
    saveSettings({ ...loadSettings(), master: 0.5, music: 0.3, sfx: 0.7, ambience: 0.6, ui: 0.2, mute: true });
    const { audio, ctx } = boot();
    expect(audio.engine.ready).toBe(false);
    expect(ctx.stateCalls).toEqual([]);
    const v = audio.engine.userVolumes();
    expect(v.master).toBeCloseTo(sliderGain(0.5));
    expect(v.music).toBeCloseTo(sliderGain(0.3));
    expect(v.sfx).toBeCloseTo(sliderGain(0.7));
    expect(v.ambience).toBeCloseTo(sliderGain(0.6));
    expect(v.ui).toBeCloseTo(sliderGain(0.2));
    expect(audio.engine.muted).toBe(true);
    audio.unlock();
    const muteGain = (audio.engine as unknown as { muteGain: GainNode }).muteGain;
    expect(muteGain.gain.value).toBe(0);
  });

  it('mute does not touch the saved volumes, and unmuting restores them', () => {
    saveSettings({ ...loadSettings(), master: 0.4, mute: false });
    const { audio, ctx } = boot();
    audio.unlock();
    const before = { ...audio.engine.userVolumes() };
    audio.applySettings({ ...loadSettings(), mute: true });
    expect({ ...audio.engine.userVolumes() }).toEqual(before);
    audio.applySettings({ ...loadSettings(), mute: false });
    ctx.advance(1);
    const muteGain = (audio.engine as unknown as { muteGain: GainNode }).muteGain;
    expect(muteGain.gain.value).toBeCloseTo(1, 3);
    expect(audio.engine.userVolumes().master).toBeCloseTo(0.16);
  });
});
