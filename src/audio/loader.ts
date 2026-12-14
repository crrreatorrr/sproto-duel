/**
 * Sound loading (SOUND_ARCHITECTURE.md §4): format choice, fetch (4 at a time), decode, scopes with
 * refcounted buffers, and the fallback chain.
 *
 * - **Existence:** a file counts only if it is in `virtual:asset-index` (the list of files under
 *   public/assets that Vite builds at dev/build time), so missing files are never requested. When a
 *   generated file lands at its manifest path, it is picked up with no code change.
 * - **Format:** Opus-in-Ogg where `canPlayType` says so, else AAC `.m4a` (Safari/iOS). A failed `.ogg`
 *   decode marks Ogg broken, retries the `.m4a`, and uses `.m4a` from then on.
 * - **Fallback chain per variant:** chosen format → other format → the manifest `fallback` legacy
 *   placeholder (`audio/placeholder/<key>.mp3`) → silent (`console.debug` once per id in dev).
 * - **Cache:** decoded buffers keyed by URL, referenced by scope. `unloadScope` drops buffers no
 *   scope holds; voices still playing keep their own reference. Bytes may be fetched before the
 *   AudioContext exists; decoding waits for `attach(ctx)`.
 * - **Failures never escape:** a 404, a CORS or network error, a fetch or decode that hangs past its
 *   timeout, corrupt bytes or `decodeAudioData` rejecting (or throwing) all count as "this file did
 *   not load": the chain moves on, and an id with nothing left is marked silent. Each is logged once.
 *   Every promise the loader returns resolves; none rejects. Without an AudioContext at all
 *   (`noContext()`), nothing more is fetched and every id is silent.
 */
import { AUDIO_CONFIG, audioDebug } from './audioConfig';
import { placeholderPath } from './legacy';
import { extOf, stemOf, type Manifest, type SoundEntry } from './manifest';
import type { SoundId } from './types';

export interface LoaderDeps {
  /** True when `path` (under public/assets) exists. */
  exists(path: string): boolean;
  /** Fetchable URL of a path under public/assets. */
  url(path: string): string;
  /**
   * Bytes of a URL; rejects on a network error or a non-2xx status. `signal` aborts when the fetch
   * timed out.
   */
  fetch(url: string, signal?: AbortSignal): Promise<ArrayBuffer>;
  /** `HTMLMediaElement.canPlayType`. */
  canPlayType(mime: string): string;
  /** Debug log (dev). Default: console.debug when audio debug is on. */
  log?(msg: string): void;
  /** Fetch timeout (ms). Default `FETCH_TIMEOUT_MS`. */
  fetchTimeoutMs?: number;
  /** Decode timeout (ms). Default `DECODE_TIMEOUT_MS`. */
  decodeTimeoutMs?: number;
}

export interface LoadedSound {
  /** One buffer per variant that decoded. */
  readonly buffers: readonly AudioBuffer[];
  /** The legacy key when these are its placeholder, else null. */
  readonly fallback: string | null;
}

interface CacheEntry {
  refs: Set<string>;
  promise: Promise<AudioBuffer | null> | null;
  buffer: AudioBuffer | null;
  failed: boolean;
}

/** Placeholder extensions `gen:audio` may have written. */
const PLACEHOLDER_EXTS = ['mp3', 'wav', 'ogg', 'm4a'];
/** Pseudo-scope for ids played before any scope loaded them; never unloaded. */
export const LAZY_SCOPE = 'lazy';
/** A fetch still pending after this long counts as failed (and is aborted). */
export const FETCH_TIMEOUT_MS = 20_000;
/** A decode still pending after this long counts as failed (Safari can leave one hanging). */
export const DECODE_TIMEOUT_MS = 15_000;

export class AudioLoader {
  /** Set after an `.ogg` failed to decode: `.m4a` from then on. */
  oggBroken = false;
  private ctx: BaseAudioContext | null = null;
  /** Set by `noContext()`: there will never be a context to decode with. */
  private disabled = false;
  private ctxWaiters: ((ctx: BaseAudioContext | null) => void)[] = [];
  private readonly cache = new Map<string, CacheEntry>();
  private readonly loaded = new Map<SoundId, LoadedSound>();
  private readonly pending = new Map<SoundId, Promise<void>>();
  private readonly silent = new Set<SoundId>();
  private readonly scopeIds = new Map<string, Set<SoundId>>();
  private readonly scopeUrls = new Map<string, Set<string>>();
  private readonly scopeGen = new Map<string, number>();
  private readonly logged = new Set<string>();
  private active = 0;
  private readonly queue: (() => void)[] = [];
  /** URLs whose bytes arrived but did not decode (a fetch failure says nothing about the format). */
  private readonly decodeFailed = new Set<string>();
  /** URLs requested, in order (tests and the dev log). */
  readonly requested: string[] = [];

