/**
 * The check of an online duel, built into check/<sim version>.js (scripts/build-check.mjs) for the hub.
 * check(record) plays the match again from what both seats did, and compares the guest's side with the
 * input the hub passed on. The record, the answer and its reasons: docs/DUEL-CHECK.md. No page loads this.
 */
import { sampleSimInput, simPressCounters } from '../core/simInput';
import { applyIntentFrame, type IntentFrame, type IntentLike } from '../net/intent';
import { asResult, asStart } from '../net/protocol';
import { SeatReader, fromBase64 } from '../sim-core/log';
import { simVersion } from '../sim-core/version';
import type { SimInput, SimWizard } from '../sim-core/wizard';
import { SimWorld } from '../sim-core/world';
import { PIECE_TICKS, fingerprint, type PieceMsg } from './pieces';
import { HUB_RATE, RECORD_FORMAT, readFrames, type PassedFrame } from './record';

export interface CheckAnswer {
  passed: boolean;
  /** Who won the replayed match; null for a draw and for a record that did not pass. */
  winnerSeat: 0 | 1 | null;
  /** Sim ticks played again. */
  ticks: number;
  /** Null when it passed. */
  reason: string | null;
}

/** Room for an ordinary match over a bad connection (docs/DUEL-CHECK.md, "Limits"). */
const LIMITS = {
  /** Hub ticks the guest's next frame may wait in a fight before the match has used it. */
  maxWait: 3 * HUB_RATE,
  /** A fight tick is "without the guest" when the next frame had waited this long, unless the page is catching up at full speed. */
  behind: 1 * HUB_RATE,
  /** Share of the fight's ticks that may be "without the guest". */
  maxWithout: 0.1,
  /** After a hold with the next frame waiting this long, the presses passed over are lost ones, until play has caught up. */
  held: 0.4 * HUB_RATE,
  /** Lost presses: this many, plus this share of the guest's. */
  someLost: 3,
  maxLost: 0.03,
  /** Hub ticks between two presses that count: a player is not faster, and a burst has to be shortened anyway. */
  apart: 2,
  /** Hub ticks a piece may come early: this many, plus a tenth of the match so far. */
  early: 3 * HUB_RATE,
};

/** RemoteInputBuffer: holds in a row after which it plays the next frame there is, or jumps, and ticks after which a press is dropped. */
const OUTAGE = 10, MAX_LAG = 30;
/** The longest match the hub lets run (sproto_arena MAX_PLAY_S), in pieces. */
const MAX_PIECES = 600;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isInt = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;

class Refused extends Error {}
const refuse = (reason: string): never => {
  throw new Refused(reason);
};

/** A piece as the check reads it. */
interface Piece {
  t: number;
  seats: [SeatReader, SeatReader];
  /** The guest frame behind each of its ticks, -1 / -2 for holds. */
  played: number[];
  hash: string;
}

function readPiece(x: PieceMsg & { t: number }): Piece {
  const seats = [0, 1].map((s) => {
    const bytes = Array.isArray(x.i) && typeof x.i[s] === 'string' ? fromBase64(x.i[s]) : null;
    return new SeatReader(bytes ?? refuse('bad record'));
  }) as [SeatReader, SeatReader];
  const played: number[] = [];
  if (!Array.isArray(x.g) || x.g.length % 2 || typeof x.h !== 'string') return refuse('bad record');
  for (let k = 0; k < x.g.length; k += 2) {
    const from = x.g[k], n = x.g[k + 1];
    if (!isInt(from, -2, 1e13) || !isInt(n, 1, PIECE_TICKS - played.length)) return refuse('bad record');
    for (let j = 0; j < n; j++) played.push(from < 0 ? from : from + j);
  }
  if (played.length !== PIECE_TICKS) return refuse('bad record');
  return { t: x.t, seats, played, hash: x.h };
}

/**
 * The guest's side, tick by tick: what the host's page says it played against the frames the hub passed
 * on, by the rules of RemoteInputBuffer and sampleSimInput.
 */
