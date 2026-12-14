import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IDS as AMBIENCE_IDS } from './ambience';
import { IDS as BOSS_IDS } from './bossSounds';
import { IDS as COMBAT_ALL, COMBAT_IDS } from './combatSounds';
import { IDS as DIRECTOR_IDS, GAUNTLET_IDS, STING_IDS } from './director';
import { ALL_GAME_EVENTS, HANDLED, IGNORED, coverageProblems } from './eventCoverage';
import { MANIFEST } from './manifest';
import { IDS as PROJECTILE_IDS } from './projectileSounds';
import { IDS as STAFF_IDS } from './staffSounds';
import { IDS as UI_ALL, UI_IDS } from './uiSounds';

const ASSETS = path.resolve('public/assets');
const onDisk = (p: string) => fs.existsSync(path.join(ASSETS, p));

/**
 * Per id: `ready` (every variant has both formats on disk), `partial` (some files of the id exist,
 * others do not: a broken delivery), or `pending` (nothing generated yet).
 */
function fileState(id: string): 'ready' | 'partial' | 'pending' {
  const files = MANIFEST.get(id)!.variants.flatMap((v) => Object.values(v.files));
  const present = files.filter(onDisk).length;
  return present === 0 ? 'pending' : present === files.length ? 'ready' : 'partial';
}

/** Ids whose files are not delivered yet, computed from disk: shrinks as generation lands. */
const PENDING_GENERATION = MANIFEST.ids().filter((id) => fileState(id) === 'pending');

describe('audio event coverage', () => {
  it('HANDLED ∪ IGNORED is every GameEvents key, with no overlap', () => {
    expect(coverageProblems()).toEqual([]);
    const union = new Set<string>([...HANDLED, ...Object.keys(IGNORED)]);
    expect([...union].sort()).toEqual([...ALL_GAME_EVENTS].sort());
  });

  it('callout and bossStage are ignored with reasons', () => {
    const ignored = IGNORED as Readonly<Record<string, string>>;
    expect(ignored.callout).toMatch(/\w/);
    expect(ignored.bossStage).toMatch(/\w/);
  });
});

describe('manifest files on disk', () => {
  it('no id is half delivered (each variant needs its .ogg and .m4a)', () => {
    const partial = MANIFEST.ids().filter((id) => fileState(id) === 'partial');
    expect(partial).toEqual([]);
  });

  it('every pending id falls back to an existing placeholder, or is silent by choice (fallback null)', () => {
    const silent: string[] = [];
    const broken: string[] = [];
    for (const id of PENDING_GENERATION) {
      const fb = MANIFEST.get(id)!.fallback;
      if (fb === null) silent.push(id);
      else if (!onDisk(`audio/placeholder/${fb}.mp3`)) broken.push(`${id} → ${fb}`);
    }
    expect(broken).toEqual([]);
    const ready = MANIFEST.size - PENDING_GENERATION.length;
    console.info(
      `[audio coverage] ${MANIFEST.size} ids: ${ready} delivered, ${PENDING_GENERATION.length} pending generation ` +
        `(${PENDING_GENERATION.length - silent.length} on a legacy placeholder, ${silent.length} silent until generated)`,
    );
    // The music loops are the first delivery; they must stay on disk.
    for (const id of ['mus_menu', 'mus_duel_moonlit', 'mus_boss_sahil_base']) expect(fileState(id), id).toBe('ready');
  });
});

describe('module ids are manifest ids', () => {
  const lists: Record<string, readonly string[]> = {
    director: DIRECTOR_IDS, STING_IDS, GAUNTLET_IDS, bossSounds: BOSS_IDS, combatSounds: COMBAT_ALL, COMBAT_IDS,
    staffSounds: STAFF_IDS, projectileSounds: PROJECTILE_IDS, uiSounds: UI_ALL, UI_IDS, ambience: AMBIENCE_IDS,
  };
  for (const [name, ids] of Object.entries(lists)) {
    it(name, () => {
      expect(ids.filter((id) => !MANIFEST.has(id))).toEqual([]);
    });
  }
});
