// @vitest-environment happy-dom
/**
 * Friends and party trips on this page: the real SDK, the App's own code for the wait, the room and the
 * card, and the menus, against the SDK's mock hub with a double of the hub's room for two
 * (net/mockPartyRoom.ts). partySession.test.ts covers the room's own protocol.
 */
import { createHubSdk, type HubFeature } from '@metaverse/hub-sdk';
import { createMockHub, mockArrival, seedSocial, type MockHub, type MockPage } from '@metaverse/hub-sdk/mock';
import type { HubSocial, PartyView } from '@metaverse/hub-sdk/social';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { HubLobby } from '../net/HubLobby';
import { mockPartyRooms, type PartyRoom } from '../net/mockPartyRoom';
import { OnlineSession } from '../net/OnlineSession';
import { NET_VERSION, OP, RPC_ONLINE_COUNT } from '../net/protocol';
import { realScheduler } from '../net/transport';
import { Menus, loadSettings, type MenuHandlers } from '../ui/Menus';
import { connectHub } from './link';
import { Party } from './party';
import { loadParty } from './partyStart';

const SEATS = ['player-1', 'player-2'];

let hub: MockHub;
let rooms: PartyRoom[];
/** The frames of every page that is open. */
let frames: (() => void)[] = [];

/** The App as far as a party meets it: its own methods, without a renderer. */
interface Screen {
  app: App;
  menus: Menus;
  left: string[];
  cues: string[];
  session(): OnlineSession | null;
  text(): string;
  has(label: string): boolean;
  press(label: string): void;
  toast(): string;
}

function screen(link: Awaited<ReturnType<typeof connectHub>>, rt: ReturnType<MockHub['realtime']['connect']>): Screen {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const noop = () => {};
  const left: string[] = [];
  const cues: string[] = [];
  const app = Object.create(App.prototype) as App;
  const menus = new Menus(host, loadSettings(), {
    uiSound: noop, quit: () => app.toMenu(), toHub: () => void left.push('hub'), exitHub: noop,
    gauntletStatus: () => ({ canContinue: false, next: null, nextIndex: 0, clears: 0 }),
    hubStatus: () => ({ connected: true, balance: null, ticketsCapLeft: null, error: null }),
    staffRack: () => ({ owned: [], selected: '', ranked: false }), learnedSpells: () => new Set(), savedSpells: () => new Set(),
  } as unknown as MenuHandlers);
  const own = app as unknown as { endOnline(): void };
  Object.assign(app, {
    state: 'menu', mode: 'quick', partyWait: 'off', onPlayAlone: null, partyRoom: null, onlineSession: null, onlineCtl: null, feedbackOpen: false,
    hub: link, menus, audio: { ui: (cue: string) => void cues.push(cue) }, match: { wins: [0, 0] }, game: {}, items: { title: '' }, hud: { setNames: noop },
    net: { OnlineSession, HubLobby, realScheduler, OnlineController: class { active = true; begin = noop; stop = noop; } },
    devLobby: () => new HubLobby(rt),
    leaveVersus: noop, dressEnemy: noop, refreshCounts: async () => {}, paintCounts: noop,
    beginMatch(this: App) { this.state = 'playing'; menus.hide(); },
    enterMenuState(this: App) { own.endOnline(); this.state = 'menu'; this.mode = 'quick'; },
    toMenu(this: App) { own.endOnline(); this.state = 'menu'; menus.showMain(); },
  });
  menus.showMain();
  const buttons = () => [...host.querySelectorAll('button'), ...document.querySelectorAll<HTMLButtonElement>('body > .hub-notice button')];
  return {
    app, menus, left, cues,
    session: () => (app as unknown as { onlineSession: OnlineSession | null }).onlineSession,
    text: () => host.querySelector('.menu-screen')?.textContent ?? '',
    has: (label) => buttons().some((b) => b.textContent === label && !b.disabled),
    press: (label) => buttons().find((b) => b.textContent === label)!.click(),
    toast: () => (menus.toasting ? host.querySelector('.toast')!.textContent! : ''),
  };
}

