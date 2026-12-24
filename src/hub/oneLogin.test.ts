// @vitest-environment happy-dom
/**
 * One login from start to end: this game's link, saves and menus on the real SDK, against the SDK's own
 * mock hub. An SDK vendored without it (`--with-mock-module` in the hub's `vendor:sdk`) fails every test
 * here. AccountDesk.test.ts, link.test.ts and campaign/progress.test.ts cover the parts on doubles.
 */
import { beginHubVisit, createHubSdk, hubVisitStarting, IMPORT_TEXT, SESSION_ENDED_TEXT as ENDED, type HubSdk, type KeyValue } from '@metaverse/hub-sdk';
import { createMockHub, type MockFailure, type MockHub, type MockPage } from '@metaverse/hub-sdk/mock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Campaign } from '../campaign/Campaign';
import { BOSSES } from '../campaign/levels';
import { PROGRESS_KEY, learnedSpells, type CampaignProgress } from '../campaign/progress';
import { REWARD_SPELLS } from '../spells/rewardCatalog';
import { AccountDesk, showNotLinked, type DeskApp } from './AccountDesk';
import { beginHubPage, connectHub, type HubLink } from './link';
import { GAUNTLET_ITEM, NOT_CONFIRMED } from './robe';

const HOUR = 3_600_000;
const EARNED = 'You earned Warlock Robe';

const disk = (): KeyValue & { values: Map<string, string> } => {
  const values = new Map<string, string>();
  return { values, getItem: (k) => values.get(k) ?? null, setItem: (k, v) => void values.set(k, v), removeItem: (k) => void values.delete(k) };
};

/** The App as far as the desk sees it. */
class FakeApp implements DeskApp {
  busy = false;
  feedbackOpen = false;
  onGauntletClear: (() => void) | null = null;
  toasts: string[] = [];
  questions: string[] = [];
  answer: (choice: 'add' | 'not-mine' | 'later') => void = () => {};
  link: HubLink | null = null;
  left: string[] = [];
  /** What the desk last gave the open screen: Items and Exchange say it themselves. */
  told: string | null = null;
  menus = {
    visible: true,
    current: 'main' as string | null,
    toasting: false,
    toast: (title: string, sub?: string) => void this.toasts.push(`${title}|${sub}`),
    showMain: () => { this.menus.current = 'main'; },
    paintSignIn: () => {},
    sessionEnded: (text: string | null) => { this.told = text; return false; },
    showImport: (text: { question: string }, answer: (choice: 'add' | 'not-mine' | 'later') => void) => {
      this.menus.current = 'import';
      this.questions.push(text.question);
      this.answer = answer;
    },
  };

  signIn(): void {
    this.link?.signIn();
  }

  leavePage(to: string): void {
    this.left.push(to);
  }
}

