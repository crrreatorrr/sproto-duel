/**
 * One online 1v1, from the menu to the outcome: idle → connecting → searching | hosting-room |
 * joining-room → accepting (quick match) → starting → playing → rematch → ended. Two friends of a
 * party go connecting → party-room → playing instead (joinParty). Owns the match transport, the seat and host role,
 * the host's RemoteInputBuffer and the guest's SnapshotBuffer, PING/RTT, the opponent's presence
 * and the RESULT → OUTCOME handshake. Pure (no DOM, no Game): App wires it to the game.
 */
import { packFrames, unpackFrames, type IntentFrame } from './intent';
import {
  asAcceptEnd, asCancel, asFound, asInput, asOutcome, asPeer, asPing, asRematchState, asStart, NET_VERSION, normalizeRoomCode, OP, parseJson,
  type AcceptEndMsg, type FoundMsg, type OnlineCount, type OutcomeMsg, type PeerMsg, type RematchStateMsg, type ResultMsg, type RoundMsg, type StartMsg,
} from './protocol';
import type { PieceMsg } from '../check/pieces';
import { simVersion } from '../sim-core/version';
import { InputDigest } from './inputProof';
import { RemoteInputBuffer } from './RemoteInputBuffer';
import { SnapshotBuffer } from './SnapshotBuffer';
import { decodeSnapshot, SnapshotRangeError, SnapshotVersionError, type EncodedSnapshot, type Snapshot } from './state';
import type { NetTransport, Scheduler, Unsubscribe } from './transport';

/**
 * The longest a page waits in a party's room (ms). The hub gives both 2 minutes to come and then 2 more
 * to be ready (metaverse-hub sproto_arena `joinS`), and says itself when that is over. A little more, so
 * that its word comes first.
 */
export const PARTY_WAIT_MS = 245_000;
/** How long joinParty waits for the room's first answer, which tells a room from a duel that runs already. */
const PARTY_ANSWER_MS = 5_000;
/** This many PINGs without an answer, and the page asks whether its place went to another page. */
const PARTY_SILENT_PINGS = 8;
/** Between its two questions (ms): the match runs 30 times a second, so by then it has answered what it got. */
const PARTY_ASK_AGAIN_MS = 1_000;

export type SessionState = 'idle' | 'connecting' | 'searching' | 'hosting-room' | 'joining-room' | 'party-room' | 'accepting' | 'starting' | 'playing' | 'rematch' | 'ended';

/** Matchmaking and rooms: the hub realtime client (HubLobby) or FakeArenaServer's lobby. */
export interface OnlineLobby {
  readonly selfId: string | null;
  connect(): Promise<void>;
  /** Resolves once matched and joined. Quick matches then wait for ACCEPT. */
  quickMatch(): Promise<NetTransport>;
  createRoom(): Promise<{ code: string; transport: NetTransport }>;
  /** Rejects with 'room_not_found' / 'version_mismatch'. */
  joinRoom(code: string): Promise<NetTransport>;
  /** Join a match id the server already created (a rematch). */
  joinMatch(matchId: string): Promise<NetTransport>;
  /** `sproto.online_count`. The caller polls at most every 10 s. */
  onlineCount(): Promise<OnlineCount>;
  /** Give up a pending quickMatch (Nakama MatchmakerRemove). */
  cancel(): void;
}

export interface SessionOptions {
  scheduler: Scheduler;
  /** Equipped staff (cosmetic online). */
  staff: string;
  version?: string;
  /** No START this long after joining → ended ('start_timeout'). */
  startTimeoutMs?: number;
  pingEveryMs?: number;
  inputDelayTicks: number;
  maxInputLagTicks: number;
  interpDelayMs: number;
  extrapolateMaxMs: number;
  /** Host sim tick (ms). */
  tickMs: number;
  /** Frames per INPUT message, the newest of which are new (the rest repeat for redundancy). */
  inputFramesPerMessage?: number;
  /** Guest ticks between INPUT messages. */
  inputEveryTicks?: number;
}

export interface SessionEvents {
  state: SessionState;
  start: StartMsg;
  snapshot: Snapshot;
  peer: PeerMsg;
  outcome: OutcomeMsg;
  cancel: string;
  rejoin: undefined;
  /** A party's room: the friend's page came or went (`peerHere`), or this player is ready. */
  room: undefined;
  /** Quick-match accept window, including later updates as seats accept. */
  found: FoundMsg;
  /** Accept window closed. `next` is this seat's own step. */
  acceptEnd: AcceptEndMsg;
  rematch: RematchStateMsg;
}

