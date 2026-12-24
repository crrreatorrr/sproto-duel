import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HubSdkError, type EventResult, type HubSdk, type InitResult } from '@metaverse/hub-sdk';
import { describe, expect, it, vi } from 'vitest';
import { connectHub, HubLink } from './link';

const STORY_BOSSES = ['sahil', 'obama', 'broccoli', 'agent', 'tinubu'] as const;

const profile = (): InitResult => ({
  playerId: 'player-1',
  ranked: false,
  relics: [],
  effects: {},
  ticketsCapLeft: 0,
  serverTime: 0,
});

function fakeApi(): HubSdk & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  const api: HubSdk = {
    init: vi.fn(async (): Promise<InitResult> => profile()),
    reportEvent: vi.fn(async (...args): Promise<EventResult> => {
      calls.push(['event', ...args]);
      return { granted: 'tinubu_crown' };
    }),
    earnTickets: vi.fn(async (...args) => {
      calls.push(['earn', ...args]);
      return { balance: 20, capped: false };
    }),
    exchange: vi.fn(async () => ({ verse: 1, ticketsLeft: 10, balance: 10, receiptId: 'rcpt' })),
    submitScore: vi.fn(async (...args) => {
      calls.push(['score', ...args]);
    }),
    redeemTicket: vi.fn(),
    spendTickets: vi.fn(),
    sellItem: vi.fn(),
    getTicketBalance: vi.fn(),
    exit: vi.fn(),
  };
  return Object.assign(api, { calls });
}

describe('HubLink online', () => {
  it('never notifies or earns for an online outcome', async () => {
    const api = fakeApi();
    const link = new HubLink(api);
    link.attach(profile());
    const notify = vi.fn();

    await link.onOnlineOutcome({ status: 'verified', paid: {} }, 'me', notify);
    await link.onOnlineOutcome({ status: 'verified', paid: { me: 0 } }, 'me', notify);
    await link.onOnlineOutcome({ status: 'verified', paid: { me: 20 } }, 'me', notify);
    await link.onOnlineOutcome({ status: 'verified', paid: { other: 20 }, balances: { me: 140 } }, 'me', notify);
    await link.onOnlineOutcome({ status: 'forfeit', paid: {} }, 'me', notify);
    await link.onOnlineOutcome({ status: 'forfeit', paid: { me: 0 }, balances: { me: 160 } }, 'me', notify);
    await link.onOnlineOutcome({ status: 'forfeit', paid: { me: 20 }, balances: { me: 160 } }, 'me', notify);

    expect(notify).not.toHaveBeenCalled();
    expect(api.earnTickets).not.toHaveBeenCalled();
    expect(api.reportEvent).not.toHaveBeenCalled();
    expect(api.calls).toEqual([]);
  });

  it('a standalone visit has no realtime client', () => {
    expect(new HubLink(fakeApi()).realtime(() => {
      throw new Error('not called standalone');
    })).toBeNull();
  });
});