class GuestSide {
  private readonly at = new Map<number, number>();
  /** Frames newer than every one before them, which is all of them from an unmodified page. */
  private readonly line: PassedFrame[] = [];
  /** The other frames, by tick, and the presses of those older than the last one played: they may turn up later. */
  private readonly strays: IntentFrame[] = [];
  private stray = 0;
  private strayPresses = 0;
  /** First of `line` that is newer than the last frame played. */
  private next = 0;
  private last: PassedFrame | null = null;
  private holds = 0;
  private gone = false;
  /** How many of `left` are past. */
  private leaves = 0;
  private fight = 0;
  private without = 0;
  /** The page held while input was waiting (LIMITS.held), and has not caught up since. */
  private kept = false;
  /** The guest's presses, and how many of them did not get a tick of their own while `kept`: frames of `line` that hold any. */
  private presses = 0;
  private lost = 0;
  /** Those that count (LIMITS.apart). */
  private readonly counted = new Set<PassedFrame>();
  private readonly intent: IntentLike;
  private readonly aim = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { Object.assign(this, { x, y, z }); } };

  constructor(private readonly frames: PassedFrame[], private readonly left: number[]) {
    let newest = -1, from = 0;
    frames.forEach((f, k) => {
      if (!this.at.has(f.frame.tick)) this.at.set(f.frame.tick, k);
      if (f.frame.tick > newest) this.line.push(f);
      else this.strays.push(f.frame);
      if (f.frame.press && f.frame.tick > newest && f.t >= from) {
        this.counted.add(f);
        from = f.t + LIMITS.apart;
      }
      newest = Math.max(newest, f.frame.tick);
    });
    this.strays.sort((a, b) => a.tick - b.tick);
    this.intent = { move: { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { Object.assign(this, { x, y, z }); } }, sprint: false, holdBolt: false, facing: 0, presses: simPressCounters(), press() {} } as IntentLike;
  }

  /**
   * `input` is what the guest's wizard did in tick `k` of the piece that came at hub tick `t`, and `w`
   * is that wizard before it. The tick ran at `now` at the latest: the sim takes 60 steps a second.
   */
  tick(played: number, input: SimInput, w: SimWizard, t: number, k: number, locked: boolean): void {
    const now = t - (PIECE_TICKS - 1 - k) * (HUB_RATE / 60);
    // `slow`: the page did less than it can for a guest whose input is waiting.
    const slow = played < 0 || !this.play(played, input, t, locked);
    if (played < 0) this.hold(played, input, t);
    this.compare(input, w);
    if (locked) return; // nobody can act: a slow start may be caught up here
    const waited = now - this.due();
    if (waited > LIMITS.maxWait) refuse('late');
    this.fight++;
    if (slow && waited > LIMITS.behind) this.without++;
    this.kept = (this.kept || played < 0) && waited > LIMITS.held;
  }

  /** The fight is over: was the guest in it for long enough? */
  finish(): void {
    if (this.without > this.fight * LIMITS.maxWithout || this.lost > LIMITS.someLost + this.presses * LIMITS.maxLost) refuse('input not used');
  }

  /** The hub tick from which the host's page could play the guest's next frame. It starts once it has two. */
  private due(): number {
    return (this.last ? this.line[this.next] : this.line[1])?.t ?? Infinity;
  }

  /** True when it went on at the page's full speed: one frame skipped in every tick. */
  private play(tick: number, input: SimInput, t: number, locked: boolean): boolean {
    const k = this.at.get(tick);
    if (k === undefined || this.frames[k].t > t) return refuse('inputs differ');
    const before = this.last ? this.last.frame.tick : -1;
    // Forward only: one frame a tick, one more skipped when the buffer is full, any number after an outage.
    if (this.last && (tick <= before || (this.holds < OUTAGE && tick > before + this.holds + 2))) refuse('inputs differ');
    // Presses of the frames passed over go into this one; only old ones may be dropped.
    let may = this.frames[k].frame.press, must = may, presses = 0;
    for (; this.next < this.line.length && this.line[this.next].frame.tick <= tick; this.next++) {
      const f = this.line[this.next].frame;
      may |= f.press;
      if (this.counted.has(this.line[this.next])) presses++;
      if (tick - f.tick <= MAX_LAG) must |= f.press;
    }
    while (this.stray < this.strays.length && this.strays[this.stray].tick < tick) this.strayPresses |= this.strays[this.stray++].press;
    may |= this.strayPresses;
    if (input.press & ~may || must & ~input.press) refuse('inputs differ');
    if (!locked) {
      this.presses += presses;
      if (this.kept) this.lost += Math.max(0, presses - (input.press ? 1 : 0));
    }
    const full = tick >= before + this.holds + 2;
    this.last = this.frames[k];
    this.holds = 0;
    this.gone = false;
    applyIntentFrame(this.last.frame, this.intent, this.aim, false);
    return full;
  }

  private hold(kind: number, input: SimInput, t: number): void {
    const last = this.last;
    this.holds++;
    if (input.press) refuse('inputs differ');
    if (kind === -2) {
      // The guest's connection broke after its last frame, and the hub said so.
      while (this.leaves < this.left.length && this.left[this.leaves] <= t) this.leaves++;
      if (!last || !this.leaves || this.left[this.leaves - 1] < last.t) return refuse('inputs differ');
      this.gone = true;
      applyIntentFrame({ ...last.frame, mx: 0, mz: 0, held: 0 }, this.intent, this.aim, false);
    } else if (this.gone) refuse('inputs differ');
  }

  /** The same input as the frame gives here. One step of difference in an angle is rounding. */
  private compare(f: SimInput, w: SimWizard): void {
    const e = sampleSimInput(this.intent, this.aim, this.intent.presses, w);
    const near = (a: number, b: number, turn: number) => {
      const d = Math.abs(a - b) % turn;
      return d <= 1 || d === turn - 1;
    };
    const sameMove = f.move === e.move || (f.move > 0 && e.move > 0 && (f.move - 1) % 4 === (e.move - 1) % 4 && near((f.move - 1) >> 2, (e.move - 1) >> 2, 32));
    if (!sameMove || f.held !== e.held) refuse('inputs differ');
    if (!this.last) return; // nothing to look at yet
    if (!f.noFacing && !near(f.facing, e.facing, 1024)) refuse('inputs differ');
    if (!f.noAim && !(near(f.aimYaw, e.aimYaw, 1024) && Math.abs(f.aimPitch - e.aimPitch) <= 1 && Math.abs(f.aimDist - e.aimDist) <= 1)) refuse('inputs differ');
  }
}