/** Opens the game on `page`, in the order main.ts does it. */
async function open(page: MockPage, userId: string): Promise<Screen> {
  const link = await connectHub(createHubSdk(page.env));
  const start = loadParty(link);
  const s = screen(link, hub.realtime.connect({ userId, username: userId }));
  start(s.app, { onFrame: (fn) => void frames.push(() => fn(0, 0)) });
  frames.push(() => {
    (s.app as unknown as { tickOnlineScreens(): void }).tickOnlineScreens();
    if (s.session()?.active) s.session()!.update();
  });
  return s;
}

/** Time goes by: pages draw, the hub's rooms run, messages and answers arrive. */
async function pass(ms: number): Promise<void> {
  for (let done = 0; done < ms; done += 50) {
    hub.realtime.tick();
    await vi.advanceTimersByTimeAsync(50);
    for (const f of [...frames]) f();
  }
}

async function trip(state: 'ready' | 'wait' | 'solo' | 'ended' = 'ready') {
  const arrival = await mockArrival({ game: 'sproto', size: 2, state });
  hub = arrival.hub;
  rooms = mockPartyRooms(hub.realtime);
  return arrival;
}

/** Player 1 and 2 are a party in the plaza, player 1 is on the page of this game, and nobody travels. */
async function together(features?: HubFeature[]) {
  hub = createMockHub(features ? { features } : {});
  rooms = mockPartyRooms(hub.realtime);
  seedSocial(hub, { party: { leader: 'player-2', members: ['player-2', 'player-1'] } });
  return open(hub.page('sproto', { hash: await hub.enter('sproto', { player: 'player-1' }) }), 'player-1');
}

