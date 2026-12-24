/**
 * An in-memory stand-in for the hub's `sproto_arena` match (metaverse-hub
 * server/modules/src/games/sproto_arena.ts), for unit tests and the `?netsim=` dev mode. It runs the
 * same referee rules on loopback links: HELLO/START, the INPUT (guest→host) and SNAPSHOT
 * (host→guest) relay, ROUND bookkeeping, RESULT agreement, forfeits on leave or FORFEIT, PING echo,
 * join timeout and version cancel. Payouts are recorded, not real (no pair/day caps here).
 */
import {
  asResult, asRound, normalizeStaff, NET_VERSION, OP, parseJson, roomCode,
  type OutcomeMsg, type ResultMsg, type RoundMsg,
} from './protocol';
import type { OnlineCount } from './protocol';
import { MatchRecorder, type DuelRecord } from '../check/record';
import type { OnlineLobby } from './OnlineSession';
import { loopbackPair, type LinkOptions, type LoopbackTransport, type NetPeer, type NetTransport, type Scheduler } from './transport';

export const ARENA = {
  TICK_RATE: 30,
  ACCEPT_S: 10,
  REMATCH_S: 15,
  JOIN_TIMEOUT_S: 30,
  RECONNECT_S: 10,
  STALL_S: 10,
  /** Above the longest legal match (D-W-D-L-D-D, about 514 s): the hub's sproto_arena MAX_PLAY_S. */
  MAX_PLAY_S: 10 * 60,
  MIN_PLAY_S: 15,
  LINGER_S: 2,
  RESULT_WAIT_S: 5,
  ROUNDS_TO_WIN: 2,
  /** Round n can't be reported sooner than n * MIN_ROUND_S after START. */
  MIN_ROUND_S: 2,
  /**
   * Tickets for an online win: none, as on the hub (sproto_arena PVP_WIN_TICKETS = 0). The hub's
   * outcome always carries an empty `paid`; a recorded win only counts on the sproto_wins board.
   */
  WIN_TICKETS: 0,
} as const;

interface Player {
  user: NetPeer;
  /** Server side of this player's link (null while disconnected). */
  link: LoopbackTransport | null;
  hello: boolean;
  /** Quick-match accept window. Private rooms and rematches leave this false. */
  accepted: boolean;
  staff: string;
  /** HELLO `sim`. */
  sim?: unknown;
  leftTick: number | null;
}

export class FakeArenaMatch {
  readonly id: string;
  players: Player[] = [];
  phase: 'joining' | 'accept' | 'playing' | 'done';
  /** Private rooms and rematches skip the accept window. */
  readonly skipAccept: boolean;
  hostSeat: 0 | 1;
  tick = 0;
  startedTick = -1;
  lastInputTick = 0;
  lastSnapTick = 0;
  readonly rounds: (RoundMsg & { tick: number })[] = [];
  implausible = false;
  readonly results: (ResultMsg | null)[] = [null, null];
  firstResultTick = -1;
  outcome: OutcomeMsg | null = null;
  doneTick = -1;
  /** Why an accept window ended, so a late join can be told. */
  endReason = '';
  rematchOpen = false;
  rematchOffer = -1;
  rematchSince = -1;
  rematchClosed = -1;
  rematchMatchId = '';
  /** Relayed message counts (tests). */
  readonly relayed = { input: 0, snapshot: 0, dropped: 0 };
  private recorder: MatchRecorder | null = null;
  /** Messages this tick, per seat (FakeArenaServer.messagesPerTick). */
  private readonly counts = [0, 0];

  constructor(
    private readonly server: FakeArenaServer,
    readonly code: string,
    readonly isPrivate: boolean,
    hostSeat: 0 | 1,
    skipAccept = isPrivate,
    preset: NetPeer[] = [],
  ) {
    this.id = `fake-${server.nextId++}`;
    this.hostSeat = hostSeat;
    this.skipAccept = skipAccept;
    this.phase = skipAccept ? 'joining' : 'accept';
    for (const user of preset) this.players.push({ user, link: null, hello: false, accepted: false, staff: 'duel_staff_sproto', leftTick: null });
  }

  seatOf(userId: string): number {
    return this.players.findIndex((p) => p.user.userId === userId);
  }

