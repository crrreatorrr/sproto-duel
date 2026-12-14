import { describe, expect, it, vi } from 'vitest';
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

describe('failures never escape (404, CORS, timeout, corrupt, decode rejecting)', () => {
  /** Waits for real timers (the loader's timeouts) and pending promise chains. */
  const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('a failed fetch of the real file (404, CORS) falls back to the other format, then the placeholder', async () => {
    const e = entry('sfx_staff_x_cast', { fallback: 'boltCast' });
    const h = makeHarness([e], { files: [...e.files!, PH] });
    // The asset index lists both formats, but the server refuses them.
    const deps = (h.loader as unknown as { deps: { fetch: (u: string) => Promise<ArrayBuffer> } }).deps;
    const real = deps.fetch;
    deps.fetch = (u) => (u.includes('placeholder') ? real(u) : Promise.reject(new TypeError('Failed to fetch (CORS)')));
    await h.ready();
    expect(h.loader.requested).toEqual(['/assets/audio/sfx/sfx_staff_x_cast.ogg', '/assets/audio/sfx/sfx_staff_x_cast.m4a', `/assets/${PH}`]);
    expect(h.loader.get('sfx_staff_x_cast')?.fallback).toBe('boltCast');
    // A refused fetch says nothing about Opus support: .ogg stays the first choice.
    expect(h.loader.oggBroken).toBe(false);
    expect(h.loader.isSilent('sfx_staff_x_cast')).toBe(false);
  });

  it('a fetch that hangs times out, the id goes silent, logged once, and the promise resolves', async () => {
    const h = makeHarness([entry('sfx_hang')]);
    const deps = (h.loader as unknown as { deps: Record<string, unknown> }).deps;
    let aborted = 0;
    deps.fetchTimeoutMs = 20;
    deps.fetch = (_u: string, signal?: AbortSignal) => {
      signal?.addEventListener('abort', () => aborted++);
      return new Promise<ArrayBuffer>(() => undefined);
    };
    h.engine.unlock();
    const done = vi.fn();
    void h.engine.loadScope('match', ['sfx_hang']).then(done);
    await settle(300);
    expect(done).toHaveBeenCalled();
    expect(aborted).toBe(2); // the .ogg, then the .m4a
    expect(h.loader.isSilent('sfx_hang')).toBe(true);
    expect(h.engine.play('sfx_hang')).toBeNull();
    expect(h.logs.filter((l) => l.startsWith('sfx_hang:') && l.includes('silent'))).toHaveLength(1);
  });

  it('a decode that never settles times out too', async () => {
    const h = makeHarness([entry('sfx_stuck')]);
    (h.loader as unknown as { deps: Record<string, unknown> }).deps.decodeTimeoutMs = 20;
    h.ctx.decodeAudioData = () => new Promise(() => undefined);
    h.engine.unlock();
    await h.engine.loadScope('match', ['sfx_stuck']);
    expect(h.loader.isSilent('sfx_stuck')).toBe(true);
  });

  it('decodeAudioData rejecting on every file, the placeholder included, ends silent with no unhandled rejection', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const h = makeHarness([entry('sfx_bad', { fallback: 'boltCast' })], { files: [...entry('sfx_bad').files!, PH] });
      h.ctx.failDecode = true;
      await h.ready();
      await settle(10);
      expect(h.loader.isSilent('sfx_bad')).toBe(true);
      expect(h.engine.has('sfx_bad')).toBe(true);
      expect(h.engine.play('sfx_bad')).toBeNull();
      expect(h.logs.filter((l) => l.startsWith('sfx_bad:') && l.includes('silent'))).toHaveLength(1);
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('decodeAudioData that throws synchronously, or only calls back (old Safari), is handled', async () => {
    const throws = makeHarness([entry('sfx_sync')]);
    throws.ctx.decodeAudioData = (() => {
      throw new TypeError('sync throw');
    }) as unknown as typeof throws.ctx.decodeAudioData;
    await throws.ready();
    expect([throws.loader.isSilent('sfx_sync'), throws.loader.isLoaded('sfx_sync')]).toEqual([true, false]);

    const cb = makeHarness([entry('sfx_cb')]);
    const real = cb.ctx.decodeAudioData.bind(cb.ctx);
    cb.ctx.decodeAudioData = ((data: ArrayBuffer, ok?: (b: unknown) => void, bad?: (e: unknown) => void) => {
      void real(data).then(ok, bad);
      return undefined;
    }) as unknown as typeof cb.ctx.decodeAudioData;
    await cb.ready();
    expect(cb.loader.isLoaded('sfx_cb')).toBe(true);
  });

  it('a fetch dep that throws synchronously frees its slot: the queue keeps moving', async () => {
    const entries = Array.from({ length: 8 }, (_, i) => entry(`sfx_q${i}`));
    const h = makeHarness(entries);
    const deps = (h.loader as unknown as { deps: { fetch: (u: string) => Promise<ArrayBuffer> } }).deps;
    const real = deps.fetch;
    deps.fetch = (u) => {
      if (u.includes('sfx_q0') || u.includes('sfx_q5')) throw new Error('sync');
      return real(u);
    };
    await h.ready();
    expect(entries.filter((e) => h.loader.isLoaded(e.id)).length).toBe(6);
  });

  it('noContext(): bytes waiting to decode give up, nothing more is fetched, every id is silent', async () => {
    const h = makeHarness([entry('sfx_a'), entry('sfx_b')]);
    const first = h.engine.loadScope('boot', ['sfx_a']);
    await flush(10);
    expect(h.fetched).toHaveLength(1);
    h.loader.noContext();
    await first;
    await h.engine.loadScope('match', ['sfx_b']);
    expect(h.fetched).toHaveLength(1);
    expect([h.loader.isSilent('sfx_a'), h.loader.isSilent('sfx_b')]).toEqual([true, true]);
  });
});

describe('partial delivery (generation paused part way)', () => {
  it('only the delivered variants play: missing ones are skipped, never filled with the placeholder', async () => {
    const e = entry('sfx_multi', { variants: 4, fallback: 'boltHit' });
    const delivered = e.files!.filter((f) => f.includes('_01.'));
    const h = makeHarness([e], { files: [...delivered, 'audio/placeholder/boltHit.mp3'] });
    await h.ready();
    const loaded = h.loader.get('sfx_multi')!;
    expect(loaded.fallback).toBeNull();
    expect(loaded.buffers).toHaveLength(1);
    expect(h.fetched).toEqual(['/assets/audio/sfx/sfx_multi_01.ogg']);
    // Round-robin over what is there: every play is the real take (within maxInstances 4).
    for (let i = 0; i < 3; i++) {
      expect(h.engine.play('sfx_multi')).not.toBeNull();
      h.ctx.advance(0.05); // past the per-sound repeat gap
    }
    expect(h.ctx.sources.every((src) => src.buffer === (loaded.buffers[0] as unknown))).toBe(true);
  });

  it('with nothing delivered the placeholder stands in alone', async () => {
    const e = entry('sfx_multi', { variants: 4, fallback: 'boltHit' });
    const h = makeHarness([e], { files: ['audio/placeholder/boltHit.mp3'] });
    await h.ready();
    expect(h.loader.get('sfx_multi')).toMatchObject({ fallback: 'boltHit' });
    expect(h.loader.get('sfx_multi')!.buffers).toHaveLength(1);
  });
});
