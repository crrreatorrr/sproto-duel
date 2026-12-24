/**
 * Whole online duels in memory, for the tests of the check file: two real OnlineSessions over the
 * stand-in hub, the host's real OnlineController with a real sim, both seats played by the sim's test
 * bots, and lines with latency, jitter, stalls, lost input and broken connections.
 *
 * The files that use this mock '../net/snapshot' and encodeSnapshot (check.test.ts): the pictures the
 * guest draws are not part of these tests, only the match phase it reads from them.
 */
import { events } from '../../core/events';
import type { Game } from '../../core/Game';
import type { Match } from '../../core/Match';
import { sampleSimInput, simPressCounters } from '../../core/simInput';
import { FakeArenaServer } from '../../net/FakeArenaServer';
import { applyIntentFrame, type IntentFrame } from '../../net/intent';
import { OnlineController } from '../../net/OnlineController';
import { OnlineSession, type OnlineLobby } from '../../net/OnlineSession';
import { OP, type OutcomeMsg, type ResultMsg, type StartMsg } from '../../net/protocol';
import { ManualScheduler, seededRandom, type LinkOptions, type LoopbackTransport, type NetPeer, type NetTransport } from '../../net/transport';
import { AIM_DIST, moveVector } from '../../sim-core/wizard';
import { ONE, SimWorld, type SimInput, type SimWizard } from '../../sim-core';
import { BUSY, Bot, type BotStyle } from '../../sim-core/testing/bot';
import { WizardIntent, type Wizard } from '../../wizard/Wizard';
import type { DuelRecord } from '../record';

const STEP = 1000 / 60;

export interface Line {
  /** One way, ms; every message takes up to `jitterMs` more. Order is kept, as on a socket. */
  latencyMs: number;
  jitterMs?: number;
  /** Once in every `stallEveryMs` nothing moves for up to `stallMs`, then all of it arrives at once. */
  stallEveryMs?: number;
  stallMs?: number;
}

export interface DuelOptions {
  seed?: number;
  hostSeat?: 0 | 1;
  /** How each seat plays, by seat. */
  styles?: [BotStyle | BotStyle[], BotStyle | BotStyle[]];
  host?: Line;
  guest?: Line;
  /** Share of the guest's INPUTs that never reach the hub. */
  inputLoss?: number;
  /** `[from, for]` in ms after START: a seat's connection is gone and comes back. */
  hostBreaks?: [number, number][];
  guestBreaks?: [number, number][];
  /** `[from, for]` in ms after START: the host's tab is hidden, its game stands still. */
  hostPauses?: [number, number][];
  /** Frames a second on the host's screen (60). */
  hostFps?: number;
  /** An older hub: records nothing and knows no OP.PIECE. */
  oldHub?: boolean;
  /** Matches in a row, by rematch (1), and whether the other page hosts the next one. */
  matches?: number;
  swapHosts?: boolean;
  /** Change or drop (null) what a page sends. */
  hostSends?: (op: number, data: string, sinceStartMs: number) => string | null;
  guestSends?: (op: number, data: string, sinceStartMs: number) => string | null;
  /** Change or drop (null) what reaches the host's page: a page that does not play what the hub passed on. */
  hostGets?: (op: number, data: string, sinceStartMs: number) => string | null;
  /** The guest's page reports this instead of what it saw (null: nothing). */
  guestResult?: (seen: ResultMsg) => ResultMsg | null;
}

export interface PlayedMatch {
  start: StartMsg;
  world: SimWorld;
  outcome: OutcomeMsg | null;
  /** Bytes of OP.PIECE text sent, and the longest. */
  pieces: { count: number; bytes: number; longest: number };
  /** Every opcode the host's page sent, in order, and when (ms after START). */
  hostOps: [op: number, ms: number][];
}
export interface PlayedDuel {
  matches: PlayedMatch[];
  records: DuelRecord[];
  server: FakeArenaServer;
  /** Messages the hub dropped because one player sent too many in a tick. */
  dropped: number;
}