export class OnlineSession {
  state: SessionState = 'idle';
  start: StartMsg | null = null;
  outcome: OutcomeMsg | null = null;
  /** Why it ended without an outcome: a CANCEL reason, 'start_timeout', 'disconnected', 'room_not_found'... */
  endReason: string | null = null;
  roomCode: string | null = null;
  /** Round-trip time (ms) from the last PING, -1 before one. */
  rttMs = -1;
  /** Quick-match accept window. Null outside one. */
  found: FoundMsg | null = null;
  /** This seat already sent ACCEPT. */
  youAccepted = false;
  /** This seat already sent REMATCH yes. */
  rematchYes = false;
  /** Rematch window after the outcome. Null until the server opens one. */
  rematchState: RematchStateMsg | null = null;
  /** The opponent is connected (PEER), and the seconds they have left to come back. */
  peerPresent = true;
  peerGraceS = 0;
  /** A party's room: the friend's page is in it. */
  peerHere = false;
  /** START came to a page that never said HELLO: the duel ran before this page was opened, and the guest plays on. */
  resumed = false;
  readonly remoteInput: RemoteInputBuffer;
  readonly snapshots: SnapshotBuffer;
  /** Snapshots that failed to decode (another version). */
  badSnapshots = 0;

  private transport: NetTransport | null = null;
  private subs: Unsubscribe[] = [];
  private startDeadline = Infinity;
  private nextPing = 0;
  /** Quick match (accept window) or a direct join (room / rematch, HELLO then START). */
  private joinKind: 'quick' | 'direct' = 'direct';
  /**
   * Set in a party's room and its duel. There HELLO means that the player is ready, and the hub gives
   * the place to the newest page of a player without a word to the older one. A rematch is an ordinary match.
   * `silent`: PINGs since the match's last answer. `asking`: the question whether the place is lost (askPlace).
   */
  private party: { ready: boolean; silent: number; asking: object | null } | null = null;
  /** joinParty waits for the room's first answer. */
  private heard: (() => void) | null = null;
  /** Set while a rematch close is already being handled, so leave does not send a second No. */
  private rematchClosing = false;
  /** Match id we are already joining from REMATCH_STATE started. */
  private rematchMatchId = '';
  /** No REMATCH_STATE this long after the outcome: the window is not coming. */
  private rematchOpenDeadline = Infinity;
  /** Local copy of the server's rematch clock, plus a short grace before we give up. */
  private rematchClockEnd = Infinity;
  private readonly sentFrames: IntentFrame[] = [];
  /** Guest: the digest of every frame queued this match, sent with RESULT (src/net/inputProof.ts). */
  inputDigest = new InputDigest();
  private unsent = 0;
  private readonly listeners: { [K in keyof SessionEvents]?: ((v: SessionEvents[K]) => void)[] } = {};

  constructor(
    private readonly lobby: OnlineLobby,
    private readonly opts: SessionOptions,
  ) {
    this.remoteInput = new RemoteInputBuffer({ delay: opts.inputDelayTicks, maxLag: opts.maxInputLagTicks });
    this.snapshots = new SnapshotBuffer({ interpDelayMs: opts.interpDelayMs, extrapolateMaxMs: opts.extrapolateMaxMs, tickMs: opts.tickMs });
  }

  on<K extends keyof SessionEvents>(event: K, fn: (v: SessionEvents[K]) => void): Unsubscribe {
    const list = (this.listeners[event] ??= []) as ((v: SessionEvents[K]) => void)[];
    list.push(fn);
    return () => {
      // A second call must not remove someone else's listener (indexOf -1 is the last one).
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    };
  }

  private emit<K extends keyof SessionEvents>(event: K, v: SessionEvents[K]): void {
    for (const fn of [...((this.listeners[event] ?? []) as ((v: SessionEvents[K]) => void)[])]) fn(v);
  }

  private setState(s: SessionState): void {
    if (this.state === s) return;
    this.state = s;
    this.emit('state', s);
  }

