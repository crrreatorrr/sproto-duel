/** What Online Duel tells the player: the results title, and why a search or match ended. Pure. */
import type { OutcomeMsg } from '../net/protocol';

const NO_ANSWER = 'The duel server did not answer. Try again in a moment.';
const LOST = 'Lost the connection to the server.';
const VISIT_OVER = 'Your hub visit has ended. Enter again from the hub.';
/** The same where the game has its own Sign in (SDK 0.17.0). */
const SIGN_IN_AGAIN = 'Your hub session has ended. Sign in again, or enter from the hub.';

/** What an online match that ended without a result says on the online menu, by server or SDK code. */
const ONLINE_REASONS: Record<string, string> = {
  version_mismatch: 'Your opponent is on another version of Sproto Duel. Reload to update.',
  join_timeout: 'Your opponent did not connect in time.',
  start_timeout: 'The match did not start in time.',
  opponent_left: 'Your opponent left before the start.',
  room_expired: 'Nobody joined the room in time.',
  room_not_found: 'No open room with that code.',
  bad_code: 'Room codes are 6 letters and digits.',
  disconnected: LOST,
  match_ended: 'The match ended.',
  match_over: 'The match ended.',
  match_not_found: 'That match is no longer open.',
  wrong_scope: 'The duel server did not accept this session.',
  rate_limited: 'Too many Duel sessions. Try again in a few minutes.',
  maintenance: 'Online Duel is down for maintenance. Try again later.',
  auth_failed: 'Could not sign in for Online Duel.',
  rpc_failed: 'Could not open an Online Duel session.',
  no_token: 'Could not open an Online Duel session.',
  no_session: 'Could not open an Online Duel session.',
  session_closed: VISIT_OVER,
  unauthorized: VISIT_OVER,
  cancelled: 'Search cancelled.',
  already_queued: 'You are already searching.',
  already_in_match: 'You are already in a match.',
  rt_connect_failed: 'Could not reach the duel server. Check your connection and try again.',
  rt_unavailable: 'This browser could not open a connection to the duel server.',
  rt_timeout: NO_ANSWER,
  timeout: NO_ANSWER,
  rt_disconnected: LOST,
  rt_closed: LOST,
  rejoin_failed: 'Could not get back into the match after the connection dropped.',
};

/**
 * Plain words for an end code. One nobody wrote words for goes to the console, never to the player.
 * `canSignIn`: a player can sign in from the game (`HubLink.hasSignIn`).
 */
export function onlineReason(code: string, canSignIn = false): string {
  // The SDK wraps a refused join: `match_rejected:<the server's reason>`.
  const key = code.replace(/^match_rejected:/, '');
  const words = Object.hasOwn(ONLINE_REASONS, key) ? ONLINE_REASONS[key] : null;
  if (words) return words === VISIT_OVER && canSignIn ? SIGN_IN_AGAIN : words;
  console.warn(`[online] ended: ${code}`);
  return 'Something went wrong with Online Duel. Try again.';
}

/** The results line of a disputed match. `checking`: the hub plays it again (docs/DUEL-CHECK.md). */
export function disputedText(o: OutcomeMsg, stake: string): string {
  const text = `Disputed: the two results did not match · ${stake}`;
  return o.checking ? `${text}. The server is checking this duel. If the replay confirms a winner, the win counts.` : text;
}

/**
 * The results title. The server's verdict decides; until it arrives (and when the two sides
 * disagreed, `disputed`) it is this side's own score, `wins` = [mine, theirs].
 */
export function onlineTitle(o: OutcomeMsg | null, seat: number, wins: readonly [number, number]): { title: string; victory: boolean } {
  if (o?.status === 'draw') return { title: 'Draw', victory: false };
  if (o && o.winnerSeat === null && o.status !== 'disputed') return { title: 'No Contest', victory: false };
  if (o && o.winnerSeat !== null) return o.winnerSeat === seat ? { title: 'Victory', victory: true } : { title: 'Defeat', victory: false };
  if (wins[0] === wins[1]) return { title: 'Draw', victory: false };
  return wins[0] > wins[1] ? { title: 'Victory', victory: true } : { title: 'Defeat', victory: false };
}
