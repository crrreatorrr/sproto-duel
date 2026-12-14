/**
 * A real `WebAudioEngine` + `AudioLoader` over `FakeAudioContext`, a small in-memory manifest and an
 * in-memory file set, for WP1's engine, loader and facade tests.
 */
import { AUDIO_CONFIG } from '../audioConfig';
import { WebAudioEngine, type EngineOptions } from '../engine';
import { AudioLoader, type LoaderDeps } from '../loader';
import { Manifest } from '../manifest';
import { FakeAudioContext, fakeAudioBytes } from './fakeAudio';

export interface TestEntry {
  id: string;
  bus?: string;
  group?: string | null;
  files?: string[];
  variants?: number;
  loop?: boolean;
  priority?: number;
  maxInstances?: number;
  gainDb?: number;
  pitchJitter?: number;
  scope?: string;
  spatial?: '2d' | '3d';
  fallback?: string | null;
  music?: { bpm: number; beatsPerBar: number; bars: number } | null;
}

/** Manifest entry for `id` with one .ogg/.m4a pair (or `variants` pairs) under audio/sfx/. */
export function entry(id: string, over: Partial<TestEntry> = {}): TestEntry {
  const n = over.variants ?? 1;
  const dir = id.startsWith('mus_') || id.startsWith('sting_') ? 'music' : id.startsWith('ui_') ? 'ui' : 'sfx';
  const stems = n === 1 ? [`audio/${dir}/${id}`] : Array.from({ length: n }, (_, i) => `audio/${dir}/${id}_0${i + 1}`);
  return {
    id,
    bus: 'sfx',
    group: 'world',
    files: stems.flatMap((s) => [`${s}.ogg`, `${s}.m4a`]),
    variants: n,
    loop: false,
    priority: 50,
    maxInstances: 4,
    gainDb: 0,
    pitchJitter: 0,
    scope: 'match',
    spatial: '2d',
    fallback: null,
    ...over,
  };
}

export interface HarnessOptions {
  /** Files present under public/assets (default: every file of every entry). */
  files?: Iterable<string>;
  /** `canPlayType` answer for Opus (default 'probably'). */
  opus?: boolean;
  /** Seconds of each fetched file by path suffix; default 1 s. Paths listed in `corrupt` fail to decode. */
  durations?: Record<string, number>;
  corrupt?: Iterable<string>;
  engine?: EngineOptions;
  /** Use `ctx` instead of a new FakeAudioContext. */
  ctx?: FakeAudioContext;
}

export interface Harness {
  manifest: Manifest;
  loader: AudioLoader;
  engine: WebAudioEngine;
  ctx: FakeAudioContext;
  files: Set<string>;
  fetched: string[];
  logs: string[];
  /** Unlocks the engine and loads `ids` (default: all) as scope 'match'. */
  ready(ids?: string[]): Promise<void>;
}

export function makeHarness(entries: TestEntry[], opts: HarnessOptions = {}): Harness {
  const manifest = new Manifest({ sounds: entries });
  const files = new Set(opts.files ?? entries.flatMap((e) => e.files ?? []));
  const corrupt = new Set(opts.corrupt ?? []);
  const fetched: string[] = [];
  const logs: string[] = [];
  const BASE = '/assets/';
  const deps: LoaderDeps = {
    exists: (p) => files.has(p),
    url: (p) => BASE + p,
    fetch: (url) => {
      fetched.push(url);
      const path = url.slice(BASE.length);
      if (!files.has(path)) return Promise.reject(new Error('404'));
      const secs = Object.entries(opts.durations ?? {}).find(([k]) => path.endsWith(k))?.[1] ?? 1;
      return Promise.resolve(fakeAudioBytes(secs, { corrupt: corrupt.has(path) }));
    },
    canPlayType: (mime) => (mime.includes('opus') ? (opts.opus === false ? '' : 'probably') : 'maybe'),
    log: (m) => logs.push(m),
  };
  const loader = new AudioLoader(manifest, deps);
  const ctx = opts.ctx ?? new FakeAudioContext();
  const engine = new WebAudioEngine(manifest, loader, {
    createContext: () => ctx.asAudioContext(),
    doc: null,
    gestures: null,
    rand: () => 0.5,
    // Desktop values, whatever machine runs the tests.
    hrtfBudget: AUDIO_CONFIG.hrtfBudget,
    voiceCap: AUDIO_CONFIG.voices.globalCap,
    ...opts.engine,
  });
  return {
    manifest, loader, engine, ctx, files, fetched, logs,
    async ready(ids) {
      engine.unlock();
      await flush();
      await engine.loadScope('match', ids ?? manifest.ids());
    },
  };
}

/** Lets pending promise chains run. */
export async function flush(times = 5): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
}
