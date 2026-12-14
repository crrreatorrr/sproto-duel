/**
 * Which GameEvents the audio layer handles (SOUND_ARCHITECTURE.md §10, §11.1). Owned by WP1; the one
 * file every package edits: a package that binds an event moves its name from `IGNORED` into
 * `HANDLED` (one line each), so merges stay trivial.
 *
 * Type-level exhaustiveness: `EVENT_NAMES` and `IGNORED` are `Record`s over the event names, so a new
 * key in `GameEvents` fails typecheck here until it is listed, and a name in both `HANDLED` and
 * `IGNORED` fails as an excess property. `coverageProblems()` repeats the check at runtime.
 */
import type { GameEvents } from '../core/events';

export type GameEventName = keyof GameEvents;

/** Every GameEvents key, once. */
const EVENT_NAMES: Readonly<Record<GameEventName, true>> = {
  cast: true,
  skinLaunch: true,
  castStart: true,
  damage: true,
  impact: true,
  explosion: true,
  shieldUp: true,
  block: true,
  clash: true,
  dodge: true,
  blink: true,
  dodgeEvade: true,
  jump: true,
  land: true,
  stunned: true,
  burn: true,
  pillarHit: true,
  pillarBreak: true,
  ultReady: true,
  noMana: true,
  ultWave: true,
  ko: true,
  roundIntro: true,
  countdown: true,
  roundStart: true,
  roundEnd: true,
  matchEnd: true,
  suddenDeath: true,
  fightCap: true,
  bossStage: true,
  bossEvolve: true,
  carpetRam: true,
  bossPower: true,
  volley: true,
  callout: true,
  rewardCast: true,
  rewardEnd: true,
  rewardHeal: true,
  ticketSpawn: true,
  ticketPickup: true,
  ticketExpire: true,
  manaBoostEnd: true,
  lifePackSpawn: true,
  lifePackPickup: true,
  checkpoint: true,
  phasePotion: true,
  arenaShift: true,
  ventWarn: true,
  ventErupt: true,
  springHeal: true,
  lifePackExpire: true,
  bossCinematic: true,
  fizzle: true,
  notCharged: true,
  beam: true,
  coverBlock: true,
  infected: true,
  castCancel: true,
  bossCinematicCue: true,
};

export const ALL_GAME_EVENTS = Object.keys(EVENT_NAMES) as readonly GameEventName[];

/** Events an audio module subscribes to. Keep one name per line. */
export const HANDLED = [
  'cast',
  'skinLaunch',
  'castStart',
  'damage',
  'impact',
  'explosion',
  'block',
  'clash',
  'dodge',
  'blink',
  'dodgeEvade',
  'jump',
  'land',
  'stunned',
  'burn',
  'pillarHit',
  'pillarBreak',
  'ultReady',
  'noMana',
  'ko',
  'roundIntro',
  'countdown',
  'roundStart',
  'roundEnd',
  'matchEnd',
  'suddenDeath',
  'fightCap',
  'bossEvolve',
  'carpetRam',
  'bossPower',
  'volley',
  'rewardCast',
  'rewardEnd',
  'rewardHeal',
  'ticketSpawn',
  'ticketPickup',
  'ticketExpire',
  'manaBoostEnd',
  'lifePackSpawn',
  'lifePackPickup',
  'checkpoint',
  'phasePotion',
  'arenaShift',
  'ventWarn',
  'ventErupt',
  'springHeal',
  'lifePackExpire',
  'bossCinematic',
  'fizzle',
  'notCharged',
  'beam',
  'coverBlock',
  'infected',
  'castCancel',
  'bossCinematicCue',
] as const satisfies readonly GameEventName[];

type Handled = (typeof HANDLED)[number];

/** Events audio deliberately does not subscribe to, with the reason. */
export const IGNORED: Readonly<Record<Exclude<GameEventName, Handled>, string>> = {
  shieldUp: 'the paired `cast` plays sfx_shield_up (WP3)',
  ultWave: 'the paired `cast` plays the release; the wave loop is polled (projectileSounds)',
  bossStage: 'state, not a moment: stage 0 fires at every round start; the director and bossSounds use bossEvolve and bossCinematic',
  callout: 'text popup only: the event behind it (block, dodgeEvade, stunned...) has its own sound',
};

/** Runtime form of the exhaustiveness check: empty when HANDLED ∪ IGNORED = ALL_GAME_EVENTS, disjoint, no repeats. */
export function coverageProblems(): string[] {
  const problems: string[] = [];
  const all = new Set<string>(ALL_GAME_EVENTS);
  const handled: readonly string[] = HANDLED;
  const ignored = Object.keys(IGNORED);
  const seen = new Set<string>();
  for (const n of handled) {
    if (seen.has(n)) problems.push(`${n}: listed twice in HANDLED`);
    seen.add(n);
  }
  for (const n of ignored) if (seen.has(n)) problems.push(`${n}: in both HANDLED and IGNORED`);
  for (const n of [...handled, ...ignored]) if (!all.has(n)) problems.push(`${n}: not a GameEvents key`);
  for (const n of all) if (!seen.has(n) && !ignored.includes(n)) problems.push(`${n}: neither HANDLED nor IGNORED`);
  return problems;
}
