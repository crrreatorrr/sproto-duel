/** OnlineSession in a party's room (joinParty), over the SDK's own realtime client and its mock server. */
import { createMockRealtimeServer } from '@metaverse/hub-sdk';
import { describe, expect, it, vi } from 'vitest';
import { simVersion } from '../sim-core/version';
import { HubLobby } from './HubLobby';
import { mockPartyRooms } from './mockPartyRoom';
import { OnlineSession, type OnlineLobby } from './OnlineSession';
import { NET_VERSION, OP, RPC_ONLINE_COUNT } from './protocol';
import { ManualScheduler } from './transport';

/** A page in a dead spot: from `hold` on nothing it sends goes out, and `release` sends all of it at once, in order. */
function heldBack(real: HubLobby) {
  let waiting: (() => void)[] | null = null;
  const out = (fn: () => void) => void (waiting ? waiting.push(fn) : fn());
  const lobby: OnlineLobby = {
    get selfId() {
      return real.selfId;
    },
    connect: () => real.connect(),
    quickMatch: () => real.quickMatch(),
    createRoom: () => real.createRoom(),
    joinRoom: (code) => real.joinRoom(code),
    cancel: () => real.cancel(),
    onlineCount: () => new Promise((done, fail) => out(() => void real.onlineCount().then(done, fail))),
    async joinMatch(matchId) {
      const t = await real.joinMatch(matchId);
      const send = t.send.bind(t);
      t.send = (op, data) => out(() => send(op, data));
      return t;
    },
  };
  const release = () => {
    const all = waiting ?? [];
    waiting = null;
    for (const fn of all) fn();
  };
  return { lobby, hold: () => void (waiting ??= []), release };
}

function setup(hostSeat: 0 | 1 = 0) {
  const server = createMockRealtimeServer();
  const rooms = mockPartyRooms(server, hostSeat);
  let asked = 0;
  server.registerRpc(RPC_ONLINE_COUNT, () => {
    asked++;
    return { online: 2, queued: 0, ageMs: 0 };
  });
  const open = () => server.createMatch('sproto_arena', { players: '["ua","ub"]', names: '{"ua":"Ada","ub":"Ben"}', private: '1', code: '', joinS: '120' });
  const clock = new ManualScheduler();
  const page = (userId: string) => {
    const rt = server.connect({ userId, username: userId });
    const { lobby, hold, release } = heldBack(new HubLobby(rt));
    const session = new OnlineSession(lobby, {
      scheduler: clock, staff: 'duel_staff_moonward', inputDelayTicks: 2, maxInputLagTicks: 30, interpDelayMs: 100, extrapolateMaxMs: 150, tickMs: 1000 / 60,
    });
    return { rt, session, hold, release };
  };
  /** Lets every message and answer arrive, with a few server ticks in between. */
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await server.flush();
      server.tick();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  /** Into the room; the first answer needs the match's loop. */
  const enter = async (p: { session: OnlineSession }, matchId: string) => {
    const done = p.session.joinParty(matchId).then(() => 'in', (e: { code?: string }) => e.code);
    await settle();
    return done;
  };
  const seconds = async (n: number, ...sessions: OnlineSession[]) => {
    for (let i = 0; i < n; i++) {
      clock.advance(1000);
      for (const s of sessions) s.update();
      await server.flush();
      server.tick();
      await server.flush();
    }
  };
  const said = (userId: string, op: number) => rooms.flatMap((r) => r.heard).filter((m) => m.userId === userId && m.op === op);
  return { server, rooms, open, clock, page, settle, enter, seconds, said, asked: () => asked };
}

