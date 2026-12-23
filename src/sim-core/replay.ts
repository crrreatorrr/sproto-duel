/**
 * Re-run a match from its input log (the hub's `DuelSim.replay`, or `startReplay` and `stepReplay` to
 * spread it over many short calls), and record one (the game). Replaying is pure and never throws:
 * anything wrong comes back as `ok: false` with an `error`.
 */
import { Hasher } from './hash';
import { Base64Decoder, LOG_SCHEMA, SeatReader, SeatWriter, type DuelLog } from './log';
import { isRulesId } from './rules';
import { staffStats } from './staffs';
import { simVersion } from './version';
import { SimWorld, isDifficulty, type SimSetup } from './world';
import type { SimInput } from './wizard';
import { isArenaId, type ArenaId } from './arena';
import { bossArena, isBossId } from './bosses';
import { REWARDS } from './rewards';

/** Longest log accepted: 45 minutes of ticks (a Boss Gauntlet fight's safety cap is 35). */
export const MAX_TICKS = 60 * 60 * 45;
/** Most mid-fight god-mode toggles one log may hold. */
export const MAX_GOD_TOGGLES = 256;

export interface ReplayResult {
  ok: boolean;
  error?: string;
  simVersion: string;
  winnerSeat: 0 | 1 | null;
  wins: [number, number];
  rounds: number;
  ticks: number;
  bossId?: string;
  endHash: string;
  /** Additive: how the match ended ('ko', 'time', 'forfeit'), '' when it did not finish. */
  endReason: string;
  /** Additive, boss fights only: stage checkpoints the player used (0..2). */
  checkpoints?: number;
}

export interface ReplayOptions {
  /** Tests and golden runs from source: accept any simVersion. The bundle never sets it. */
  anyVersion?: boolean;
}

/** The arena a log's rules play in (duels: the moonlit arena; bosses pick theirs in A5). */
export function arenaFor(rules: string, bossId: string | null | undefined): ArenaId {
  return rules === 'gauntlet' && bossId ? bossArena(bossId) : 'moonlit';
}

function emptyHash(): string {
  return new Hasher().str('empty').hex();
}

function fail(error: string, world: SimWorld | null): ReplayResult {
  const r = world ? summarize(world) : { ok: false, simVersion: simVersion(), winnerSeat: null, wins: [0, 0] as [number, number], rounds: 0, ticks: 0, endHash: emptyHash(), endReason: '' };
  r.ok = false;
  r.error = error;
  return r;
}

function summarize(w: SimWorld): ReplayResult {
  const m = w.match;
  const r: ReplayResult = {
    ok: true,
    simVersion: simVersion(),
    winnerSeat: m.phase === 'matchEnd' && (m.winner === 0 || m.winner === 1) ? (m.winner as 0 | 1) : null,
    wins: [m.wins[0], m.wins[1]],
    rounds: m.roundWinners.length,
    ticks: w.tick,
    endHash: w.hash(),
    endReason: m.phase !== 'matchEnd' ? '' : m.forfeit >= 0 ? 'forfeit' : m.lastReason,
  };
  if (w.setup.bossId) {
    r.bossId = w.setup.bossId;
    r.checkpoints = w.checkpoints;
  }
  return r;
}

const isArray = (x: unknown): x is unknown[] => Object.prototype.toString.call(x) === '[object Array]';
const isInt = (x: unknown): x is number => typeof x === 'number' && isFinite(x) && Math.floor(x) === x;

/** Validate a log's header and build the world it describes; a string is an error. */
export function setupFromLog(log: DuelLog): SimSetup | string {
  if (!log || typeof log !== 'object') return 'log is not an object';
  if (log.schema !== LOG_SCHEMA) return 'unsupported schema';
  // The sim's generator takes 32 bits: a wider seed would wrap onto another one's match.
  if (!isInt(log.seed) || log.seed !== (log.seed | 0)) return 'seed must be a 32-bit integer';
  if (!isRulesId(log.rules)) return 'unknown rules';
  if (!isArray(log.staffs) || log.staffs.length !== 2) return 'staffs must list two seats';
  for (let i = 0; i < 2; i++) {
    const s = log.staffs[i];
    if (s !== null && (typeof s !== 'string' || !staffStats(s))) return 'unknown staff';
  }
  if (log.rules === 'gauntlet') {
    if (!isBossId(log.bossId)) return 'unknown bossId';
  } else if (log.bossId !== undefined && log.bossId !== null) return 'bossId outside a boss fight';
  if (log.godMode !== undefined && typeof log.godMode !== 'boolean') return 'godMode must be a boolean';
  const learned: string[] = [];
  if (log.learned !== undefined && log.learned !== null) {
    if (!isArray(log.learned)) return 'learned must be a list';
    for (let i = 0; i < log.learned.length; i++) {
      const id = log.learned[i];
      if (typeof id !== 'string' || (REWARDS as readonly string[]).indexOf(id) < 0 || learned.indexOf(id) >= 0) return 'bad learned spell';
      learned.push(id);
    }
  }
  if (log.difficulty !== undefined && log.difficulty !== null) {
    if (log.rules !== 'quick') return 'difficulty outside a Quick Duel';
    if (!isDifficulty(log.difficulty)) return 'unknown difficulty';
  }
  const arena = arenaFor(log.rules, log.bossId);
  if (!isArenaId(arena)) return 'unknown arena';
  const setup: SimSetup = { seed: log.seed | 0, rules: log.rules, arena, staffs: [log.staffs[0], log.staffs[1]], bossId: log.bossId || null, learned, godMode: !!log.godMode };
  if (isDifficulty(log.difficulty)) setup.difficulty = log.difficulty;
  return setup;
}