/** A line's delays as LinkOptions, read again for every message. */
function linkOf(line: Line, clock: ManualScheduler, random: () => number): LinkOptions {
  const every = line.stallEveryMs ?? 0;
  const stalls: [number, number][] = [];
  const stallLeft = (): number => {
    if (!every) return 0;
    const now = clock.now(), k = Math.floor(now / every);
    while (stalls.length <= k) {
      const length = random() * (line.stallMs ?? 0);
      const from = stalls.length * every + random() * Math.max(0, every - length);
      stalls.push([from, from + length]);
    }
    return now >= stalls[k][0] && now < stalls[k][1] ? stalls[k][1] - now : 0;
  };
  return { get latencyMs() { return line.latencyMs + stallLeft(); }, jitterMs: line.jitterMs, random };
}

/** What the hub SDK's match handle does over a socket that can break: rejoin, and queue what must arrive. */
class PageLink implements NetTransport {
  private readonly message: ((op: number, data: string, sender: NetPeer | null) => void)[] = [];
  private readonly rejoin: (() => void)[] = [];
  private readonly closed: ((reason: string) => void)[] = [];
  private end: LoopbackTransport | null = null;
  private queue: [number, string][] = [];

  constructor(
    end: NetTransport,
    private readonly change: (op: number, data: string) => string | null,
    private readonly gets: (op: number, data: string) => string | null,
  ) {
    this.use(end);
  }
  private use(end: NetTransport): void {
    this.end = end as LoopbackTransport;
    end.onMessage((op, data, sender) => {
      const text = this.end === end ? this.gets(op, data) : null;
      if (text !== null) for (const fn of [...this.message]) fn(op, text, sender);
    });
    end.onClose((reason) => { if (this.end === end) for (const fn of [...this.closed]) fn(reason); });
  }
  send(op: number, data: string): void {
    const text = this.change(op, data);
    if (text === null) return;
    if (this.end) this.end.send(op, text);
    else if (op === OP.ROUND || op === OP.RESULT || op === OP.LOG) this.queue.push([op, text]);
  }
  /** The socket breaks: the hub sees the player leave. */
  cut(who: NetPeer): void {
    const server = this.end?.peer;
    this.end = null;
    server?.emitPresence({ joins: [], leaves: [who] });
  }
  /** Back in the match over a new socket. */
  back(end: NetTransport | null): void {
    if (!end) return;
    this.use(end);
    for (const fn of [...this.rejoin]) fn();
    for (const [op, text] of this.queue) this.end!.send(op, text);
    this.queue = [];
  }
  onMessage(fn: (op: number, data: string, sender: NetPeer | null) => void) { this.message.push(fn); return () => void this.message.splice(this.message.indexOf(fn), 1); }
  onPresence() { return () => {}; }
  onRejoin(fn: () => void) { this.rejoin.push(fn); return () => void this.rejoin.splice(this.rejoin.indexOf(fn), 1); }
  onClose(fn: (reason: string) => void) { this.closed.push(fn); return () => void this.closed.splice(this.closed.indexOf(fn), 1); }
  close(): void { this.end?.close(); }
}

/** What a page would sample of a bot's `input`: the same wishes at the finer steps of an intent frame. */
export function frameOf(input: SimInput, w: SimWizard, tick: number, random: () => number): IntentFrame {
  const move = { x: 0, y: 0, z: 0 };
  moveVector(input.move, move);
  const yaw = ((input.aimYaw + random() - 0.5) / 1024) * Math.PI * 2, pitch = ((input.aimPitch + random() - 0.5) / 1024) * Math.PI * 2;
  const far = AIM_DIST[input.aimDist] / ONE;
  const cm = (v: number) => Math.round(v * 100);
  return {
    tick,
    mx: Math.round((move.x / ONE) * 127), mz: Math.round((move.z / ONE) * 127),
    facing: Math.round((yaw / (Math.PI * 2)) * 65536) & 0xffff,
    aim: [cm(w.pos.x / ONE + Math.sin(yaw) * Math.cos(pitch) * far), cm((w.pos.y + w.chestY) / ONE + Math.sin(pitch) * far), cm(w.pos.z / ONE + Math.cos(yaw) * Math.cos(pitch) * far)],
    held: input.held, press: input.press,
  };
}