  /** A client joins (or re-joins) this match: returns its end of a new link. */
  connect(user: NetPeer, linkOpts: LinkOptions): NetTransport | null {
    if (this.phase === 'done') return null;
    let seat = this.seatOf(user.userId);
    if (seat < 0) {
      if (this.players.length >= 2 || this.phase !== 'joining') return null;
      this.players.push({ user, link: null, hello: false, accepted: false, staff: 'duel_staff_sproto', leftTick: null });
      seat = this.players.length - 1;
    }
    const p = this.players[seat];
    const [client, serverEnd] = loopbackPair(this.server.scheduler, linkOpts, user, null);
    p.link = serverEnd;
    const wasAway = p.leftTick !== null;
    p.leftTick = null;
    serverEnd.onMessage((op, data) => this.onMessage(seat, op, data));
    serverEnd.onPresence((e) => {
      if (e.leaves.some((l) => l.userId === user.userId) && p.link === serverEnd) this.onLeave(seat);
    });
    if (wasAway && this.phase === 'playing') {
      this.recorder?.broke(seat, this.tick - this.startedTick);
      this.sendTo(1 - seat, OP.PEER, { seat, present: true, graceS: 0 });
      this.sendStart(seat);
    }
    if (this.phase === 'accept') {
      this.sendFound(0);
      this.sendFound(1);
    }
    return client;
  }

  private onLeave(seat: number): void {
    const p = this.players[seat];
    p.link = null;
    p.leftTick = this.tick;
    if (this.phase === 'playing') this.recorder?.broke(seat, this.tick - this.startedTick);
    if (this.phase === 'accept') {
      this.endAccept('declined', seat);
      return;
    }
    if (this.phase === 'joining') {
      this.cancel('opponent_left');
      return;
    }
    if (this.phase === 'playing') this.sendTo(1 - seat, OP.PEER, { seat, present: false, graceS: ARENA.RECONNECT_S });
    else if (this.phase === 'done' && this.rematchOpen && this.rematchClosed < 0) this.closeRematch('declined');
  }

  private sendTo(seat: number, op: number, body: unknown): void {
    this.players[seat]?.link?.send(op, typeof body === 'string' ? body : JSON.stringify(body));
  }

  private broadcast(op: number, body: unknown): void {
    for (let i = 0; i < this.players.length; i++) this.sendTo(i, op, body);
  }

  private sendStart(seat: number): void {
    const names = this.players.map((p) => p.user.username) as [string, string];
    const staffs = this.players.map((p) => p.staff) as [string, string];
    this.sendTo(seat, OP.START, { seat, hostSeat: this.hostSeat, names, staffs, rules: 'online1', seed: this.server.seed, ...(this.recorder ? { record: true } : {}) });
  }

  /** A match is recorded only when the host's page said which sim it runs. */
  private startRecord(): void {
    const [a, b] = this.players, sim = this.players[this.hostSeat].sim;
    if (this.server.record && typeof sim === 'string') this.recorder = new MatchRecorder({ sim, seed: this.server.seed, staffs: [a.staff, b.staff], hostSeat: this.hostSeat });
  }

  private sendFound(seat: number): void {
    const names = [0, 1].map((i) => this.players[i]?.user.username ?? '');
    const accepted = [0, 1].map((i) => !!this.players[i]?.accepted);
    this.sendTo(seat, OP.FOUND, { acceptS: ARENA.ACCEPT_S, seat, accepted, names });
  }

  /** Accept window ended. Nothing is paid. `next` is that seat's own step. */
  private endAccept(status: 'declined' | 'accept_timeout', bySeat: number | null): void {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.doneTick = this.tick;
    this.endReason = status;
    for (let seat = 0; seat < this.players.length; seat++) {
      let next: 'queue' | 'lobby' = 'lobby';
      if (status === 'declined') next = seat === bySeat ? 'lobby' : 'queue';
      else if (this.players[seat].accepted) next = 'queue';
      this.sendTo(seat, OP.ACCEPT_END, { status, bySeat, next });
    }
  }

  private bothHere(): boolean {
    return this.players.length >= 2 && !!this.players[0].link && !!this.players[1].link;
  }

  private openRematch(): void {
    this.rematchOpen = true;
    this.rematchOffer = -1;
    this.rematchSince = this.tick;
    this.rematchClosed = -1;
    this.rematchMatchId = '';
    this.broadcast(OP.REMATCH_STATE, { phase: 'open', waitS: ARENA.REMATCH_S });
  }

