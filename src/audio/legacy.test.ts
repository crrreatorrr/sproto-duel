// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { SOUNDS } from '../assets/manifest';
import { AudioManager } from './AudioManager';
import { dbToGain } from './audioConfig';
import { ALIASES, FALLBACK_TWEAKS, LEGACY_KEYS, fallbackLevel, resolveAlias } from './legacy';
import { MANIFEST } from './manifest';
import { FakeAudioContext } from './testing/fakeAudio';
import type { PlayOpts } from './types';

describe('legacy aliases', () => {
  it('cover all 54 legacy SoundKeys, each mapping to a manifest id', () => {
    expect(LEGACY_KEYS).toHaveLength(54);
    expect(Object.keys(ALIASES).sort()).toEqual(Object.keys(SOUNDS).sort());
    for (const [k, id] of Object.entries(ALIASES)) expect(MANIFEST.has(id), `${k} → ${id}`).toBe(true);
  });

  it('tweak rows name manifest ids', () => {
    for (const id of Object.keys(FALLBACK_TWEAKS)) expect(MANIFEST.has(id), id).toBe(true);
    expect(fallbackLevel('sfx_skin_rugroll_launch', 'rugWhoosh').rate).toBe(1.15);
    expect(fallbackLevel('sfx_blast_cast', 'blastCast').gainDb).toBeCloseTo(20 * Math.log10(SOUNDS.blastCast.volume));
  });

  it('resolveAlias passes new ids through', () => {
    expect(resolveAlias('gunshot')).toBe('sfx_skin_bullet_launch');
    expect(resolveAlias('sfx_blast_cast')).toBe('sfx_blast_cast');
  });
});

describe('AudioManager facade', () => {
  const make = () => new AudioManager({
    loader: { exists: () => false, url: (p) => p, fetch: () => Promise.reject(new Error('no')), canPlayType: () => '' },
    engine: { createContext: () => new FakeAudioContext().asAudioContext(), doc: null, gestures: null },
  });

  it("play('gunshot') reaches the engine as sfx_skin_bullet_launch; volume → gainDb; legacy pos → combat", () => {
    const audio = make();
    const spy = vi.spyOn(audio.engine, 'play');
    audio.play('gunshot', { volume: 0.5, pos: { x: 1, y: 0, z: 0 } });
    const [id, opts] = spy.mock.calls[0] as [string, PlayOpts];
    expect(id).toBe('sfx_skin_bullet_launch');
    expect(dbToGain(opts.gainDb!)).toBeCloseTo(0.5);
    expect(opts.spatial).toBe('combat');
    audio.play('sfx_boss_transform_slam', { pos: { x: 1, y: 0, z: 0 } });
    expect((spy.mock.calls[1][1] as PlayOpts).spatial).toBeUndefined();
  });

  it('monkey-patching audio.play intercepts plays through the bindings port (the QA harness contract)', () => {
    const audio = make();
    const played: string[] = [];
    const real = audio.play;
    audio.play = ((key: string) => {
      played.push(key);
      return null;
    }) as typeof audio.play;
    audio.sfx.play('sfx_blast_cast');
    expect(played).toEqual(['sfx_blast_cast']);
    audio.play = real;
    audio.sfx.play('sfx_blast_cast');
    expect(played).toHaveLength(1);
  });

  it('gameplayMuted, mute and legacy music calls never throw', () => {
    const audio = make();
    audio.gameplayMuted = true;
    expect(audio.engine.gameplayMuted).toBe(true);
    audio.unlock();
    audio.setMuted(true);
    expect(audio.engine.muted).toBe(true);
    expect(() => audio.playMusic('musicBattle')).not.toThrow();
    expect(() => audio.playMusic(null)).not.toThrow();
    expect(() => audio.setPaused(true)).not.toThrow();
  });
});
