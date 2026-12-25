/** What Online Duel tells the player: the results title, and why a search or match ended. Pure. */
import type { OutcomeMsg } from '../net/protocol';

const NO_ANSWER = 'The duel server did not answer. Try again in a moment.';
const LOST = 'Lost the connection to the server.';
const VISIT_OVER = 'Your hub session has ended. Sign in again, or enter from the hub.';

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
  place_taken: 'This duel goes on in another window or on another device.',
};

const NOT_IN = 'Could not get you into the duel with your party. Reload the page to try again.';
const NOT_THERE = 'Lost the connection on the way to your party. Reload the page to try again.';

/** What a trip with the party that did not end in its duel says, by the hub's or the SDK's code. The last three can also end the wait in the room. */
const PARTY_REASONS: Record<string, string> = {
  room_ended: "Your party's duel is over.",
  match_ended: "Your party's duel is over.",
  match_not_found: "Your party's duel is over.",
  match_over: 'The duel ran on your page. It cannot go on after a reload.',
  party_too_small: 'Your friend did not come along.',
  too_late: 'You came too late for the duel with your party.',
  removed: 'You are not in the party any more.',
  not_on_travel: 'You are not on this trip any more.',
  match_full: 'You have no place in this duel.',
  already_in_match: 'You are still in another match. Reload the page when it is over.',
  version_mismatch: 'This page is out of date. Reload it to join your party.',
  game_unavailable: 'Duels with your party are closed right now.',
  maintenance: 'Online Duel is down for maintenance. Try again later.',
  rt_connect_failed: NOT_THERE,
  rt_disconnected: NOT_THERE,
  rt_closed: NOT_THERE,
  rt_timeout: NOT_THERE,
  timeout: NOT_THERE,
  // The notice about the ended session says it (src/hub/AccountDesk.ts).
  session_closed: '',
  unauthorized: '',
  join_timeout: 'The duel did not start in time. Both of you have to be there and ready.',
  opponent_left: 'Your friend left the room.',
  disconnected: LOST,
};

/**
 * Plain words for the end of a trip with the party, '' when something else on the screen says it. `other`
 * stands in for the general ones, which take for granted that there was a trip.
 */
export function partyReason(code: string, other = NOT_IN): string {
  const key = code.replace(/^match_rejected:/, '');
  if (key === 'room_failed') return other;
  if (Object.hasOwn(PARTY_REASONS, key)) return PARTY_REASONS[key];
  if (Object.hasOwn(ONLINE_REASONS, key)) return ONLINE_REASONS[key];
  console.warn(`[party] ended: ${code}`);
  return other;
}

/** Other games' names, as the hub writes them. */
const GAME_NAMES: Record<string, string> = {
  hpos10i: 'HPOS10I',
  nobu: 'NOBU: Saviour Dog',
  'peoples-bitcoin': "The People's Bitcoin",
  'sproto-fighter': 'Sproto Fighter',
  'sproto-arcade': 'Sproto Arcade',
  'sproto-coop-battle': 'Sproto Coop Battle',
  'sproto-open-world': 'Sproto Open World',
  'sproto-racer': 'Sproto Racer',
};

/** The party's card: where the others go. A game newer than this page has no name here. */
export function partyGoes(game: string): string {
  if (game === 'sproto') return 'Your party is starting a new Sproto Duel.';
  return `Your party is going to ${Object.hasOwn(GAME_NAMES, game) ? GAME_NAMES[game] : 'another game'}.`;
}

/** Plain words for an end code. One nobody wrote words for goes to the console, never to the player. */
export function onlineReason(code: string): string {
  // The SDK wraps a refused join: `match_rejected:<the server's reason>`.
  const key = code.replace(/^match_rejected:/, '');
  const words = Object.hasOwn(ONLINE_REASONS, key) ? ONLINE_REASONS[key] : null;
  if (words) return words;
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
