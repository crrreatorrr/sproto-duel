// @vitest-environment happy-dom
/**
 * The desk and the gauntlet's item on doubles of the hub's answers. oneLogin.test.ts plays the same
 * through on the SDK's own mock hub.
 */
import { HubSdkError, IMPORT_TEXT, SESSION_ENDED_TEXT, type HubSdk, type HubSessionState, type ImportOffer, type InitResult } from '@metaverse/hub-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Campaign } from '../campaign/Campaign';
import { BOSSES } from '../campaign/levels';
import type { ImportText } from '../ui/Menus';
import { AccountDesk, showNotLinked, type DeskApp } from './AccountDesk';
import { beginHubPage, connectHub, HubLink } from './link';
import { GAUNTLET_ITEM, NOT_CONFIRMED } from './robe';

const sdk = vi.hoisted(() => ({
  /** What the hub does with a report: the ids it answers, or null when the answer is lost. */
  granted: [] as string[],
  reports: 0,
  owned: [] as string[],
}));

vi.mock('@metaverse/hub-sdk', async (original) => ({
  ...(await original<typeof import('@metaverse/hub-sdk')>()),
  reportGoal: async () => {
    sdk.reports++;
    return sdk.granted;
  },
  announceEarned: async (_api: HubSdk, init: InitResult, show: (item: { text: string }) => void, granted: string[]) => {
    const before = init.items?.filter((id) => !init.newItems?.includes(id));
    for (const id of granted) if (sdk.owned.includes(id) && !before?.includes(id)) show({ text: 'You earned Robe.' });
  },
}));

const disk = () => {
  const values = new Map<string, string>();
  return { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => void values.set(k, v), removeItem: (k: string) => void values.delete(k) };
};
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

interface Setup {
  /** `init().items`; undefined for a hub without items. */
  items?: string[];
  /** `init().newItems`: what a report that waited won while `init` ran. */
  newItems?: string[];
  signedIn?: boolean;
  /** False: the browser stores nothing. */
  stored?: boolean;
}

async function setup({ items = ['staff_starter'], newItems, signedIn = true, stored = true }: Setup = {}, screen = 'main') {
  let state: HubSessionState = signedIn ? { status: 'live' } : { status: 'none' };
  let inventory: () => Promise<unknown> = async () => ({ defs: new Map(), items: sdk.owned.map((id) => ({ id })) });
  /** Runs before each answer of the cloud save: it can fail, or take its time. */
  let cloud: () => Promise<void> = async () => {};
  const api = { sessionState: () => state, getInventory: () => inventory() } as unknown as HubSdk;
  const link = new HubLink(api);
  const campaign = new Campaign({ storage: stored ? disk() : null, pushDelayMs: 0 });
  let attached: Promise<void> = Promise.resolve();
  if (signedIn) {
    link.attach({ playerId: 'p1', ranked: false, relics: [], effects: {}, ticketsCapLeft: 0, serverTime: 0, items, ...(newItems ? { newItems } : {}) } as InitResult);
    let data: Record<string, unknown> | null = null;
    attached = campaign.attach({
      loadSave: async () => { await cloud(); return { data, updatedAt: 0 }; },
      writeSave: async (d) => { await cloud(); return { data: (data = d), updatedAt: 1 }; },
    }, 'p1');
  }
  const toasts: string[] = [];
  const questions: ((choice: 'add' | 'not-mine' | 'later') => void)[] = [];
  const texts: ImportText[] = [];
  /** `end`: the open screen says the end of the session itself. `told`: what the desk last gave it. */
  const screenSays = { end: false, told: undefined as string | null | undefined };
  const app = {
    busy: false as boolean,
    feedbackOpen: false as boolean,
    onGauntletClear: null as (() => void) | null,
    signIn: vi.fn(),
    menus: {
      visible: true,
      current: screen as string | null,
      toasting: false as boolean,
      toast: (title: string, sub?: string) => void toasts.push(`${title}|${sub}`),
      showMain: () => { app.menus.current = 'main'; },
      paintSignIn: vi.fn(),
      sessionEnded: (text: string | null) => {
        screenSays.told = text;
        return screenSays.end && text !== null;
      },
      showImport: (text: ImportText, answer: (choice: 'add' | 'not-mine' | 'later') => void) => {
        app.menus.current = 'import';
        texts.push(text);
        questions.push(answer);
      },
    },
  } satisfies DeskApp & Record<string, unknown>;
  const desk = new AccountDesk(app, link, campaign, attached);
  const run = async () => {
    for (let i = 0; i < 5; i++) {
      await flush();
      desk.frame();
    }
  };
  await run();
  return {
    app, link, campaign, desk, toasts, questions, texts, run, screenSays,
    end: (next: HubSessionState) => { state = next; },
    inventory: (next: () => Promise<unknown>) => { inventory = next; },
    cloud: (next: () => Promise<void>) => { cloud = next; },
    clear: async () => {
      campaign.startNew();
      for (let i = 0; i < BOSSES.length; i++) {
        if (campaign.recordWin() === 'complete') app.onGauntletClear?.();
        campaign.advance();
      }
      await run();
    },
  };
}