  private closeRematch(reason: 'declined' | 'rematch_timeout' | 'started'): void {
    if (this.rematchClosed >= 0) return;
    this.rematchClosed = this.tick;
    if (reason !== 'started') this.broadcast(OP.REMATCH_STATE, { phase: 'closed', reason, next: 'lobby', waitS: 0 });
  }

  private startRematch(): void {
    if (!this.rematchMatchId) {
      const created = this.server.createRematch(this.players.map((p) => p.user));
      this.rematchMatchId = created.id;
    }
    this.broadcast(OP.REMATCH_STATE, { phase: 'started', matchId: this.rematchMatchId, waitS: 0 });
    this.closeRematch('started');
  }

  private onRematchYes(seat: number): void {
    if (this.rematchMatchId) {
      this.broadcast(OP.REMATCH_STATE, { phase: 'started', matchId: this.rematchMatchId, waitS: 0 });
      return;
    }
    if (this.rematchOffer < 0) {
      this.rematchOffer = seat;
      this.rematchSince = this.tick;
      this.broadcast(OP.REMATCH_STATE, { phase: 'offered', seat, waitS: ARENA.REMATCH_S });
      return;
    }
    if (this.rematchOffer === seat) return;
    this.startRematch();
  }

  private onMessage(seat: number, op: number, data: string): void {
    // Pieces have their own count on a hub that records, so they never push out a RESULT.
    if (!(op === OP.PIECE && this.recorder) && ++this.counts[seat] > this.server.messagesPerTick) return void this.relayed.dropped++;
    if (this.phase === 'done') {
      if (!this.rematchOpen || this.rematchClosed >= 0) return;
      if (op === OP.PING) {
        const m = parseJson(data) as { c?: unknown } | null;
        if (m && typeof m.c === 'number') this.sendTo(seat, OP.PING, { c: m.c, s: this.tick });
      } else if (op === OP.REMATCH) {
        const m = parseJson(data) as { yes?: unknown } | null;
        if (!m || typeof m.yes !== 'boolean') return;
        if (m.yes) this.onRematchYes(seat);
        else this.closeRematch('declined');
      }
      return;
    }
    switch (op) {
      case OP.HELLO: {
        const m = parseJson(data) as { v?: unknown; staff?: unknown } | null;
        if (!m || m.v !== NET_VERSION) {
          this.cancel('version_mismatch', seat);
          return;
        }
        this.players[seat].hello = true;
        this.players[seat].staff = normalizeStaff(m.staff);
        this.players[seat].sim = (m as { sim?: unknown }).sim;
        return;
      }
      case OP.INPUT:
        if (this.phase !== 'playing' || seat === this.hostSeat || data.length > 2048) return void this.relayed.dropped++;
        if (this.recorder && !this.recorder.input(this.tick - this.startedTick, parseJson(data))) return void this.relayed.dropped++;
        this.lastInputTick = this.tick;
        this.relayed.input++;
        this.sendTo(this.hostSeat, OP.INPUT, data);
        return;
      case OP.SNAPSHOT:
        if (this.phase !== 'playing' || seat !== this.hostSeat || data.length > 8192) return void this.relayed.dropped++;
        this.lastSnapTick = this.tick;
        this.relayed.snapshot++;
        this.sendTo(1 - this.hostSeat, OP.SNAPSHOT, data);
        return;
      case OP.PIECE:
        if (this.phase === 'playing' && seat === this.hostSeat) this.recorder?.piece(this.tick - this.startedTick, parseJson(data), data.length);
        return;
      case OP.ROUND: {
        if (this.phase !== 'playing' || seat !== this.hostSeat) return;
        const r = asRound(parseJson(data));
        if (!r) return;
        const prev = this.rounds[this.rounds.length - 1];
        // A re-join resend of the last ROUND is ignored.
        if (prev && r.round === prev.round && r.winnerSeat === prev.winnerSeat && r.wins[0] === prev.wins[0] && r.wins[1] === prev.wins[1]) return;
        // ROUNDs may be missing (dropped across a reconnect): a gap is allowed when the wins gained
        // fit the rounds skipped and include this round's winner.
        const gap = r.round - (prev ? prev.round : 0);
        const pw = prev ? prev.wins : [0, 0];
        const g0 = r.wins[0] - pw[0], g1 = r.wins[1] - pw[1];
        let fits = Number.isInteger(r.round) && gap >= 1 && g0 >= 0 && g1 >= 0 && g0 + g1 <= gap &&
          (r.winnerSeat === null ? g0 + g1 <= gap - 1 : (r.winnerSeat === 0 ? g0 : g1) >= 1);
        if (fits && gap === 1) fits = r.winnerSeat === null ? g0 + g1 === 0 : g0 + g1 === 1;
        if (!fits || this.tick - this.startedTick < r.round * ARENA.MIN_ROUND_S * ARENA.TICK_RATE) this.implausible = true;
        this.rounds.push({ ...r, tick: this.tick });
        return;
      }
      case OP.RESULT: {
        if (this.phase !== 'playing') return;
        const r = asResult(parseJson(data));
        if (!r || this.results[seat]) return;
        this.results[seat] = r;
        if (this.firstResultTick < 0) this.firstResultTick = this.tick;
        if (this.results[0] && this.results[1]) this.decide();
        return;
      }
      case OP.PING: {
        const m = parseJson(data) as { c?: unknown } | null;
        if (m && typeof m.c === 'number') this.sendTo(seat, OP.PING, { c: m.c, s: this.tick });
        return;
      }
      case OP.FORFEIT:
        if (this.phase === 'playing') this.finish('forfeit', (1 - seat) as 0 | 1, 'forfeit');
        return;
      case OP.ACCEPT: {
        if (this.phase !== 'accept') return;
        const m = parseJson(data) as { v?: unknown; staff?: unknown } | null;
        if (!m) return;
        if (!this.players[seat].hello) {
          if (m.v !== NET_VERSION) {
            this.cancel('version_mismatch', seat);
            return;
          }
          this.players[seat].hello = true;
          this.players[seat].staff = normalizeStaff(m.staff);
        } else if (m.staff !== undefined) {
          this.players[seat].staff = normalizeStaff(m.staff);
        }
        this.players[seat].accepted = true;
        this.sendFound(0);
        this.sendFound(1);
        return;
      }
      case OP.DECLINE:
        if (this.phase === 'accept') this.endAccept('declined', seat as 0 | 1);
        return;
      default:
        return;
    }
  }

