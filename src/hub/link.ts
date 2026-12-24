import { createHubSdk, HubSdkError, hubVisitStarting, type HubRealtime, type HubSdk, type InitResult, type RealtimeOptions, type RelicId } from '@metaverse/hub-sdk';
import { HUB_EXIT_SLUG, HUB_GAME_ID, TICKETS_PER_VERSE, TINUBU_RELIC } from './config';
import { openGuestRealtime } from './guestSession';
import { planDuelWin, type DuelWin } from './report';
import { nakamaUrl } from './nakamaUrl';
import { pageServerKey } from './serverKey';
import { announceEarned, beginVisit, canSignInHere, nextSdk, type EarnedItem, type SessionEnd } from './sdkNext';

export interface HubStatus {
  connected: boolean;
  balance: number | null;
  ticketsCapLeft: number | null;
  /** Set when the portal ticket could not be redeemed. Standalone play leaves this null. */
  error: string | null;
  /** The main menu offers a sign-in (`HubLink.signInLabel`), so texts may point to it. */
  canSignIn?: boolean;
}

export type ExchangeView =
  /** `verse`: what this exchange bought. `walletVerse`: the Verse wallet after it (the hub's `verse`). */
  | { ok: true; verse: number; walletVerse: number; ticketsLeft: number; receiptId: string }
  | { ok: false; message: string };

type Notify = (title: string, sub: string) => void;

/** Written by the SDK when a portal ticket or a cached visit is live. */
const HUB_SESSION_KEY = `hub:${HUB_GAME_ID}:session`;

// Nakama's client server key. The rule (env key, else the local stock key in dev or on a
// loopback host) is in ./serverKey.ts.
const NAKAMA_SERVER_KEY = pageServerKey();

/**
 * A v4 UUID. crypto.randomUUID exists only in secure contexts (https, localhost): opened over plain
 * http from a LAN address, it is undefined and Quick Duel / the Gauntlet would not start.
 */
