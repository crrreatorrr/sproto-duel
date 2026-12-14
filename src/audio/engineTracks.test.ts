// @vitest-environment happy-dom
/** Track grid from the decoded loop length, equal-power music fades, and the stinger duck timing. */
import { describe, expect, it } from 'vitest';
import { AUDIO_CONFIG } from './audioConfig';
import { decodedMeta, equalPowerCurve } from './engine';
import type { FakeAudioBufferSourceNode, FakeGainNode } from './testing/fakeAudio';
import { entry, makeHarness } from './testing/engineHarness';

const voiceGain = (src: FakeAudioBufferSourceNode) => (src.connections[0] as unknown as FakeGainNode).gain;
const music = (bars = 8) => ({ bpm: 120, beatsPerBar: 4, bars });

describe('decodedMeta', () => {
  const nominal = { bpm: 120, beatsPerBar: 4, loopBars: 8, loopSeconds: 16 };
  it('uses the decoded length when it is within 1.5 % of bpm × bars', () => {
    const m = decodedMeta(nominal, 16.1)!;
    expect(m.loopSeconds).toBe(16.1);
    expect((m.loopBars * m.beatsPerBar * 60) / m.bpm).toBeCloseTo(16.1, 9);
  });
  it('keeps the nominal grid for a buffer with a long tail, and passes null or bad input through', () => {
    expect(decodedMeta(nominal, 19)).toBe(nominal);
    expect(decodedMeta(null, 16)).toBeNull();
    expect(decodedMeta(nominal, Number.NaN)).toBe(nominal);
  });
});

describe('equalPowerCurve', () => {
  it('runs from `from` to `to` and keeps constant power through a crossfade', () => {
    const up = equalPowerCurve(0, 1);
    const down = equalPowerCurve(1, 0);
    expect(up[0]).toBeCloseTo(0, 6);
    expect(up[up.length - 1]).toBeCloseTo(1, 6);
    for (let i = 0; i < up.length; i++) expect(up[i] ** 2 + down[i] ** 2).toBeCloseTo(1, 6);
    // The midpoint is −3 dB, not the −6 dB of a linear fade.
    expect(up[(up.length - 1) / 2]).toBeCloseTo(Math.SQRT1_2, 6);
  });
});

describe('tracks', () => {
  it('loop the whole decoded buffer when it is a few ms off the nominal bar count, and the grid follows it', async () => {
    const h = makeHarness([entry('mus_t', { bus: 'music', group: null, loop: true, music: music() })], { durations: { 'mus_t.ogg': 16.12 } });
    await h.ready();
    const t = h.engine.playTrack('mus_t', { when: 0 })!;
    expect(t.meta?.loopSeconds).toBeCloseTo(16.12, 9);
    const src = h.ctx.sources[0];
    expect(src.loopEnd).toBeCloseTo(16.12, 9);
    // Bar 8 of the second pass lands exactly on 2 × the decoded length: no drift across wraps.
    const bar = 16.12 / 8;
    expect(t.nextBoundary('bar', 2 * 16.12 - bar / 2)).toBeCloseTo(2 * 16.12, 6);
  });

  it('fade in and out on an equal-power curve', async () => {
    const h = makeHarness([entry('mus_t', { bus: 'music', group: null, loop: true, music: music() })], { durations: { 'mus_t.ogg': 16 } });
    await h.ready();
    const t = h.engine.playTrack('mus_t', { when: 0, fadeInMs: 400 })!;
    const p = voiceGain(h.ctx.sources[0]);
    expect(p.callsOf('setValueCurveAtTime').length).toBe(1);
    const full = p.valueAt(1);
    expect(p.valueAt(0.2) / full).toBeCloseTo(Math.SQRT1_2, 1);
    h.ctx.advance(2);
    t.stop(400);
    expect(p.callsOf('setValueCurveAtTime').length).toBe(2);
    expect(p.valueAt(2.2) / full).toBeCloseTo(Math.SQRT1_2, 1);
    expect(p.valueAt(2.41)).toBeCloseTo(0, 3);
  });

  it('one-shot sfx keep their linear fade', async () => {
    const h = makeHarness([entry('sfx_a')]);
    await h.ready();
    h.engine.play('sfx_a', { fadeInMs: 100 });
    expect(voiceGain(h.ctx.sources[0]).callsOf('setValueCurveAtTime').length).toBe(0);
  });
});

describe('stinger duck', () => {
  it('starts with a stinger scheduled ahead, not at the play() call', async () => {
    const h = makeHarness([entry('sting_win', { bus: 'music', group: null })], { durations: { 'sting_win.ogg': 2 } });
    await h.ready();
    const realTimeout = globalThis.setTimeout;
    const timers: Array<{ fn: () => void; ms: number }> = [];
    globalThis.setTimeout = ((fn: () => void, ms: number) => { timers.push({ fn, ms }); return 0; }) as unknown as typeof setTimeout;
    try {
      h.engine.play('sting_win', { exactPitch: true, when: 1 });
    } finally {
      globalThis.setTimeout = realTimeout;
    }
    expect(h.engine.duckKeys()).not.toContain('sting');
    expect(timers.length).toBe(1);
    expect(timers[0].ms).toBeCloseTo(1000 - AUDIO_CONFIG.ducks.sting.attackMs, 3);
    h.ctx.advance(1 - AUDIO_CONFIG.ducks.sting.attackMs / 1000);
    timers[0].fn();
    expect(h.engine.duckKeys()).toContain('sting');
  });
});