/** Player 2 takes the party to `game`. */
const travel = async (game: string) => {
  const { party } = await hub.plaza('player-2').rpc<{ party: PartyView }>('party.travel', { game });
  return party.travel!.travelId;
};
const calls = (rpc: string, userId = 'player-1') => hub.calls(rpc).filter((c) => c.userId === userId);
const said = (userId: string, op: number) => rooms.flatMap((r) => r.heard).filter((m) => m.userId === userId && m.op === op);
const card = () => document.querySelector<HTMLElement>('body > .hub-notice');

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = '';
  frames = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('two friends who travel here together', () => {
  it('meet in a room of their own, and the duel starts when both are ready', async () => {
    const { page, others } = await trip();
    const a = await open(page, SEATS[0]);
    // Before the first frame: no title that the player could press.
    expect(a.menus.current).toBe('party-wait');
    await pass(400);
    expect(a.menus.current).toBe('party-room');
    expect(calls('party.arrival')[0].body).toEqual({ versions: { v: NET_VERSION } });
    expect(a.text()).toContain('Player 2On the way');

    const b = await open(others[0], SEATS[1]);
    await pass(400);
    expect(rooms).toHaveLength(1);
    expect(a.text()).toContain('Player 2In the room');
    expect(a.cues).toEqual(['peerBack']);
    expect(b.text()).toContain('Player 1In the room');
    await pass(20_000);
    expect([...said(SEATS[0], OP.HELLO), ...said(SEATS[1], OP.HELLO)]).toEqual([]);

    a.press('Ready');
    await pass(300);
    expect([a.has('Ready'), a.has('Leave'), a.app.state]).toEqual([false, true, 'menu']);
    b.press('Ready');
    await pass(300);
    expect([a.app.state, a.app.mode, b.app.state]).toEqual(['playing', 'online', 'playing']);
    expect(calls('party.arrived').map((c) => c.body)).toEqual([expect.objectContaining({ ok: true })]);
    expect(calls('party.stay')).toEqual([]);
  });

  it('wait on a short line while the hub opens the room', async () => {
    const { page } = await trip('wait');
    const a = await open(page, SEATS[0]);
    await pass(400);
    expect([a.menus.current, a.text().trim()]).toEqual(['party-wait', '']);
    await pass(200);
    expect(a.has('Play alone')).toBe(true);
    expect(a.app.busy).toBe(true);
    await pass(14_000);
    expect(a.menus.current).toBe('party-room');
  });

  it('get in although the link drops on the way', async () => {
    const { page } = await trip();
    const a = await open(page, SEATS[0]);
    for (let i = 0; i < 20 && !rooms[0]?.present[SEATS[0]]; i++) await pass(50);
    rooms[0].stuck = true;
    hub.realtime.drop(SEATS[0]);
    await pass(200);
    rooms[0].stuck = false;
    await pass(9000);
    expect(a.menus.current).toBe('party-room');
    expect(a.cues).toEqual([]);
  });

  it('get in once the last match lets go of them', async () => {
    const { page } = await trip();
    const a = await open(page, SEATS[0]);
    for (let i = 0; i < 20 && !rooms[0]; i++) await pass(50);
    rooms[0].refuse = 'already_in_match';
    hub.realtime.drop(SEATS[0]);
    await pass(5000);
    expect(a.menus.current).not.toBe('main');
    rooms[0].refuse = null;
    await pass(5000);
    expect(a.menus.current).toBe('party-room');
  });

  it('ask the hub again when the room was over before they were in it', async () => {
    const { page } = await trip();
    const a = await open(page, SEATS[0]);
    for (let i = 0; i < 20 && !rooms[0]; i++) await pass(50);
    rooms[0].refuse = 'match_over';
    hub.realtime.drop(SEATS[0]);
    await pass(6000);
    expect(calls('party.arrival').length).toBeGreaterThan(1);
    rooms[0].refuse = null;
    await pass(3000);
    expect(a.menus.current).toBe('party-room');
    expect(calls('party.arrived').map((c) => c.body)).toEqual([expect.objectContaining({ ok: true })]);
  });

  it('after a reload in the duel: the guest plays on, the host is told why not', async () => {
    const { page, others } = await trip();
    const a = await open(page, SEATS[0]);
    const b = await open(others[0], SEATS[1]);
    await pass(400);
    a.press('Ready');
    b.press('Ready');
    await pass(300);
    expect([a.session()!.isHost, b.session()!.isHost]).toEqual([true, false]);
    const guest = await open(others[0].reload(), SEATS[1]);
    await pass(600);
    expect([guest.app.state, guest.session()!.resumed]).toEqual(['playing', true]);
    const host = await open(page.reload(), SEATS[0]);
    await pass(600);
    expect([host.menus.current, host.toast(), host.session()]).toEqual(['main', 'Your partyThe duel ran on your page. It cannot go on after a reload.', null]);
    expect(calls('party.stay')).toEqual([]);
  });

  it('see the title and why, when the hub stops answering while it opens the room', async () => {
    const { page } = await trip('wait');
    const a = await open(page, SEATS[0]);
    await pass(1000);
    hub.network('offline');
    for (let i = 0; i < 800 && a.menus.current === 'party-wait'; i++) await pass(50);
    expect([a.menus.current, a.toast()]).toEqual(['main', 'Your partyCould not get you into the duel with your party. Reload the page to try again.']);
  });

  it('see the title when the hub says to play alone', async () => {
    const { page } = await trip('solo');
    const a = await open(page, SEATS[0]);
    await pass(300);
    expect([a.menus.current, a.toast(), a.app.busy]).toEqual(['main', '', false]);
  });

  it('see the title and why, when the room is over', async () => {
    const { page } = await trip('ended');
    const a = await open(page, SEATS[0]);
    await pass(300);
    expect([a.menus.current, a.toast()]).toEqual(['main', "Your partyYour party's duel is over."]);
  });

  it('see the title and why, when another match keeps them', async () => {
    const { page } = await trip();
    const register = mockPartyRooms(hub.realtime);
    rooms = register;
    const push = Array.prototype.push;
    register.push = (...made: PartyRoom[]) => {
      for (const r of made) r.refuse = 'already_in_match';
      return push.apply(register, made);
    };
    const a = await open(page, SEATS[0]);
    await pass(15_000);
    expect(a.menus.current).toBe('party-wait');
    for (let i = 0; i < 200 && a.menus.current === 'party-wait'; i++) await pass(50);
    expect([a.menus.current, a.toast()]).toEqual(['main', 'Your partyYou are still in another match. Reload the page when it is over.']);
  });
});