describe('HubLink', () => {
  it('calls init with the sproto game id and stays standalone without a hub session', async () => {
    const api = fakeApi();
    const link = await connectHub(api);
    expect(api.init).toHaveBeenCalledTimes(1);
    expect(api.init).toHaveBeenCalledWith('sproto');
    expect(link.connected).toBe(false);
    expect(link.error).toBeNull();
    // A standalone profile's id is not an account: progress stays on this browser.
    expect(link.playerId).toBeNull();
  });

  it('a hub that never answers init does not hold boot for ever: standalone after the timeout', async () => {
    vi.useFakeTimers();
    try {
      const api = fakeApi();
      api.init = vi.fn(() => new Promise<InitResult>(() => {}));
      let done: HubLink | null = null;
      void connectHub(api).then((l) => { done = l; });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(done).not.toBeNull();
      expect(done!.connected).toBe(false);
      expect(done!.error).toMatch(/timeout/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops waiting within a few seconds, but not while boot is still loading the arena', async () => {
    vi.useFakeTimers();
    try {
      const api = fakeApi();
      api.init = vi.fn(() => new Promise<InitResult>(() => {}));
      let quick: HubLink | null = null, slow: HubLink | null = null;
      let arenaLoaded = () => {};
      void connectHub(api).then((l) => { quick = l; });
      void connectHub(api, undefined, new Promise<void>((r) => { arenaLoaded = r; })).then((l) => { slow = l; });
      await vi.advanceTimersByTimeAsync(7_000);
      expect(quick).not.toBeNull();
      expect(slow).toBeNull();
      arenaLoaded();
      await vi.advanceTimersByTimeAsync(0);
      expect(slow).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a sign-in that finishes after the wait leaves this visit standalone and says a reload links it', async () => {
    vi.useFakeTimers();
    const session = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => session.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
    try {
      const api = fakeApi();
      let answer: (r: InitResult) => void = () => {};
      api.init = vi.fn(() => new Promise<InitResult>((r) => { answer = r; }));
      const pending = connectHub(api);
      await vi.advanceTimersByTimeAsync(7_000);
      const link = await pending;
      expect(link.connected).toBe(false);
      session.set('hub:sproto:session', '{}');
      answer(profile());
      await expect(link.late).resolves.toBe(true);
      expect(link.connected).toBe(false);
      expect(link.playerId).toBeNull();
      // Nothing of this visit is reported to the account.
      await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'sahil', godMode: false, elapsed: 5 });
      expect(api.reportEvent).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('a hub that answers in time is linked, with nothing late', async () => {
    const getSession = () => ({}) as ReturnType<NonNullable<HubSdk['getSession']>>;
    expect(await connectHub({ ...fakeApi(), getSession })).toMatchObject({ connected: true, playerId: 'player-1', late: null, error: null });
  });

  it('keeps the player id only while the hub session is live', () => {
    const link = new HubLink(fakeApi());
    link.attach({ playerId: 'p-7', ranked: false, relics: [], effects: {}, ticketsCapLeft: 0, serverTime: 0 });
    expect(link.playerId).toBe('p-7');
    link.fail(new Error('gone'));
    expect(link.playerId).toBeNull();
    link.attach(null);
    expect(link.playerId).toBeNull();
  });

  it('does not call the hub for a standalone win', async () => {
    const api = fakeApi();
    const link = new HubLink(api);
    const notes: string[] = [];
    await link.onDuelWin({ playerWon: true, bossId: 'tinubu', godMode: false, elapsed: 10 }, (title) => notes.push(title));
    expect(api.calls).toEqual([]);
    expect(notes).toEqual([]);
  });

  it('posts boss_defeated for Tinubu once and does not earn', async () => {
    const api = fakeApi();
    (api.getTicketBalance as ReturnType<typeof vi.fn>).mockResolvedValue({ balance: 20, sessionCapLeft: 0, dailyCapLeft: 0, serverTime: 0 });
    const link = new HubLink(api);
    link.attach({ playerId: 'p', ranked: false, relics: [], effects: {}, ticketsCapLeft: 100, serverTime: 0 });
    const notes: string[] = [];
    await link.onDuelWin({ playerWon: true, bossId: 'tinubu', godMode: false, elapsed: 40 }, (title, sub) => notes.push(`${title}|${sub}`));
    expect(api.earnTickets).not.toHaveBeenCalled();
    expect(api.reportEvent).toHaveBeenCalledTimes(1);
    expect(api.reportEvent).toHaveBeenCalledWith(
      'sproto.boss_defeated',
      { boss: 'tinubu', elapsed: 40 },
      expect.stringMatching(/^sproto\.boss_defeated:/),
    );
    expect(api.getTicketBalance).toHaveBeenCalledTimes(1);
    expect(api.submitScore).not.toHaveBeenCalled();
    expect(notes).toEqual(["Archmage's Crown|Archmage's Crown"]);
    expect(link.balance).toBe(20);
  });

  it('posts nothing for a god-mode boss win', async () => {
    const api = fakeApi();
    const link = new HubLink(api);
    link.attach({ playerId: 'p', ranked: true, relics: [], effects: {}, ticketsCapLeft: 100, serverTime: 0 });
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'tinubu', godMode: true, elapsed: 40 });
    expect(api.reportEvent).not.toHaveBeenCalled();
    expect(api.submitScore).not.toHaveBeenCalled();
    expect(api.earnTickets).not.toHaveBeenCalled();
  });

  it('says to sign in instead of calling exchange while standalone', async () => {
    const api = fakeApi();
    const link = new HubLink(api);
    const result = await link.exchangeTickets(10);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/^Sign in/);
    expect(api.exchange).not.toHaveBeenCalled();
  });

  it('rejects a Ticket amount that is not a Verse step', async () => {
    const api = fakeApi();
    const link = new HubLink(api);
    link.attach({ playerId: 'p', ranked: true, relics: [], effects: {}, ticketsCapLeft: 0, serverTime: 0 });
    const result = await link.exchangeTickets(15);
    expect(result.ok).toBe(false);
    expect(api.exchange).not.toHaveBeenCalled();
  });

  it('records the receipt and the Tickets left after an exchange', async () => {
    const api = fakeApi();
    const link = new HubLink(api);
    link.attach({ playerId: 'p', ranked: true, relics: [], effects: {}, ticketsCapLeft: 80, serverTime: 0 });
    const result = await link.exchangeTickets(10);
    expect(result).toEqual({ ok: true, verse: 1, walletVerse: 1, ticketsLeft: 10, receiptId: 'rcpt' });
    expect(link.balance).toBe(10);
    expect(api.exchange).toHaveBeenCalledWith(10, expect.stringMatching(/^sproto:exchange:/));
  });

  // The hub's exchange answers `verse` as the Verse wallet after the exchange (SDK ExchangeResult),
  // not the Verse this exchange bought.
  it('reports the Verse this exchange bought, not the Verse wallet', async () => {
    const api = fakeApi();
    api.exchange = vi.fn(async () => ({ verse: 33, ticketsLeft: 40, balance: 40, receiptId: 'rcpt' }));
    const link = connected(api);
    const result = await link.exchangeTickets(30);
    expect(result).toEqual({ ok: true, verse: 3, walletVerse: 33, ticketsLeft: 40, receiptId: 'rcpt' });
  });

  // A network failure or an HTTP error leaves the exchange in the SDK's outbox, which sends it again
  // on the next init. A retry on a fresh key would be a second exchange: the Tickets spent twice.
  it('retries an exchange the hub never answered on the same operation id', async () => {
    const api = fakeApi();
    const exchange = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new HubSdkError('rpc_failed', 'Bad Gateway', 502))
      .mockResolvedValueOnce({ verse: 2, ticketsLeft: 0, balance: 0, receiptId: 'r1' })
      .mockResolvedValueOnce({ verse: 3, ticketsLeft: 0, balance: 0, receiptId: 'r2' });
    api.exchange = exchange;
    const link = connected(api);
    const first = await link.exchangeTickets(20);
    expect(first.ok).toBe(false);
    expect(first.ok === false && first.message).toMatch(/try again/i);
    expect((await link.exchangeTickets(20)).ok).toBe(false);
    expect((await link.exchangeTickets(20)).ok).toBe(true);
    const keys = exchange.mock.calls.map((c) => c[1]);
    expect(new Set(keys).size).toBe(1);
    // Confirmed: the next exchange is a new one.
    await link.exchangeTickets(10);
    expect(exchange.mock.calls[3][1]).not.toBe(keys[0]);
  });

  it('does not start a different exchange while one is unanswered', async () => {
    const api = fakeApi();
    const exchange = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'));
    api.exchange = exchange;
    const link = connected(api);
    await link.exchangeTickets(20);
    const other = await link.exchangeTickets(50);
    expect(other.ok).toBe(false);
    expect(other.ok === false && other.message).toContain('20 Tickets');
    expect(exchange).toHaveBeenCalledTimes(1);
  });

  it('a final refusal ends that exchange: the next one gets a new id', async () => {
    const api = fakeApi();
    const exchange = vi.fn()
      .mockRejectedValueOnce(new HubSdkError('insufficient_tickets', 'insufficient_tickets'))
      .mockResolvedValueOnce({ verse: 1, ticketsLeft: 0, balance: 0, receiptId: 'r1' });
    api.exchange = exchange;
    const link = connected(api);
    expect((await link.exchangeTickets(20)).ok).toBe(false);
    expect((await link.exchangeTickets(10)).ok).toBe(true);
    expect(exchange.mock.calls[0][1]).not.toBe(exchange.mock.calls[1][1]);
  });

  it('whether it can still happen is the SDK\'s to say, not the code\'s', async () => {
    const api = fakeApi();
    const refused = (details?: object) => new HubSdkError('insufficient_tickets', 'insufficient_tickets', undefined, undefined, undefined, undefined, { ...details });
    // Refused, but this browser could not delete it: the SDK sends it again.
    api.exchange = vi.fn().mockRejectedValueOnce(refused({ queued: true })).mockRejectedValueOnce(refused());
    (api.getTicketBalance as ReturnType<typeof vi.fn>).mockResolvedValue({ balance: 5 });
    const link = connected(api);
    link.balance = 40;
    expect(await link.exchangeTickets(20)).toMatchObject({ message: expect.stringMatching(/^Not confirmed .*It may still go through: try again/) });
    // Refused for good now. Another tab may have sent it meanwhile, so the balance is read again.
    expect(await link.exchangeTickets(20)).toEqual({ ok: false, message: 'Not confirmed (insufficient_tickets). Your Tickets show whether it went through.' });
    expect(link.balance).toBe(5);
  });
});

