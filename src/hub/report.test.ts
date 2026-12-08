import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HUB_EVENT_MAX_CHARS, TICKETS_PER_WIN, WINS_BOARD } from './config';
import { planDuelWin, type DuelWin } from './report';

const win = (over: Partial<DuelWin> = {}): DuelWin => ({
  playerWon: true,
  bossId: null,
  godMode: false,
  ranked: false,
  elapsed: 12.4,
  matchId: 'match-1',
  ...over,
});

describe('planDuelWin', () => {
  it('locks the flat Ticket amount at 20', () => {
    expect(TICKETS_PER_WIN).toBe(20);
  });

  it('reports nothing for Local Versus, online, or an unranked Quick Duel', () => {
    expect(planDuelWin(win({ mode: 'versus', ranked: true }))).toEqual([]);
    expect(planDuelWin(win({ mode: 'online', ranked: true, bossId: 'tinubu' }))).toEqual([]);
    expect(planDuelWin(win({ mode: 'quick' }))).toEqual([]);
  });

  it('reports nothing for a loss', () => {
    expect(planDuelWin(win({ playerWon: false, bossId: 'tinubu', ranked: true }))).toEqual([]);
  });

  it('posts nothing for an unranked Quick Duel and skips the board', () => {
    expect(planDuelWin(win({ mode: 'quick' }))).toEqual([]);
  });

  it('posts no client score: sproto_wins is a server-written board (QA DUEL-009)', () => {
    // The SDK answers a client submitScore to sproto_wins with { accepted: false, reason:
    // 'server_board' } without sending anything, and the hub refuses it too: only the referee
    // writes it, for verified online wins. So a ranked win plans no score call at all.
    expect(planDuelWin(win({ mode: 'quick', ranked: true }))).toEqual([]);
    const calls = planDuelWin(win({ mode: 'gauntlet', ranked: true, bossId: 'sahil' }));
    expect(calls.map((call) => call.kind)).toEqual(['event']);
    expect(calls.some((call) => 'boardId' in call && call.boardId === WINS_BOARD)).toBe(false);
  });

  it('reports nothing for a god-mode win (no boss event, no score)', () => {
    expect(planDuelWin(win({ bossId: 'tinubu', godMode: true, ranked: true, elapsed: 90.6 }))).toEqual([]);
    expect(planDuelWin(win({ mode: 'gauntlet', bossId: 'sahil', godMode: true, ranked: false }))).toEqual([]);
  });

  it('reports nothing for a fair win in a run that went past the save through god-mode wins', () => {
    expect(planDuelWin(win({ mode: 'gauntlet', bossId: 'tinubu', ranked: true, runSkipped: true }))).toEqual([]);
  });

  it('reports Tinubu with its boss event, and no score, when the fight was clean', () => {
    const kinds = planDuelWin(win({ bossId: 'tinubu', ranked: true })).map((call) => call.kind);
    expect(kinds).toEqual(['event']);
  });

  it('uses the same idempotency keys for the same match id', () => {
    const a = planDuelWin(win({ bossId: 'tinubu' }));
    const b = planDuelWin(win({ bossId: 'tinubu', elapsed: 90 }));
    expect(a.map((call) => ('key' in call ? call.key : ''))).toEqual(b.map((call) => ('key' in call ? call.key : '')));
  });
});

describe('planDuelWin replay logs', () => {
  it("puts the match's input log in Tinubu's event data", () => {
    const replay = { schema: 1, ticks: 10 };
    const calls = planDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'tinubu', godMode: false, ranked: false, elapsed: 600, matchId: 'm', replay });
    const ev = calls.find((c) => c.kind === 'event');
    expect(ev && ev.kind === 'event' && ev.data.replay).toBe(replay);
  });

  // metaverse-hub's session.event parses its payload with a limit (EVENT_MAX_CHARS, 65536 since hub
  // PR #214; 8192 before) and answers anything longer with bad_json, a final refusal: the boss's
  // Tickets, Tinubu's Crown and Obama's pet are lost and the outbox drops the row. The goldens'
  // boss logs are 4.8 to 27.6 KB; one near the 45-minute bound can pass 64 KB.
  it('takes the log up to the 64 KB the hub now accepts (EVENT_MAX_CHARS, hub PR #214)', () => {
    expect(HUB_EVENT_MAX_CHARS).toBe(65536);
    const golden = JSON.parse(readFileSync(new URL('../../tests/golden/gauntlet-sahil-loss.json', import.meta.url), 'utf8')) as { log: object };
    expect(JSON.stringify(golden.log).length).toBeGreaterThan(8192);
    const calls = planDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'sahil', godMode: false, ranked: false, elapsed: 1338.6, matchId: '0b6f2a52-6d1e-4c43-9a57-3f1c0b7e6a10', replay: golden.log });
    const ev = calls.find((c) => c.kind === 'event');
    expect(ev && ev.kind === 'event' && ev.data.replay).toBe(golden.log);
  });

  it("keeps a boss fight's event under the hub's session.event limit, without the log, when the log is too long", () => {
    const golden = JSON.parse(readFileSync(new URL('../../tests/golden/gauntlet-sahil-loss.json', import.meta.url), 'utf8')) as { log: object };
    // A fight past the 45-minute bound's size: the log padded out beyond 64 KB.
    golden.log = { ...golden.log, pad: 'x'.repeat(HUB_EVENT_MAX_CHARS) };
    const calls = planDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'sahil', godMode: false, ranked: false, elapsed: 1338.6, matchId: '0b6f2a52-6d1e-4c43-9a57-3f1c0b7e6a10', replay: golden.log });
    const ev = calls.find((c) => c.kind === 'event');
    expect(ev && ev.kind === 'event').toBe(true);
    if (!ev || ev.kind !== 'event') return;
    expect(ev.data).toEqual({ boss: 'sahil', elapsed: 1339 });
    // What the SDK sends: the row body plus its key.
    expect(JSON.stringify({ eventId: ev.eventId, data: ev.data, key: ev.key }).length).toBeLessThanOrEqual(HUB_EVENT_MAX_CHARS);
  });

  it('keeps a short fight\'s log when the event still fits', () => {
    const golden = JSON.parse(readFileSync(new URL('../../tests/golden/gauntlet-tinubu-loss.json', import.meta.url), 'utf8')) as { log: object };
    const calls = planDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'tinubu', godMode: false, ranked: false, elapsed: 192, matchId: '0b6f2a52-6d1e-4c43-9a57-3f1c0b7e6a10', replay: golden.log });
    const ev = calls.find((c) => c.kind === 'event');
    expect(ev && ev.kind === 'event' && ev.data.replay).toBe(golden.log);
  });
});
