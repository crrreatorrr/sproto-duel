import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SOUNDS } from '../assets/manifest';
import { MANIFEST, Manifest } from './manifest';

const RAW = JSON.parse(fs.readFileSync(path.resolve('src/audio/sound_manifest.json'), 'utf8')) as { sounds: Record<string, unknown>[] };
const SCOPE_RE = /^(boot|match|arena:[a-z]+|boss:(sahil|pumpdump|broccoli|agent|tinubu))$/;

describe('sound_manifest.json', () => {
  it('parses with no problems; ids unique and well formed', () => {
    expect(MANIFEST.problems).toEqual([]);
    expect(MANIFEST.size).toBe(RAW.sounds.length);
    expect(new Set(RAW.sounds.map((e) => e.id)).size).toBe(RAW.sounds.length);
  });

  it('buses, groups and scopes are valid', () => {
    for (const e of MANIFEST.entries()) {
      expect(['music', 'ambience', 'sfx', 'ui', 'voice'], e.id).toContain(e.bus);
      expect(e.scope, e.id).toMatch(SCOPE_RE);
      if (e.bus === 'sfx') expect(['player', 'enemy', 'boss', 'world', 'focus'], e.id).toContain(e.group);
    }
  });

  it('files come as .ogg + .m4a pairs, one pair per variant', () => {
    for (const e of MANIFEST.entries()) {
      const raw = RAW.sounds.find((r) => r.id === e.id)!;
      expect(e.variants.length, e.id).toBe(raw.variants);
      for (const v of e.variants) expect(Object.keys(v.files).sort(), `${e.id} ${v.stem}`).toEqual(['m4a', 'ogg']);
    }
  });

  it('music entries carry a tempo grid (manifest `bars` → loopBars)', () => {
    const music = MANIFEST.entries().filter((e) => e.id.startsWith('mus_'));
    expect(music.length).toBeGreaterThan(0);
    for (const e of music) {
      expect(e.music, e.id).not.toBeNull();
      const m = e.music!;
      const raw = RAW.sounds.find((r) => r.id === e.id)!.music as { bars: number };
      expect(m.loopBars, e.id).toBe(raw.bars);
      expect(m.loopSeconds, e.id).toBeCloseTo((m.loopBars * m.beatsPerBar * 60) / m.bpm);
    }
    expect(MANIFEST.get('mus_menu')!.music).toMatchObject({ bpm: 96, beatsPerBar: 4, loopBars: 28, loopSeconds: 70 });
  });

  it('every fallback is a legacy SoundKey whose placeholder exists', () => {
    for (const e of MANIFEST.entries()) {
      if (!e.fallback) continue;
      expect(Object.keys(SOUNDS), e.id).toContain(e.fallback);
      expect(fs.existsSync(path.resolve(`public/assets/audio/placeholder/${e.fallback}.mp3`)), e.id).toBe(true);
    }
  });
});

describe('Manifest parser', () => {
  it('accepts a top-level array or {entries}', () => {
    const e = { id: 'sfx_a', bus: 'sfx', group: 'world', files: ['audio/sfx/sfx_a_01.ogg', 'audio/sfx/sfx_a_01.m4a', 'audio/sfx/sfx_a_02.ogg'] };
    for (const raw of [[e], { entries: [e] }, { sounds: [e] }]) {
      const m = new Manifest(raw);
      expect(m.problems).toEqual([]);
      expect(m.get('sfx_a')!.variants.map((v) => v.stem)).toEqual(['audio/sfx/sfx_a_01', 'audio/sfx/sfx_a_02']);
    }
    expect(new Manifest({}).problems).toHaveLength(1);
  });

  it('reports bad ids, buses and duplicates', () => {
    const m = new Manifest([{ id: 'Bad-Id', bus: 'sfx' }, { id: 'sfx_x', bus: 'nope' }, { id: 'sfx_x', bus: 'sfx' }]);
    expect(m.problems.length).toBe(3);
  });
});
