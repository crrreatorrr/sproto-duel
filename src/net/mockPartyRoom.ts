/**
 * Tests only: a party's room of the hub's `sproto_arena` (metaverse-hub
 * server/modules/src/games/sproto_arena.ts, `joinS`), for the SDK's mock realtime server. What a page
 * meets there and nowhere else:
 *
 * - both places are taken by name when the room opens, and a page that leaves keeps its place;
 * - START comes when both players' pages have said HELLO, however long that takes (up to `joinS`);
 * - the newest page of a player has the place. The hub does not tell the older one, and no longer listens to it;
 * - a page that comes back while the match runs gets START with the join.
 *
 * RESULT ends the match with that result; ROUND, INPUT and SNAPSHOT go through unchecked.
 */
import type { MockMatchDispatcher, MockMatchHandler, MockRealtimeServer, RealtimePresence } from '@metaverse/hub-sdk';
import { NET_VERSION, OP } from './protocol';

const TICK_RATE = 30;

export interface PartyRoom {
  params: Record<string, string>;
  players: string[];
  names: Record<string, string>;
  hostSeat: 0 | 1;
  phase: 'joining' | 'playing' | 'done';
  present: Record<string, RealtimePresence | null>;
  hello: Record<string, boolean>;
  /** Everything a page with a place said: who, opcode, body. */
  heard: { userId: string; op: number; body: unknown }[];
  tick: number;
  since: number;
  /** Why the next joins are refused, as the hub says it. */
  refuse: string | null;
  /** The match does not answer (its loop does not run), as on a hub that is stuck. */
  stuck: boolean;
  /** What the room says to everyone in it. */
  tell(op: number, body: unknown): void;
}

/** Registers the room on `server`. `rooms` fills with every match made, the newest last. */
export function mockPartyRooms(server: MockRealtimeServer, hostSeat: 0 | 1 = 0): PartyRoom[] {
  const rooms: PartyRoom[] = [];
  const out: MockMatchDispatcher[] = [];
  const to = (r: PartyRoom, d: MockMatchDispatcher, seat: number, op: number, body: unknown) => {
    const p = r.present[r.players[seat]];
    if (p) d.broadcast(op, JSON.stringify(body), [p]);
  };
  const start = (r: PartyRoom, d: MockMatchDispatcher, seat: number) => to(r, d, seat, OP.START, {
    seat, hostSeat: r.hostSeat, names: r.players.map((id) => r.names[id] ?? id), staffs: ['duel_staff_sproto', 'duel_staff_sproto'], rules: 'online1', seed: 7,
  });
  const cancel = (r: PartyRoom, reason: string) => {
    r.tell(OP.CANCEL, { reason });
    r.phase = 'done';
  };
  const handler: MockMatchHandler<PartyRoom> = {
    init(params) {
      const r: PartyRoom = {
        params, players: JSON.parse(params.players ?? '[]') as string[], names: JSON.parse(params.names ?? '{}') as Record<string, string>, hostSeat,
        phase: 'joining', present: {}, hello: {}, heard: [], tick: 0, since: 0, refuse: null, stuck: false, tell: () => {},
      };
      rooms.push(r);
      return { state: r };
    },
    joinAttempt(r, p) {
      if (r.refuse) return { accept: false, reason: r.refuse };
      if (r.phase === 'done') return { accept: false, reason: 'match_over' };
      return r.players.includes(p.userId) ? { accept: true } : { accept: false, reason: 'match_full' };
    },
    join(r, presences, d) {
      out[rooms.indexOf(r)] = d;
      r.tell = (op, body) => r.players.forEach((_, seat) => to(r, d, seat, op, body));
      for (const p of presences) {
        r.present[p.userId] = p;
        r.hello[p.userId] = false;
        if (r.players.every((id) => r.present[id]) && !r.since) r.since = r.tick;
        if (r.phase === 'playing') start(r, d, r.players.indexOf(p.userId));
      }
    },
    leave(r, presences) {
      for (const p of presences) if (r.present[p.userId]?.sessionId === p.sessionId) r.present[p.userId] = null;
    },
    loop(r, messages, d) {
      if (r.stuck) return;
      r.tick++;
      for (const m of messages) {
        const id = m.sender.userId;
        // Only the page that has the place is heard.
        if (r.present[id]?.sessionId !== m.sender.sessionId) continue;
        const body = JSON.parse(new TextDecoder().decode(m.data) || '{}') as Record<string, unknown>;
        const seat = r.players.indexOf(id);
        r.heard.push({ userId: id, op: m.opCode, body });
        if (m.opCode === OP.PING && r.phase !== 'done') to(r, d, seat, OP.PING, { c: body.c, s: r.tick });
        else if (m.opCode === OP.HELLO && body.v !== NET_VERSION) cancel(r, 'version_mismatch');
        else if (m.opCode === OP.HELLO) r.hello[id] = true;
        else if (m.opCode === OP.SNAPSHOT && seat === r.hostSeat) to(r, d, 1 - seat, OP.SNAPSHOT, body);
        else if (m.opCode === OP.INPUT && seat !== r.hostSeat) to(r, d, r.hostSeat, OP.INPUT, body);
        else if (m.opCode === OP.RESULT && r.phase === 'playing') {
          r.tell(OP.OUTCOME, { status: 'verified', winnerSeat: body.winnerSeat, reason: 'agreed', paid: {} });
          r.phase = 'done';
        }
      }
      if (r.phase !== 'joining') return;
      const limit = Number(r.params.joinS) * TICK_RATE;
      if (r.players.every((pid) => r.present[pid] && r.hello[pid])) {
        r.phase = 'playing';
        start(r, d, 0);
        start(r, d, 1);
      } else if (limit && r.tick - r.since > limit) cancel(r, 'join_timeout');
    },
  };
  server.registerMatch('sproto_arena', handler);
  return rooms;
}
