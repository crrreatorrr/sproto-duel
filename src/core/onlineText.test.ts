import { describe, expect, it, vi } from 'vitest';
import type { OutcomeMsg, OutcomeStatus } from '../net/protocol';
import { disputedText, onlineReason, onlineTitle, partyGoes, partyReason } from './onlineText';

const outcome = (status: OutcomeStatus, winnerSeat: 0 | 1 | null): OutcomeMsg => ({ status, winnerSeat, reason: '', paid: {} });

describe('online results title', () => {
  it('a drawn match is a Draw, before and after the verdict (SD-11)', () => {
    expect(onlineTitle(null, 0, [0, 0]).title).toBe('Draw');
    expect(onlineTitle(outcome('draw', null), 0, [0, 0]).title).toBe('Draw');
    // The verdict wins over a local score that says otherwise.
    expect(onlineTitle(outcome('draw', null), 0, [1, 0])).toEqual({ title: 'Draw', victory: false });
  });
  it('a match with a winner says so from this seat', () => {
    expect(onlineTitle(outcome('verified', 1), 1, [2, 0])).toEqual({ title: 'Victory', victory: true });
    expect(onlineTitle(outcome('forfeit', 1), 0, [1, 0])).toEqual({ title: 'Defeat', victory: false });
    expect(onlineTitle(null, 1, [2, 1]).title).toBe('Victory');
    expect(onlineTitle(null, 1, [1, 2]).title).toBe('Defeat');
  });
  it('a void match is No Contest; a disputed one keeps this side\'s own result', () => {
    for (const s of ['timeout', 'both_left', 'server_shutdown'] as const) expect(onlineTitle(outcome(s, null), 0, [1, 0]).title).toBe('No Contest');
    expect(onlineTitle(outcome('disputed', null), 0, [2, 0]).title).toBe('Victory');
    expect(onlineTitle(outcome('disputed', null), 0, [0, 2]).title).toBe('Defeat');
  });
});

describe('a disputed match', () => {
  it('says that the server checks it only when the hub says so', () => {
    const o = outcome('disputed', null);
    expect(disputedText(o, '0 Tickets')).toBe('Disputed: the two results did not match · 0 Tickets');
    expect(disputedText({ ...o, checking: true }, '0 Tickets')).toBe('Disputed: the two results did not match · 0 Tickets. The server is checking this duel. If the replay confirms a winner, the win counts.');
  });
});

describe('online end reasons', () => {
  it('never shows a raw code (SD-31)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      for (const code of ['rt_connect_failed', 'rt_timeout', 'timeout', 'rt_closed', 'rt_disconnected', 'rt_unavailable', 'rt_error', 'rejoin_failed', 'match_rejected:full', 'some_new_code', 'error', 'constructor']) {
        const text = onlineReason(code);
        expect(text).toMatch(/^[A-Z].*\.$/);
        expect(text).not.toMatch(/_|\(/);
      }
      // Codes without their own words can still be diagnosed.
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('some_new_code'));
    } finally {
      warn.mockRestore();
    }
  });
  it('a session that is over: Sign in brings it back', () => {
    for (const code of ['session_closed', 'unauthorized', 'match_rejected:session_closed']) {
      expect(onlineReason(code)).toBe('Your hub session has ended. Sign in again, or enter from the hub.');
    }
  });
  it('reads the server\'s reason inside a refused join', () => {
    expect(onlineReason('match_rejected:version_mismatch')).toBe(onlineReason('version_mismatch'));
  });
});

describe('a trip with the party', () => {
  it('never shows a raw code, also of a refused join', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      for (const code of ['room_ended', 'match_over', 'match_ended', 'party_too_small', 'too_late', 'version_mismatch', 'game_unavailable', 'room_failed', 'no_session', 'rt_timeout', 'some_new_code', 'constructor']) {
        expect(partyReason(code)).toMatch(/^[A-Z][^_(]*\.$/);
        expect(partyReason(`match_rejected:${code}`)).toBe(partyReason(code));
      }
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('some_new_code'));
    } finally {
      warn.mockRestore();
    }
  });
  it('leaves the end of the session to the notice that says it', () => {
    expect([partyReason('session_closed'), partyReason('unauthorized')]).toEqual(['', '']);
  });
  it('names the game, and one that this page does not know neutrally', () => {
    expect(partyGoes('nobu')).toBe('Your party is going to NOBU: Saviour Dog.');
    expect(partyGoes('sproto')).toBe('Your party is starting a new Sproto Duel.');
    for (const unknown of ['new-game', 'constructor']) expect(partyGoes(unknown)).toBe('Your party is going to another game.');
  });
});