  private elapsedS(): number {
    return this.startedTick < 0 ? 0 : (this.tick - this.startedTick) / ARENA.TICK_RATE;
  }

  private decide(): void {
    const [a, b] = this.results as [ResultMsg, ResultMsg];
    const same = a.winnerSeat === b.winnerSeat && a.wins[0] === b.wins[0] && a.wins[1] === b.wins[1] && a.rounds === b.rounds;
    if (!same) return this.finish('disputed', null, 'results_differ');
    if (a.winnerSeat === null) return this.finish('draw', null, 'draw');
    if (!this.legalEnd(a) || this.elapsedS() < ARENA.MIN_PLAY_S) return this.finish('disputed', null, 'implausible');
    this.finish('verified', a.winnerSeat, 'agreed');
  }

  /**
   * The RESULT is a legal end (sim-core world.ts nextRound): the winner reached ROUNDS_TO_WIN, or a
   * second drawn round in a row ended it with the winner ahead (the stale rule, W-D-D is 1-0). Every
   * ROUND that arrived agrees with it; a missing one is not held against agreeing RESULTs, but at
   * least one must have arrived. Same rules as the hub's sproto_arena legalEnd.
   */
  private legalEnd(r: ResultMsg): boolean {
    const w = r.winnerSeat as 0 | 1;
    const ww = r.wins[w], lw = r.wins[1 - w];
    const draws = r.rounds - ww - lw;
    if (r.rounds < 1 || draws < 0 || !this.rounds.length || this.implausible) return false;
    const decisive = ww === ARENA.ROUNDS_TO_WIN && lw < ARENA.ROUNDS_TO_WIN;
    const stale = ww > lw && ww < ARENA.ROUNDS_TO_WIN && draws >= 2;
    if (stale) {
      for (let k = r.rounds - 1; k <= r.rounds; k++) {
        const d = this.rounds.find((x) => x.round === k);
        if (d && d.winnerSeat !== null) return false;
      }
    } else if (!decisive) return false;
    for (const rec of this.rounds) {
      if (rec.round > r.rounds || rec.wins[0] > r.wins[0] || rec.wins[1] > r.wins[1]) return false;
      if (r.wins[0] - rec.wins[0] + r.wins[1] - rec.wins[1] > r.rounds - rec.round) return false;
      if (rec.round === r.rounds && (rec.wins[0] !== r.wins[0] || rec.wins[1] !== r.wins[1])) return false;
    }
    return true;
  }

