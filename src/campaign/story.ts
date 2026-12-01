/**
 * How the approved quest document is played.
 *
 * Defaults taken, and listed in the pull request:
 * - Wizard Sproto is High Sproto after the Arcade channel change: the same mind, in this world's
 *   wizard loop. The HUD still says Wizard Sproto. The opening is that arrival.
 * - The first intro-card line is the boss card, including Tinubu's soul line (the document marks
 *   that one optional).
 * - God-mode and other unsaved wins do not grant items, Remote progress, or the shop.
 * - A skipped scene still grants its flags. Pitches and connectives play once.
 * - "Not yet" leaves the terminal on the main menu. Buying plays the pull, then the sporting
 *   clear. This repo has no People's Bitcoin load, so the handoff ends on that screen.
 * - Returning to a waiting shop shows the choice again, not the whole sermon.
 * - Story Pack 1 is not imported. The unused watcher sting is not in the data.
 * - Sport modes never quip a computer pitch. Quick Duel may show one Rival line, and one skin
 *   line after the story.
 *
 * Sprotos are consciousnesses. Nothing here names a creator.
 */
import {
  STORY_QUESTS,
  type SpeakerId,
  type StoryLine,
  type StoryQuest,
} from './storyLines';

export type { SpeakerId, StoryLine, StoryQuest };
export { STORY_QUESTS };

export const SPEAKER_NAME: Record<SpeakerId, string> = {
  wizard: 'Wizard Sproto',
  remote: 'The Remote',
  arena: 'Arena Voice',
  sahil: 'Sahil',
  obama: 'Bitcoin Obama',
  midget: 'The Midget',
  broccoli: 'Broccoli Head',
  glowie: 'Glowie',
  tinubu: 'Tinubu',
  rival: 'The Rival',
  voice: 'The Voice',
  terminal: 'Terminal Shop',
  sprotel: 'Sprotel Bitcoin',
  wilter: 'Wilter',
  drone: 'Archive Drone',
  grey: 'Grey Voice',
  screen: 'On screen',
};

/** Boss gauntlet order. The Remote climbs one step after each saved win. */
export const STORY_BOSSES = ['sahil', 'obama', 'broccoli', 'agent', 'tinubu'] as const;
export type StoryBossId = (typeof STORY_BOSSES)[number];

/**
 * Remote.signal, earliest to latest. Index 0 is the opening.
 * Locked is the purchase, not a boss.
 */
export const REMOTE_LADDER = [
  'NO_SIGNAL',
  'NOT_A_RUG',
  'VOID_DEAD_END',
  'TRENCH_FLICKER',
  'TRY_A_TERMINAL',
  'BUY_TO_CONNECT',
  'SIGNAL_LOCKED',
] as const;
export type RemoteSignal = (typeof REMOTE_LADDER)[number];

/** Signal index a saved win of this boss reaches. */
export const CONNECT_SIGNAL: Record<StoryBossId, number> = {
  sahil: 1,
  obama: 2,
  broccoli: 3,
  agent: 4,
  tinubu: 5,
};

/** Optional look-closer on the connective after that boss. */
export const CONNECT_SIDE: Partial<Record<StoryBossId, string>> = {
  sahil: 'sq-1',
  obama: 'sq-2',
  broccoli: 'sq-3',
  agent: 'sq-4',
};

/**
 * Quests whose lines ship in the module and are not a new place to walk.
 * HUB-20 belongs to the hub, not this repo.
 */
export const DEFERRED_QUESTS = [
  'sq-6',
  'se-1',
  'se-2',
  'se-3',
  'se-4',
  'se-5',
  'se-6',
  'se-7',
  'pg-2',
  'pg-3',
  'pg-4',
  'hub-20',
] as const;

const SALE = /computer|for sale|buy a door|buy to connect|needs a computer|signal locked|paid in full/i;

/** Names and credits that must not reach the player. "closer to home" is ordinary English. */
const FORBIDDEN: readonly { name: string; re: RegExp }[] = [
  { name: 'egregore', re: /egregore/i },
  { name: 'jeet', re: /never jeet the rug/i },
  { name: 'hypnosis', re: /hypno/i },
  { name: 'maker', re: /\bmaker\b/i },
  { name: 'robot', re: /\brobots?\b/i },
  { name: 'printer-made', re: /printer made/i },
];

export function quest(id: string): StoryQuest | undefined {
  return STORY_QUESTS.find((q) => q.id === id);
}