/** What one `stepReplay` call says: still going (`tick` of `ticks` simulated so far), or the result. */
export type ReplayStep = { done: false; tick: number; ticks: number } | { done: true; result: ReplayResult };

/** Groups of 4 base64 characters decoded for one tick of budget (on goja they cost a bit less than a tick). */
const QUADS_PER_TICK = 32;

/**
 * A step budget as a whole number of ticks. Anything that is not a finite number of at least 1
 * (0, negative, NaN, Infinity, missing...) counts as 1: every call moves on, so a loop always ends,
 * and a broken budget never runs a whole fight in one call.
 */
function budgetOf(maxTicks: unknown): number {
  return typeof maxTicks === 'number' && isFinite(maxTicks) && maxTicks >= 1 ? Math.floor(maxTicks) : 1;
}

/**
 * A replay in progress: `startReplay` makes one, `stepReplay` moves it on. It holds the live sim, so
 * it stays in the JS VM that made it. It copies what it needs from the log, which may change or go
 * away between steps.
 */
export class ReplayRun {
  private world: SimWorld | null = null;
  private seats: number[] = [];
  /** Per input seat: its stream being decoded, then its reader. */
  private streams: Base64Decoder[] = [];
  private readers: SeatReader[] = [];
  private readonly frames: (SimInput | null)[] = [null, null, null];
  private tick = 0;
  private ticks = 0;
  private forfeit: { tick: number; seat: number } | null = null;
  private toggles: { tick: number; on: boolean }[] = [];
  private nextToggle = 0;
  /** What is wrong with the forfeit or the toggles: reported once the streams have decoded. */
  private extrasError = '';
  private claimed: DuelLog['claimed'];
  /** Set when the replay ends, and kept: later steps return it again. */
  private result: ReplayResult | null = null;
  /** A part is running. Still set when the next one starts: the host stopped the VM in the middle of a tick. */
  private busy = false;

  constructor(log: DuelLog, opts?: ReplayOptions) {
    this.guard(() => this.begin(log, opts));
  }

  /** Simulate at most `maxTicks` more ticks. */
  step(maxTicks: number): ReplayStep {
    if (!this.result) this.guard(() => this.advance(budgetOf(maxTicks)));
    return this.result ? { done: true, result: this.result } : { done: false, tick: this.tick, ticks: this.ticks };
  }

  /** Run one part of the replay: a result (or a crash) ends it and lets go of the sim. */
  private guard(part: () => ReplayResult | null): void {
    try {
      if (this.busy) this.result = fail('replay was interrupted', null);
      else {
        this.busy = true;
        this.result = part();
        this.busy = false;
      }
    } catch (e) {
      this.result = fail('replay crashed: ' + String(e && (e as Error).message ? (e as Error).message : e), this.world);
    }
    if (this.result) {
      this.world = null;
      this.streams = [];
      this.readers = [];
    }
  }