export function randomId(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * The game's view of one hub visit.
 * `init` returns a profile even for standalone play. This visit is hub-connected only when
 * sessionStorage holds `hub:sproto:session`. Otherwise the game plays on its own and does not
 * report wins or exchange Tickets.
 */
export class HubLink {
  connected = false;
  /** The hub account playing this visit, or null when standalone. Progress is saved under it. */
  playerId: string | null = null;
  /** The whole answer of `init` for this visit, or null when standalone. */
  init: InitResult | null = null;
  ranked = false;
  /**
   * Relics from the hub init result for this visit. Empty when the visit is standalone.
   * Updated when the hub grants a relic during this visit.
   */
  relics: readonly RelicId[] = [];
  balance: number | null = null;
  ticketsCapLeft: number | null = null;
  error: string | null = null;
  /**
   * Set when boot stopped waiting for the sign-in (`connectHub`): resolves true if the hub answers
   * after all, false if it refuses. This visit stays standalone either way (see `reloadLinks`).
   */
  late: Promise<boolean> | null = null;
  /** Told about each item the hub says a boss win gave, with its name from the hub's catalog (SDK 0.17.0). */
  onEarned: (item: EarnedItem) => void = () => {};

  constructor(private readonly api: HubSdk = createBrowserSdk()) {}

  /** The SDK behind this visit (the feedback window sends through it). */
  get sdk(): HubSdk {
    return this.api;
  }

  /**
   * How this page's hub session ended, or null: it is live, there was none, or the SDK cannot say
   * (0.16.1). The visit stays the account's: `connected`, `playerId` and its progress do not change.
   * Only earning stops, and after a sign-out (`savesContinue` false) the cloud save too. `atLoad`: it
   * was over before this page loaded, so this visit is standalone.
   */
  get ended(): SessionEnd | null {
    // A sign-in that came too late for this page: the session is not the one being played.
    if (this.late) return null;
    const state = nextSdk(this.api).sessionState?.();
    return state?.status === 'ended' ? { savesContinue: state.savesContinue, atLoad: state.atLoad } : null;
  }

  /** The SDK has a sign-in that comes back to the game (0.17.0). */
  get hasSignIn(): boolean {
    return canSignInHere(this.api);
  }

  /**
   * The main menu's sign-in button, or null for none: an account is playing, or there is no such
   * sign-in. A guest of the plaza keeps everything by making an account.
   */
  get signInLabel(): 'Sign in' | 'Create account' | null {
    if (!this.hasSignIn) return null;
    if (!this.connected || this.ended) return 'Sign in';
    const account = (this.init as { account?: { guest?: boolean } } | null)?.account;
    return account?.guest ? 'Create account' : null;
  }

  /** Leaves for the hub's sign-in screen. The hub sends the player back to this same address. */
  signIn(): void {
    hubPage = true;
    nextSdk(this.api).signIn?.(HUB_GAME_ID);
  }

  private rt: HubRealtime | null = null;
  /** Device-auth session for a visit that has no portal ticket. Ranked stays 0. */
  private guestRt: HubRealtime | null = null;
  /**
   * One id per fight. `beginFight` mints it; otherwise the first `onDuelWin` for a payload
   * mints it and a repeat of that same payload reuses it. The next different win mints another.
   */
  private fightMatchId: string | null = null;
  /** True after `beginFight` until the next one: every report in between shares `fightMatchId`. */
  private fightOpen = false;
  /** Payload of the win that owns `fightMatchId` when the fight was not opened with `beginFight`. */
  private fightSignature: string | null = null;
  /** Match id already sent to the hub. A second handler call for that fight does not post again. */
  private reportedMatchId: string | null = null;

  /**
   * The portal visit's realtime client, or null when this visit has no hub session.
   * Online Duel for that visit goes through `openOnlineRealtime`, which also covers a guest.
   */
  realtime(make: (sdk: HubSdk, opts: Omit<RealtimeOptions, 'getToken'>) => HubRealtime | null): HubRealtime | null {
    if (!this.connected) return null;
    // `make` is the SDK's realtimeFromSdk, passed in from the lazily loaded online stack.
    this.rt ??= make(this.api, { serverUrl: nakamaUrl() });
    return this.rt;
  }

  /**
   * Realtime client for Online Duel. A portal visit keeps its game session and is never swapped
   * for a device guest. Anyone else, including a guest, gets a device session and
   * `sproto.standalone_session` (`ranked` 0, no wager). Created once. The socket opens on connect.
   */
  openOnlineRealtime(make: (sdk: HubSdk, opts: Omit<RealtimeOptions, 'getToken'>) => HubRealtime | null): HubRealtime | null {
    // After a sign-out the SDK has no login left to play with: that player is a guest too.
    if (this.connected && this.ended?.savesContinue !== false) return this.realtime(make);
    this.guestRt ??= openGuestRealtime({ serverUrl: nakamaUrl(), serverKey: pageServerKey() });
    return this.guestRt;
  }

  /**
   * An online match ended. The stake is 0 Tickets until a server-verified Duel sim exists.
   * This does not call earnTickets, getTicketBalance, exchange, or any other Ticket mint,
   * and it does not toast a payout. `paid` on the outcome is ignored.
   */
  async onOnlineOutcome(
    _outcome: { status: string; paid: Record<string, number>; balances?: Record<string, number> },
    _selfId: string | null,
    _notify: Notify = () => {},
  ): Promise<void> {
    /* no Ticket stake, no wager hold */
  }

  static standalone(): HubLink {
    return new HubLink();
  }

  attach(session: InitResult | null): void {
    this.connected = session !== null;
    this.init = session;
    // Only a live hub session names the account: a standalone profile's id is not one.
    this.playerId = session?.playerId || null;
    this.ranked = session?.ranked ?? false;
    this.relics = [...(session?.relics ?? [])];
    this.ticketsCapLeft = session?.ticketsCapLeft ?? null;
    this.error = null;
  }

  fail(err: unknown): void {
    this.connected = false;
    this.init = null;
    this.playerId = null;
    this.ranked = false;
    this.relics = [];
    this.error = err instanceof Error ? err.message : String(err);
  }

  status(): HubStatus {
    return {
      connected: this.connected,
      balance: this.balance,
      ticketsCapLeft: this.ticketsCapLeft,
      error: this.error,
      canSignIn: this.signInLabel !== null,
    };
  }

  /** In-flight balance read, and when the last one finished (ms, performance clock). */
  private balanceJob: Promise<number | null> | null = null;
  private balanceAt = -Infinity;

  /**
   * Read the Ticket balance (the SDK's `getTicketBalance`, read only) for the main menu's chip.
   * Standalone visits do nothing. At most one read in flight and one per `minGapMs`. Earning or
   * exchanging updates `balance` on its own. A failed read keeps the last known balance.
   */
  refreshBalance(minGapMs = 30_000): Promise<number | null> {
    if (!this.connected) return Promise.resolve(null);
    if (this.balanceJob) return this.balanceJob;
    if (this.balance !== null && performance.now() - this.balanceAt < minGapMs) return Promise.resolve(this.balance);
    this.balanceJob = this.api.getTicketBalance()
      .then((r) => {
        if (Number.isFinite(r.balance)) this.balance = r.balance;
        this.noteCapLeft(r);
        return this.balance;
      })
      .catch(() => this.balance)
      .finally(() => {
        this.balanceAt = performance.now();
        this.balanceJob = null;
      });
    return this.balanceJob;
  }

  /**
   * "Tickets still earnable today": init's `ticketsCapLeft` is the game's daily room at that
   * moment. Every balance read answers it again (`dailyCapLeft`), so it never stays at the
   * init value after a win paid or the UTC day turned.
   */
  private noteCapLeft(r: { dailyCapLeft?: unknown }): void {
    if (typeof r.dailyCapLeft === 'number' && Number.isFinite(r.dailyCapLeft)) this.ticketsCapLeft = Math.max(0, r.dailyCapLeft);
  }

  /** The last finished match's input log and its match id (hub verification; see docs/SERVER-SIM.md). */
  lastReplay: { matchId: string; log: object } | null = null;

  beginFight(): string {
    this.fightMatchId = randomId();
    this.fightOpen = true;
    this.fightSignature = null;
    this.reportedMatchId = null;
    return this.fightMatchId;
  }

  /**
   * Report a finished duel. Losses and standalone visits do nothing.
   * This never calls earnTickets. A story-boss gauntlet win posts `sproto.boss_defeated`
   * (the hub pays 20 T once per boss per UTC day and may grant a Relic, the Archmage's Crown).
   * After that event, the shown balance is refreshed. When the hub returns `tickets` (SDK 0.7.1)
   * the toast says what the win paid, or that it paid none today; without it, a Ticket toast
   * appears only when the balance rose.
   * The match id is assigned once per fight (`beginFight`, or the first report of this win)
   * and the operation id is `sproto.boss_defeated:<id>`. A second call for that fight does not post.
   * On a queued error the SDK has already saved that id and resends it on the next init.
   * A refusal because of a Ticket cap says which Relic and items the win gave all the same.
   * A replay log is kept on `lastReplay` under that same match id.
   */
  async onDuelWin(win: Omit<DuelWin, 'matchId' | 'ranked'> & { matchId?: string }, notify: Notify = () => {}): Promise<void> {
    if (!this.connected) return;
    const matchId = this.matchIdFor(win);
    if (win.replay) this.lastReplay = { matchId, log: win.replay };
    const calls = planDuelWin({ ...win, ranked: this.ranked, matchId });
    if (calls.length === 0 || this.reportedMatchId === matchId) return;
    this.reportedMatchId = matchId;
    let title = '';
    let sub = '';
    let crown = false;
    let eventPosted = false;
    /**
     * Tickets the hub says this win paid (SDK 0.7.1; 0 = nothing this time). Undefined when the
     * server did not say, which is read as nothing paid: no Ticket toast at all.
     */
    let paid: number | undefined;
    let items: string[] = [];
    for (const call of calls) {
      try {
        if (call.kind === 'event') {
          const reported = await this.api.reportEvent(call.eventId, call.data, call.key);
          eventPosted = true;
          if (reported.granted === TINUBU_RELIC) crown = true;
          items = itemIds(reported.granted_items);
          if (typeof reported.tickets === 'number') paid = reported.tickets;
        } else {
          await this.api.submitScore(call.boardId, call.value, call.meta);
        }
      } catch (err) {
        const cap = err instanceof HubSdkError ? TICKET_CAP_TEXT[err.code] : undefined;
        if (cap && call.kind === 'event') {
          const given = (err as HubSdkError).details as { relic_granted?: unknown; granted_items?: unknown } | undefined;
          if (given?.relic_granted === TINUBU_RELIC) crown = true;
          items = itemIds(given?.granted_items);
        }
        const message = cap
          // The SDK's outbox keeps the event and sends it again on the next init, on the same key.
          // (A score goes straight to the hub and is not kept.)
          ?? (call.kind === 'event' && stillQueued(err)
            ? `Not confirmed yet: it is sent again ${this.ended ? 'when you sign in' : 'next time you open Sproto Duel signed in'}`
            : err instanceof Error
              ? err.message
              : String(err));
        if (!title) title = cap ? 'No Tickets' : 'Tickets';
        sub = sub ? `${sub} · ${message}` : message;
      }
    }
    if (eventPosted) {
      // Until the balance read below answers (or if it fails), take a paid win off today's room.
      if (paid !== undefined && paid > 0 && this.ticketsCapLeft !== null) this.ticketsCapLeft = Math.max(0, this.ticketsCapLeft - paid);
      try {
        const read = await this.api.getTicketBalance();
        const next = read.balance;
        // A balance rise alone is no proof this win paid (another tab, a refund, another game's
        // write landing): only the hub's own `tickets` is shown as a gain.
        if (paid !== undefined) sub = sub ? `Balance ${next} · ${sub}` : `Balance ${next}`;
        this.balance = next;
        this.noteCapLeft(read);
      } catch {
        /* the balance shown stays as it was */
      }
    }
    if (paid !== undefined) {
      // The hub said what this boss win paid. A replayed key returns the same number, so it is shown, never added.
      const line = paid > 0 ? `This boss win paid ${paid} Tickets` : 'This boss already paid its Tickets today';
      title = paid > 0 ? `+${paid} Tickets` : 'No Tickets today';
      sub = sub ? `${line} · ${sub}` : line;
    }
    if (crown) {
      if (!this.relics.includes(TINUBU_RELIC)) this.relics = [...this.relics, TINUBU_RELIC];
      sub = sub ? `${sub} · ${CROWN_NAME}` : CROWN_NAME;
      if (!title) title = CROWN_NAME;
    }
    if (title) notify(title, sub);
    // Named from the hub's catalog, once per item. A Relic is not in this list, only what is new beside it.
    if (items.length && this.init) await announceEarned(this.api, this.init, (item) => this.onEarned(item), items);
  }

  /**
   * The id for this win. A passed `matchId` or an open `beginFight` id is reused for every
   * call until the next fight. With neither, the first call mints one and a repeat of the
   * same win (mode, boss, god mode, result, elapsed) reuses it; a different win mints another.
   */
  private matchIdFor(win: Omit<DuelWin, 'matchId' | 'ranked'> & { matchId?: string }): string {
    if (win.matchId) {
      if (win.matchId !== this.fightMatchId) {
        this.fightMatchId = win.matchId;
        this.fightOpen = true;
        this.fightSignature = HubLink.fightSignature(win);
        if (this.reportedMatchId !== win.matchId) this.reportedMatchId = null;
      }
      return win.matchId;
    }
    const signature = HubLink.fightSignature(win);
    if (this.fightOpen && this.fightMatchId) {
      this.fightSignature = signature;
      return this.fightMatchId;
    }
    if (this.fightMatchId && this.fightSignature === signature) return this.fightMatchId;
    this.fightMatchId = randomId();
    this.fightSignature = signature;
    this.fightOpen = false;
    return this.fightMatchId;
  }

  private static fightSignature(win: Omit<DuelWin, 'matchId' | 'ranked'>): string {
    return `${win.mode ?? ''}|${win.bossId ?? ''}|${win.godMode}|${win.playerWon}|${win.elapsed}`;
  }

  /** Spend Tickets for Verse. The server enforces the rate and the daily cap. */
  async exchangeTickets(tickets: number): Promise<ExchangeView> {
    if (!this.connected) {
      return { ok: false, message: this.signInLabel ? 'Sign in from the main menu to exchange Tickets.' : 'Enter from the hub portal to exchange Tickets.' };
    }
    if (!Number.isInteger(tickets) || tickets <= 0 || tickets % TICKETS_PER_VERSE !== 0) {
      return { ok: false, message: `Exchange ${TICKETS_PER_VERSE} Tickets at a time (that is 1 Verse).` };
    }
    // One operation id per exchange. One the hub never answered stays in the SDK's outbox, which
    // sends it again on the next init, so a retry reuses its id: a fresh one would spend twice.
    const pending = this.pendingExchange;
    if (pending && pending.tickets !== tickets) {
      return { ok: false, message: `Your exchange of ${pending.tickets} Tickets is not confirmed yet. Exchange ${pending.tickets} Tickets to try it again.` };
    }
    const operationId = pending?.operationId ?? `sproto:exchange:${randomId()}`;
    this.pendingExchange = { tickets, operationId };
    // Of an earlier try without an answer nobody knows, also when this one is refused.
    const nothing = pending ? 'Not confirmed. Your Tickets show whether it went through.' : 'Nothing was exchanged.';
    try {
      const result = await this.api.exchange(tickets, operationId);
      this.pendingExchange = null;
      // The SDK had no session to send it with.
      if (result.receiptId === 'noop') return { ok: false, message: nothing };
      this.balance = result.ticketsLeft;
      // The hub answers `verse` as the wallet after the exchange. `tickets` is a whole number of
      // Verse (checked above) and the hub debits exactly that, so this is what it bought.
      return { ok: true, verse: tickets / TICKETS_PER_VERSE, walletVerse: result.verse, ticketsLeft: result.ticketsLeft, receiptId: result.receiptId };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!stillQueued(err)) {
        this.pendingExchange = null;
        // Why, and Sign in, are on the same screen as soon as the SDK has found out (Menus.sessionEnded).
        return { ok: false, message: err instanceof HubSdkError && err.code === 'session_closed' ? nothing : message };
      }
      return { ok: false, message: `Not confirmed (${message}). It may still go through: try again to finish it.` };
    }
  }

  /** An exchange sent but not answered for good (see stillQueued). Cleared by its answer or a final refusal. */
  private pendingExchange: { tickets: number; operationId: string } | null = null;

  /**
   * Close the hub session, then leave for the portal.
   * Games are hosted on `play.<domain>`, so the return URL is the absolute hub
   * (`VITE_HUB_URL`, `/hub/` in dev) plus `#from=sproto-duel`. The SDK only navigates
   * when a session is open, and it would use `#from=sproto`, so this always sends
   * the portal slug.
   */
  exitHub(): void {
    hubPage = true;
    const sdkNavigates = this.connected;
    this.api.exit('return');
    if (!sdkNavigates) redirectToHub();
  }
}