describe('"Play alone"', () => {
  it('while the room is being made: the title at once, and a later answer changes nothing', async () => {
    const { page, travelId } = await trip('wait');
    const a = await open(page, SEATS[0]);
    await pass(1000);
    a.press('Play alone');
    expect([a.menus.current, a.app.busy]).toEqual(['main', false]);
    await pass(15_000);
    expect([a.menus.current, a.toast(), a.session()]).toEqual(['main', '', null]);
    expect(calls('party.stay').map((c) => c.body)).toEqual([{ travelId }]);
    expect(rooms.every((r) => !r.present[SEATS[0]])).toBe(true);
  });

  it('leaves the place in a trip to another game alone', async () => {
    hub = createMockHub();
    rooms = mockPartyRooms(hub.realtime);
    seedSocial(hub, { party: { leader: 'player-2', members: ['player-2', 'player-1'] } });
    const travelId = await travel('sproto-racer');
    // That game's page was loading when the player opened this one, alone. The hub is slow to say so.
    await hub.enter('sproto-racer', { player: 'player-1', travel: travelId });
    const hash = await hub.enter('sproto', { player: 'player-1', confirm: true });
    hub.fail('party.arrival', 'offline', 3);
    const s = await open(hub.page('sproto', { hash }), 'player-1');
    await pass(1000);
    s.press('Play alone');
    await pass(300);
    expect([s.menus.current, calls('party.stay')]).toEqual(['main', []]);
    const seat = async () => {
      const { party } = await hub.plaza('player-2').rpc<{ party: PartyView }>('party.get', {});
      return party.travel!.seats.find((one) => one.userId === 'player-1')!.state;
    };
    expect(await seat()).toBe('entered');
  });

  it('just as the room answers: the room is left again', async () => {
    const { page, travelId } = await trip();
    const a = await open(page, SEATS[0]);
    for (let i = 0; i < 20 && !rooms[0]; i++) await pass(50);
    rooms[0].stuck = true;
    await pass(700);
    expect(rooms[0].present[SEATS[0]]).toBeTruthy();
    a.press('Play alone');
    rooms[0].stuck = false;
    await pass(3000);
    expect([a.menus.current, a.toast(), a.session()]).toEqual(['main', '', null]);
    expect(rooms[0].present[SEATS[0]]).toBeNull();
    expect(calls('party.stay').map((c) => c.body)).toEqual([{ travelId }]);
  });
});

it('"Play alone" while the online code is loading: nothing opens', async () => {
  const { page } = await trip('solo');
  const a = await open(page, SEATS[0]);
  await pass(300);
  Object.assign(a.app, { net: null, partyWait: 'on' });
  const matchId = hub.realtime.createMatch('sproto_arena', { players: JSON.stringify(SEATS), names: '{}', joinS: '120' });
  const done = a.app.joinParty({ matchId, friend: 'Player 2' }).catch((err: { code: string }) => err.code);
  a.app.partyWait = 'alone';
  expect(await done).toBe('left');
  expect([a.session(), a.menus.current]).toEqual([null, 'main']);
});

describe('the room', () => {
  const enter = async () => {
    const { page, travelId } = await trip();
    const a = await open(page, SEATS[0]);
    await pass(400);
    return { a, travelId, page };
  };

  it('Leave goes to the title, and the friend sees it', async () => {
    const { page, others } = await trip();
    const a = await open(page, SEATS[0]);
    const b = await open(others[0], SEATS[1]);
    await pass(400);
    a.press('Leave');
    await pass(300);
    expect([a.menus.current, a.session()]).toEqual(['main', null]);
    expect(rooms[0].present[SEATS[0]]).toBeNull();
    // Whoever leaves keeps the place until the room's time is up: a reload leads back into it.
    expect([b.menus.current, b.has('Ready')]).toEqual(['party-room', true]);
    expect(b.text()).toContain('Player 1Left, may come back');
    expect(b.cues).toEqual([]);
  });

  it('says why it closed', async () => {
    const { a } = await enter();
    rooms[0].tell(OP.CANCEL, { reason: 'opponent_left' });
    await pass(300);
    expect(a.menus.current).toBe('online');
    expect(a.text()).toContain('Your friend left the room.');
    expect(calls('party.stay')).toEqual([]);
  });

  it('is for one page of a player: the older one says so', async () => {
    const { a, page } = await enter();
    // The hub gives the place to the page that came last, and tells the first one nothing.
    hub.realtime.registerRpc(RPC_ONLINE_COUNT, () => ({ online: 1, queued: 0, ageMs: 0 }));
    const again = await open(page.reload(), SEATS[0]);
    await pass(30_000);
    expect(again.menus.current).toBe('party-room');
    expect(a.menus.current).toBe('online');
    expect(a.text()).toContain('This duel goes on in another window or on another device.');
  });
});

