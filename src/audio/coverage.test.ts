import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IDS as AMBIENCE_IDS } from './ambience';
import { IDS as BOSS_IDS } from './bossSounds';
import { IDS as COMBAT_ALL, COMBAT_IDS } from './combatSounds';
import { IDS as DIRECTOR_IDS, GAUNTLET_IDS, STING_IDS } from './director';
import { BOSS_IDS as BOSS_ID_TABLE, BOSS_MUSIC_IDS, GENERIC, MUSIC, POWER_IDS, REWARD_TAG, STING } from './musicConfig';
import { ALL_GAME_EVENTS, HANDLED, IGNORED, coverageProblems } from './eventCoverage';
import { MANIFEST } from './manifest';
import { IDS as PROJECTILE_IDS } from './projectileSounds';
import { IDS as STAFF_IDS } from './staffSounds';
import { IDS as UI_ALL, UI_IDS } from './uiSounds';

const ASSETS = path.resolve('public/assets');
const onDisk = (p: string) => fs.existsSync(path.join(ASSETS, p));

/**
 * Per id: `ready` (at least one variant has both formats on disk; generation may deliver variants
 * one at a time, and the loader plays only the delivered ones), `partial` (a variant with one format
 * but not the other: a broken delivery), or `pending` (nothing generated yet).
 */