/** The Relic's name as players see it. Its id stays `tinubu_crown`. */
const CROWN_NAME = "Archmage's Crown";

const itemIds = (value: unknown): string[] => (Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);

/** The hub's Ticket caps (game.take_ticket_credit): the whole award is refused, with no message of its own. */
const TICKET_CAP_TEXT: Readonly<Record<string, string>> = {
  session_ticket_cap: 'Ticket limit for this visit reached: this win paid none',
  daily_ticket_cap: 'Daily Ticket limit reached: this win paid none',
};

/**
 * Whether the SDK keeps this write and sends it again. When the session has ended, SDK 0.17.0 says so
 * itself (`details.queued`): a reward waits for the next sign-in, an exchange does not. The rest is
 * worked out here: the SDK keeps it in its outbox and sends it again on the next init (vendor/hub-sdk live.js
 * `finalRefusal`): a network failure, an HTTP error, `rpc_failed`, a retry code (`RETRY_CODES`,
 * including 0.12.0's own request `timeout` and `too_soon`, which have no HTTP status), or a dead
 * session (it waits for the player's next one). Any other HubSdkError is a final refusal and is dropped.
 */
function stillQueued(err: unknown): boolean {
  if (!(err instanceof HubSdkError)) return true;
  const queued: unknown = (err.details as { queued?: unknown } | undefined)?.queued;
  if (typeof queued === 'boolean') return queued;
  if (err.status !== undefined || err.code === 'rpc_failed') return true;
  return ['rate_limited', 'too_soon', 'timeout', 'missing_ticket_key', 'missing_recovery_pepper', 'session_closed', 'unauthorized', 'not_game_session'].includes(err.code);
}