  get seat(): number {
    return this.start?.seat ?? -1;
  }
  get hostSeat(): number {
    return this.start?.hostSeat ?? -1;
  }
  get isHost(): boolean {
    return this.start !== null && this.start.seat === this.start.hostSeat;
  }
  get active(): boolean {
    return this.state !== 'idle' && this.state !== 'ended';
  }

  /** Cosmetic staff for the next HELLO or ACCEPT. The results screen can change it before a rematch. */
  set staffId(id: string) {
    this.opts.staff = id;
  }

  async quickMatch(): Promise<void> {
    await this.begin('searching', 'quick', async () => this.lobby.quickMatch());
  }

  async createRoom(): Promise<string | null> {
    await this.begin('hosting-room', 'direct', async () => {
      const r = await this.lobby.createRoom();
      this.roomCode = r.code;
      return r.transport;
    });
    return this.roomCode;
  }

  async joinRoom(input: string): Promise<void> {
    const code = normalizeRoomCode(input);
    if (!code) {
      this.end('bad_code');
      return;
    }
    this.roomCode = code;
    await this.begin('joining-room', 'direct', async () => this.lobby.joinRoom(code));
  }

  /**
   * Go into a party's room by its match id. Resolves in the room, before anyone is ready, or in the
   * duel when that ran already. Rejects with a `code` when this page is not in it.
   */
  async joinParty(matchId: string): Promise<void> {
    if (this.active) throw coded('busy');
    this.reset();
    this.joinKind = 'direct';
    const party = (this.party = { ready: false, silent: 0, asking: null });
    this.setState('connecting');
    try {
      await this.lobby.connect();
      if (this.party === party && this.state === 'connecting') {
        const t = await this.lobby.joinMatch(matchId);
        // Left meanwhile (`leave`): the room goes too.
        if (this.party !== party || this.state !== 'connecting') t.close();
        else {
          const heard = new Promise<void>((done) => (this.heard = done));
          this.opts.scheduler.at(this.opts.scheduler.now() + PARTY_ANSWER_MS, () => this.heard?.());
          this.attach(t);
          await heard;
          this.heard = null;
        }
      }
    } catch (err) {
      const code = errorCode(err);
      if (this.party === party && this.active) this.end(code);
      // Refused because the match was over before this page was in it. `match_over` is for a duel that
      // this page had to leave (START below), which is another thing to the party.
      throw coded(code.replace(/^match_rejected:/, '') === 'match_over' ? 'match_ended' : code);
    }
    if (this.party === party && this.active) return;
    const why = this.party === party ? this.endReason : 'left';
    // The SDK's word for a lost link, which it tries again; and a room that closed on the way in.
    if (why === 'disconnected') throw coded('rt_disconnected');
    throw coded(why === 'left' || why === 'match_over' ? why : 'match_ended');
  }

  /** This player is ready (a party's room). Said again whenever the link comes back. */
  ready(): void {
    if (this.state !== 'party-room' || !this.party || this.party.ready) return;
    this.party.ready = true;
    this.hello();
    this.emit('room', undefined);
  }

  /** This player said ready in the party's room. */
  get saidReady(): boolean {
    return !!this.party?.ready;
  }

  private hello(): void {
    this.send(OP.HELLO, { v: this.opts.version ?? NET_VERSION, staff: this.opts.staff, sim: simVersion() });
  }

  /** Who else is in the party's room now. */
  private lookAround(): void {
    const here = !!this.transport?.others?.().some((p) => p.userId !== this.lobby.selfId);
    if (here === this.peerHere) return;
    this.peerHere = here;
    if (this.state === 'party-room') this.emit('room', undefined);
  }

  private async begin(waiting: SessionState, kind: 'quick' | 'direct', open: () => Promise<NetTransport>): Promise<void> {
    if (this.active) return;
    this.reset();
    this.joinKind = kind;
    this.setState('connecting');
    try {
      await this.lobby.connect();
      if (this.state !== 'connecting') return;
      this.setState(waiting);
      const t = await open();
      if (this.state !== waiting) {
        // Cancelled while the matchmaker was pairing. Leaving an accept-phase match is a decline.
        if (kind === 'quick') t.send(OP.DECLINE, '{}');
        t.close();
        return;
      }
      this.attach(t);
    } catch (err) {
      if (this.active) this.end(errorCode(err));
    }
  }