beforeEach(() => {
  Object.assign(sdk, { granted: [], reports: 0, owned: [] });
  document.body.innerHTML = '';
  localStorage.clear();
});
afterEach(() => void vi.restoreAllMocks());

describe('a page that began with an account and got none', () => {
  const box = () => document.querySelector('.hub-notice');
  const said = () => box()?.querySelector('p')!.textContent;
  const app = () => ({ leavePage: vi.fn() });
  const click = (label: string) => [...box()!.querySelectorAll('button')].find((b) => b.textContent === label)!.click();
  const failed = (err: unknown) => {
    const link = new HubLink({} as HubSdk);
    link.fail(err);
    return link;
  };
  const offline = () => failed(new TypeError('Failed to fetch'));

  it('no answer: the way out goes through the app, which asks first in a fight', () => {
    const a = app();
    showNotLinked(a, offline(), { stored: true }, true);
    click('Reload');
    expect(a.leavePage).toHaveBeenCalledWith('reload');
    showNotLinked(a, offline(), { stored: false }, true);
    expect(said()).toMatch(/this browser does not keep wins/);
  });

  it('says nothing to a player who was not signing in, and leaves a refused ticket to the desk', () => {
    showNotLinked(app(), offline(), { stored: true }, false);
    showNotLinked(app(), failed(new HubSdkError('ticket_used', 'x')), { stored: true }, true);
    showNotLinked(app(), new HubLink({} as HubSdk), { stored: true }, true);
    expect(box()).toBeNull();
  });

  it('boot stopped waiting: the hub, and a reload once it has answered after all', async () => {
    const a = app();
    const link = failed(new Error('timeout'));
    let answered = (_signedIn: boolean) => {};
    link.late = new Promise((done) => { answered = done; });
    showNotLinked(a, link, { stored: true }, true);
    click('Back to hub');
    expect(a.leavePage).toHaveBeenCalledWith('hub');
    answered(true);
    await flush();
    expect(said()).toMatch(/^The hub answered\. Reload/);
    click('Reload');
    expect(a.leavePage).toHaveBeenLastCalledWith('reload');
  });

  it('refused: the desk says it, and does not promise to keep what this browser does not store', async () => {
    const t = await setup({ signedIn: false });
    expect([box(), t.screenSays.told]).toEqual([null, null]);
    t.link.fail(new HubSdkError('auth_failed', 'x', 401));
    await t.run();
    expect(said()).toMatch(/stays on this device/);
    click('Sign in');
    expect(t.app.signIn).toHaveBeenCalledTimes(1);
    // Items and Exchange say it themselves.
    t.screenSays.end = true;
    await t.run();
    expect([box(), t.screenSays.told]).toEqual([null, expect.stringMatching(/The sign-in did not work/)]);

    const without = await setup({ signedIn: false, stored: false });
    without.link.fail(new HubSdkError('auth_failed', 'x', 401));
    await without.run();
    expect(said()).not.toMatch(/stays/);
    expect(said()).toMatch(/does not keep progress/);
  });

  it('refused in a tab whose own session is over too: only the end of the session is said', async () => {
    const t = await setup({ signedIn: false });
    t.link.fail(new HubSdkError('ticket_used', 'x'));
    t.end({ status: 'ended', reason: 'signed_out', savesContinue: false, atLoad: true });
    await t.run();
    expect(document.querySelectorAll('.hub-notice')).toHaveLength(1);
    expect(said()).toBe(SESSION_ENDED_TEXT.loaded);
  });

  it('the exchange window has words for it, not the code of the error', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const link = await connectHub({ init: () => Promise.reject(new HubSdkError('ticket_used', 'ticket_used')) } as unknown as HubSdk);
    expect([link.failed, link.error]).toEqual(['refused', 'ticket_used']);
    expect(link.status().error).toBe('Hub sign-in failed: this visit is not linked.');
  });
});