/**
 * How long boot waits for the hub's init (portal ticket or cached session). Since SDK 0.12.0 each
 * request gives up on its own after 15 s (`requestTimeoutMs`), and init can make several in a row
 * (redeem, profile, the outbox), so a hung hub could hold the loading screen 30 s or more. Past
 * this the visit plays standalone and says so (main.ts). It is not attached when the answer comes
 * later: by then the player may have won something on this browser's own copy, and that moves into
 * an account only when the player says yes to the question on the main menu (Campaign.importOffer).
 * The late session is kept by the SDK, so a reload links it.
 */
export const HUB_INIT_TIMEOUT_MS = 6_000;

/** `HubStatus.error` after that wait (the exchange window shows it). */
export const HUB_TIMEOUT_TEXT = 'Hub sign-in timeout: this visit is not linked.';

/** A hub session is saved in this tab, so reloading the page resumes it (a used portal ticket is gone). */
export const reloadLinks = (): boolean => hubSessionPresent();

/**
 * Redeem a portal ticket when the fragment has one, or resume a cached session. Never throws.
 * `busy`: what boot is loading anyway. The wait never ends before it does (it would save nothing).
 */
export async function connectHub(api?: HubSdk, timeoutMs = HUB_INIT_TIMEOUT_MS, busy: Promise<unknown> = Promise.resolve()): Promise<HubLink> {
  const sdk = api ?? createBrowserSdk();
  const link = new HubLink(sdk);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<never>((_, reject) => {
      const giveUp = () => {
        link.late = init.then(hubSessionPresent, () => false);
        reject(new Error(HUB_TIMEOUT_TEXT));
      };
      timer = setTimeout(() => void busy.then(giveUp, giveUp), timeoutMs);
    });
    const init = sdk.init(HUB_GAME_ID);
    const profile = await Promise.race([init, late]);
    // A standalone profile is not a hub visit. Only a saved session is.
    link.attach(hubSessionPresent() ? profile : null);
  } catch (err) {
    link.fail(err);
  } finally {
    clearTimeout(timer);
  }
  return link;
}