export function linesOf(id: string, kind?: string): StoryLine[] {
  const q = quest(id);
  if (!q) return [];
  return q.sections.filter((s) => !kind || s.kind === kind).flatMap((s) => s.lines);
}

export function linesTitled(id: string, kind: string, titlePart: string): StoryLine[] {
  const q = quest(id);
  if (!q) return [];
  const part = titlePart.toLowerCase();
  return q.sections.filter((s) => s.kind === kind && s.title.toLowerCase().includes(part)).flatMap((s) => s.lines);
}

export function allSpokenLines(): StoryLine[] {
  return STORY_QUESTS.flatMap((q) => q.sections.flatMap((s) => s.lines));
}

/** The first forbidden credit in player-visible text, or null. */
export function forbiddenHit(text: string): string | null {
  for (const rule of FORBIDDEN) if (rule.re.test(text)) return rule.name;
  return null;
}

export function pickLine(lines: readonly StoryLine[], rng: () => number = Math.random): StoryLine | null {
  if (!lines.length) return null;
  const i = Math.min(lines.length - 1, Math.max(0, Math.floor(rng() * lines.length)));
  return lines[i] ?? null;
}

export function caption(line: StoryLine): { speaker: string; text: string } {
  return { speaker: SPEAKER_NAME[line.speaker], text: line.text };
}

export function quipsAllowed(mode: string): boolean {
  return mode === 'gauntlet';
}

export function sellsComputer(text: string): boolean {
  return SALE.test(text);
}

export function pitchLines(bossId: string): StoryLine[] {
  return linesOf(bossId, 'pre');
}

/** The boss card's one line: the document's first intro-card hook. */
export function introCardLine(bossId: string): string {
  return linesOf(bossId, 'intro')[0]?.text ?? '';
}

export function bossStingLines(bossId: string): StoryLine[] {
  return linesOf(bossId, 'sting');
}

export function arenaVoiceLines(): StoryLine[] {
  return linesOf('av', 'sting');
}

export function gauntletStartLine(): StoryLine | null {
  return linesOf('av', 'start')[0] ?? null;
}

export function gauntletClearLine(): StoryLine | null {
  return linesOf('av', 'cleared')[0] ?? null;
}

export function koLines(): StoryLine[] {
  return linesOf('av', 'ko');
}

export function openingLines(): StoryLine[] {
  return linesOf('open', 'pre');
}

export function openingSkipLines(): StoryLine[] {
  return linesOf('open', 'result');
}

export function openingAsides(): { label: string; line: StoryLine }[] {
  const labels = ['Press the Remote', 'Press it again', 'Check the wall', 'Test a coin'];
  return linesOf('open', 'bark').map((line, i) => ({ label: labels[i] ?? 'Look', line }));
}

export function continueLine(afterLoss: boolean): StoryLine | null {
  const lines = linesOf('campaign', 'bark').filter((l) => l.speaker === 'wizard');
  return (afterLoss ? lines[1] : lines[0]) ?? lines[0] ?? null;
}

export function pauseRemoteLine(): StoryLine | null {
  return linesOf('campaign', 'bark').find((l) => l.speaker === 'remote') ?? null;
}

export function resultLine(bossId: string, won: boolean, rng: () => number = Math.random): StoryLine | null {
  const pool = won ? 'win' : 'lose';
  return pickLine(linesOf(bossId, 'result').filter((l) => l.pool === pool), rng);
}

export function partnerDownLine(fallenId: string): StoryLine | null {
  const pool = fallenId === 'obama' ? 'obama-down' : fallenId === 'midget' ? 'midget-down' : '';
  if (!pool) return null;
  return linesOf('obama', 'result').find((l) => l.pool === pool) ?? null;
}

export function fightBarks(bossId: string, stages: readonly { fighterId: string; stage: number }[]): StoryLine[] {
  const out = [...linesOf(bossId, 'bark')];
  for (const s of stages) out.push(...linesOf(`${s.fighterId}-s${s.stage + 1}`, 'bark'));
  return out;
}

export function stageEntryLine(fighterId: string, stage: number): StoryLine | null {
  const lines = linesOf(`${fighterId}-s${stage + 1}`, 'pre');
  return lines.find((l) => l.speaker !== 'arena') ?? lines[0] ?? null;
}

function cueMatches(cue: string | undefined, name: string): boolean {
  if (!cue || !name) return false;
  const a = cue.toLowerCase();
  const b = name.toLowerCase();
  return a.includes(b) || b.includes(a);
}