describe('the item for clearing the Boss Gauntlet', () => {
  it('"earned" waits for the hub: an empty answer and an inventory without it are not a yes', async () => {
    const t = await setup();
    await t.clear();
    expect(t.toasts).toEqual([NOT_CONFIRMED.join('|')]);
    expect(sdk.reports).toBe(1);
    // Not asked on every frame, and not said again.
    await t.run();
    expect(sdk.reports).toBe(1);
    sdk.owned = [GAUNTLET_ITEM];
    await t.clear();
    expect(t.toasts).toEqual([NOT_CONFIRMED.join('|'), 'New item|You earned Robe.']);
    await t.clear();
    expect(sdk.reports).toBe(2);
    expect(t.toasts).toHaveLength(2);
  });

  it('is not new when the account has it, or when nobody knows whether it had it', async () => {
    sdk.owned = [GAUNTLET_ITEM];
    const had = await setup({ items: [GAUNTLET_ITEM] });
    await had.clear();
    expect(sdk.reports).toBe(0);
    expect(had.toasts).toEqual([]);
    const unknown = await setup({ items: [] });
    await unknown.clear();
    expect(sdk.reports).toBe(1);
    expect(unknown.toasts).toEqual([]);
  });

  it('that arrives after the page has closed is news on the next one, once', async () => {
    const first = await setup();
    await first.clear();
    expect(first.toasts).toEqual([NOT_CONFIRMED.join('|')]);
    // The SDK sent the report while the next `init` ran, so its answer lists the item like an old one.
    sdk.owned = [GAUNTLET_ITEM];
    const next = await setup({ items: ['staff_starter', GAUNTLET_ITEM] });
    await next.clear();
    expect(next.toasts).toEqual(['New item|You earned Robe.']);
    expect(sdk.reports).toBe(1);
    const later = await setup({ items: ['staff_starter', GAUNTLET_ITEM] });
    await later.clear();
    expect(later.toasts).toEqual([]);
  });

  it('that `init` itself brought is new, and not told again when the page before has said it', async () => {
    sdk.owned = [GAUNTLET_ITEM];
    const brought = { items: ['staff_starter', GAUNTLET_ITEM], newItems: [GAUNTLET_ITEM] };
    const t = await setup(brought);
    await t.clear();
    expect(t.toasts).toEqual(['New item|You earned Robe.']);
    // The answer was lost, the inventory had it, and the report went out once more.
    const again = await setup(brought);
    await again.clear();
    expect(again.toasts).toEqual([]);
    expect(sdk.reports).toBe(0);
  });

  it('that `init` itself brought is told also when the hub could not read the list of items', async () => {
    sdk.owned = [GAUNTLET_ITEM];
    const t = await setup({ items: [], newItems: [GAUNTLET_ITEM] });
    await t.clear();
    expect(t.toasts).toEqual(['New item|You earned Robe.']);
    expect(sdk.reports).toBe(0);
  });

  it('any other item that `init` itself brought is told too, once', async () => {
    sdk.owned = ['pet_a', 'pet_b'];
    const t = await setup({ items: ['staff_starter', 'pet_a', 'pet_b'], newItems: ['pet_b'] });
    expect(t.toasts).toEqual(['New item|You earned Robe.']);
  });

  it('granted, but the catalog did not load: says so without a name', async () => {
    sdk.granted = [GAUNTLET_ITEM];
    const t = await setup({ items: [] });
    t.inventory(async () => { throw new TypeError('Failed to fetch'); });
    await t.clear();
    expect(t.toasts).toEqual(['New item|You earned a new item. You find it in the plaza.']);
  });

  it('a hub without items promises nothing', async () => {
    const t = await setup();
    t.inventory(async () => { throw new HubSdkError('unsupported', 'unsupported'); });
    await t.clear();
    expect(t.toasts).toEqual([]);
  });

  it('without an account nothing is sent or said', async () => {
    const t = await setup({ signedIn: false });
    await t.clear();
    expect(sdk.reports).toBe(0);
    expect(t.toasts).toEqual([]);
  });

  it('the news waits for the end of the fight and for the toast before it', async () => {
    sdk.owned = [GAUNTLET_ITEM];
    const t = await setup();
    t.app.busy = true;
    await t.clear();
    expect(t.toasts).toEqual([]);
    t.app.busy = false;
    t.app.menus.toasting = true;
    await t.run();
    expect(t.toasts).toEqual([]);
    t.app.menus.toasting = false;
    await t.run();
    expect(t.toasts).toEqual(['New item|You earned Robe.']);
  });
});