describe('a party room', () => {
  it('starts when both players are ready, and not a moment before', async () => {
    const t = setup();
    const id = t.open();
    const a = t.page('ua'), b = t.page('ub');
    expect(await t.enter(a, id)).toBe('in');
    expect(a.session.state).toBe('party-room');
    expect(a.session.peerHere).toBe(false);
    let news = 0;
    a.session.on('room', () => news++);
    expect(await t.enter(b, id)).toBe('in');
    expect([a.session.peerHere, b.session.peerHere, news]).toEqual([true, true, 1]);
    expect([...t.said('ua', OP.HELLO), ...t.said('ub', OP.HELLO)]).toEqual([]);

    a.session.ready();
    a.session.ready();
    await t.settle();
    expect(t.said('ua', OP.HELLO).map((m) => m.body)).toEqual([{ v: NET_VERSION, staff: 'duel_staff_moonward', sim: simVersion() }]);
    expect([a.session.state, a.session.saidReady, b.session.saidReady]).toEqual(['party-room', true, false]);
    b.session.ready();
    await t.settle();
    expect([a.session.state, b.session.state]).toEqual(['playing', 'playing']);
    expect([a.session.isHost, b.session.isHost]).toEqual([true, false]);
    expect([a.session.resumed, b.session.resumed]).toEqual([false, false]);
  });

  it('sees the friend go and come back', async () => {
    const t = setup();
    const id = t.open();
    const a = t.page('ua'), b = t.page('ub');
    await t.enter(a, id);
    await t.enter(b, id);
    b.session.leave();
    await t.settle();
    expect([a.session.state, a.session.peerHere]).toEqual(['party-room', false]);
    expect(await t.enter(t.page('ub'), id)).toBe('in');
    expect(a.session.peerHere).toBe(true);
  });

  it('waits as long as the hub does, not the 30 s of other matches', async () => {
    const t = setup();
    const a = t.page('ua');
    await t.enter(a, t.open());
    a.session.ready();
    await t.seconds(240, a.session);
    expect(a.session.state).toBe('party-room');
    // The hub's own word is lost: the page still ends.
    await t.seconds(7, a.session);
    expect([a.session.state, a.session.endReason]).toEqual(['ended', 'join_timeout']);
  });

  it('ends with what the hub says', async () => {
    const t = setup();
    const a = t.page('ua');
    await t.enter(a, t.open());
    t.rooms[0].tell(OP.CANCEL, { reason: 'opponent_left' });
    await t.settle();
    expect([a.session.state, a.session.endReason]).toEqual(['ended', 'opponent_left']);
  });

  it('says ready again when the link comes back, and only if the player was', async () => {
    const t = setup();
    const id = t.open();
    const a = t.page('ua'), b = t.page('ub');
    await t.enter(a, id);
    await t.enter(b, id);
    a.session.ready();
    await t.settle();
    let back = 0;
    a.session.on('rejoin', () => back++);
    b.session.on('rejoin', () => back++);
    t.server.drop('ua');
    t.server.drop('ub');
    for (let i = 0; back < 2 && i < 400; i++) await new Promise((r) => setTimeout(r, 10));
    await t.settle();
    expect(back).toBe(2);
    expect([t.said('ua', OP.HELLO).length, t.said('ub', OP.HELLO).length]).toEqual([2, 0]);
    b.session.ready();
    await t.settle();
    expect([a.session.state, b.session.state]).toEqual(['playing', 'playing']);
  });

  it('a guest who loads the page again plays on; the host cannot', async () => {
    const t = setup();
    const id = t.open();
    const a = t.page('ua'), b = t.page('ub');
    for (const p of [a, b]) await t.enter(p, id);
    for (const p of [a, b]) p.session.ready();
    await t.settle();
    const guest = t.page('ub');
    let started = 0;
    guest.session.on('start', () => started++);
    expect(await t.enter(guest, id)).toBe('in');
    expect([guest.session.state, guest.session.resumed, started]).toEqual(['playing', true, 1]);
    expect(t.said('ub', OP.HELLO)).toHaveLength(1);

    const host = t.page('ua');
    host.session.on('start', () => started++);
    expect(await t.enter(host, id)).toBe('match_over');
    expect([host.session.state, started]).toEqual(['ended', 1]);
    // It left: the place is free, and the guest wins after the grace.
    expect(t.rooms[0].present.ua).toBeNull();
  });

  it('ends when another page of the player took the place, in the room and in the duel', async () => {
    const t = setup();
    const id = t.open();
    const a = t.page('ua'), b = t.page('ub');
    await t.enter(a, id);
    await t.seconds(20, a.session);
    expect([a.session.state, t.asked()]).toEqual(['party-room', 0]);
    const second = t.page('ua');
    await t.enter(second, id);
    await t.seconds(12, a.session, second.session);
    expect([a.session.endReason, second.session.state]).toEqual(['place_taken', 'party-room']);

    await t.enter(b, id);
    second.session.ready();
    b.session.ready();
    await t.settle();
    expect(second.session.state).toBe('playing');
    const third = t.page('ub');
    await t.enter(third, id);
    await t.seconds(12, b.session, third.session, second.session);
    expect([b.session.endReason, third.session.state, second.session.state]).toEqual(['place_taken', 'playing', 'playing']);
  });

  it.each([7, 9, 12, 15, 18])('a page that could send nothing for %i s keeps its place, in the room and in the duel', async (s) => {
    const t = setup();
    const id = t.open();
    const a = t.page('ua'), b = t.page('ub');
    for (const p of [a, b]) await t.enter(p, id);
    const stall = async (p: typeof a) => {
      p.hold();
      await t.seconds(s, a.session, b.session);
      p.release();
      // The count is answered at once, the PINGs with the match's next tick (settle).
      await t.server.flush();
      await t.settle();
      await t.seconds(5, a.session, b.session);
    };
    await stall(a);
    expect([a.session.state, a.session.endReason]).toEqual(['party-room', null]);
    for (const p of [a, b]) p.session.ready();
    await t.settle();
    await stall(a);
    await stall(b);
    expect([a.session.state, b.session.state]).toEqual(['playing', 'playing']);
    // Two of them, one right after the other: what came in between counts.
    await stall(b);
    await stall(b);
    expect(b.session.state).toBe('playing');
  });

  it('a hub that does not answer at all is no lost place', async () => {
    const t = setup();
    const a = t.page('ua');
    await t.enter(a, t.open());
    t.rooms[0].stuck = true;
    t.server.registerRpc(RPC_ONLINE_COUNT, () => {
      throw new Error('rpc_failed');
    });
    await t.seconds(30, a.session);
    expect(a.session.state).toBe('party-room');
  });

  it('gives a refused join its code, and `match_ended` for a room that was over before', async () => {
    const t = setup();
    const id = t.open();
    const a = t.page('ua');
    t.rooms[0].refuse = 'already_in_match';
    expect(await t.enter(a, id)).toBe('match_rejected:already_in_match');
    t.rooms[0].refuse = 'match_over';
    expect(await t.enter(a, id)).toBe('match_ended');
    expect(await t.enter(a, 'nowhere')).toBe('match_not_found');
    // The same page gets in once the hub lets it.
    t.rooms[0].refuse = null;
    expect(await t.enter(a, id)).toBe('in');
  });

  it('a link lost on the way in is the SDK\'s "try again"', async () => {
    const t = setup();
    const a = t.page('ua');
    await a.rt.connect();
    const joining = a.session.joinParty(t.open()).then(() => 'in', (e: { code?: string }) => e.code);
    await t.server.flush();
    a.rt.disconnect();
    await t.settle();
    expect(await joining).toMatch(/^rt_/);
    expect(a.session.state).toBe('ended');
  });

  it('leaving on the way in leaves the room too', async () => {
    const t = setup();
    const id = t.open();
    const a = t.page('ua');
    const joining = a.session.joinParty(id).then(() => 'in', (e: { code?: string }) => e.code);
    a.session.leave();
    await t.settle();
    expect(await joining).toBe('left');
    expect(t.rooms[0].present.ua ?? null).toBeNull();
    // The same just as the hub lets the page in.
    const { joinMatch } = HubLobby.prototype;
    vi.spyOn(HubLobby.prototype, 'joinMatch').mockImplementationOnce(async function (this: HubLobby, matchId) {
      const transport = await joinMatch.call(this, matchId);
      a.session.leave();
      return transport;
    });
    expect(await t.enter(a, id)).toBe('left');
    expect([a.session.state, t.rooms[0].present.ua ?? null]).toEqual(['ended', null]);
    // Refused while a duel or a search runs.
    await t.enter(a, id);
    expect(await a.session.joinParty(id).then(() => 'in', (e: { code?: string }) => e.code)).toBe('busy');
    expect(a.session.state).toBe('party-room');
  });

  it('a rematch after it is an ordinary match: HELLO at once', async () => {
    const t = setup();
    const id = t.open();
    const a = t.page('ua'), b = t.page('ub');
    for (const p of [a, b]) await t.enter(p, id);
    for (const p of [a, b]) p.session.ready();
    await t.settle();
    a.session.sendResult({ winnerSeat: 0, wins: [2, 0], rounds: 2 });
    await t.settle();
    expect(a.session.state).toBe('rematch');
    const next = t.open();
    t.rooms[0].tell(OP.REMATCH_STATE, { phase: 'started', matchId: next, waitS: 0 });
    await t.settle();
    expect([a.session.state, b.session.state]).toEqual(['playing', 'playing']);
    expect(t.rooms[1].heard.filter((m) => m.op === OP.HELLO)).toHaveLength(2);
  });
});