  constructor(private readonly manifest: Manifest, private readonly deps: LoaderDeps) {}

  /** The context decoding uses. Decodes queued before this start now. */
  attach(ctx: BaseAudioContext): void {
    if (this.ctx || this.disabled) return;
    this.ctx = ctx;
    this.wake(ctx);
  }

  /**
   * No AudioContext can exist (Web Audio missing or blocked): fetched bytes waiting to decode give
   * up, and nothing more is fetched. Every id ends silent.
   */
  noContext(): void {
    if (this.ctx || this.disabled) return;
    this.disabled = true;
    this.logOnce('noctx', 'no AudioContext: audio is off, nothing more is fetched');
    this.wake(null);
  }

  private wake(ctx: BaseAudioContext | null): void {
    const waiters = this.ctxWaiters;
    this.ctxWaiters = [];
    for (const w of waiters) w(ctx);
  }

  /** The format to try first: 'ogg' (Opus) or 'm4a' (AAC). */
  preferred(): 'ogg' | 'm4a' {
    if (this.oggBroken) return 'm4a';
    return this.deps.canPlayType(AUDIO_CONFIG.formats.ogg) ? 'ogg' : 'm4a';
  }

  /** Paths to try for each variant of `entry`, best first, only files that exist. */
  candidates(entry: SoundEntry): string[][] {
    const first = this.preferred();
    const order = first === 'ogg' ? ['ogg', 'm4a'] : ['m4a', 'ogg'];
    return entry.variants.map((v) => {
      const out: string[] = [];
      for (const ext of order) {
        const p = v.files[ext];
        if (p && this.deps.exists(p)) out.push(p);
      }
      // Any other delivered format (e.g. mp3) as a last resort.
      for (const [ext, p] of Object.entries(v.files)) if (!order.includes(ext) && this.deps.exists(p)) out.push(p);
      return out;
    });
  }

  /** The legacy placeholder path for `entry`, if one exists on disk. */
  placeholder(entry: SoundEntry): string | null {
    if (!entry.fallback) return null;
    const base = stemOf(placeholderPath(entry.fallback));
    for (const ext of PLACEHOLDER_EXTS) if (this.deps.exists(`${base}.${ext}`)) return `${base}.${ext}`;
    return null;
  }

  /** True when `id` can sound: real files or a placeholder exist. */
  available(id: SoundId): boolean {
    const e = this.manifest.get(id);
    if (!e) return false;
    return this.candidates(e).some((c) => c.length > 0) || this.placeholder(e) !== null;
  }

  /** True when `id` resolves to its real files (not the placeholder). */
  hasRealFiles(id: SoundId): boolean {
    const e = this.manifest.get(id);
    return !!e && this.candidates(e).some((c) => c.length > 0);
  }

  get(id: SoundId): LoadedSound | null {
    return this.loaded.get(id) ?? null;
  }

  isLoaded(id: SoundId): boolean {
    return (this.loaded.get(id)?.buffers.length ?? 0) > 0;
  }

  isSilent(id: SoundId): boolean {
    return this.silent.has(id);
  }

  /** Loading or loaded, so a play of it need not start a load. */
  known(id: SoundId): boolean {
    return this.loaded.has(id) || this.pending.has(id) || this.silent.has(id);
  }