  private finish(status: OutcomeMsg['status'], winnerSeat: 0 | 1 | null, reason: string): void {
    if (this.phase === 'done') return;
    const paid: Record<string, number> = {};
    const pays = status === 'verified' || (status === 'forfeit' && this.elapsedS() >= ARENA.MIN_PLAY_S && this.rounds.length >= 1);
    // A recorded result (the hub's result row and sproto_wins count). Like the hub, nothing goes in
    // `paid`: online wins mint no Tickets (QA DUEL-017).
    if (pays && winnerSeat !== null) {
      const uid = this.players[winnerSeat].user.userId;
      this.server.payouts.push({ matchId: this.id, userId: uid, amount: ARENA.WIN_TICKETS });
    }
    const record = status === 'verified' || status === 'draw' || status === 'disputed' ? this.recorder?.finish(this.results) : null;
    if (record) this.server.records.push(record);
    this.outcome = { status, winnerSeat, reason, paid, ...(record && status === 'disputed' ? { checking: true } : {}) };
    this.broadcast(OP.OUTCOME, this.outcome);
    this.phase = 'done';
    this.doneTick = this.tick;
    if (status !== 'server_shutdown' && this.bothHere()) this.openRematch();
  }

  private cancel(reason: string, seat?: number): void {
    this.broadcast(OP.CANCEL, { reason, seat });
    this.phase = 'done';
    this.doneTick = this.tick;
  }

  /** One server tick (30 Hz). Returns false once the match has ended and lingered. */
  loop(): boolean {
    this.tick++;
    this.counts.fill(0);
    const T = ARENA.TICK_RATE;
    if (this.phase === 'done') {
      if (this.rematchOpen && this.rematchClosed < 0) {
        if (this.rematchSince >= 0 && this.tick - this.rematchSince > ARENA.REMATCH_S * T) this.closeRematch('rematch_timeout');
        return true;
      }
      const anchor = this.rematchClosed >= 0 ? this.rematchClosed : this.doneTick;
      if (this.tick - anchor >= ARENA.LINGER_S * T) {
        for (const p of this.players) p.link?.close('ended');
        return false;
      }
      return true;
    }
    if (this.phase === 'joining' || this.phase === 'accept') {
      const ready = this.players.length === 2 && this.players.every((p) => p.link && p.hello && (this.phase !== 'accept' || p.accepted));
      if (ready) {
        this.phase = 'playing';
        this.startedTick = this.lastInputTick = this.lastSnapTick = this.tick;
        this.startRecord();
        this.sendStart(0);
        this.sendStart(1);
      } else if (this.phase === 'accept') {
        if (this.tick > ARENA.ACCEPT_S * T) this.endAccept('accept_timeout', null);
      } else if (this.tick > (this.isPrivate && this.players.length < 2 ? 300 : ARENA.JOIN_TIMEOUT_S) * T) {
        this.cancel(this.players.length < 2 ? 'room_expired' : 'join_timeout');
      }
      return true;
    }
    // Playing: leaves past the grace, stalls, the play cap, a lone result.
    const away = this.players.map((p) => p.leftTick !== null && this.tick - p.leftTick > ARENA.RECONNECT_S * T);
    if (away[0] && away[1]) this.finish('both_left', null, 'both_left');
    else if (away[0] || away[1]) this.finish('forfeit', (away[0] ? 1 : 0) as 0 | 1, 'left');
    else if (this.players.every((p) => p.link)) {
      const guest = 1 - this.hostSeat;
      if (this.tick - this.lastInputTick > ARENA.STALL_S * T && this.tick - this.lastSnapTick <= T) this.finish('forfeit', this.hostSeat, 'guest_stalled');
      else if (this.tick - this.lastSnapTick > ARENA.STALL_S * T && this.tick - this.lastInputTick <= T) this.finish('forfeit', guest as 0 | 1, 'host_stalled');
    }
    if (this.phase === 'playing' && this.elapsedS() > ARENA.MAX_PLAY_S) this.finish('timeout', null, 'max_play');
    if (this.phase === 'playing' && this.firstResultTick >= 0 && this.tick - this.firstResultTick > ARENA.RESULT_WAIT_S * T) {
      const missing = this.results[0] ? 1 : 0;
      if (this.players[missing].link === null) this.finish('forfeit', (1 - missing) as 0 | 1, 'left_before_result');
      else if (this.tick - this.firstResultTick > 3 * ARENA.RESULT_WAIT_S * T) this.finish('disputed', null, 'no_result');
    }
    return true;
  }
}