  private reset(): void {
    this.start = this.outcome = null;
    this.endReason = this.roomCode = null;
    this.rttMs = -1;
    this.found = null;
    this.youAccepted = false;
    this.rematchYes = false;
    this.rematchState = null;
    this.rematchClosing = false;
    this.rematchMatchId = '';
    this.rematchOpenDeadline = Infinity;
    this.rematchClockEnd = Infinity;
    this.peerPresent = true;
    this.peerGraceS = 0;
    this.party = null;
    this.peerHere = this.resumed = false;
    this.sentFrames.length = 0;
    this.unsent = 0;
    this.remoteInput.reset();
    this.snapshots.clear();
  }

  /** Drop the fight buffers but keep the session (a rematch joins a new match id). */
  private clearFight(): void {
    this.start = this.outcome = null;
    this.endReason = null;
    this.found = null;
    this.youAccepted = false;
    this.rematchYes = false;
    this.rematchState = null;
    this.peerPresent = true;
    this.peerGraceS = 0;
    this.party = null;
    this.peerHere = this.resumed = false;
    this.sentFrames.length = 0;
    this.unsent = 0;
    this.inputDigest = new InputDigest();
    this.digestSealed = false;
    this.badSnapshots = 0;
    this.remoteInput.reset();
    this.snapshots.clear();
  }

  /** Joined a match. Quick matches wait for FOUND / ACCEPT. Rooms and rematches say HELLO. */
  private attach(t: NetTransport): void {
    this.transport = t;
    if (this.party) return this.enterRoom(t);
    this.subs.push(
      t.onMessage((op, data) => this.onMessage(op, data)),
      t.onPresence(() => {}),
      t.onRejoin(() => this.onRejoin()),
      t.onClose((reason) => {
        if (this.active) this.end(reason === 'ended' ? 'match_ended' : 'disconnected');
      }),
    );
    if (this.joinKind === 'quick') this.setState('accepting');
    else if (this.state !== 'hosting-room') this.setState('starting');
    this.startDeadline = this.opts.scheduler.now() + (this.opts.startTimeoutMs ?? 30_000);
    this.hello();
  }

  /** In a party's room. No HELLO: that is the player's Ready. */
  private enterRoom(t: NetTransport): void {
    this.startDeadline = this.opts.scheduler.now() + PARTY_WAIT_MS;
    this.nextPing = 0;
    this.setState('party-room');
    this.subs.push(
      t.onPresence(() => this.lookAround()),
      t.onRejoin(() => this.onRejoin()),
      t.onClose((reason) => {
        if (this.active) this.end(reason === 'ended' ? 'match_ended' : 'disconnected');
      }),
    );
    // Last: a START that came with the join is handed over here and now, and it can end this session.
    const off = t.onMessage((op, data) => this.onMessage(op, data));
    if (this.transport !== t) return off();
    this.subs.push(off);
    this.lookAround();
    this.update();
  }

  /** Times the realtime link came back within the grace window. */
  rejoins = 0;

  /**
   * The realtime link came back within the grace window. The match went on without us: our
   * snapshot clock may be off by the outage's change in latency, input we queued before it is
   * stale, and a host's buffer of the guest's frames has a hole. Start those over, ping at once
   * for a fresh RTT, then tell the controller ('rejoin').
   */
  private onRejoin(): void {
    this.rejoins++;
    this.snapshots.resync();
    this.sentFrames.length = 0;
    this.unsent = 0;
    if (this.isHost) this.remoteInput.reset(true);
    this.nextPing = 0;
    this.partyAnswers();
    if (this.party) {
      // To the hub it is a new page, whose player has not said yet that they are ready.
      if (this.state === 'party-room' && this.party.ready) this.hello();
      this.lookAround();
    }
    this.emit('rejoin', undefined);
  }

  private detachTransport(): void {
    for (const u of this.subs) u();
    this.subs = [];
    const t = this.transport;
    this.transport = null;
    t?.close();
  }

  private send(op: number, body: unknown): void {
    this.transport?.send(op, typeof body === 'string' ? body : JSON.stringify(body));
  }

