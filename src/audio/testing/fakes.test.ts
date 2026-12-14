// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Emitter, type GameEvents } from '../../core/events';
import { FakeAudioContext, fakeAudioBytes, installFakeAudio, type FakeGainNode } from './fakeAudio';
import { FakeEngine, busOnFrom } from './fakeEngine';

describe('fakeAudio', () => {
  let uninstall: () => void;
  beforeEach(() => {
    uninstall = installFakeAudio();
  });
  afterEach(() => uninstall());

  it('installs as the global AudioContext and counts constructions', () => {
    const ctx = new AudioContext({ latencyHint: 'interactive' }) as unknown as FakeAudioContext;
    expect(ctx).toBeInstanceOf(FakeAudioContext);
    expect(FakeAudioContext.created).toBe(1);
    expect(ctx.options?.latencyHint).toBe('interactive');
    expect(ctx.state).toBe('suspended');
  });

  it('records connections and evaluates param automation on the manual clock', async () => {
    const ctx = new FakeAudioContext();
    await ctx.resume();
    const g = ctx.createGain();
    g.connect(ctx.destination);
    expect(g.isConnectedTo(ctx.destination)).toBe(true);
    g.gain.setValueAtTime(1, 0);
    g.gain.linearRampToValueAtTime(0, 1);
    expect(g.gain.valueAt(0.5)).toBeCloseTo(0.5);
    ctx.advance(0.25);
    expect(g.gain.value).toBeCloseTo(0.75);
    g.gain.setTargetAtTime(1, 2, 0.1);
    expect(g.gain.valueAt(2 + 0.1)).toBeCloseTo(1 - Math.exp(-1));
    expect(g.gain.callsOf('setTargetAtTime')).toHaveLength(1);
    expect(ctx.nodesOf<FakeGainNode>('gain')).toEqual([g]);
  });

  it('decodes fake bytes, rejects corrupt ones, and ends sources as the clock passes', async () => {
    const ctx = new FakeAudioContext();
    await ctx.resume();
    const buf = await ctx.decodeAudioData(fakeAudioBytes(0.5, { channels: 2 }));
    expect(buf.duration).toBeCloseTo(0.5);
    expect(buf.numberOfChannels).toBe(2);
    await expect(ctx.decodeAudioData(fakeAudioBytes(1, { corrupt: true }))).rejects.toThrow();

    const src = ctx.createBufferSource();
    src.buffer = buf;
    let ended = 0;
    src.onended = () => ended++;
    src.start(0.1);
    ctx.advance(0.5);
    expect(ended).toBe(0);
    ctx.advance(0.2);
    expect(ended).toBe(1);

    const loop = ctx.createBufferSource();
    loop.buffer = buf;
    loop.loop = true;
    loop.start(ctx.currentTime);
    ctx.advance(10);
    expect(loop.ended).toBe(false);
    loop.stop(ctx.currentTime + 0.05);
    ctx.advance(0.1);
    expect(loop.ended).toBe(true);
  });

  it('does not advance while suspended', () => {
    const ctx = new FakeAudioContext();
    ctx.advance(1);
    expect(ctx.currentTime).toBe(0);
  });
});

describe('fakeEngine', () => {
  it('records plays, ends voices on the clock and runs frames unless paused', () => {
    const engine = new FakeEngine({ durations: { sfx_a: 0.5 } });
    let frames = 0;
    engine.onFrame(() => frames++);
    const v = engine.sfx.play('sfx_a', { gainDb: -3 });
    expect(engine.playedIds()).toEqual(['sfx_a']);
    expect(v?.alive).toBe(true);
    engine.advance(0.6);
    expect(v?.alive).toBe(false);
    expect(frames).toBe(1);
    engine.paused = true;
    engine.advance(0.1);
    expect(frames).toBe(1);
  });

  it('restricts ids when given, and quantises tracks to the bar grid', () => {
    const meta = { bpm: 132, beatsPerBar: 4, loopBars: 48, loopSeconds: 48 * 4 * (60 / 132) };
    const engine = new FakeEngine({ ids: ['mus_duel_moonlit'], meta: { mus_duel_moonlit: meta } });
    expect(engine.play('sfx_missing')).toBeNull();
    expect(engine.firstOf('sfx_missing', 'mus_duel_moonlit')).toBe('mus_duel_moonlit');
    const track = engine.playTrack('mus_duel_moonlit', { when: 1 });
    expect(track?.t0).toBe(1);
    const bar = 4 * (60 / 132);
    engine.advance(1.5);
    expect(track?.nextBoundary('bar')).toBeCloseTo(1 + bar);
    expect(track?.endTime).toBe(Infinity);
  });

  it('busOnFrom filters on a muted flag', () => {
    const em = new Emitter<GameEvents>();
    let muted = false;
    const on = busOnFrom(em, () => muted);
    const got: number[] = [];
    on('countdown', (e) => got.push(e.value));
    em.emit('countdown', { value: 3 });
    muted = true;
    em.emit('countdown', { value: 2 });
    expect(got).toEqual([3]);
  });
});
