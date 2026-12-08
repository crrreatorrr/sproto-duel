import { HUB_EVENT_MAX_CHARS, STORY_BOSS_IDS, TINUBU_EVENT } from './config';

const STORY_BOSSES: ReadonlySet<string> = new Set(STORY_BOSS_IDS);

export interface DuelWin {
  /**
   * What was played. Local Versus and online report nothing from the client: Versus could be
   * farmed on one screen, and an online win mints no Tickets (stake is 0). Quick Duel posts
   * nothing. A Boss Gauntlet win against a story boss posts `sproto.boss_defeated`.
   */
  mode?: 'quick' | 'gauntlet' | 'versus' | 'online';
  playerWon: boolean;
  /** Campaign boss id, or null for a Quick Duel. */
  bossId: string | null;
  /**
   * God mode was on at any point in the live fight (setup or a mid-fight toggle). Those wins report
   * nothing: no leaderboard score and no `sproto.boss_defeated`, so a god-mode win can't earn Tickets.
   */
  godMode: boolean;
  /**
   * A Boss Gauntlet win in a run that went past the save through god-mode wins
   * (Campaign.continuesSave false). The fight itself may be fair, but the run skipped bosses, so
   * it is treated like a god-mode win: it saves nothing (README, God mode) and reports nothing.
   */
  runSkipped?: boolean;
  /**
   * A ranked portal session. Kept for the caller (HubLink passes it); no call depends on it since
   * the client stopped posting to `sproto_wins` (see planDuelWin).
   */
  ranked: boolean;
  /** Fight length in seconds (gauntlet clock). Rounded into the event payload. */
  elapsed: number;
  /** Stable for retries of this win, new for the next win. */
  matchId: string;
  /**
   * The match's input log (src/sim-core, docs/SERVER-SIM.md) so the hub can replay and verify it.
   * It rides along in the boss event's data (`replay`) while the request stays under the hub's
   * session.event limit (HUB_EVENT_MAX_CHARS); a longer fight's event goes without it.
   */
  replay?: object;
}

export interface EventCall {
  kind: 'event';
  eventId: string;
  data: { boss: string; elapsed: number; replay?: object };
  key: string;
}

/**
 * A leaderboard post. planDuelWin no longer plans one (see there); the kind stays so HubLink,
 * which still handles it, keeps compiling unchanged.
 */
export interface ScoreCall {
  kind: 'score';
  boardId: string;
  value: number;
  meta: { matchId: string; boss: string | null };
}

export type HubCall = EventCall | ScoreCall;

/**
 * What a finished duel reports to the hub.
 * A loss reports nothing, and so do Local Versus and online. Quick Duel posts no Tickets.
 * A Boss Gauntlet win against sahil, obama, broccoli, agent, or tinubu posts
 * `sproto.boss_defeated` with that id. The client does not mint Tickets.
 * God-mode wins report nothing.
 *
 * No leaderboard score is posted (QA DUEL-009). `sproto_wins` is a server-written board: the SDK
 * answers a client `submitScore('sproto_wins')` with `{ accepted: false, reason: 'server_board' }`
 * without a request, and the hub's leaderboard RPC refuses it as well. Only the hub's arena referee
 * writes it, for verified online wins. Counting boss or Quick Duel wins there is a hub change: it
 * would credit the board from the `sproto.boss_defeated` event it already receives.
 */
export function planDuelWin(win: DuelWin): HubCall[] {
  if (!win.playerWon) return [];
  if (win.mode === 'versus' || win.mode === 'online') return [];
  // God mode (?god, F9, Settings) is a testing aid anyone can switch on: its wins earn nothing.
  if (win.godMode) return [];
  // A run that got here through god-mode wins: no save, so no Tickets either (Campaign.continuesSave).
  if (win.runSkipped) return [];
  const calls: HubCall[] = [];
  // Boss Gauntlet only. Quick Duel is a free CPU fight and passes mode 'quick'.
  // Versus and online already returned. A caller that names a story boss and no mode
  // keeps Tinubu's existing report (and the same report for the other four ids).
  // `midget` is not in STORY_BOSSES.
  if (win.mode !== 'quick' && win.bossId !== null && STORY_BOSSES.has(win.bossId)) {
    const key = `${TINUBU_EVENT}:${win.matchId}`;
    const plain = { boss: win.bossId, elapsed: Math.round(win.elapsed) };
    // The hub refuses a session.event longer than HUB_EVENT_MAX_CHARS (bad_json), and with it the
    // boss's Tickets and Relic. A boss fight of a few minutes logs more than that, so the log rides
    // along only while the whole request (what the SDK sends: the body plus its key) still fits.
    // Nothing on the hub reads the log yet; it stays on HubLink.lastReplay either way.
    const withLog = win.replay ? { ...plain, replay: win.replay } : null;
    const fits = withLog && JSON.stringify({ eventId: TINUBU_EVENT, data: withLog, key }).length <= HUB_EVENT_MAX_CHARS;
    calls.push({ kind: 'event', eventId: TINUBU_EVENT, data: fits ? withLog : plain, key });
  }
  return calls;
}