  private onMessage(op: number, data: string): void {
    const now = this.opts.scheduler.now();
    switch (op) {
      case OP.START: {
        const s = asStart(parseJson(data));
        if (!s) return;
        // START begins the match we are still waiting on: the accept window, a room, or the
        // new match joined after REMATCH_STATE started. A replay on a match that already
        // started (including one sitting in the rematch window) is not another fight.
        if (this.state === 'playing' && this.start && s.seat === this.start.seat) {
          // The server re-sends START to a player who rejoins: the same match, so not a new
          // fight, but our clock estimate is from before the outage.
          this.snapshots.resync();
          return;
        }
        if (this.state !== 'accepting' && this.state !== 'starting' && this.state !== 'hosting-room' && this.state !== 'joining-room' && this.state !== 'party-room') return;
        if (this.party && !this.party.ready) {
          // The duel ran before this page came. The host's sim went with its old page.
          if (s.seat === s.hostSeat) return this.end('match_over');
          this.resumed = true;
        }
        const first = this.start === null;
        this.start = s;
        this.remoteInput.takeAll = !!s.record;
        this.startDeadline = Infinity;
        this.setState('playing');
        if (first) this.emit('start', s);
        this.heard?.();
        return;
      }
      case OP.SNAPSHOT: {
        if (this.isHost) return;
        let snap: Snapshot;
        try {
          snap = decodeSnapshot(parseJson(data) as EncodedSnapshot);
        } catch (err) {
          if (err instanceof SnapshotVersionError || err instanceof SnapshotRangeError) this.badSnapshots++;
          return;
        }
        if (this.snapshots.push(snap, now)) this.emit('snapshot', snap);
        return;
      }
      case OP.INPUT: {
        if (!this.isHost) return;
        const m = asInput(parseJson(data));
        if (m) this.remoteInput.push(unpackFrames(m.f));
        return;
      }
      case OP.PEER: {
        const p = asPeer(parseJson(data));
        if (!p || p.seat === this.seat) return;
        this.peerPresent = p.present;
        this.peerGraceS = p.graceS;
        if (!p.present) this.remoteInput.clearHeld();
        this.emit('peer', p);
        return;
      }
      case OP.PING: {
        const p = asPing(parseJson(data));
        if (p) this.rttMs = Math.max(0, now - p.c);
        this.partyAnswers();
        this.heard?.();
        return;
      }
      case OP.OUTCOME: {
        const o = asOutcome(parseJson(data));
        if (!o) return;
        this.outcome = o;
        this.emit('outcome', o);
        // A shutdown, or a peer already gone, does not open a rematch window.
        if (o.status === 'server_shutdown' || !this.peerPresent) {
          this.end(o.status);
          return;
        }
        this.endReason = o.status;
        // A new rematch window: forget the match the last one (if any) moved to, or followRematch
        // would take this window's REMATCH_STATE started for that one and never join.
        this.rematchMatchId = '';
        this.rematchClosing = false;
        this.rematchOpenDeadline = now + 3_000;
        this.rematchClockEnd = Infinity;
        this.setState('rematch');
        return;
      }
      case OP.CANCEL: {
        const c = asCancel(parseJson(data));
        this.end(c?.reason ?? 'cancelled');
        return;
      }
      case OP.FOUND: {
        if (this.state !== 'accepting') return;
        const f = asFound(parseJson(data));
        if (!f) return;
        this.found = f;
        this.emit('found', f);
        return;
      }
      case OP.ACCEPT_END: {
        const m = asAcceptEnd(parseJson(data));
        if (!m) return;
        this.endReason = m.status;
        this.end(m.status, m);
        return;
      }
      case OP.REMATCH_STATE: {
        const m = asRematchState(parseJson(data));
        if (!m) return;
        this.rematchState = m;
        this.rematchOpenDeadline = Infinity;
        if (m.phase === 'open' || m.phase === 'offered') this.rematchClockEnd = now + m.waitS * 1000 + 1_500;
        if (m.phase === 'started') {
          this.rematchClockEnd = Infinity;
          void this.followRematch(m.matchId);
        } else if (m.phase === 'closed') {
          this.rematchClosing = true;
          this.rematchClockEnd = Infinity;
        }
        this.emit('rematch', m);
        if (m.phase === 'closed') this.end(m.reason);
        return;
      }
      default:
        return;
    }
  }

  /** Accept the quick-match window. Private rooms never call this. */
  accept(): void {
    if (this.state !== 'accepting' || this.youAccepted) return;
    this.youAccepted = true;
    this.send(OP.ACCEPT, { v: this.opts.version ?? NET_VERSION, staff: this.opts.staff });
    if (this.found) {
      const accepted: [boolean, boolean] = [...this.found.accepted];
      accepted[this.found.seat] = true;
      this.found = { ...this.found, accepted };
      this.emit('found', this.found);
    }
  }