/** Matchmaking, rooms and the match loop for any number of FakeArenaMatches. */
export class FakeArenaServer {
  nextId = 1;
  readonly matches: FakeArenaMatch[] = [];
  /** Recorded (counted) wins, one per match; `amount` is ARENA.WIN_TICKETS, 0 as on the hub. */
  readonly payouts: { matchId: string; userId: string; amount: number }[] = [];
  private queue: { user: NetPeer; resolve: (t: NetTransport) => void }[] = [];
  private running = false;
  /** Host seat for the next match (tests pin it; default alternates). */
  nextHostSeat: 0 | 1 | null = null;
  private flip: 0 | 1 = 0;
  /** START's seed (the hub draws one per match). */
  seed = 1234;
  /** Write matches down for the check file (docs/DUEL-CHECK.md), as a hub that checks results does. Off: an older hub. */
  record = false;
  /** Records of the decided matches. */
  readonly records: DuelRecord[] = [];
  /** Messages taken from one player per tick, the rest are dropped (the hub's MAX_MSGS_PER_TICK is 4). */
  messagesPerTick = Infinity;

  constructor(
    readonly scheduler: Scheduler,
    readonly link: LinkOptions = {},
  ) {}

  private hostSeat(): 0 | 1 {
    if (this.nextHostSeat !== null) return this.nextHostSeat;
    this.flip = (1 - this.flip) as 0 | 1;
    return this.flip;
  }

  private create(code: string, isPrivate: boolean, skipAccept = isPrivate, preset: NetPeer[] = []): FakeArenaMatch {
    const m = new FakeArenaMatch(this, code, isPrivate, this.hostSeat(), skipAccept, preset);
    this.matches.push(m);
    this.run();
    return m;
  }

  /** A rematch: same two players, same seat order, no accept window, new host and id. */
  createRematch(players: NetPeer[]): FakeArenaMatch {
    return this.create('', false, true, players);
  }

  private run(): void {
    if (this.running) return;
    this.running = true;
    const step = () => {
      for (let i = this.matches.length - 1; i >= 0; i--) if (!this.matches[i].loop()) this.matches.splice(i, 1);
      if (this.matches.length) this.scheduler.at(this.scheduler.now() + 1000 / ARENA.TICK_RATE, step);
      else this.running = false;
    };
    this.scheduler.at(this.scheduler.now() + 1000 / ARENA.TICK_RATE, step);
  }

  /** The lobby a client of `user` sees. */
  lobby(user: NetPeer): OnlineLobby {
    const server = this;
    let waiting: ((t: NetTransport) => void) | null = null;
    return {
      selfId: user.userId,
      async connect() {},
      quickMatch() {
        return new Promise<NetTransport>((resolve) => {
          waiting = resolve;
          server.queue.push({ user, resolve });
          if (server.queue.length >= 2) {
            const [a, b] = server.queue.splice(0, 2);
            const m = server.create('', false, false, [a.user, b.user]);
            a.resolve(m.connect(a.user, server.link)!);
            b.resolve(m.connect(b.user, server.link)!);
          }
        });
      },
      async createRoom() {
        const m = server.create(roomCode(), true);
        return { code: m.code, transport: m.connect(user, server.link)! };
      },
      async joinRoom(code: string) {
        const m = server.matches.find((x) => x.isPrivate && x.code === code && x.phase === 'joining' && x.players.length < 2);
        if (!m) throw new Error('room_not_found');
        return m.connect(user, server.link)!;
      },
      async joinMatch(matchId: string) {
        const m = server.matches.find((x) => x.id === matchId);
        const t = m?.connect(user, server.link);
        if (!t) throw new Error(m?.endReason || 'match_over');
        return t;
      },
      async onlineCount(): Promise<OnlineCount> {
        let online = 0;
        for (const match of server.matches) online += match.players.filter((p) => p.link).length;
        const delay = (server.link.latencyMs ?? 0) * 2;
        if (delay > 0) await new Promise((r) => setTimeout(r, delay));
        return { online, queued: server.queue.length, ageMs: 0 };
      },
      cancel() {
        server.queue = server.queue.filter((q) => q.resolve !== waiting);
        waiting = null;
      },
    };
  }
}