function play(record: Record<string, unknown>, done: (world: SimWorld) => void): 0 | 1 | null {
  if (record.sim !== simVersion()) refuse('version');
  // The page reads START this way too: a staff id it does not know becomes the default one.
  const start = asStart({ seat: record.hostSeat, hostSeat: record.hostSeat, staffs: record.staffs, seed: record.seed });
  const frames = typeof record.frames === 'string' ? readFrames(record.frames) : null;
  const { pieces, broken, results } = record;
  if (record.format !== RECORD_FORMAT || !start || !isInt(record.seed, -2147483648, 2147483647) || !frames ||
    !Array.isArray(pieces) || pieces.length > MAX_PIECES || !Array.isArray(broken) || !Array.isArray(results) || results.length !== 2) return refuse('bad record');
  const host = start.hostSeat, guest = 1 - host, left: number[] = [];
  for (const b of broken as unknown[]) {
    if (!Array.isArray(b) || !isInt(b[0], 0, 1) || !isInt(b[1], 0, 1e9)) return refuse('bad record');
    // What the host's page missed or sent into the dead connection is not known here.
    if (b[0] === host) refuse('player rejoined');
    left.push(b[1]);
  }
  const claimed = asResult(results[host]);
  if (results[host] !== null && !claimed) refuse('bad record');

  const world = new SimWorld({ seed: start.seed | 0, rules: 'online', arena: 'moonlit', staffs: start.staffs });
  world.events.enabled = false;
  done(world);
  const side = new GuestSide(frames, left);
  const inputs: (SimInput | null)[] = [null, null, null];
  let t = 0;
  for (let n = 0; n < pieces.length; n++) {
    const x = pieces[n] as PieceMsg & { t: number };
    if (!isObj(x) || !isInt(x.n, 0, 1e9) || !isInt(x.t, t, 1e9)) return refuse('bad record');
    if (x.n !== n) refuse('player rejoined');
    t = x.t;
    if (t * 1.1 + LIMITS.early < ((n + 1) * PIECE_TICKS * HUB_RATE) / 60) refuse('too early');
    const p = readPiece(x);
    for (let k = 0; k < PIECE_TICKS; k++) {
      if (world.over) refuse('bad record');
      for (let s = 0; s < 2; s++) inputs[s] = p.seats[s].next() ?? refuse('bad record');
      side.tick(p.played[k], inputs[guest]!, world.wizards[guest], t, k, world.actionsLocked);
      world.step(inputs);
      if (world.wizards[0].missingInput || world.wizards[1].missingInput) refuse('inputs differ');
    }
    if (fingerprint(world) !== p.hash) refuse('fingerprint differs');
  }
  // The page sends whole pieces only. What is missing of a decided match is the pose after its last round.
  while (world.match.phase === 'roundEnd') world.step([]);
  if (!world.over) refuse('not finished');
  side.finish();
  const m = world.match, winner = m.winner === 0 || m.winner === 1 ? m.winner : null;
  if (claimed && claimed.winnerSeat !== winner) refuse('other winner');
  if (claimed && (claimed.wins[0] !== m.wins[0] || claimed.wins[1] !== m.wins[1] || claimed.rounds !== m.roundWinners.length)) refuse('result differs');
  return winner;
}

/** Never throws, whatever it is given. */
export function check(record: unknown): CheckAnswer {
  let world: SimWorld | null = null;
  const answer = (reason: string | null, winnerSeat: 0 | 1 | null = null): CheckAnswer => ({ passed: reason === null, winnerSeat, ticks: world ? world.tick : 0, reason });
  try {
    if (!isObj(record)) return answer('bad record');
    return answer(null, play(record, (w) => (world = w)));
  } catch (e) {
    return answer(e instanceof Refused ? e.message : 'error');
  }
}