  /** Decline the quick-match window. The server answers with ACCEPT_END. */
  decline(): void {
    if (this.state !== 'accepting') return;
    this.send(OP.DECLINE, {});
  }

  /** Yes or no to the rematch window. */
  rematch(yes: boolean): void {
    if (this.state !== 'rematch' || this.rematchClosing) return;
    this.send(OP.REMATCH, { yes });
    if (yes) this.rematchYes = true;
    else this.rematchClosing = true;
  }

  /** REMATCH_STATE started: leave the old match and HELLO into the new one. No accept window. */
  private async followRematch(matchId: string): Promise<void> {
    if (this.rematchMatchId) return;
    this.rematchMatchId = matchId;
    this.joinKind = 'direct';
    this.detachTransport();
    this.clearFight();
    this.setState('starting');
    try {
      const t = await this.lobby.joinMatch(matchId);
      if (this.state !== 'starting' || this.rematchMatchId !== matchId) {
        t.close();
        return;
      }
      this.attach(t);
    } catch (err) {
      if (this.active) this.end(errorCode(err));
    }
  }

  /** Call every frame: PINGs, the START timeout, and a local fallback if the rematch clock never closes. */
  update(nowMs = this.opts.scheduler.now()): void {
    if ((this.state === 'starting' || this.state === 'accepting' || this.state === 'party-room') && nowMs > this.startDeadline) {
      this.end(this.state === 'party-room' ? 'join_timeout' : 'start_timeout');
      return;
    }
    if (this.state === 'rematch' && !this.rematchClosing) {
      if (nowMs > this.rematchOpenDeadline || nowMs > this.rematchClockEnd) {
        this.rematchClosing = true;
        const reason = this.rematchState ? 'rematch_timeout' : (this.outcome?.status ?? 'rematch_timeout');
        const closed: RematchStateMsg = { phase: 'closed', reason: 'rematch_timeout', next: 'lobby', waitS: 0 };
        if (!this.rematchState || this.rematchState.phase === 'open' || this.rematchState.phase === 'offered') {
          this.rematchState = closed;
          this.emit('rematch', closed);
        }
        this.end(reason);
        return;
      }
    }
    if ((this.state === 'playing' || this.state === 'starting' || this.state === 'accepting' || this.state === 'rematch' || this.state === 'party-room') && nowMs >= this.nextPing) {
      this.nextPing = nowMs + (this.opts.pingEveryMs ?? 1000);
      this.send(OP.PING, { c: nowMs });
      if (this.party && this.state !== 'rematch' && ++this.party.silent > PARTY_SILENT_PINGS) void this.askPlace(this.party);
    }
  }

  /** The match has answered, or the link is a new one: this page has its place. */
  private partyAnswers(): void {
    if (!this.party) return;
    this.party.silent = 0;
    this.party.asking = null;
  }

  /**
   * The match has not answered for seconds. That is a bad link, which the SDK looks after, or the place went
   * to another page of this player. So the hub is asked something else on the same socket, twice. Its first
   * answer says that our PINGs have reached it. The match answers them a moment later than the hub, and all of
   * it comes in the order in which it was sent: a match that listens to this page is heard before the second one.
   */
  private async askPlace(party: { silent: number; asking: object | null }): Promise<void> {
    if (party.asking) return;
    const mine = (party.asking = {});
    const { scheduler } = this.opts;
    for (let i = 0; i < 2; i++) {
      if (i) await new Promise<void>((done) => scheduler.at(scheduler.now() + PARTY_ASK_AGAIN_MS, done));
      const up = await this.lobby.onlineCount().then(() => true, () => false);
      if (this.party !== party || party.asking !== mine || (this.state !== 'party-room' && this.state !== 'playing')) return;
      if (!up) return this.partyAnswers();
    }
    this.end('place_taken');
  }

  /**
   * Guest: one sampled intent frame per sim tick. Every `inputEveryTicks` ticks an INPUT goes out
   * with the newest frames, the last few repeated for redundancy.
   */
  queueInput(frame: IntentFrame): void {
    if (this.state !== 'playing' || this.isHost) return;
    this.sentFrames.push(frame);
    const per = this.opts.inputFramesPerMessage ?? 4;
    if (this.sentFrames.length > per) this.sentFrames.splice(0, this.sentFrames.length - per);
    if (++this.unsent < (this.opts.inputEveryTicks ?? 2)) return;
    this.flushInput();
  }