describe('a hub that has parties but did not say so', () => {
  /** What Party asks of the SDK's social side. The room opens when `open` is called. */
  const late = () => {
    const stays: string[] = [];
    let answer: (arrival: unknown) => void = () => {};
    const social = {
      party: { current: null, stay: async (id: string) => void stays.push(id) },
      arrival: () => new Promise((done) => (answer = done)),
      arrived: async () => {},
    } as unknown as HubSocial;
    const room = () => answer({ travelId: 'trip-9', game: 'sproto', room: 'private', state: 'ready', matchId: hub.realtime.createMatch('sproto_arena', { players: '["player-1","player-2"]', names: '{}', joinS: '120' }), seats: [] });
    return { social, stays, room };
  };
  const start = async () => {
    const s = await together(['friends.v1']);
    const t = late();
    void new Party(s.app, { playerId: 'player-1', ended: null }, t.social).arrive();
    await pass(1000);
    expect(s.menus.current).toBe('main');
    return { s, ...t };
  };

  it('stays away from a player who pressed "Play alone" before the hub named the trip', async () => {
    const { s, room, stays } = await start();
    s.app.waitForParty();
    await pass(600);
    s.press('Play alone');
    room();
    await pass(400);
    expect([s.menus.current, s.session(), stays, s.toast()]).toEqual(['main', null, ['trip-9'], '']);
  });

  it('takes the player along from the title', async () => {
    const { s, room, stays } = await start();
    room();
    await pass(400);
    expect([s.menus.current, stays]).toEqual(['party-room', []]);
  });

  it('takes the player along from the results of a fight, which are gone then', async () => {
    const { s, room } = await start();
    s.app.state = 'results';
    room();
    await pass(400);
    expect([s.menus.current, s.app.state]).toEqual(['party-room', 'menu']);
  });

  it('leaves a player alone who has begun something else', async () => {
    const { s, room, stays } = await start();
    s.app.state = 'playing';
    s.menus.hide();
    room();
    await pass(400);
    expect([s.app.state, s.menus.current, s.session(), stays, s.toast()]).toEqual(['playing', null, null, ['trip-9'], '']);
  });
});