/** The parts of Game, Match and SimDriver that the host's OnlineController works with. */
class HostGame {
  readonly player = seatWizard(0);
  readonly enemy = seatWizard(1);
  readonly match = { phase: 'intro', wins: [0, 0], roundWinners: [] as unknown[] };
  readonly controllers: ({ kind: string; tick?(dt: number, tick: number): void } | null)[] = [null, null];
  readonly replicaHooks: unknown[] = [];
  readonly spells = { pool: { releaseAll() {} } };
  readonly arena = { theme: 'moonlit' };
  role = 'local';
  simSeats: Wizard[] | null = null;
  simSeed: number | null = null;
  simStaffs: (string | null)[] | null = null;
  enemyController: unknown = null;
  fixedTimeScale = false;
  simTick = 0;
  sim: { world: SimWorld; inputs: (SimInput | null)[]; over: boolean; log(): object } | null = null;
  private hooks: ((dt: number) => void)[] = [];
  private counters = [simPressCounters(), simPressCounters()];
  private rounds = 0;

  onTick(fn: (dt: number) => void): void { this.hooks.push(fn); }
  offTick(fn: (dt: number) => void): void { this.hooks = this.hooks.filter((h) => h !== fn); }

  /** Match.startSimMatch and SimDriver's constructor. */
  startMatch(): void {
    const world = new SimWorld({ seed: this.simSeed!, rules: 'online', arena: 'moonlit', staffs: this.simStaffs! });
    this.sim = { world, inputs: [null, null, null], get over() { return world.over; }, log: () => ({ schema: 1 }) };
    this.simSeats!.forEach((w, s) => Object.assign(this.counters[s], w.intent.presses));
    this.rounds = 0;
    Object.assign(this.match, { phase: 'intro', wins: [0, 0], roundWinners: [] });
  }

  /** Game.tick, for a host in a sim match. */
  tick(bot: Bot, random: () => number): void {
    const sim = this.sim!, world = sim.world, seats = this.simSeats!;
    this.simTick++;
    if (!world.over) applyIntentFrame(frameOf(bot.input(world), world.wizards[bot.seat], 0, random), this.player.intent, this.player.aimPoint);
    for (const c of this.controllers) if (c && c.kind !== 'local') c.tick?.(1 / 60, this.simTick);
    if (!world.over) {
      for (let s = 0; s < 2; s++) sim.inputs[s] = sampleSimInput(seats[s].intent, seats[s].aimPoint, this.counters[s], world.wizards[s]);
      world.step(sim.inputs);
      world.events.list.length = 0;
      const m = world.match, by = (seat: number) => seats[seat] ?? null;
      this.match.phase = m.phase;
      seats.forEach((w, s) => (this.match.wins[w.side] = m.wins[s]));
      if (m.roundWinners.length > this.rounds) {
        this.rounds = m.roundWinners.length;
        events.emit('roundEnd', { winner: by(m.lastWinner), reason: m.lastReason as 'ko' | 'time' });
      }
      if (world.over) events.emit('matchEnd', { winner: by(m.winner) });
    }
    for (const fn of [...this.hooks]) fn(1 / 60);
  }
}

function seatWizard(side: 0 | 1): Wizard {
  const aimPoint = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { Object.assign(this, { x, y, z }); } };
  return { side, intent: new WizardIntent(), aimPoint } as unknown as Wizard;
}

const settle = () => new Promise((r) => setTimeout(r, 0));