  /** Check the header, build the world and copy the rest of the log. */
  private begin(log: DuelLog, opts?: ReplayOptions): ReplayResult | null {
    if (!log || typeof log !== 'object') return fail('log is not an object', null);
    if (!(opts && opts.anyVersion) && log.simVersion !== simVersion()) return fail('simVersion mismatch', null);
    const setup = setupFromLog(log);
    if (typeof setup === 'string') return fail(setup, null);
    if (!isInt(log.ticks) || log.ticks < 1 || log.ticks > MAX_TICKS) return fail('bad ticks', null);
    this.ticks = log.ticks;
    const world = (this.world = new SimWorld(setup));
    world.events.enabled = false;
    const seats = (this.seats = world.inputSeats());
    if (!isArray(log.inputs) || log.inputs.length !== seats.length) return fail('inputs must list ' + seats.length + ' seat streams', world);
    for (let i = 0; i < seats.length; i++) this.streams.push(new Base64Decoder(log.inputs[i]));
    this.extrasError = this.copyExtras(log);
    const c = log.claimed;
    if (c && typeof c === 'object') {
      this.claimed = { winnerSeat: c.winnerSeat, wins: isArray(c.wins) ? [c.wins[0], c.wins[1]] : undefined, rounds: c.rounds, ticks: c.ticks, bossId: c.bossId };
    }
    return null;
  }

  /** Copy and check the forfeit and the god-mode toggles; returns what is wrong with them, or ''. */
  private copyExtras(log: DuelLog): string {
    const ff = log.forfeit;
    if (ff !== undefined && ff !== null) {
      this.forfeit = { tick: ff.tick, seat: ff.seat };
      if (!isInt(ff.tick) || ff.tick < 0 || ff.tick > this.ticks || (ff.seat !== 0 && ff.seat !== 1)) return 'bad forfeit';
      // Only people leave: a CPU rival or boss "forfeiting" would be a free win.
      if (this.seats.indexOf(ff.seat) < 0) return 'a CPU seat cannot forfeit';
    }
    const gt = log.godToggles;
    if (gt === undefined || gt === null) return '';
    if (!isArray(gt) || gt.length > MAX_GOD_TOGGLES) return 'bad godToggles';
    for (let i = 0; i < gt.length; i++) {
      const g = gt[i];
      if (!g || typeof g !== 'object' || !isInt(g.tick) || g.tick < 0 || g.tick >= this.ticks || typeof g.on !== 'boolean' || (i > 0 && g.tick < gt[i - 1].tick)) return 'bad godToggles';
      this.toggles.push({ tick: g.tick, on: g.on });
    }
    return '';
  }

  /** Spend up to `budget` ticks: first on decoding what is left of the streams, then on the fight. */
  private advance(budget: number): ReplayResult | null {
    const world = this.world!, seats = this.seats, readers = this.readers, frames = this.frames, ff = this.forfeit;
    let left = budget;
    while (readers.length < seats.length) {
      if (left <= 0) return null;
      const d = this.streams[readers.length];
      left -= Math.ceil(d.decode(left * QUADS_PER_TICK) / QUADS_PER_TICK);
      if (d.bad) return fail('bad base64 in seat ' + readers.length, world);
      if (!d.done) return null;
      readers.push(new SeatReader(d.out));
      if (readers.length === seats.length && this.extrasError) return fail(this.extrasError, world);
    }
    while (this.tick < this.ticks) {
      const t = this.tick;
      while (this.nextToggle < this.toggles.length && this.toggles[this.nextToggle].tick === t) world.setGodMode(this.toggles[this.nextToggle++].on);
      if (ff && ff.tick === t) {
        world.forfeit(ff.seat);
        break;
      }
      if (left-- <= 0) return null;
      if (world.over) return fail('log continues after the match ended', world);
      for (let i = 0; i < seats.length; i++) {
        const f = readers[i].next();
        if (!f) return fail('seat ' + seats[i] + ': ' + readers[i].error + ' at tick ' + t, world);
        frames[seats[i]] = f;
      }
      world.step(frames);
      this.tick++;
      for (let i = 0; i < seats.length; i++) {
        const w = world.wizards[seats[i]];
        const f = frames[seats[i]]!;
        if (w.missingInput) return fail('seat ' + seats[i] + ': facing or aim missing at tick ' + t, world);
        if ((!f.noFacing && !w.facingRead) || (!f.noAim && !w.aimRead)) return fail('seat ' + seats[i] + ': unused facing or aim at tick ' + t, world);
      }
    }
    return this.finish(world);
  }

  /** Every logged tick has run: the last checks, and the claimed result against the real one. */
  private finish(world: SimWorld): ReplayResult {
    const ff = this.forfeit;
    if (ff && ff.tick === this.ticks && !world.over) world.forfeit(ff.seat);
    for (let i = 0; i < this.readers.length; i++) if (this.readers[i].leftover) return fail('seat ' + this.seats[i] + ': input continues past the last tick', world);
    if (!world.over) return fail('match did not finish', world);
    const r = summarize(world);
    const c = this.claimed;
    if (c) {
      if (c.winnerSeat !== undefined && c.winnerSeat !== r.winnerSeat) return withError(r, 'claimed winnerSeat differs');
      if (c.wins && (c.wins[0] !== r.wins[0] || c.wins[1] !== r.wins[1])) return withError(r, 'claimed wins differ');
      if (c.rounds !== undefined && c.rounds !== r.rounds) return withError(r, 'claimed rounds differ');
      if (c.ticks !== undefined && c.ticks !== r.ticks) return withError(r, 'claimed ticks differ');
      if (c.bossId !== undefined && c.bossId !== null && c.bossId !== r.bossId) return withError(r, 'claimed bossId differs');
    }
    return r;
  }
}