export function calloutLine(fighterId: string, stage: number, powerName: string, rng: () => number = Math.random): StoryLine | null {
  const ids = [`${fighterId}-s${stage + 1}`, ...[0, 1, 2].map((i) => `${fighterId}-s${i + 1}`)];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const hit = linesOf(id, 'callout').filter((l) => cueMatches(l.cue, powerName));
    if (hit.length) return pickLine(hit, rng);
  }
  return null;
}

export function hurtLine(fighterId: string, stage: number, rng: () => number = Math.random): StoryLine | null {
  return pickLine(linesOf(`${fighterId}-s${stage + 1}`, 'hurt'), rng);
}

export function slipLines(): StoryLine[] {
  return linesOf('obama', 'slip');
}

export function infectionLine(stripped: boolean, rng: () => number = Math.random): StoryLine | null {
  const pool = stripped ? 'infection-hit' : 'infection-miss';
  return pickLine(linesOf('tinubu-s2', 'branch').filter((l) => l.pool === pool), rng);
}

export function connectScript(bossId: string, spellNew: boolean): StoryLine[] {
  const i = STORY_BOSSES.indexOf(bossId as StoryBossId);
  if (i < 0) return [];
  const id = `connect-${i + 1}`;
  return [...linesOf(id, 'remote'), ...(spellNew ? linesOf(id, 'reveal') : []), ...linesOf(id, 'aftermath')];
}

export function sideScript(id: string): StoryLine[] {
  return linesOf(id);
}

export function endingApproach(seenWall: boolean): StoryLine[] {
  return linesOf('end', 'pre').filter((l) => seenWall || !/asleep in the wall/i.test(l.text));
}

export function endingPurchase(): StoryLine[] {
  return linesOf('end', 'bark');
}

export function endingPull(): StoryLine[] {
  return linesOf('end', 'aftermath');
}

export function endingDeferLine(): StoryLine | null {
  return linesOf('end', 'result')[0] ?? null;
}

/** One line when the player comes back to a shop they already walked away from. */
export function shopReturnLine(): StoryLine | null {
  return linesOf('end', 'pre')[0] ?? null;
}

export function lifePackLine(rng: () => number = Math.random): StoryLine | null {
  return pickLine(linesTitled('sys-life', 'bark', 'player pickup'), rng);
}

export function lifeContestLine(bossId: string, rng: () => number = Math.random): StoryLine | null {
  const lines = linesTitled('sys-life', 'bark', 'contests').filter((l) => l.speaker === bossId || (bossId === 'agent' && l.speaker === 'glowie'));
  return pickLine(lines, rng);
}

export function ticketLine(rng: () => number = Math.random): StoryLine | null {
  return pickLine(linesTitled('sys-ticket', 'bark', 'player pickup'), rng);
}

export function ticketBurnedLine(): StoryLine | null {
  return linesTitled('sys-ticket', 'bark', 'fire burns')[0] ?? null;
}

export function fireLine(rng: () => number = Math.random): StoryLine | null {
  return pickLine(linesTitled('sys-fire', 'bark', 'in-quest'), rng);
}

export function reflectLine(rng: () => number = Math.random): StoryLine | null {
  return pickLine(linesTitled('sys-reflect', 'bark', 'perfect reflect'), rng);
}

/** A Quick Duel line that does not sell the computer. */
export function quickCadenceLine(): StoryLine | null {
  return sideScript('sq-5').find((l) => l.speaker === 'wizard' && !sellsComputer(l.text) && !/shop/i.test(l.text)) ?? null;
}

export function skinQuip(skinId: string): StoryLine | null {
  const key = skinId === 'agent' ? 'glowie' : skinId;
  return linesTitled('pg-6', 'bark', 'first post-story').find((l) => (l.cue ?? '').toLowerCase().includes(key)) ?? null;
}

export function staffMemoryLine(): StoryLine | null {
  return linesOf('sq-8', 'pre')[0] ?? null;
}

export function exchangeLine(): StoryLine | null {
  return linesTitled('sq-7', 'bark', 'in-quest').find((l) => l.speaker === 'wizard') ?? null;
}

export function restockLine(): StoryLine | null {
  return linesOf('pg-1', 'pre')[0] ?? null;
}

export function oasisGrantLine(): StoryLine | null {
  return linesOf('se-8', 'aftermath')[0] ?? null;
}

/**
 * The Time Spirit Potion does not open in Duel. Calling this never heals and never spends it.
 */
export function drinkTimeSpirit(): { opened: false; line: StoryLine | null } {
  const line = linesOf('pg-5').find((l) => l.speaker === 'wizard') ?? linesOf('pg-5')[0] ?? null;
  return { opened: false, line };
}