describe('one login on the mock hub', () => {
  let hub: MockHub;
  /** This browser's local storage. */
  let browser: ReturnType<typeof disk>;
  let app: FakeApp;
  let desk: AccountDesk;
  let link: HubLink;
  let campaign: Campaign;
  let sdk: HubSdk;
  /** RPCs that do not get out until this is emptied. */
  let cut: string[];

  const notice = () => document.querySelector('.hub-notice');
  const press = (label: string) => [...notice()!.querySelectorAll('button')].find((b) => b.textContent === label)!.click();
  const cloud = (player?: string) => hub.player(player).save('sproto').data as unknown as CampaignProgress | null;
  const deviceCopy = () => browser.values.get(PROGRESS_KEY);
  const reports = () => hub.calls('session.event').filter((c) => c.body.eventId === 'sproto.gauntlet_complete');
  const robes = (player?: string) => hub.player(player).items.filter((id) => id === GAUNTLET_ITEM).length;

  /** Lets answers and timers of the next seconds arrive, with the menu drawing meanwhile. */
  async function settle(ms = 6000): Promise<void> {
    for (let i = 0; i < 12; i++) {
      await vi.advanceTimersByTimeAsync(ms / 12);
      desk.frame();
    }
  }

  /** The game loads on `page`, in the order main.ts does it. */
  async function load(page: MockPage, busy = false): Promise<string> {
    document.body.innerHTML = '';
    vi.stubGlobal('sessionStorage', page.env.session);
    const { kind } = beginHubVisit('sproto', page.visit);
    const client = page.env.client!;
    const rpc: typeof client.rpc = async (id, ...rest) => {
      if (cut.includes(id)) throw new TypeError('Failed to fetch');
      return client.rpc(id, ...rest);
    };
    sdk = createHubSdk({ ...page.env, client: { ...client, rpc } });
    campaign = new Campaign({ storage: browser, pushDelayMs: 0 });
    const visiting = hubVisitStarting('sproto', page.env.readHash?.() ?? '', page.env.session);
    if (visiting) campaign.hold();
    link = await connectHub(sdk);
    const attached = link.connected && link.playerId ? campaign.attach(link.sdk, link.playerId) : (campaign.release(), Promise.resolve());
    app = new FakeApp();
    app.busy = busy;
    app.link = link;
    desk = new AccountDesk(app, link, campaign, attached);
    showNotLinked(app, link, campaign, visiting);
    await settle();
    return kind;
  }

  async function visit(player?: string): Promise<MockPage> {
    const page = hub.page('sproto', { hash: await hub.enter('sproto', { player }) });
    await load(page);
    return page;
  }

  async function signIn(page: MockPage, opts: { player?: string; cancel?: boolean } = {}): Promise<MockPage> {
    expect(link.signInLabel).toBe('Sign in');
    app.signIn();
    const back = page.reload(await hub.signIn(page.left()!, opts));
    expect(await load(back)).toBe(opts.cancel ? 'cancelled' : 'signed_in');
    return back;
  }

  function win(fights: number): void {
    campaign.startNew();
    for (let i = 0; i < fights; i++) {
      if (campaign.recordWin() === 'complete') app.onGauntletClear?.();
      campaign.advance();
    }
  }
  const clearGauntlet = () => win(BOSSES.length);

  beforeEach(() => {
    vi.useFakeTimers();
    hub = createMockHub({ player: { name: 'kenji' } });
    browser = disk();
    cut = [];
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('signing in', () => {
    it('comes back to the same address, with no ticket and no state left in it', async () => {
      const page = hub.page('sproto', { search: '?theme=moonlit', hash: '#mine' });
      await load(page);
      expect(link.connected).toBe(false);
      const back = await signIn(page);
      expect(link.connected).toBe(true);
      expect(link.signInLabel).toBeNull();
      expect(back.address()).toMatch(/\?theme=moonlit#mine$/);
    });

    it('a tab whose storage is full: the visit is the account\'s all the same', async () => {
      const page = hub.page('sproto', { hash: await hub.enter('sproto') });
      const { session } = page.env;
      page.env.session = { getItem: (k) => session!.getItem(k), removeItem: (k) => session!.removeItem(k), setItem: () => { throw new DOMException('full', 'QuotaExceededError'); } };
      await load(page);
      expect([link.connected, link.signInLabel, campaign.owner().kind]).toEqual([true, null, 'account']);
    });

    it('the real page, too, is cleaned before the game reads it', () => {
      history.replaceState(null, '', '/?theme=moonlit#signin=cancelled&state=abc&mine=1');
      beginHubPage();
      expect(location.search + location.hash).toBe('?theme=moonlit#mine=1');
    });

    it('cancelled: everything is as before, and the button is still there', async () => {
      const page = hub.page('sproto', { search: '?theme=moonlit' });
      await load(page);
      win(2);
      const before = deviceCopy();
      const back = await signIn(page, { cancel: true });
      expect(back.address()).toMatch(/\?theme=moonlit$/);
      expect(link.connected).toBe(false);
      expect(link.signInLabel).toBe('Sign in');
      expect(deviceCopy()).toBe(before);
      expect(campaign.canContinue).toBe(true);
      expect(app.questions).toEqual([]);
      expect(notice()).toBeNull();
    });

    it('a guest of the plaza is offered an account, and is not asked about this browser\'s progress', async () => {
      await load(hub.page('sproto'));
      win(2);
      hub.player('visitor').guest = true;
      await visit('visitor');
      expect(link.connected).toBe(true);
      expect(link.signInLabel).toBe('Create account');
      expect(app.questions).toEqual([]);
    });

    it('a ticket that another site sent is taken out and not used', async () => {
      const page = hub.page('sproto', { hash: await hub.enter('sproto'), referrer: 'https://elsewhere.example/' });
      expect(await load(page)).toBe('refused');
      expect(page.address()).not.toContain('t=');
      expect(link.connected).toBe(false);
      expect(campaign.owner().kind).toBe('device');
    });
  });

  describe('a sign-in that fails while the page loads', () => {
    const noAnswer: [string, MockFailure][] = [
      ['the connection is gone', 'offline'],
      ['the request gets no answer in time', 'timeout'],
      ['the hub has an error', { error: 'rpc_failed', status: 500 }],
    ];
    const refused: [string, MockFailure][] = [
      ['the ticket was used', { error: 'ticket_used' }],
      ['the ticket is too old', { error: 'auth_failed', status: 401 }],
    ];
    /** Signs in from the main menu, and the redeem of the ticket fails. */
    async function signInFails(how: MockFailure, page = hub.page('sproto')): Promise<MockPage> {
      await load(page);
      app.signIn();
      const back = page.reload(await hub.signIn(page.left()!));
      hub.fail('authenticateCustom', how);
      expect(await load(back)).toBe('signed_in');
      expect([link.connected, link.late, link.ended]).toEqual([false, null, null]);
      return back;
    }

    it.each(noAnswer)('%s: says so, and a reload signs in with the same ticket', async (_name, how) => {
      const page = await signInFails(how);
      expect(notice()!.textContent).toMatch(/The hub did not answer\. You are playing without your account: wins stay on this browser\./);
      press('Reload');
      expect(app.left).toEqual(['reload']);
      await load(page.reload());
      expect([link.connected, notice()]).toEqual([true, null]);
    });

    it.each(refused)('%s: says so, and offers a new sign-in', async (_name, how) => {
      const page = await signInFails(how);
      expect(notice()!.textContent).toMatch(/The sign-in did not work\. You are playing without your account: what you win stays on this device\./);
      expect(app.told).toBe(notice()!.querySelector('p')!.textContent);
      press('Sign in');
      expect(page.left()).toMatch(/#signin=sproto&state=/);
      await signIn(page);
      expect([link.connected, notice(), app.told]).toEqual([true, null, null]);
    });

    it('refused: steps aside for a fight, where Sign in does nothing, and once closed it stays away', async () => {
      await signInFails({ error: 'ticket_used' });
      app.busy = true;
      await settle();
      expect(notice()).toBeNull();
      app.busy = false;
      await settle();
      press('Keep playing');
      await settle();
      expect(notice()).toBeNull();
    });

    // After a refusal a reload brings the other player's account back, so it is not what the notice offers.
    it.each([['offline', 'Reload'], [{ error: 'auth_failed', status: 401 }, 'Sign in']] as [MockFailure, string][])('in a tab that holds another player\'s session (%j): %s', async (how, action) => {
      const first = await visit('second');
      expect(link.playerId).toBe('second');
      const page = first.reload(await hub.enter('sproto'));
      hub.fail('authenticateCustom', how);
      await load(page);
      expect(page.env.session!.getItem('hub:sproto:session')).toContain('second');
      expect([link.connected, notice()!.querySelector('button')!.textContent]).toEqual([false, action]);
      await load(page.reload());
      expect(link.playerId).toBe(action === 'Reload' ? 'player-1' : 'second');
    });
  });

  describe('the question about this browser\'s progress', () => {
    /** An account that knows every spell, and a browser that forgot its own once, then learned one again. */
    async function accountAndDevice(): Promise<MockPage> {
      hub.player().save('sproto', { clears: 1, defeated: ['sahil'], spells: Object.fromEntries(REWARD_SPELLS.map((id) => [id, 0])), forgets: 0, practiceDone: false });
      const page = hub.page('sproto');
      await load(page);
      win(3);
      campaign.forgetSpells();
      win(2);
      campaign.markPracticeDone();
      return page;
    }

    it('yes: adds it once, and the account keeps every spell this browser has forgotten', async () => {
      const page = await accountAndDevice();
      const before = deviceCopy();
      const back = await signIn(page);
      expect(app.questions).toHaveLength(1);
      expect(app.questions[0]).toMatch(/^Add progress from this device to kenji\? \d characters?\. You can do this once/);
      // Until the answer the account is only the account's.
      expect(campaign.practiceDone).toBe(false);

      app.answer('add');
      expect(app.menus.current).toBe('import');
      await settle();
      expect(app.menus.current).toBe('main');
      expect(app.toasts).toContain(`Your progress|${IMPORT_TEXT.imported}`);
      expect(learnedSpells(cloud()!)).toEqual([...REWARD_SPELLS]);
      expect(cloud()).toMatchObject({ clears: 1, forgets: 0, practiceDone: true });
      expect(cloud()!.defeated.length).toBeGreaterThan(1);
      // The run stays behind, and so does the browser's own copy.
      expect(campaign.canContinue).toBe(false);
      expect(deviceCopy()).toBe(before);

      await load(back.reload());
      expect(app.questions).toEqual([]);
      expect(learnedSpells(campaign.progress)).toEqual([...REWARD_SPELLS]);
    });

    it('a win between the question and the answer is kept, and so is what another device saved', async () => {
      const page = hub.page('sproto');
      await load(page);
      win(1);
      await signIn(page);
      expect(app.questions).toHaveLength(1);
      campaign.markPracticeDone();
      hub.player().save('sproto', { ...cloud(), clears: 4, defeated: ['tinubu'], spells: {}, forgets: 0, practiceDone: false });
      app.answer('add');
      await settle();
      expect(cloud()).toMatchObject({ clears: 4, practiceDone: true });
      expect(cloud()!.defeated).toEqual(expect.arrayContaining(['sahil', 'tinubu']));
      expect(learnedSpells(cloud()!)).toEqual([BOSSES[0].reward]);
    });

    it('a browser where only the practice was finished asks nothing, and keeps the one import for later', async () => {
      const page = hub.page('sproto');
      await load(page);
      campaign.markPracticeDone();
      const back = await signIn(page);
      expect(app.questions).toEqual([]);
      expect(hub.calls('account.import_decide')).toHaveLength(0);
      // The browser's own play goes on without the account, and wins something.
      browser.setItem(PROGRESS_KEY, JSON.stringify({ ...JSON.parse(deviceCopy()!), clears: 1 }));
      await load(back.reload());
      expect(app.questions).toHaveLength(1);
    });

    it('not mine: nothing is added, and this browser does not ask that account again', async () => {
      const back = await signIn(await accountAndDevice());
      app.answer('not-mine');
      await settle();
      expect(cloud()).toMatchObject({ practiceDone: false });
      await load(back.reload());
      expect(app.questions).toEqual([]);
    });

    it('not now: nothing is stored, and the next visit asks again', async () => {
      const back = await signIn(await accountAndDevice());
      const stored = new Map(browser.values);
      app.answer('later');
      await settle();
      expect(app.questions).toHaveLength(1);
      expect(browser.values).toEqual(stored);
      await load(back.reload());
      expect(app.questions).toHaveLength(1);
    });

    it('the hub is not told and nothing is lost when the save does not get out: the next visit finishes it', async () => {
      const page = await accountAndDevice();
      const back = await signIn(page);
      cut = ['save.put'];
      app.answer('add');
      await settle();
      expect(app.toasts).toContain(`Your progress|${IMPORT_TEXT.pending}`);
      expect(hub.calls('account.import_decide')).toHaveLength(0);
      expect(campaign.practiceDone).toBe(true);
      cut = [];
      await load(back.reload());
      expect(app.questions).toEqual([]);
      expect(cloud()).toMatchObject({ practiceDone: true });
      expect(learnedSpells(cloud()!)).toEqual([...REWARD_SPELLS]);
    });

    it('never comes up in a fight or in the feedback window, only on the main menu', async () => {
      const page = await accountAndDevice();
      app.signIn();
      await load(page.reload(await hub.signIn(page.left()!)), true);
      expect(app.questions).toEqual([]);
      app.busy = false;
      app.feedbackOpen = true;
      await settle();
      expect(app.questions).toEqual([]);
      app.feedbackOpen = false;
      app.menus.current = 'loadout';
      await settle();
      expect(app.questions).toEqual([]);
      app.menus.current = 'main';
      await settle();
      expect(app.questions).toHaveLength(1);
    });
  });

  describe('a session that ends on the open page', () => {
    const endings: [string, boolean, (page: MockPage) => Promise<unknown>][] = [
      ['the 6 hours are over', true, async () => hub.advance(6 * HOUR + 1000)],
      ['another game was opened', true, async () => hub.enter('nobu')],
      ['signed out in the plaza', false, async () => hub.plaza().rpc('account.sign_out')],
      ['closed', true, async () => sdk.rpc!('session.close', { reason: 'test' })],
    ];

    it.each(endings)('%s: says so once, keeps what is won, and signing in again brings everything', async (_name, savesContinue, end) => {
      const page = await visit();
      win(1);
      await settle();
      await end(page);
      app.busy = true;
      // A win in the fight that is going on: its report finds out that the session is over.
      campaign.advance();
      campaign.markPracticeDone();
      void link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'sahil', godMode: false, elapsed: 60 });
      await settle();
      expect(link.ended).toEqual({ savesContinue });
      expect(notice()).toBeNull();

      const focused = document.activeElement;
      app.busy = false;
      await settle();
      expect(notice()!.textContent).toContain(savesContinue ? ENDED.saved : ENDED.device);
      expect(document.activeElement).toBe(focused);
      // A fight that starts puts it away; closing it is for good.
      app.busy = true;
      await settle();
      expect(notice()).toBeNull();
      app.busy = false;
      await settle();
      press('Keep playing');
      for (const busy of [false, true, false]) {
        app.busy = busy;
        await settle();
        expect(notice()).toBeNull();
      }
      expect(link.signInLabel).toBe('Sign in');

      // Played on: it stays with the account, and nothing goes to this browser's own copy.
      expect(campaign.owner().kind).toBe('account');
      clearGauntlet();
      await settle();
      expect(deviceCopy()).toBeUndefined();
      expect(robes()).toBe(0);
      expect(app.toasts.filter((t) => t.includes(EARNED))).toEqual([]);

      await signIn(page);
      expect(app.questions).toEqual([]);
      expect(cloud()).toMatchObject({ clears: 1, practiceDone: true });
      expect(campaign.unlocked).toHaveLength(BOSSES.length);
      expect(robes()).toBe(1);
      expect(app.toasts.filter((t) => t.includes(EARNED))).toHaveLength(1);
    });

    it.each(endings.filter(([, savesContinue]) => savesContinue))('%s, and the last win does not get out: it is on this device, and "saved" only once it is through', async (_name, _saves, end) => {
      const page = await visit();
      app.busy = true;
      await end(page);
      cut = ['save.put'];
      win(1);
      // Its report finds out that the session is over.
      await link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'sahil', godMode: false, elapsed: 60 });
      app.busy = false;
      const said = new Set<string | undefined>();
      for (let i = 0; i < 40; i++) {
        await settle(120);
        said.add(notice()?.querySelector('p')?.textContent ?? undefined);
      }
      expect(cloud()?.defeated ?? []).toEqual([]);
      expect([...said].filter(Boolean)).toEqual([ENDED.device]);
      cut = [];
      await settle(60_000);
      expect(cloud()!.defeated).toEqual(['sahil']);
      expect(notice()!.textContent).toContain(ENDED.saved);
    });

    it('an exchange is refused, says why and is not sent later; the button leads to the sign-in', async () => {
      const page = await visit();
      await hub.plaza().rpc('account.sign_out');
      const result = await link.exchangeTickets(20);
      expect(result).toEqual({ ok: false, message: 'Nothing was exchanged.' });
      await settle();
      press('Sign in');
      expect(page.left()).toMatch(/#signin=sproto&state=/);
      await signIn(page);
      expect(hub.calls('tickets.exchange').filter((c) => c.body.tickets === 20).length).toBeLessThanOrEqual(1);
      expect(await link.refreshBalance()).toBe(0);
    });

    // The hub knows an exchange that reached it, and says so to a session that has ended, too.
    const WAITS = 'Not confirmed. It may still go through when you sign in again.';
    it.each([
      ['its answer was lost', 'lost_answer', { ok: true, verse: 2, ticketsLeft: 80 }, 'Nothing was exchanged.'],
      ['it never left', 'offline', { ok: false, message: WAITS }, WAITS],
    ] as const)('an exchange without an answer (%s), then a sign-out and two more tries: the truth, and it happens once', async (_name, how, second, third) => {
      hub.player().tickets.sproto = 100;
      const verse = hub.player().verse;
      const page = await visit();
      const exchange = async () => {
        const answer = link.exchangeTickets(20);
        await settle();
        return answer;
      };
      hub.fail('tickets.exchange', how);
      expect(await exchange()).toEqual({ ok: false, message: expect.stringMatching(/^Not confirmed \(.+\)\. It may still go through: try again to finish it\.$/) });
      await hub.plaza().rpc('account.sign_out');
      expect(await exchange()).toMatchObject(second);
      expect(await exchange()).toEqual({ ok: false, message: third });
      await signIn(page);
      expect(await link.refreshBalance(0)).toBe(80);
      expect(hub.player().verse).toBe(verse + 2);
    });

    it('a page that loads after the sign-out plays on this browser and says so', async () => {
      const page = await visit();
      await hub.plaza().rpc('account.sign_out');
      await load(page.reload());
      expect(link.connected).toBe(false);
      expect(campaign.owner().kind).toBe('device');
      expect(notice()!.textContent).toContain(ENDED.loaded);
    });
  });

  describe('the item for clearing the Boss Gauntlet', () => {
    const earned = () => app.toasts.filter((t) => t.includes(EARNED));

    it('comes with the clear, is said once, and is not asked for again', async () => {
      const page = await visit();
      win(BOSSES.length - 1);
      await settle();
      expect(reports()).toEqual([]);
      clearGauntlet();
      app.busy = true;
      await settle();
      expect(app.toasts).toEqual([]);
      app.busy = false;
      await settle();
      expect(robes()).toBe(1);
      expect(earned()).toHaveLength(1);
      expect(earned()[0]).toMatch(/^New item\|You earned Warlock Robe\. Use it in /);
      clearGauntlet();
      await settle();
      await load(page.reload());
      clearGauntlet();
      await settle();
      expect(earned()).toEqual([]);
      expect(reports()).toHaveLength(1);
      expect(robes()).toBe(1);
    });

    it('a lost answer: the inventory says it, once, and there is one item', async () => {
      const page = await visit();
      hub.fail('session.event', 'lost_answer');
      clearGauntlet();
      await settle();
      expect(robes()).toBe(1);
      expect(earned()).toHaveLength(1);
      await load(page.reload());
      expect(earned()).toEqual([]);
      expect(robes()).toBe(1);
    });

    it('no connection: not confirmed yet, never earned, and the next page gets it', async () => {
      const page = await visit();
      cut = ['session.event', 'inventory.get', 'save.put', 'profile.get'];
      clearGauntlet();
      await settle(10_000);
      expect(app.toasts).toEqual([NOT_CONFIRMED.join('|')]);
      expect(robes()).toBe(0);
      cut = [];
      await load(page.reload());
      expect(robes()).toBe(1);
      expect(earned()).toHaveLength(1);
      await load(page.reload());
      expect(earned()).toEqual([]);
    });

    it('back online on the same page: asks again by itself', async () => {
      await visit();
      cut = ['session.event', 'inventory.get'];
      clearGauntlet();
      await settle(10_000);
      expect(robes()).toBe(0);
      cut = [];
      await settle(70_000);
      expect(robes()).toBe(1);
      expect(earned()).toHaveLength(1);
    });

    it('comes for a clear in the account\'s save from before', async () => {
      hub.player().save('sproto', { clears: 2, defeated: [], spells: {}, forgets: 0, practiceDone: false });
      await visit();
      expect(robes()).toBe(1);
      expect(earned()).toHaveLength(1);
    });

    it('a clear without an account: nothing is sent, and it counts once it is added', async () => {
      const page = hub.page('sproto');
      await load(page);
      clearGauntlet();
      await settle();
      expect(hub.calls('session.event')).toEqual([]);
      expect(app.toasts).toEqual([]);
      const back = await signIn(page);
      expect(robes()).toBe(0);
      app.answer('add');
      await settle();
      expect(robes()).toBe(1);
      expect(earned()).toHaveLength(1);
      await load(back.reload());
      expect(reports()).toHaveLength(1);
      expect(earned()).toEqual([]);
    });

    it('waiting beside another item that `init` has just brought: each is said once, by its name', async () => {
      hub = createMockHub({ player: { name: 'kenji' }, storyBosses: [{ game: 'sproto', boss: 'tinubu', itemId: 'pet_presidential_sproto' }] });
      const page = await visit();
      cut = ['session.event', 'inventory.get'];
      clearGauntlet();
      void link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'tinubu', godMode: false, elapsed: 60 });
      await settle(10_000);
      expect(app.toasts).toEqual([NOT_CONFIRMED.join('|')]);
      // The account has it by the next page, but not from this browser's report: `newItems` names only the other one.
      hub.player().give(GAUNTLET_ITEM);
      cut = [];
      await load(page.reload());
      expect(app.toasts.sort()).toEqual([expect.stringMatching(/^New item\|You earned Presidential Sproto/), expect.stringMatching(/^New item\|You earned Warlock Robe\. Use it in /)]);
      await load(page.reload());
      expect(app.toasts).toEqual([]);
    });

    it('a hub without items: nothing is promised', async () => {
      hub = createMockHub({ features: ['identity.v1', 'import.v1'] });
      await visit();
      clearGauntlet();
      await settle(10_000);
      expect(app.toasts).toEqual([]);
    });
  });

  it('a Ticket cap hides no item: what a boss win gave is still said, once', async () => {
    await visit();
    hub.fail('session.event', { error: 'daily_ticket_cap', tickets: 0, relic_granted: 'tinubu_crown', granted_items: ['pet_presidential_sproto'] });
    hub.player().give('pet_presidential_sproto');
    const notes: string[] = [];
    const reported = link.onDuelWin({ mode: 'gauntlet', playerWon: true, bossId: 'tinubu', godMode: false, elapsed: 60 }, (title, sub) => notes.push(`${title}|${sub}`));
    await settle();
    await reported;
    desk.frame();
    expect(notes).toEqual([expect.stringMatching(/^No Tickets\|Daily Ticket limit reached.*Archmage's Crown$/)]);
    expect(app.toasts).toEqual([expect.stringMatching(/^New item\|You earned Presidential Sproto/)]);
  });
});