function eventPosts(api: ReturnType<typeof fakeApi>): { data: { boss: string; elapsed: number }; key: string }[] {
  return (api.reportEvent as ReturnType<typeof vi.fn>).mock.calls.map((call) => ({
    data: call[1] as { boss: string; elapsed: number },
    key: call[2] as string,
  }));
}

function connected(api: ReturnType<typeof fakeApi>, ranked = false): HubLink {
  const link = new HubLink(api);
  link.attach({ playerId: 'p', ranked, relics: [], effects: {}, ticketsCapLeft: 100, serverTime: 0 });
  return link;
}

function sourcesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourcesUnder(path));
    else if (/\.(ts|tsx|js|mjs)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) out.push(path);
  }
  return out;
}

describe('story boss payout', () => {
  it('posts boss_defeated once per Gauntlet boss with that boss id', async () => {
    for (const boss of STORY_BOSSES) {
      const api = fakeApi();
      const link = connected(api);
      await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: boss, godMode: false, elapsed: 10 });
      expect(api.reportEvent).toHaveBeenCalledTimes(1);
      expect(api.reportEvent).toHaveBeenCalledWith(
        'sproto.boss_defeated',
        { boss, elapsed: 10 },
        expect.stringMatching(/^sproto\.boss_defeated:/),
      );
      expect(api.earnTickets).not.toHaveBeenCalled();
    }
  });

  it('posts nothing for a Midget, Quick Duel, or online win', async () => {
    const wins = [
      { mode: 'gauntlet' as const, bossId: 'midget', ranked: false },
      { mode: 'quick' as const, bossId: null, ranked: false },
      { mode: 'quick' as const, bossId: 'sahil', ranked: false },
      { mode: 'online' as const, bossId: 'tinubu', ranked: true },
    ];
    for (const win of wins) {
      const api = fakeApi();
      const link = connected(api, win.ranked);
      await link.onDuelWin({ mode: win.mode, playerWon: true, bossId: win.bossId, godMode: false, elapsed: 10 });
      expect(api.reportEvent).not.toHaveBeenCalled();
      expect(api.earnTickets).not.toHaveBeenCalled();
      expect(api.submitScore).not.toHaveBeenCalled();
      expect(api.calls).toEqual([]);
    }
  });

  it('posts boss_defeated once when the win handler fires twice', async () => {
    const api = fakeApi();
    (api.reportEvent as ReturnType<typeof vi.fn>).mockResolvedValue({});
    const link = connected(api);
    const win = { mode: 'gauntlet' as const, playerWon: true, bossId: 'agent', godMode: false, elapsed: 11 };
    await link.onDuelWin(win);
    await link.onDuelWin(win);
    expect(api.reportEvent).toHaveBeenCalledTimes(1);
    expect(api.reportEvent).toHaveBeenCalledWith(
      'sproto.boss_defeated',
      { boss: 'agent', elapsed: 11 },
      expect.stringMatching(/^sproto\.boss_defeated:/),
    );
    expect(api.earnTickets).not.toHaveBeenCalled();
  });

  it('posts once on one key when the same fight id is passed twice', async () => {
    const api = fakeApi();
    (api.reportEvent as ReturnType<typeof vi.fn>).mockResolvedValue({});
    const link = connected(api);
    const matchId = 'fight-same';
    const win = { mode: 'gauntlet' as const, playerWon: true, bossId: 'sahil', godMode: false, elapsed: 10, matchId };
    await link.onDuelWin(win);
    await link.onDuelWin(win);
    const posts = eventPosts(api);
    expect(posts).toHaveLength(1);
    expect(posts[0].key).toBe('sproto.boss_defeated:fight-same');
    expect(posts[0].data).toEqual({ boss: 'sahil', elapsed: 10 });
    expect(api.earnTickets).not.toHaveBeenCalled();
  });

  it('posts two distinct keys for two Gauntlet fights against the same boss', async () => {
    const api = fakeApi();
    (api.reportEvent as ReturnType<typeof vi.fn>).mockResolvedValue({});
    const link = connected(api);
    const first = link.beginFight();
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'obama', godMode: false, elapsed: 10, matchId: first });
    const second = link.beginFight();
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'obama', godMode: false, elapsed: 10, matchId: second });
    const posts = eventPosts(api);
    expect(first).not.toBe(second);
    expect(posts).toHaveLength(2);
    expect(posts.map((post) => post.key)).toEqual([
      `sproto.boss_defeated:${first}`,
      `sproto.boss_defeated:${second}`,
    ]);
    expect(new Set(posts.map((post) => post.key)).size).toBe(2);
    expect(api.earnTickets).not.toHaveBeenCalled();
  });

  it('posts a different boss once on a new key', async () => {
    const api = fakeApi();
    (api.reportEvent as ReturnType<typeof vi.fn>).mockResolvedValue({});
    const link = connected(api);
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'sahil', godMode: false, elapsed: 10 });
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'broccoli', godMode: false, elapsed: 10 });
    const posts = eventPosts(api);
    expect(posts).toHaveLength(2);
    expect(posts[1].key).not.toBe(posts[0].key);
    expect(posts.filter((post) => post.data.boss === 'broccoli')).toHaveLength(1);
    expect(posts[1].data).toEqual({ boss: 'broccoli', elapsed: 10 });
    expect(api.earnTickets).not.toHaveBeenCalled();
  });

  it('sends boss_defeated data as exactly { boss, elapsed }', async () => {
    const api = fakeApi();
    (api.reportEvent as ReturnType<typeof vi.fn>).mockResolvedValue({});
    const link = connected(api);
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'agent', godMode: false, elapsed: 12.4 });
    const posts = eventPosts(api);
    expect(posts).toHaveLength(1);
    expect(posts[0].data).toEqual({ boss: 'agent', elapsed: 12 });
    expect(Object.keys(posts[0].data)).toEqual(['boss', 'elapsed']);
  });

  it('does not post boss_defeated for a Quick Duel fight id', async () => {
    const api = fakeApi();
    const link = connected(api);
    const matchId = link.beginFight();
    await link.onDuelWin({ mode: 'quick', playerWon: true, bossId: 'tinubu', godMode: false, elapsed: 10, matchId });
    await link.onDuelWin({ mode: 'quick', playerWon: true, bossId: 'agent', godMode: false, elapsed: 22, matchId });
    expect(api.reportEvent).not.toHaveBeenCalled();
    expect(api.earnTickets).not.toHaveBeenCalled();
  });

  it('a report without `tickets` paid nothing: a balance rise (another tab, an exchange refund) is not shown as a gain', async () => {
    const api = fakeApi();
    (api.reportEvent as ReturnType<typeof vi.fn>).mockResolvedValue({});
    const link = connected(api);
    const notes: string[] = [];
    const toast = (title: string, sub: string) => notes.push(`${title}|${sub}`);
    const balance = (n: number) => {
      (api.getTicketBalance as ReturnType<typeof vi.fn>).mockResolvedValue({ balance: n, sessionCapLeft: 0, dailyCapLeft: 0, serverTime: 0 });
    };
    const beat = (boss: string) => link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: boss, godMode: false, elapsed: 9 }, toast);

    balance(50);
    await beat('sahil');
    expect(notes).toEqual([]);
    expect(link.balance).toBe(50);

    balance(50);
    await beat('obama');
    expect(notes).toEqual([]);
    expect(link.balance).toBe(50);

    balance(65);
    await beat('broccoli');
    expect(notes).toEqual([]);
    expect(link.balance).toBe(65);
    expect(api.earnTickets).not.toHaveBeenCalled();
  });

  it('never calls earnTickets anywhere in the client', () => {
    const src = fileURLToPath(new URL('..', import.meta.url));
    const hits: string[] = [];
    for (const file of sourcesUnder(src)) {
      if (/earnTickets\s*\(/.test(readFileSync(file, 'utf8'))) hits.push(file);
    }
    expect(hits).toEqual([]);
  });

  it('gives no toast and does not repost when getTicketBalance fails', async () => {
    const api = fakeApi();
    (api.reportEvent as ReturnType<typeof vi.fn>).mockResolvedValue({});
    (api.getTicketBalance as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('balance down'));
    const link = connected(api);
    link.balance = 40;
    const notify = vi.fn();
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'broccoli', godMode: false, elapsed: 8 }, notify);
    expect(notify).not.toHaveBeenCalled();
    expect(api.reportEvent).toHaveBeenCalledTimes(1);
    expect(api.reportEvent).toHaveBeenCalledWith(
      'sproto.boss_defeated',
      { boss: 'broccoli', elapsed: 8 },
      expect.stringMatching(/^sproto\.boss_defeated:/),
    );
    expect(api.earnTickets).not.toHaveBeenCalled();
    expect(link.balance).toBe(40);
  });
});