  /** Scope names and their id counts (dev log). */
  scopes(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [s, ids] of this.scopeIds) out[s] = ids.size;
    return out;
  }

  idsOf(scope: string): SoundId[] {
    return [...(this.scopeIds.get(scope) ?? [])];
  }

  /** Decoded buffers held (dev log). */
  bufferCount(): number {
    let n = 0;
    for (const e of this.cache.values()) if (e.buffer) n++;
    return n;
  }

  /**
   * Loads `ids` as `scope`, replacing what the scope held before (buffers only the old set used are
   * released). Resolves once every id has decoded, fallen back or been found silent.
   */
  loadScope(scope: string, ids: readonly SoundId[]): Promise<void> {
    const gen = (this.scopeGen.get(scope) ?? 0) + 1;
    this.scopeGen.set(scope, gen);
    const prevUrls = this.scopeUrls.get(scope) ?? new Set<string>();
    const prevIds = this.scopeIds.get(scope) ?? new Set<SoundId>();
    const urls = new Set<string>();
    const next = new Set(ids);
    this.scopeUrls.set(scope, urls);
    this.scopeIds.set(scope, next);
    // Start every load first (each acquires its URLs synchronously), then release what is no longer used.
    const jobs = [...next].map((id) => this.loadId(id, scope, gen, urls));
    for (const u of prevUrls) if (!urls.has(u)) this.release(u, scope);
    for (const id of prevIds) if (!next.has(id)) this.forgetIfUnscoped(id);
    return Promise.all(jobs).then(() => undefined);
  }

  unloadScope(scope: string): void {
    this.scopeGen.set(scope, (this.scopeGen.get(scope) ?? 0) + 1);
    const urls = this.scopeUrls.get(scope);
    const ids = this.scopeIds.get(scope);
    this.scopeUrls.delete(scope);
    this.scopeIds.delete(scope);
    if (urls) for (const u of urls) this.release(u, scope);
    if (ids) for (const id of ids) this.forgetIfUnscoped(id);
  }

  /** Starts loading `id` into the lazy scope if nothing has (a play before its scope loaded). */
  ensure(id: SoundId): void {
    if (this.known(id) || !this.manifest.has(id)) return;
    let ids = this.scopeIds.get(LAZY_SCOPE);
    let urls = this.scopeUrls.get(LAZY_SCOPE);
    if (!ids || !urls) {
      this.scopeIds.set(LAZY_SCOPE, (ids = new Set()));
      this.scopeUrls.set(LAZY_SCOPE, (urls = new Set()));
    }
    ids.add(id);
    void this.loadId(id, LAZY_SCOPE, this.scopeGen.get(LAZY_SCOPE) ?? 0, urls);
  }

  logOnce(key: string, msg: string): void {
    if (this.logged.has(key)) return;
    this.logged.add(key);
    if (this.deps.log) this.deps.log(msg);
    else if (audioDebug()) console.debug(`[audio] ${msg}`);
  }

  // ---- internals ----

  private loadId(id: SoundId, scope: string, gen: number, urls: Set<string>): Promise<void> {
    const entry = this.manifest.get(id);
    if (!entry) {
      this.logOnce(`unknown:${id}`, `unknown sound id ${id}`);
      return Promise.resolve();
    }
    if (this.isLoaded(id)) {
      // Already decoded for another scope: hold its buffers for this one too.
      for (const u of this.urlsOfLoaded(id)) void this.acquire(u, scope, urls);
      return Promise.resolve();
    }
    if (this.silent.has(id)) return Promise.resolve();
    const inflight = this.pending.get(id);
    if (inflight) {
      // Another scope is loading it: hold the same URLs once that lands.
      return inflight
        .then(() => {
          if (this.scopeGen.get(scope) === gen) for (const u of this.urlsOfLoaded(id)) void this.acquire(u, scope, urls);
        })
        .catch((err: unknown) => this.logOnce(`error:${id}`, `${id}: load failed (${String(err)})`));
    }
    const p = Promise.resolve()
      .then(() => this.resolveId(entry, scope, urls))
      .then((loaded) => {
        this.pending.delete(id);
        if (!loaded) {
          this.silent.add(id);
          this.logOnce(`silent:${id}`, `${id}: no file and no placeholder, silent until generated`);
          return;
        }
        // The scope was unloaded or replaced meanwhile and nothing else holds the id: drop it.
        if (this.scopeGen.get(scope) !== gen && !this.inAnyScope(id)) return;
        this.loaded.set(id, loaded);
      })
      .catch((err: unknown) => {
        // A bug, not a missing file: still silent (a later play must not refetch it every time).
        this.pending.delete(id);
        this.silent.add(id);
        this.logOnce(`error:${id}`, `${id}: load failed, silent (${String(err)})`);
      });
    this.pending.set(id, p);
    return p;
  }

  private urlOf = new Map<AudioBuffer, string>();

  private urlsOfLoaded(id: SoundId): string[] {
    const l = this.loaded.get(id);
    if (!l) return [];
    return l.buffers.map((b) => this.urlOf.get(b)).filter((u): u is string => !!u);
  }

  private async resolveId(entry: SoundEntry, scope: string, urls: Set<string>): Promise<LoadedSound | null> {
    const chains = this.candidates(entry).filter((c) => c.length > 0);
    if (chains.length > 0) {
      const bufs = await Promise.all(chains.map((c) => this.decodeChain(c, scope, urls)));
      const ok = bufs.filter((b): b is AudioBuffer => b !== null);
      if (ok.length > 0) return { buffers: ok, fallback: null };
      this.logOnce(`decode:${entry.id}`, `${entry.id}: no variant decoded, using the placeholder`);
    } else if (entry.fallback) {
      this.logOnce(`fallback:${entry.id}`, `${entry.id}: not generated yet, placeholder ${entry.fallback}`);
    }
    const ph = this.placeholder(entry);
    if (!ph) return null;
    const buf = await this.acquire(this.deps.url(ph), scope, urls);
    return buf ? { buffers: [buf], fallback: entry.fallback } : null;
  }

  private async decodeChain(paths: readonly string[], scope: string, urls: Set<string>): Promise<AudioBuffer | null> {
    for (const p of paths) {
      if (extOf(p) === 'ogg' && this.oggBroken) continue;
      const buf = await this.acquire(this.deps.url(p), scope, urls);
      if (buf) return buf;
      if (extOf(p) === 'ogg' && !this.oggBroken && this.decodeFailed.has(this.deps.url(p))) {
        this.oggBroken = true;
        this.logOnce('oggBroken', `.ogg decode failed (${p}); using .m4a from now on`);
      }
    }
    return null;
  }

  /** Adds `scope`'s reference to `url` and returns its decoded buffer (null if it failed). */
  private acquire(url: string, scope: string, urls: Set<string>): Promise<AudioBuffer | null> {
    let e = this.cache.get(url);
    if (!e) this.cache.set(url, (e = { refs: new Set(), promise: null, buffer: null, failed: false }));
    e.refs.add(scope);
    urls.add(url);
    if (e.buffer) return Promise.resolve(e.buffer);
    if (e.failed) return Promise.resolve(null);
    const entry = e;
    entry.promise ??= this.fetchDecode(url)
      .catch((err: unknown) => {
        this.logOnce(`load:${url}`, `load failed: ${url} (${String(err)})`);
        return null;
      })
      .then((buf) => {
        if (buf) {
          entry.buffer = buf;
          this.urlOf.set(buf, url);
        } else entry.failed = true;
        // Released while loading: keep nothing.
        if (entry.refs.size === 0) this.cache.delete(url);
        return buf;
      });
    return entry.promise;
  }

  private release(url: string, scope: string): void {
    const e = this.cache.get(url);
    if (!e) return;
    e.refs.delete(scope);
    if (e.refs.size === 0 && (e.buffer || e.failed)) this.cache.delete(url);
  }

  private inAnyScope(id: SoundId): boolean {
    for (const ids of this.scopeIds.values()) if (ids.has(id)) return true;
    return false;
  }

  private forgetIfUnscoped(id: SoundId): void {
    if (!this.inAnyScope(id)) this.loaded.delete(id);
  }

  private async fetchDecode(url: string): Promise<AudioBuffer | null> {
    if (this.disabled) return null;
    let bytes: ArrayBuffer;
    try {
      bytes = await this.limited(() => {
        this.requested.push(url);
        const ac = typeof AbortController === 'function' ? new AbortController() : null;
        return withTimeout(this.deps.fetch(url, ac?.signal), this.deps.fetchTimeoutMs ?? FETCH_TIMEOUT_MS, 'fetch', () => ac?.abort());
      });
      if (!bytes || typeof bytes.byteLength !== 'number') throw new Error('no bytes');
    } catch (err) {
      this.logOnce(`fetch:${url}`, `fetch failed: ${url} (${String(err)})`);
      return null;
    }
    const ctx = this.ctx ?? (await new Promise<BaseAudioContext | null>((res) => this.ctxWaiters.push(res)));
    if (!ctx) return null;
    try {
      const buf = await withTimeout(decode(ctx, bytes), this.deps.decodeTimeoutMs ?? DECODE_TIMEOUT_MS, 'decode');
      if (!buf || !(buf.duration > 0)) throw new Error('empty buffer');
      return buf;
    } catch (err) {
      this.decodeFailed.add(url);
      this.logOnce(`decodeErr:${url}`, `decode failed: ${url} (${String(err)})`);
      return null;
    }
  }

  private limited<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = () => {
        this.active++;
        // A dep that throws synchronously must not leave the slot taken or the queue stuck.
        Promise.resolve()
          .then(fn)
          .then(resolve, reject)
          .finally(() => {
            this.active--;
            this.queue.shift()?.();
          });
      };
      if (this.active < AUDIO_CONFIG.fetchConcurrency) run();
      else this.queue.push(run);
    });
  }
}

/**
 * `decodeAudioData` as a promise: the promise form where the browser returns one, the callback form
 * (old Safari's webkitAudioContext returns undefined), and a synchronous throw becomes a rejection.
 */
function decode(ctx: BaseAudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    const r = ctx.decodeAudioData(bytes, resolve, (e) => reject(e ?? new Error('decode error'))) as Promise<AudioBuffer> | undefined;
    if (r && typeof r.then === 'function') r.then(resolve, reject);
  });
}

/** Rejects with a timeout error after `ms` (and calls `onTimeout`) unless `p` settles first. */
function withTimeout<T>(p: Promise<T>, ms: number, what: string, onTimeout?: () => void): Promise<T> {
  if (!(ms > 0) || !Number.isFinite(ms)) return p;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      try {
        onTimeout?.();
      } catch {
        /* abort is best effort */
      }
      reject(new Error(`${what} timed out after ${ms} ms`));
    }, ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}