describe('the end of the session', () => {
  it('is said between fights, and leaves the campaign with the account', async () => {
    const t = await setup();
    const box = () => document.querySelector('.hub-notice');
    expect(box()).toBeNull();
    t.app.busy = true;
    t.end({ status: 'ended', reason: 'expired', savesContinue: true });
    await t.run();
    expect(box()).toBeNull();
    t.app.busy = false;
    await t.run();
    expect(box()!.textContent).toContain(SESSION_ENDED_TEXT.saved);
    box()!.querySelector('button')!.click();
    expect(t.app.signIn).toHaveBeenCalledTimes(1);
    box()!.querySelectorAll('button')[1].click();
    await t.run();
    expect(box()).toBeNull();
    // Later the login is gone too: that is news.
    t.end({ status: 'ended', reason: 'signed_out', savesContinue: false });
    await t.run();
    expect(box()!.textContent).toContain(SESSION_ENDED_TEXT.device);
    expect(t.campaign.owner()).toEqual({ kind: 'account', playerId: 'p1' });
  });
});

describe('what the notice says about the last wins', () => {
  const said = () => document.querySelector('.hub-notice p')?.textContent ?? null;
  const offline = () => Promise.reject(new TypeError('Failed to fetch'));

  it('"saved" only once the cloud has them: offline they are on this device, until they are through', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = await setup();
    t.cloud(offline);
    // The store sends a win only after a while, and is "synced" until then.
    t.campaign.markPracticeDone();
    expect(t.campaign.sync()).toBe('synced');
    t.end({ status: 'ended', reason: 'expired', savesContinue: true });
    t.desk.frame();
    expect(said()).toBeNull();
    await t.run();
    expect(said()).toBe(SESSION_ENDED_TEXT.device);
    t.cloud(async () => {});
    await t.campaign.flush();
    await t.run();
    expect(said()).toBe(SESSION_ENDED_TEXT.saved);
    // The next fight's win is asked about anew.
    t.app.busy = true;
    await t.run();
    t.cloud(offline);
    t.campaign.startNew();
    t.app.busy = false;
    t.desk.frame();
    expect(said()).toBeNull();
    await t.run();
    expect(said()).toBe(SESSION_ENDED_TEXT.device);
  });

  it('nothing is said while the save is on its way, and a notice that is up does not flicker', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = await setup();
    let answer: (ok: boolean) => void = () => {};
    const slow = () => new Promise<void>((ok, no) => { answer = (yes) => (yes ? ok() : no(new TypeError('Failed to fetch'))); });
    t.cloud(slow);
    t.campaign.markPracticeDone();
    void t.campaign.flush();
    t.end({ status: 'ended', reason: 'expired', savesContinue: true });
    await t.run();
    expect(said()).toBeNull();
    answer(false);
    await t.run();
    expect(said()).toBe(SESSION_ENDED_TEXT.device);
    // Tried again: until that is through, the wins are still only here.
    void t.campaign.flush();
    await t.run();
    expect(said()).toBe(SESSION_ENDED_TEXT.device);
    t.cloud(async () => {});
    answer(true);
    await t.run();
    expect(said()).toBe(SESSION_ENDED_TEXT.saved);
    t.cloud(slow);
    void t.campaign.flush();
    await t.run();
    expect(said()).toBe(SESSION_ENDED_TEXT.saved);
  });

  it('each sentence can be closed for good, also when the connection comes and goes', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = await setup();
    t.end({ status: 'ended', reason: 'expired', savesContinue: true });
    const closed: (string | null)[] = [];
    for (const online of [true, false, true, false]) {
      t.cloud(online ? async () => {} : offline);
      await t.campaign.flush();
      await t.run();
      closed.push(said());
      document.querySelectorAll<HTMLElement>('.hub-notice button')[1]?.click();
      await t.run();
      expect(said()).toBeNull();
    }
    expect(closed).toEqual([SESSION_ENDED_TEXT.saved, SESSION_ENDED_TEXT.device, null, null]);
  });

  it('the menus get the same sentence: a screen that shows it needs no notice', async () => {
    const t = await setup();
    expect(t.screenSays.told).toBeNull();
    t.screenSays.end = true;
    t.end({ status: 'ended', reason: 'expired', savesContinue: true });
    // Known to be over at once, "saved" a moment later.
    t.desk.frame();
    expect([t.screenSays.told, said()]).toEqual(['', null]);
    await t.run();
    expect([t.screenSays.told, said()]).toEqual([SESSION_ENDED_TEXT.saved, null]);
    t.screenSays.end = false;
    await t.run();
    expect(said()).toBe(SESSION_ENDED_TEXT.saved);
    // The feedback window covers the screen. The screen keeps its sentence, the notice steps aside.
    t.app.feedbackOpen = true;
    await t.run();
    expect([t.screenSays.told, said()]).toEqual([SESSION_ENDED_TEXT.saved, null]);
  });

  it('a browser that stores nothing keeps nothing until the next sign-in, and that is said', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = await setup({ stored: false });
    t.end({ status: 'ended', reason: 'expired', savesContinue: true });
    await t.run();
    expect(said()).toBe(SESSION_ENDED_TEXT.saved);
    t.cloud(offline);
    t.campaign.markPracticeDone();
    await t.campaign.flush();
    await t.run();
    expect(said()).toMatch(/does not keep progress/);
    const later = await setup({ stored: false, signedIn: false });
    later.end({ status: 'ended', reason: 'signed_out', savesContinue: false, atLoad: true });
    await later.run();
    expect(said()).toMatch(/does not keep progress/);
  });

  it('a page that loaded after the sign-out has its own sentence', async () => {
    const t = await setup({ signedIn: false });
    t.end({ status: 'ended', reason: 'signed_out', savesContinue: false, atLoad: true });
    await t.run();
    expect(said()).toBe(SESSION_ENDED_TEXT.loaded);
  });
});