function fileState(id: string): 'ready' | 'partial' | 'pending' {
  const variants = MANIFEST.get(id)!.variants.map((v) => Object.values(v.files).map(onDisk));
  if (variants.some((v) => v.some(Boolean) && !v.every(Boolean))) return 'partial';
  return variants.some((v) => v.length > 0 && v.every(Boolean)) ? 'ready' : 'pending';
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
  it('no variant is half delivered (a delivered variant has its .ogg and its .m4a)', () => {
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

/**
 * Every id the director or a binding can play: the modules' id lists, plus the id tables in
 * musicConfig.ts (functions of a boss expanded over BOSS_MUSIC_IDS).
 */
function playableIds(): string[] {
  const out = new Set<string>([
    ...DIRECTOR_IDS, ...STING_IDS, ...GAUNTLET_IDS, ...BOSS_IDS, ...COMBAT_ALL, ...STAFF_IDS, ...PROJECTILE_IDS, ...UI_ALL,
    ...AMBIENCE_IDS,
  ]);
  const walk = (v: unknown): void => {
    if (typeof v === 'string') out.add(v);
    else if (typeof v === 'function') for (const b of BOSS_MUSIC_IDS) walk((v as (b: string) => unknown)(b));
    else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
  };
  for (const table of [MUSIC, STING, GENERIC, BOSS_ID_TABLE, REWARD_TAG, POWER_IDS]) walk(table);
  return [...out].sort();
}

/**
 * Playable ids allowed to be silent: no file on disk and no legacy placeholder. Each group says
 * why. When an id's files land it must leave this list (the test below fails until it does).
 */
const SILENT_ALLOWED: readonly (readonly [reason: string, ids: readonly string[]])[] = [
  [
    "Boss intense themes: no placeholder by design. A loop of another length must never pass for one; until they exist stages 2-3 play the base theme with musicConfig's runtime intensity steps.",
    [
      'mus_boss_sahil_intense', 'mus_boss_pumpdump_intense', 'mus_boss_broccoli_intense', 'mus_boss_agent_intense',
      'mus_boss_tinubu_intense',
    ],
  ],
  [
    "Loops pending generation (hazards, projectile travel, reward channels, shimmer): no legacy loop fits, and a wrong loop under a fight is worse than none.",
    [
      'sfx_brazier_loop', 'sfx_spring_loop', 'sfx_hazard_pool_loop', 'sfx_boss_sahil_quicksand_loop',
      'sfx_boss_pumpdump_liquidation_pit_loop', 'sfx_boss_pumpdump_block_slide_loop',
      'sfx_boss_broccoli_toxic_runoff_loop', 'sfx_boss_agent_live_wires_loop', 'sfx_boss_tinubu_magma_loop',
      'sfx_boss_broccoli_hotbox_loop', 'sfx_staff_momentum_trail_loop', 'sfx_reward_carpet_ride_loop',
      'sfx_reward_vape_cloud_loop', 'sfx_reward_breath_loop', 'sfx_ticket_hover_loop', 'sfx_ult_wave_loop',
      'sfx_staff_sproto_travel_loop', 'sfx_staff_momentum_travel_loop', 'sfx_staff_moonward_travel_loop',
      'sfx_staff_nobu_travel_loop', 'sfx_staff_fighters_might_travel_loop', 'sfx_staff_alien_ray_travel_loop',
      'sfx_staff_shooter_travel_loop', 'sfx_staff_fighter_travel_loop', 'sfx_skin_rugroll_travel_loop',
      'sfx_skin_carpet_travel_loop', 'sfx_skin_phone_travel_loop', 'sfx_skin_pig_travel_loop',
      'sfx_skin_floret_travel_loop', 'sfx_skin_broccoli_travel_loop', 'sfx_skin_bullet_travel_loop',
      'sfx_skin_grenade_travel_loop', 'sfx_skin_hellfire_travel_loop', 'sfx_skin_skull_travel_loop',
      'sfx_reward_shimmer_loop',
    ],
  ],
  [
    "Boss signatures pending generation (intro tags, stage pulses, volleys, partner-down, infection drain): silent until generated.",
    [
      'sfx_boss_sahil_volley', 'sfx_boss_pumpdump_volley_pump', 'sfx_boss_pumpdump_volley_moon',
      'sfx_boss_broccoli_volley', 'sfx_boss_agent_volley', 'sfx_boss_tinubu_volley', 'sfx_boss_volley_tell',
      'sfx_boss_pumpdump_partner_down', 'sfx_boss_tinubu_infection_drain', 'sfx_pulse_hit', 'sting_boss_sahil_intro',
      'sfx_pulse_sahil', 'sting_boss_pumpdump_intro', 'sfx_pulse_pumpdump', 'sting_boss_broccoli_intro',
      'sfx_pulse_broccoli', 'sting_boss_agent_intro', 'sfx_pulse_agent', 'sting_boss_tinubu_intro',
      'sfx_pulse_tinubu',
    ],
  ],
  [
    "Round and gauntlet stingers pending generation: silent until generated.",
    [
      'sting_ko_hit', 'sting_round_intro', 'sting_match_point', 'sting_final_round', 'sting_draw', 'sting_time_up',
      'sting_sudden_death', 'sting_fight_cap', 'sting_gauntlet_complete', 'sting_clock_tick',
    ],
  ],
  [
    "Menu and reveal UI cues pending generation: silent until generated.",
    [
      'ui_pause', 'ui_unpause', 'ui_toast', 'ui_match_found', 'ui_lesson_complete', 'ui_menu_open', 'ui_menu_close',
      'ui_boss_card_reveal', 'ui_unlock', 'ui_quip_blip', 'ui_cooldown_ready', 'sfx_reward_reveal_whoosh',
      'sfx_reward_reveal_impact',
    ],
  ],
  [
    "Footsteps pending generation: no legacy placeholder exists for them.",
    [
      'sfx_wizard_footstep_stone', 'sfx_wizard_footstep_sand', 'sfx_wizard_footstep_tile',
      'sfx_wizard_footstep_metal',
    ],
  ],
  [
    "One-shots pending generation with no fitting legacy placeholder.",
    [
      'sfx_fire_ring_close', 'sfx_ult_wave_hit', 'sfx_opponent_ko', 'sfx_hit_confirm', 'sfx_wizard_ko',
      'sfx_cover_debris', 'sfx_reward_pump_end', 'sfx_reward_vape_heal_tick', 'sfx_reward_lockon_end',
      'sfx_reward_breath_end', 'sfx_bolt_flyby',
    ],
  ],
];

describe('every playable id can sound, or is silent by an explicit choice', () => {
  const playable = playableIds();
  const allowed = new Map<string, string>();
  for (const [reason, ids] of SILENT_ALLOWED) for (const id of ids) allowed.set(id, reason);
  const hasFile = (id: string) => MANIFEST.get(id)!.variants.some((v) => Object.values(v.files).some(onDisk));
  const placeholder = (id: string) => {
    const fb = MANIFEST.get(id)!.fallback;
    return fb !== null && onDisk(`audio/placeholder/${fb}.mp3`);
  };

  it('the id tables in musicConfig.ts name manifest ids', () => {
    expect(playable.filter((id) => !MANIFEST.has(id))).toEqual([]);
  });

  it('each one has a file on disk, a legacy placeholder, or a reasoned entry in SILENT_ALLOWED', () => {
    const unexplained = playable.filter((id) => MANIFEST.has(id) && !hasFile(id) && !placeholder(id) && !allowed.has(id));
    expect(unexplained).toEqual([]);
  });

  it('SILENT_ALLOWED holds only playable ids that really are silent (delivered ones must leave it)', () => {
    const stale = [...allowed.keys()].filter((id) => !playable.includes(id) || hasFile(id) || placeholder(id));
    expect(stale).toEqual([]);
    for (const [reason] of SILENT_ALLOWED) expect(reason.length).toBeGreaterThan(20);
  });

  it('the five boss intense themes are silent by design (never a placeholder)', () => {
    for (const b of BOSS_MUSIC_IDS) {
      const id = MUSIC.intense(b);
      expect(MANIFEST.get(id)!.fallback, id).toBeNull();
      if (!hasFile(id)) expect(allowed.has(id), id).toBe(true);
    }
  });
});

describe('one AudioContext, made in src/audio only (AUDIO_SPEC §9)', () => {
  it('no module outside src/audio creates an AudioContext', () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, d.name);
        if (d.isDirectory()) {
          if (p !== path.resolve('src/audio')) walk(p);
        } else if (/\.(ts|js|mjs)$/.test(d.name) && !/\.test\.ts$/.test(d.name)) {
          const src = fs.readFileSync(p, 'utf8');
          if (/\bnew\s+(?:[\w$]+\.)*(?:webkit)?(?:Offline)?AudioContext\b|\b(?:webkit)?AudioContext\s*\(/.test(src)) offenders.push(path.relative(process.cwd(), p));
        }
      }
    };
    walk(path.resolve('src'));
    expect(offenders).toEqual([]);
  });
});