/** This page began with a hub visit, or has left for the hub or its sign-in. */
let hubPage = false;

/**
 * First thing on the page, before anything reads its address: how did this visit begin? After a
 * sign-in the address the player left is put back, and nothing of the sign-in stays in it but the
 * ticket, which `init` takes out.
 *
 * The browser's Back can bring a page out of its cache just as it was left: without the account that has
 * signed in since, or with a visit that is closed. Its wins would go to the wrong place, and an account
 * is offered this browser's progress only once. So such a page is loaded again. One that had nothing to
 * do with the hub, in a tab without a visit, comes back as it was, with its fight.
 */
export function beginHubPage(): void {
  beginVisit(HUB_GAME_ID, hubPageUrl());
  hubPage = hubVisitStarting(HUB_GAME_ID);
  addEventListener('pageshow', (e) => {
    if (e.persisted && (hubPage || hubSessionPresent())) location.reload();
  });
}

function createBrowserSdk(): HubSdk {
  const serverUrl = nakamaUrl();
  return createHubSdk({
    serverUrl,
    serverKey: NAKAMA_SERVER_KEY,
    hubUrl: hubPageUrl(),
    assign: leaveFor,
  });
}

/** Build-time hub page. Dev default is same-origin `/hub/`; production is `https://<domain>/hub`. */
function hubPageUrl(): string {
  const configured = import.meta.env.VITE_HUB_URL?.trim();
  return configured ? configured.split('#')[0] : '/hub/';
}

/** `https://<domain>/hub` + `#from=sproto-duel`, or `/hub/#from=sproto-duel` in dev. */
function hubExitUrl(): string {
  return `${hubPageUrl()}#from=${HUB_EXIT_SLUG}`;
}

/**
 * Where the SDK wants the page to go. Leaving for the plaza is `<hub>/#from=<game id>`: the plaza knows
 * this game by its portal slug, so that one is rewritten. Any other address (a sign-in) is used as it is.
 */
function leaveFor(url: string): void {
  if (url.endsWith(`#from=${HUB_GAME_ID}`)) return redirectToHub();
  if (typeof window !== 'undefined') window.location.assign(url);
}

function redirectToHub(): void {
  if (typeof window === 'undefined') return;
  window.location.assign(hubExitUrl());
}

function hubSessionPresent(): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(HUB_SESSION_KEY) !== null;
  } catch {
    return false;
  }
}