describe('a page that the browser\'s Back brings out of its cache', () => {
  const KEY = 'hub:sproto:session';
  afterEach(() => {
    sessionStorage.removeItem(KEY);
    history.replaceState(null, '', '/');
  });

  /** The page begins, `meanwhile` happens, and it comes back. True when it loads again. */
  function comesBack(meanwhile: () => void = () => {}, persisted = true): boolean {
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => {});
    const listen = vi.spyOn(window, 'addEventListener').mockImplementation(() => {});
    beginHubPage();
    const [, back] = listen.mock.calls.find(([type]) => type === 'pageshow') as unknown as [string, (e: { persisted: boolean }) => void];
    listen.mockRestore();
    meanwhile();
    back({ persisted });
    const loaded = reload.mock.calls.length > 0;
    reload.mockRestore();
    return loaded;
  }
  const link = () => new HubLink({ signIn: () => {}, exit: () => {} } as unknown as HubSdk);

  it('stays as it was, with its fight, when it had nothing to do with the hub', () => {
    expect(comesBack()).toBe(false);
  });

  it('loads again when it began with a hub visit: that visit may be over', () => {
    sessionStorage.setItem(KEY, '{}');
    expect(comesBack(() => sessionStorage.removeItem(KEY))).toBe(true);
    expect(comesBack()).toBe(false);
    history.replaceState(null, '', '/#t=ticket');
    expect(comesBack(() => history.replaceState(null, '', '/'))).toBe(true);
  });

  it('loads again when it had left for the hub or its sign-in, or this tab has a visit by now', () => {
    vi.spyOn(location, 'assign').mockImplementation(() => {});
    expect(comesBack(() => link().signIn())).toBe(true);
    expect(comesBack(() => link().exitHub())).toBe(true);
    expect(comesBack(() => sessionStorage.setItem(KEY, '{}'))).toBe(true);
  });

  it('and not when it is simply shown', () => {
    sessionStorage.setItem(KEY, '{}');
    expect(comesBack(() => {}, false)).toBe(false);
  });
});

it('the sign-in button follows the session while the main menu is open, and only there', async () => {
  const t = await setup();
  t.app.menus.paintSignIn.mockClear();
  t.desk.frame();
  expect(t.app.menus.paintSignIn).toHaveBeenCalled();
  t.app.menus.paintSignIn.mockClear();
  t.app.menus.current = 'loadout';
  t.desk.frame();
  expect(t.app.menus.paintSignIn).not.toHaveBeenCalled();
});