/**
 * Start re-running `log` in slices: `stepReplay` does the work. This only checks the header, copies
 * what it needs and builds the world, whatever the log's length. Never throws.
 */
export function startReplay(log: DuelLog, opts?: ReplayOptions): ReplayRun {
  return new ReplayRun(log, opts);
}

/**
 * Simulate at most `maxTicks` more ticks of `run` (budgetOf says what a bad budget does). The slice
 * sizes never change the result, and stepping a finished run returns its result again. Never throws.
 */
export function stepReplay(run: ReplayRun, maxTicks: number): ReplayStep {
  if (!(run instanceof ReplayRun)) return { done: true, result: fail('not a replay run', null) };
  return run.step(maxTicks);
}

/** Re-run `log` in one go: the same run, stepped to its end. Never throws. */
export function replay(log: DuelLog, opts?: ReplayOptions): ReplayResult {
  const run = startReplay(log, opts);
  for (;;) {
    const s = run.step(MAX_TICKS);
    if (s.done) return s.result;
  }
}

function withError(r: ReplayResult, error: string): ReplayResult {
  r.ok = false;
  r.error = error;
  return r;
}

/**
 * Records a match as it is played: call `frame` with each input seat's input before `world.step`,
 * then `after()` once the step ran. `log()` builds the DuelLog.
 */
export class LogRecorder {
  private readonly writers: SeatWriter[] = [];
  private readonly pending: (SimInput | null)[] = [];
  private forfeit: { tick: number; seat: number } | null = null;
  private readonly godToggles: { tick: number; on: boolean }[] = [];
  ticks = 0;

  constructor(private readonly world: SimWorld) {
    for (let i = 0; i < world.inputSeats().length; i++) this.writers.push(new SeatWriter());
  }

  /** This tick's input for input seat number `i` (index into world.inputSeats()). */
  frame(i: number, input: SimInput): void {
    this.pending[i] = input;
  }

  /** The step ran: write what each seat pressed and what the sim read. */
  after(): void {
    const seats = this.world.inputSeats();
    for (let i = 0; i < seats.length; i++) {
      const w = this.world.wizards[seats[i]];
      const f = this.pending[i];
      this.writers[i].push(f || EMPTY, w.facingRead, w.aimRead);
      this.pending[i] = null;
    }
    this.ticks++;
  }

  /** A seat left before the next tick. */
  markForfeit(seat: number): void {
    this.forfeit = { tick: this.ticks, seat };
  }

  /** God mode turned on or off before the next tick; false (not recorded) once the log is full. */
  markGodMode(on: boolean): boolean {
    if (this.godToggles.length >= MAX_GOD_TOGGLES) return false;
    this.godToggles.push({ tick: this.ticks, on });
    return true;
  }

  /** Encoded bytes so far (all seats). */
  get size(): number {
    let n = 0;
    for (const w of this.writers) n += w.size;
    return n;
  }

  log(claimed?: DuelLog['claimed']): DuelLog {
    const s = this.world.setup;
    const out: DuelLog = {
      schema: LOG_SCHEMA,
      simVersion: simVersion(),
      seed: s.seed,
      rules: s.rules,
      staffs: [s.staffs[0] ?? null, s.staffs[1] ?? null],
      ticks: this.ticks,
      inputs: this.writers.map((w) => w.encode()),
    };
    if (s.bossId) out.bossId = s.bossId;
    if (s.learned && s.learned.length) out.learned = s.learned.slice();
    if (s.godMode) out.godMode = true;
    // The default rival (Adept) is not written, so logs of the other modes keep their shape.
    if (s.rules === 'quick' && s.difficulty && s.difficulty !== 'normal') out.difficulty = s.difficulty;
    if (this.forfeit) out.forfeit = this.forfeit;
    // A toggle after the last tick changed nothing.
    const gt = this.godToggles.filter((g) => g.tick < this.ticks);
    if (gt.length) out.godToggles = gt;
    if (claimed) out.claimed = claimed;
    return out;
  }
}

const EMPTY: SimInput = { move: 0, held: 0, press: 0, facing: 0, aimYaw: 0, aimPitch: 0, aimDist: 0 };