describe('boss win toast when the hub did not pay', () => {
  const beatWith = async (err: unknown): Promise<string[]> => {
    const api = fakeApi();
    (api.reportEvent as ReturnType<typeof vi.fn>).mockRejectedValue(err);
    const link = connected(api);
    const notes: string[] = [];
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'sahil', godMode: false, elapsed: 9 }, (t, sub) => notes.push(`${t}|${sub}`));
    return notes;
  };

  // game.take_ticket_credit answers { error: 'session_ticket_cap' | 'daily_ticket_cap' } with no message,
  // so the SDK error's message is the bare code.
  it('names the visit and daily Ticket caps instead of their codes', async () => {
    expect(await beatWith(new HubSdkError('session_ticket_cap', 'session_ticket_cap', undefined, 0, 0))).toEqual(['No Tickets|Ticket limit for this visit reached: this win paid none']);
    expect(await beatWith(new HubSdkError('daily_ticket_cap', 'daily_ticket_cap', undefined, 0, undefined, 0))).toEqual(['No Tickets|Daily Ticket limit reached: this win paid none']);
  });

  it('a cap refuses the Tickets, not the Relic: the Crown is still said, by its shown name', async () => {
    const api = fakeApi();
    (api.reportEvent as ReturnType<typeof vi.fn>).mockRejectedValue(new HubSdkError('daily_ticket_cap', 'daily_ticket_cap', undefined, 0, undefined, 0, { tickets: 0, relic_granted: 'tinubu_crown' }));
    const link = new HubLink(api);
    link.attach(profile());
    const notes: string[] = [];
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'tinubu', godMode: false, elapsed: 9 }, (t, sub) => notes.push(`${t}|${sub}`));
    expect(notes).toEqual(["No Tickets|Daily Ticket limit reached: this win paid none · Archmage's Crown"]);
    expect(link.relics).toEqual(['tinubu_crown']);
  });

  it('says an unanswered report is sent again, not that it failed', async () => {
    const [note] = await beatWith(new TypeError('Failed to fetch'));
    expect(note).toMatch(/^Tickets\|Not confirmed yet/);
    expect(note).not.toMatch(/^\+/);
  });
});