describe('the question about this browser\'s progress', () => {
  const offer = (over: Partial<ImportOffer> = {}): ImportOffer => ({
    accountName: 'kenji', summary: [], accept: vi.fn(async () => 'imported' as const), decline: vi.fn(async () => {}), ...over,
  });

  it('is asked once a page, on the main menu, and each answer does only its own thing', async () => {
    for (const [choice, accepted, declined] of [['later', 0, 0], ['not-mine', 0, 1], ['add', 1, 0]] as const) {
      const o = offer();
      vi.spyOn(Campaign.prototype, 'importOffer').mockResolvedValue(o);
      const t = await setup();
      expect(t.questions).toHaveLength(1);
      expect(t.texts[0]).toMatchObject({ question: IMPORT_TEXT.question(o), accept: IMPORT_TEXT.accept, adding: 'Adding…', decline: IMPORT_TEXT.decline, later: IMPORT_TEXT.later });
      t.questions[0](choice);
      await t.run();
      expect(t.app.menus.current).toBe('main');
      expect(t.questions).toHaveLength(1);
      expect(o.accept).toHaveBeenCalledTimes(accepted);
      expect(o.decline).toHaveBeenCalledTimes(declined);
      expect(t.toasts).toHaveLength(accepted);
    }
  });

  it('a player who went on while it was looked up is asked when the main menu is back', async () => {
    let answer: (o: ImportOffer) => void = () => {};
    const look = vi.spyOn(Campaign.prototype, 'importOffer').mockImplementation(() => new Promise((r) => { answer = r; }));
    const t = await setup();
    expect(look).toHaveBeenCalledTimes(1);
    t.app.busy = true;
    t.app.menus.current = null;
    answer(offer());
    await t.run();
    expect(t.questions).toHaveLength(0);
    t.app.busy = false;
    t.app.menus.current = 'main';
    await t.run();
    answer(offer());
    await t.run();
    expect(t.questions).toHaveLength(1);
  });

  it('says what became of it: added, still waiting, or failed', async () => {
    const said: string[] = [];
    for (const result of ['imported', 'pending', 'failed'] as const) {
      vi.spyOn(Campaign.prototype, 'importOffer').mockResolvedValue(offer({ accept: async () => result }));
      const t = await setup();
      t.questions[0]('add');
      await t.run();
      said.push(...t.toasts);
    }
    expect(said).toEqual([IMPORT_TEXT.imported, IMPORT_TEXT.pending, IMPORT_TEXT.failed].map((text) => `Your progress|${text}`));
  });

  it('stays open while the account is asked, and then says so on the main menu', async () => {
    let done: (result: 'imported') => void = () => {};
    vi.spyOn(Campaign.prototype, 'importOffer').mockResolvedValue(offer({ accept: () => new Promise((r) => { done = r; }) }));
    const t = await setup();
    t.questions[0]('add');
    await t.run();
    expect([t.app.menus.current, t.toasts]).toEqual(['import', []]);
    done('imported');
    await t.run();
    expect([t.app.menus.current, t.toasts]).toEqual(['main', [`Your progress|${IMPORT_TEXT.imported}`]]);
  });

  it('an answer that throws closes the question too: adding says that it failed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = async () => { throw new Error('storage'); };
    for (const [choice, said] of [['add', [`Your progress|${IMPORT_TEXT.failed}`]], ['not-mine', []]] as const) {
      vi.spyOn(Campaign.prototype, 'importOffer').mockResolvedValue(offer({ accept: broken, decline: broken }));
      const t = await setup();
      t.questions[0](choice);
      await t.run();
      expect([t.app.menus.current, t.toasts]).toEqual(['main', said]);
    }
  });

  it('is not looked up without an account, nor away from the main menu', async () => {
    const look = vi.spyOn(Campaign.prototype, 'importOffer').mockResolvedValue(offer());
    await setup({ signedIn: false });
    expect(look).not.toHaveBeenCalled();
    const t = await setup({}, 'loadout');
    expect(look).not.toHaveBeenCalled();
    t.app.menus.current = 'main';
    await t.run();
    expect(look).toHaveBeenCalledTimes(1);
  });
});
