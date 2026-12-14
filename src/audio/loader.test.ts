import { describe, expect, it } from 'vitest';
import { entry, flush, makeHarness } from './testing/engineHarness';

const PH = 'audio/placeholder/boltCast.mp3';

describe('format choice', () => {
  it('Opus-capable browsers get .ogg, Safari gets .m4a', async () => {
    const chrome = makeHarness([entry('sfx_a')]);
    await chrome.ready();
    expect(chrome.fetched).toEqual(['/assets/audio/sfx/sfx_a.ogg']);
    const safari = makeHarness([entry('sfx_a')], { opus: false });
    await safari.ready();
    expect(safari.fetched).toEqual(['/assets/audio/sfx/sfx_a.m4a']);
  });

  it('an .ogg that fails to decode retries the .m4a and switches to .m4a for good', async () => {
    const h = makeHarness([entry('sfx_a'), entry('sfx_b')], { corrupt: ['audio/sfx/sfx_a.ogg'] });
    await h.ready(['sfx_a']);
    expect(h.fetched).toEqual(['/assets/audio/sfx/sfx_a.ogg', '/assets/audio/sfx/sfx_a.m4a']);
    expect(h.loader.oggBroken).toBe(true);
    expect(h.loader.isLoaded('sfx_a')).toBe(true);
    await h.engine.loadScope('boot', ['sfx_b']);
    expect(h.fetched.at(-1)).toBe('/assets/audio/sfx/sfx_b.m4a');
  });
});

describe('fallback chain', () => {
  it('missing file → placeholder, never requesting the missing file', async () => {
    const h = makeHarness([entry('sfx_staff_x_cast', { fallback: 'boltCast' })], { files: [PH] });
    await h.ready();
    expect(h.fetched).toEqual([`/assets/${PH}`]);
    expect(h.loader.get('sfx_staff_x_cast')?.fallback).toBe('boltCast');
    expect(h.engine.has('sfx_staff_x_cast')).toBe(true);
  });

  it('no file and no placeholder → silent, logged once', async () => {
    const h = makeHarness([entry('sfx_new')], { files: [] });
    await h.ready();
    expect(h.fetched).toEqual([]);
    expect(h.loader.isSilent('sfx_new')).toBe(true);
    expect(h.engine.has('sfx_new')).toBe(false);
    expect(h.engine.play('sfx_new')).toBeNull();
    expect(h.engine.play('sfx_new')).toBeNull();
    expect(h.logs.filter((l) => l.includes('sfx_new'))).toHaveLength(1);
  });

  it('every variant failing to decode falls back to the placeholder', async () => {
    const e = entry('sfx_v', { variants: 2, fallback: 'boltCast' });
    const h = makeHarness([e], { files: [...e.files!, PH], corrupt: e.files });
    await h.ready();
    expect(h.loader.get('sfx_v')?.fallback).toBe('boltCast');
  });

  it('real files win over the placeholder as soon as they exist (no code change)', async () => {
    const e = entry('sfx_staff_x_cast', { fallback: 'boltCast' });
    const h = makeHarness([e], { files: [...e.files!, PH] });
    await h.ready();
    expect(h.loader.get('sfx_staff_x_cast')?.fallback).toBeNull();
    expect(h.fetched).not.toContain(`/assets/${PH}`);
  });
});

describe('scopes', () => {
  it('decodes after attach; bytes may come first', async () => {
    const h = makeHarness([entry('sfx_a')]);
    const p = h.engine.loadScope('boot', ['sfx_a']);
    await flush(10);
    expect(h.fetched).toHaveLength(1);
    expect(h.ctx.decodeCalls).toHaveLength(0);
    h.engine.unlock();
    await p;
    expect(h.loader.isLoaded('sfx_a')).toBe(true);
  });

  it('a shared buffer stays until every scope holding it is unloaded', async () => {
    const h = makeHarness([entry('sfx_a', { fallback: 'boltCast' }), entry('sfx_b', { fallback: 'boltCast' })], { files: [PH] });
    h.engine.unlock();
    await h.engine.loadScope('arena:desert', ['sfx_a']);
    await h.engine.loadScope('boss:sahil', ['sfx_b']);
    expect(h.loader.bufferCount()).toBe(1);
    expect(h.fetched).toHaveLength(1);
    h.engine.unloadScope('arena:desert');
    expect(h.loader.isLoaded('sfx_a')).toBe(false);
    expect(h.loader.isLoaded('sfx_b')).toBe(true);
    expect(h.loader.bufferCount()).toBe(1);
    h.engine.unloadScope('boss:sahil');
    expect(h.loader.bufferCount()).toBe(0);
  });

  it('reloading a scope replaces its set and releases what only the old set used', async () => {
    const h = makeHarness([entry('sfx_a'), entry('sfx_b'), entry('sfx_c')]);
    h.engine.unlock();
    await h.engine.loadScope('match', ['sfx_a', 'sfx_b']);
    await h.engine.loadScope('match', ['sfx_b', 'sfx_c']);
    expect(h.loader.isLoaded('sfx_a')).toBe(false);
    expect(h.loader.isLoaded('sfx_b')).toBe(true);
    expect(h.loader.isLoaded('sfx_c')).toBe(true);
    expect(h.fetched.filter((u) => u.includes('sfx_b'))).toHaveLength(1);
    expect(h.loader.bufferCount()).toBe(2);
  });

  it('fetches at most 4 at a time', async () => {
    const entries = Array.from({ length: 10 }, (_, i) => entry(`sfx_n${i}`));
    const h = makeHarness(entries);
    let active = 0;
    let peak = 0;
    const deps = (h.loader as unknown as { deps: { fetch: (u: string) => Promise<ArrayBuffer> } }).deps;
    const real = deps.fetch;
    deps.fetch = async (u) => {
      active++;
      peak = Math.max(peak, active);
      await flush(3);
      active--;
      return real(u);
    };
    await h.ready();
    expect(peak).toBe(4);
    expect(entries.every((e) => h.loader.isLoaded(e.id))).toBe(true);
  });

  it('a play before the scope loaded starts a lazy load and is skipped', async () => {
    const h = makeHarness([entry('sfx_a')]);
    h.engine.unlock();
    expect(h.engine.play('sfx_a')).toBeNull();
    await flush(20);
    expect(h.loader.isLoaded('sfx_a')).toBe(true);
    expect(h.engine.play('sfx_a')).not.toBeNull();
  });
});