  /** Send the queued frames now. The digest counts what went out, up to our RESULT. */
  private flushInput(): void {
    this.unsent = 0;
    if (!this.sentFrames.length) return;
    this.send(OP.INPUT, { t: this.sentFrames[0].tick, f: packFrames(this.sentFrames) });
    if (!this.digestSealed) for (const f of this.sentFrames) this.inputDigest.add(f);
  }

  /** The guest's RESULT went out with the digest: frames sent after it are not in it. */
  private digestSealed = false;

  /** Host: the snapshot for this send tick (already encoded). */
  sendSnapshot(snap: EncodedSnapshot): void {
    if (this.state === 'playing' && this.isHost) this.send(OP.SNAPSHOT, snap);
  }

  /** Host: a round just ended (the server's sanity record). */
  sendRound(msg: RoundMsg): void {
    if (this.state === 'playing' && this.isHost) this.send(OP.ROUND, msg);
  }

  /** Host: the next 60 ticks of the match, for the hub's record. Not queued while the link is down. */
  sendPiece(msg: PieceMsg): void {
    if (this.state === 'playing' && this.isHost) this.send(OP.PIECE, msg);
  }

  /** Both: how the match ended, as this client saw it. The server's OUTCOME follows. */
  sendResult(msg: ResultMsg): void {
    if (this.state !== 'playing') return;
    if (this.isHost) {
      this.send(OP.RESULT, msg);
      return;
    }
    // The guest vouches for its own input (the host's log is checked against it): everything
    // queued goes out first, and the digest covers exactly the frames sent up to here.
    if (this.unsent > 0) this.flushInput();
    this.digestSealed = true;
    this.send(OP.RESULT, { ...msg, inputs: this.inputDigest.value });
  }

  forfeit(): void {
    if (this.state === 'playing') this.send(OP.FORFEIT, {});
  }

  /** Host: the match's input log, chunked for the socket (OP.LOG), for the referee's replay. */
  sendLog(chunks: readonly string[]): void {
    for (const c of chunks) this.send(OP.LOG, { c });
  }

  /**
   * Back out. Searching removes the matchmaker ticket. The accept window sends DECLINE.
   * A rematch window sends No. Mid-fight still just leaves, which the server forfeits.
   */
  leave(): void {
    if (this.state === 'searching') this.lobby.cancel();
    if (this.state === 'accepting') this.send(OP.DECLINE, {});
    if (this.state === 'rematch' && !this.rematchClosing) this.send(OP.REMATCH, { yes: false });
    if (this.active) this.end('left');
  }

  private end(reason: string, acceptEnd?: AcceptEndMsg): void {
    if (this.state === 'ended') return;
    // The rematch window (or the rematch's join, before its START) ends some other way than its own
    // close: a lost link, a CANCEL, a failed join or START timeout. Close it as update()'s local
    // timeout does, or the results keep a "Rematch?" offer that can no longer happen. Leaving on
    // purpose ('left') is the player's own navigation and needs no notice.
    const inRematch = (this.state === 'rematch' || (this.state === 'starting' && this.rematchMatchId !== '')) && !this.rematchClosing && reason !== 'left';
    this.endReason = reason;
    this.detachTransport();
    this.setState('ended');
    this.heard?.();
    if (acceptEnd) this.emit('acceptEnd', acceptEnd);
    else if (!this.outcome) this.emit('cancel', reason);
    if (inRematch && this.rematchState?.phase !== 'closed') {
      const closed: RematchStateMsg = { phase: 'closed', reason: 'rematch_timeout', next: 'lobby', waitS: 0 };
      this.rematchState = closed;
      this.emit('rematch', closed);
    }
  }
}

/** An error with a code of its own, as the SDK's are (`HubSdkError`; this file does not load the SDK). */
function coded(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

function errorCode(err: unknown): string {
  const raw = (err as { code?: unknown })?.code ?? (err instanceof Error ? err.message : String(err));
  const m = /^(?:Error: )?([a-z0-9_:.-]+)/i.exec(String(raw));
  return m ? m[1] : 'error';
}