describe('match ids off a secure origin', () => {
  it('beginFight works where crypto.randomUUID is missing (plain http from a LAN address)', () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array<ArrayBuffer>) => real.getRandomValues(a) });
    try {
      const link = new HubLink(fakeApi());
      const id = link.beginFight();
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(link.beginFight()).not.toBe(id);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

it('an exchange that the SDK did not send is no success', async () => {
  const api = fakeApi();
  (api.exchange as ReturnType<typeof vi.fn>).mockResolvedValue({ verse: 0, ticketsLeft: 0, balance: 0, receiptId: 'noop', verseCapLeft: 0 });
  const link = new HubLink(api);
  link.attach(profile());
  link.balance = 40;
  expect(await link.exchangeTickets(10)).toEqual({ ok: false, message: 'Nothing was exchanged.' });
  expect(link.balance).toBe(40);
});

describe('a hub session that has ended', () => {
  /** The SDK's own two refusals of an exchange (live.ts, `overError`). */
  const ended = (queued: boolean) => new HubSdkError('session_closed', queued
    ? 'The hub session has ended; an earlier try had no answer and is checked in the next one'
    : 'The hub session has ended; nothing was sent', undefined, undefined, undefined, undefined, { queued });

  it('a new exchange is not kept, so a retry is a new one; one sent before keeps its id', async () => {
    const api = fakeApi();
    const ids: string[] = [];
    let queued = false;
    (api.exchange as ReturnType<typeof vi.fn>).mockImplementation(async (_t: number, id: string) => {
      ids.push(id);
      throw ended(queued);
    });
    (api.getTicketBalance as ReturnType<typeof vi.fn>).mockResolvedValue({ balance: 30 });
    const link = new HubLink(api);
    link.attach(profile());
    link.balance = 40;
    // Why is the SDK's to say, on the same screen (Menus.sessionEnded).
    expect(await link.exchangeTickets(10)).toEqual({ ok: false, message: 'Nothing was exchanged.' });
    queued = true;
    for (let i = 0; i < 2; i++) expect(await link.exchangeTickets(10)).toEqual({ ok: false, message: 'Not confirmed. It may still go through when you sign in again.' });
    expect(ids[1]).not.toBe(ids[0]);
    expect(ids[2]).toBe(ids[1]);
    expect(link.balance).toBe(40);
    // The first tries of this one had no answer: refused now, they may still have gone through.
    queued = false;
    expect(await link.exchangeTickets(10)).toEqual({ ok: false, message: 'Not confirmed. Your Tickets show whether it went through.' });
    expect(link.balance).toBe(30);
  });

  it('is told apart from a live one and from none, and the visit stays the account\'s', () => {
    let state: object = { status: 'live' };
    const api = Object.assign(fakeApi(), { sessionState: () => state });
    const link = new HubLink(api);
    link.attach(profile());
    expect(link.ended).toBeNull();
    state = { status: 'ended', reason: 'expired', savesContinue: true };
    expect(link.ended).toEqual({ savesContinue: true });
    expect(link).toMatchObject({ connected: true, playerId: 'player-1' });
    state = { status: 'ended', reason: 'signed_out', savesContinue: false, atLoad: true };
    expect(link.ended).toEqual({ savesContinue: false, atLoad: true });
    // An answer that came too late for this page is not the session being played.
    link.late = Promise.resolve(true);
    expect(link.ended).toBeNull();
  });

  it('after a sign-out Online Duel no longer asks the dead session for a login', () => {
    let state: object = { status: 'ended', reason: 'expired', savesContinue: true };
    const link = new HubLink(Object.assign(fakeApi(), { sessionState: () => state }));
    link.attach(profile());
    const make = vi.fn(() => null);
    link.openOnlineRealtime(make);
    expect(make).toHaveBeenCalledTimes(1);
    state = { status: 'ended', reason: 'signed_out', savesContinue: false };
    expect(link.openOnlineRealtime(make)).not.toBeNull();
    expect(make).toHaveBeenCalledTimes(1);
  });
});

describe('hub SDK 0.12 signals', () => {
  it("an SDK request timeout is still queued: the report says it is sent again", async () => {
    const api = fakeApi();
    (api.reportEvent as ReturnType<typeof vi.fn>).mockRejectedValue(new HubSdkError('timeout', 'session.event timed out after 15000 ms', undefined, undefined, undefined, undefined, { timeoutMs: 15000 }));
    const link = connected(api);
    const notes: string[] = [];
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'sahil', godMode: false, elapsed: 9 }, (t, sub) => notes.push(`${t}|${sub}`));
    expect(notes[0]).toMatch(/^Tickets\|Not confirmed yet/);
  });

  it('an exchange that timed out keeps its operation id (the outbox resends it)', async () => {
    const api = fakeApi();
    const ids: string[] = [];
    (api.exchange as ReturnType<typeof vi.fn>).mockImplementation(async (_t: number, id: string) => {
      ids.push(id);
      throw new HubSdkError('too_soon', 'too_soon');
    });
    const link = connected(api);
    const a = await link.exchangeTickets(100);
    (api.exchange as ReturnType<typeof vi.fn>).mockImplementation(async (_t: number, id: string) => {
      ids.push(id);
      throw new HubSdkError('timeout', 'timed out');
    });
    const b = await link.exchangeTickets(100);
    expect(a.ok || b.ok).toBe(false);
    expect(ids[0]).toBe(ids[1]);
  });

  it('Tickets still earnable today follow the hub after init (balance reads, a paid win)', async () => {
    const api = fakeApi();
    (api.getTicketBalance as ReturnType<typeof vi.fn>).mockResolvedValue({ balance: 40, sessionCapLeft: 200, dailyCapLeft: 960, serverTime: 0 });
    const link = connected(api);
    expect(link.status().ticketsCapLeft).toBe(100);
    await link.refreshBalance(0);
    expect(link.status().ticketsCapLeft).toBe(960);
    (api.reportEvent as ReturnType<typeof vi.fn>).mockResolvedValue({ tickets: 20 });
    (api.getTicketBalance as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('down'));
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'agent', godMode: false, elapsed: 9 });
    expect(link.status().ticketsCapLeft).toBe(940);
  });

  it('a fair win after god-mode wins in the same run reports nothing (the run skipped bosses)', async () => {
    const api = fakeApi();
    const link = connected(api, true);
    await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'tinubu', godMode: false, runSkipped: true, elapsed: 40 });
    expect(api.reportEvent).not.toHaveBeenCalled();
    expect(api.submitScore).not.toHaveBeenCalled();
  });
});