export async function playDuel(o: DuelOptions = {}): Promise<PlayedDuel> {
  const seed = o.seed ?? 1, random = seededRandom(seed * 7919);
  const clock = new ManualScheduler();
  const server = new FakeArenaServer(clock);
  server.record = !o.oldHub;
  server.messagesPerTick = 4;
  server.seed = seed;
  server.nextHostSeat = o.hostSeat ?? 0;
  const users: NetPeer[] = [{ userId: 'u0', username: 'P0' }, { userId: 'u1', username: 'P1' }];
  const matches: PlayedMatch[] = [];
  let dropped = 0, startedAt = Infinity;
  const since = () => clock.now() - startedAt;
  const hostSeat = () => server.nextHostSeat as number;
  const lines = (seat: number) => (seat === hostSeat() ? o.host : o.guest) ?? { latencyMs: 40 };
  const links: LinkOptions[] = [], pages: (PageLink | null)[] = [null, null];

  const change = (seat: number) => (op: number, data: string): string | null => {
    const isHost = seat === hostSeat();
    if (op === OP.INPUT && random() < (o.inputLoss ?? 0)) return null;
    const own = isHost ? o.hostSends : o.guestSends;
    const text = own ? own(op, data, since()) : data;
    const m = matches[matches.length - 1];
    if (isHost && m && text !== null) {
      m.hostOps.push([op, since()]);
      if (op === OP.PIECE) Object.assign(m.pieces, { count: m.pieces.count + 1, bytes: m.pieces.bytes + text.length, longest: Math.max(m.pieces.longest, text.length) });
    }
    return text;
  };
  /** FakeArenaServer's lobby, each player over a line of its own. */
  const lobbyOf = (seat: number): OnlineLobby => {
    const lobby = server.lobby(users[seat]);
    const over = <T>(open: () => Promise<T>): Promise<T> => {
      (server as { link: LinkOptions }).link = links[seat] ??= linkOf(lines(seat), clock, seededRandom(seed * 31 + seat));
      return open();
    };
    const page = (t: NetTransport) => (pages[seat] = new PageLink(t, change(seat), (op, data) => (o.hostGets && seat === hostSeat() ? o.hostGets(op, data, since()) : data)));
    return {
      ...lobby,
      createRoom: () => over(async () => { const r = await lobby.createRoom(); return { code: r.code, transport: page(r.transport) }; }),
      joinRoom: (code) => over(async () => page(await lobby.joinRoom(code))),
      joinMatch: (id) => over(async () => page(await lobby.joinMatch(id))),
    };
  };
  const sessions = [0, 1].map((seat) => new OnlineSession(lobbyOf(seat), {
    scheduler: clock, staff: seat ? 'duel_staff_moonward' : 'duel_staff_nobu', inputDelayTicks: 2, maxInputLagTicks: 30, interpDelayMs: 100, extrapolateMaxMs: 150, tickMs: STEP,
  }));

  // ---- the two pages
  let game: HostGame, ctl: OnlineController | null = null, bots: Bot[] = [];
  let guestTick = 400 + Math.floor(random() * 5000), guestSeen: string[] = [];
  const breaks: { seat: number; from: number; to: number; cut: boolean; back: boolean }[] = [];
  const begin = (seat: number, start: StartMsg) => {
    if (start.seat !== start.hostSeat) {
      guestSeen = [];
      return;
    }
    game ??= new HostGame();
    const g = game as unknown as Game;
    startedAt = clock.now();
    ctl = new OnlineController(g, game.match as unknown as Match, sessions[seat], clock);
    ctl.begin(start);
    game.startMatch();
    const styles = o.styles ?? [BUSY, BUSY];
    bots = [0, 1].map((s) => new Bot(seed * 1000 + matches.length * 10 + s, s, styles[s]));
    matches.push({ start, world: game.sim!.world, outcome: null, pieces: { count: 0, bytes: 0, longest: 0 }, hostOps: [] });
    breaks.length = 0;
    for (const [from, len] of o.hostBreaks ?? []) breaks.push({ seat, from, to: from + len, cut: false, back: false });
    for (const [from, len] of o.guestBreaks ?? []) breaks.push({ seat: 1 - seat, from, to: from + len, cut: false, back: false });
  };
  sessions.forEach((s, seat) => {
    s.on('start', (start) => begin(seat, start));
    s.on('outcome', (out) => {
      if (!s.isHost) return;
      matches[matches.length - 1].outcome = out;
      ctl?.stop();
      dropped += server.matches[0]?.relayed.dropped ?? 0;
      startedAt = Infinity;
      if (o.swapHosts) server.nextHostSeat = (1 - hostSeat()) as 0 | 1;
    });
    s.on('rematch', (m) => {
      if (m.phase !== 'open') return;
      s.rematch(matches.length < (o.matches ?? 1));
    });
  });
  /** The guest's page reads the end of the match from the snapshots. */
  const guestReads = (s: OnlineSession, data: string) => {
    const snap = JSON.parse(data) as { match?: { phase: string; wins: [number, number]; rounds: number; winner: number } };
    if (snap.match?.phase !== 'matchEnd' || guestSeen.length) return;
    guestSeen.push('matchEnd');
    const { wins, rounds, winner } = snap.match;
    const seen: ResultMsg = { winnerSeat: winner === 0 || winner === 1 ? winner : null, wins, rounds };
    const says = o.guestResult ? o.guestResult(seen) : seen;
    if (says) s.sendResult(says);
  };

  let lastFrame = 0, owed = 0;
  const hostFrame = () => {
    clock.at(clock.now() + 1000 / (o.hostFps ?? 60), hostFrame);
    const paused = (o.hostPauses ?? []).some(([from, len]) => since() >= from && since() < from + len);
    if (paused) return;
    const real = Math.min(100, clock.now() - lastFrame);
    lastFrame = clock.now();
    ctl?.frame();
    if (!ctl?.active || !game?.sim) return;
    owed += real;
    let steps = 0;
    while (owed >= STEP && steps++ < 4) {
      owed -= STEP;
      game.tick(bots[hostSeat()], random);
    }
    if (steps >= 4) owed = 0;
  };
  const guestFrame = () => {
    clock.at(clock.now() + STEP, guestFrame);
    const seat = 1 - hostSeat(), s = sessions[seat];
    guestTick++;
    if (s.state === 'playing' && !s.isHost && game?.sim && bots.length) {
      const world = game.sim.world;
      s.queueInput(frameOf(bots[seat].input(world), world.wizards[seat], guestTick, random));
    }
    for (const x of sessions) x.update();
    for (const b of breaks) {
      if (!b.cut && since() >= b.from) { b.cut = true; pages[b.seat]!.cut(users[b.seat]); }
      if (b.cut && !b.back && since() >= b.to) { b.back = true; pages[b.seat]!.back(server.matches[0]?.connect(users[b.seat], links[b.seat]) ?? null); }
    }
  };

  const code = await sessions[0].createRoom();
  await sessions[1].joinRoom(code!);
  for (let seat = 0; seat < 2; seat++) tap(sessions[seat], (op, data) => { if (op === OP.SNAPSHOT && !sessions[seat].isHost) guestReads(sessions[seat], data); });
  // The two pages' frames do not fall together.
  clock.at(1, hostFrame);
  clock.at(1 + random() * STEP, guestFrame);
  for (let ms = 0; ms < 700_000 * (o.matches ?? 1); ms += 250) {
    clock.advance(250);
    if (sessions.every((s) => s.state === 'ended')) break;
    // A rematch joins over promises.
    if (sessions.some((s) => s.state === 'starting' || s.state === 'rematch')) await settle();
  }
  ctl = ctl as OnlineController | null;
  ctl?.stop();
  return { matches, records: server.records, server, dropped };
}

/** See every message a session gets, whichever match it is in. */
function tap(s: OnlineSession, fn: (op: number, data: string) => void): void {
  const own = s as unknown as { onMessage(op: number, data: string): void };
  const real = own.onMessage.bind(s);
  own.onMessage = (op, data) => {
    real(op, data);
    fn(op, data);
  };
}
