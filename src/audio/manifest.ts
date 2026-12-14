/**
 * Reads `sound_manifest.json` (SOUND_ARCHITECTURE.md §2.2, AUDIO_SPEC §7). The manifest is the
 * source of truth for ids, buses, groups, scopes and per-id tuning.
 *
 * - Accepts `{sounds: [...]}`, `{entries: [...]}` or a top-level array.
 * - Groups `files` by stem: `audio/sfx/x_01.ogg` + `x_01.m4a` are one variant with two formats.
 * - Music tempo comes from `music: {bpm, beatsPerBar, bars}` (`bars` → `MusicMeta.loopBars`),
 *   else from `MUSIC_META` in musicConfig.ts.
 */
import raw from './sound_manifest.json';
import { MUSIC_META } from './musicConfig';
import type { BusId, MusicMeta, SoundId, VoiceGroup } from './types';

/** One variant: the same take in each delivered format, keyed by extension without the dot. */
export interface SoundVariant {
  stem: string;
  files: Readonly<Record<string, string>>;
}

export interface SoundEntry {
  readonly id: SoundId;
  /** Manifest bus: 'music' | 'ambience' | 'sfx' | 'ui' | 'voice'. */
  readonly bus: BusId;
  readonly group: VoiceGroup | null;
  readonly variants: readonly SoundVariant[];
  readonly loop: boolean;
  readonly priority: number;
  readonly maxInstances: number;
  readonly gainDb: number;
  readonly pitchJitter: number;
  /** `boot`, `match`, `arena:<theme>`, `boss:<id>`. */
  readonly scope: string;
  readonly spatial: '2d' | '3d';
  /** Legacy camelCase key (legacy.ts `SoundKey`) whose placeholder plays while the new file is missing. */
  readonly fallback: string | null;
  readonly music: MusicMeta | null;
  readonly status: string;
}

const ID_RE = /^(mus|amb|sfx|sting|ui|vo)_[a-z0-9_]+$/;
const BUSES: ReadonlySet<string> = new Set(['master', 'music', 'musicTrack', 'musicSting', 'ambience', 'sfx', 'ui', 'voice']);
const GROUPS: ReadonlySet<string> = new Set(['player', 'enemy', 'boss', 'world', 'focus', 'ambience', 'ui', 'sting', 'voice']);

export function musicMeta(bpm: number, beatsPerBar: number, loopBars: number): MusicMeta {
  return { bpm, beatsPerBar, loopBars, loopSeconds: (loopBars * beatsPerBar * 60) / bpm };
}

/** `audio/sfx/x_01.ogg` → `audio/sfx/x_01`. */
export const stemOf = (path: string): string => path.replace(/\.[^./]+$/, '');
export const extOf = (path: string): string => {
  const m = /\.([^./]+)$/.exec(path);
  return m ? m[1].toLowerCase() : '';
};

function groupVariants(files: readonly string[]): SoundVariant[] {
  const byStem = new Map<string, Record<string, string>>();
  for (const f of files) {
    const stem = stemOf(f);
    let rec = byStem.get(stem);
    if (!rec) byStem.set(stem, (rec = {}));
    rec[extOf(f)] = f;
  }
  return [...byStem].map(([stem, rec]) => ({ stem, files: rec }));
}

type RawEntry = Record<string, unknown>;

function num(v: unknown, d: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

function parseEntry(e: RawEntry, problems: string[]): SoundEntry | null {
  const id = e.id;
  if (typeof id !== 'string' || !id) {
    problems.push(`entry without an id: ${JSON.stringify(e).slice(0, 80)}`);
    return null;
  }
  const bus = typeof e.bus === 'string' && BUSES.has(e.bus) ? (e.bus as BusId) : null;
  if (!bus) problems.push(`${id}: bad bus ${String(e.bus)}`);
  const group = typeof e.group === 'string' && GROUPS.has(e.group) ? (e.group as VoiceGroup) : null;
  if (e.group != null && !group) problems.push(`${id}: bad group ${String(e.group)}`);
  const files = Array.isArray(e.files) ? e.files.filter((f): f is string => typeof f === 'string') : [];
  let music: MusicMeta | null = null;
  const m = e.music as Record<string, unknown> | null | undefined;
  if (m && typeof m === 'object' && typeof m.bpm === 'number') {
    const bars = num(m.bars ?? m.loopBars, 0);
    if (bars > 0) music = musicMeta(m.bpm, num(m.beatsPerBar, 4), bars);
  }
  music ??= MUSIC_META[id] ?? null;
  return {
    id,
    bus: bus ?? 'sfx',
    group,
    variants: groupVariants(files),
    loop: e.loop === true,
    priority: num(e.priority, 50),
    maxInstances: Math.max(1, num(e.maxInstances, 4)),
    gainDb: num(e.gainDb, 0),
    pitchJitter: Math.max(0, num(e.pitchJitter, 0.03)),
    scope: typeof e.scope === 'string' ? e.scope : 'match',
    spatial: e.spatial === '3d' ? '3d' : '2d',
    fallback: typeof e.fallback === 'string' && e.fallback ? e.fallback : null,
    music,
    status: typeof e.status === 'string' ? e.status : 'new',
  };
}

export class Manifest {
  private readonly byId = new Map<SoundId, SoundEntry>();
  /** Parse problems (bad bus, duplicate id...). Tests assert this is empty. */
  readonly problems: string[] = [];

  constructor(raw: unknown) {
    const list: unknown = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object'
        ? ((raw as Record<string, unknown>).sounds ?? (raw as Record<string, unknown>).entries)
        : null;
    if (!Array.isArray(list)) {
      this.problems.push('manifest has no sounds array');
      return;
    }
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const e = parseEntry(item as RawEntry, this.problems);
      if (!e) continue;
      if (!ID_RE.test(e.id)) this.problems.push(`${e.id}: id does not match ${ID_RE}`);
      if (this.byId.has(e.id)) this.problems.push(`${e.id}: duplicate id`);
      this.byId.set(e.id, e);
    }
  }

  get size(): number {
    return this.byId.size;
  }

  has(id: SoundId): boolean {
    return this.byId.has(id);
  }

  get(id: SoundId): SoundEntry | undefined {
    return this.byId.get(id);
  }

  ids(): SoundId[] {
    return [...this.byId.keys()];
  }

  entries(): SoundEntry[] {
    return [...this.byId.values()];
  }

  /** Ids whose manifest scope is `scope`. */
  idsInScope(scope: string): SoundId[] {
    const out: SoundId[] = [];
    for (const e of this.byId.values()) if (e.scope === scope) out.push(e.id);
    return out;
  }

  scopes(): string[] {
    return [...new Set([...this.byId.values()].map((e) => e.scope))];
  }
}

/** The game's manifest (parsed once). */
export const MANIFEST = new Manifest(raw);