describe('nobody else waits', () => {
  const quiet = (s: Screen) => {
    expect([s.menus.current, s.toast(), s.app.busy, card()]).toEqual(['main', '', false, null]);
  };

  it('an account without a trip sees the title as soon as the hub says so', async () => {
    const s = await together();
    expect(s.menus.current).toBe('party-wait');
    await pass(100);
    quiet(s);
    expect(calls('social.beat').map((c) => c.body)).toEqual([{}]);
  });

  it.each([['an older hub', []], ['a hub with parties switched off', ['friends.v1', 'items.v1']]] as [string, HubFeature[]][])('%s: the title is there from the start', async (_, features) => {
    const s = await together(features);
    quiet(s);
    for (let i = 0; i < 20; i++) {
      await pass(500);
      quiet(s);
    }
    expect(calls('social.beat')).toHaveLength(features.length ? 1 : 0);
  });

  it('a hub that stops answering: whoever waited reads that, without a word about a party', async () => {
    const s = await together();
    hub.network('offline');
    await pass(29_000);
    expect(s.has('Play alone')).toBe(true);
    for (let i = 0; i < 100 && s.menus.current === 'party-wait'; i++) await pass(50);
    expect([s.menus.current, s.toast()]).toEqual(['main', 'The hub did not answerIf you came with a friend, reload the page to try again.']);
  });

  it('and whoever did not wait reads nothing', async () => {
    const s = await together([]);
    hub.network('offline');
    for (let i = 0; i < 80; i++) {
      await pass(500);
      quiet(s);
    }
    expect(calls('party.arrival').length).toBeGreaterThan(5);
  });

  it('a guest asks the hub nothing', async () => {
    hub = createMockHub();
    hub.player('guest-1');
    Object.assign(hub.player('guest-1'), { guest: true });
    const s = await open(hub.page('sproto', { hash: await hub.enter('sproto', { player: 'guest-1' }) }), 'guest-1');
    const before = hub.calls().length;
    quiet(s);
    await pass(60_000);
    quiet(s);
    expect(hub.calls()).toHaveLength(before);
  });

  it('a page opened directly, or without a connection, asks nothing', async () => {
    for (const network of ['up', 'offline'] as const) {
      hub = createMockHub();
      hub.network(network);
      const s = await open(hub.page('sproto'), 'nobody');
      quiet(s);
      await pass(60_000);
      quiet(s);
      expect(hub.calls('party.arrival')).toEqual([]);
      expect(hub.calls('social.beat')).toEqual([]);
      document.body.innerHTML = '';
    }
  });
});

describe('the card when the party goes somewhere else', () => {
  const cancel = () => hub.plaza('player-2').rpc('party.travel', { cancel: true });

  it('comes with the next heartbeat, takes no focus, and Go leaves the way every exit does', async () => {
    const s = await together();
    await pass(200);
    await travel('sproto-racer');
    const focus = document.activeElement;
    await pass(46_000);
    expect(card()!.textContent).toBe('Your party is going to Sproto Racer.GoStay here');
    expect(document.activeElement).toBe(focus);
    s.press('Go');
    expect(s.left).toEqual(['hub']);
    expect(calls('party.stay')).toEqual([]);
  });

  it('Stay here gives the place up, and the next trip asks again', async () => {
    const s = await together();
    await pass(200);
    const first = await travel('nobu');
    await pass(46_000);
    s.press('Stay here');
    expect(card()).toBeNull();
    await pass(46_000);
    expect(card()).toBeNull();
    expect(calls('party.stay').map((c) => c.body)).toEqual([{ travelId: first }]);
    await cancel();
    await travel('hpos10i');
    await pass(46_000);
    expect(card()!.textContent).toContain('HPOS10I');
  });

  it('does not ask twice when the answer is lost on its way to the hub', async () => {
    const s = await together();
    await pass(200);
    await travel('nobu');
    await pass(46_000);
    hub.fail('party.stay', 'offline');
    s.press('Stay here');
    await pass(46_000);
    expect(calls('social.beat').length).toBeGreaterThan(2);
    // Not after a fight either.
    s.app.state = 'playing';
    await pass(50);
    s.app.state = 'menu';
    await pass(50);
    expect(card()).toBeNull();
  });

  it('waits for the end of a fight and of a search, and shows on the pause', async () => {
    const s = await together();
    await pass(200);
    s.app.state = 'playing';
    s.menus.hide();
    await travel('sproto-racer');
    await pass(46_000);
    expect(card()).toBeNull();
    s.app.state = 'paused';
    s.menus.showMain();
    await pass(50);
    expect(card()).not.toBeNull();
    s.app.mode = 'online';
    await pass(50);
    expect(card()).toBeNull();
    Object.assign(s.app, { state: 'menu', mode: 'quick' });
    await pass(50);
    expect(card()).not.toBeNull();
    s.app.startOnline('quick');
    await pass(50);
    expect([s.session()!.active, card()]).toEqual([true, null]);
    s.app.toMenu();
    await pass(50);
    expect(card()).not.toBeNull();
  });

  it('goes when the trip is over', async () => {
    await together();
    await pass(200);
    await travel('sproto-racer');
    await pass(46_000);
    expect(card()).not.toBeNull();
    await cancel();
    await pass(46_000);
    expect(card()).toBeNull();
  });
});
