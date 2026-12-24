/**
 * What the hub writes down while an online duel runs (docs/DUEL-CHECK.md): the working example for the
 * hub's own recorder, used by the stand-in hub (src/net/FakeArenaServer.ts). It sees only what passes
 * through the match: START's contents, the guest's OP.INPUT, the host's OP.PIECE, both RESULTs, and
 * who leaves and joins. Plain code on purpose, so that it can be copied into the hub's module.
 */
import { FRAME_FIELDS, packFrames, unpackFrames, type IntentFrame } from '../net/intent';
import { asInput, type ResultMsg } from '../net/protocol';
import type { PieceMsg } from './pieces';

export const RECORD_FORMAT = 1;
/** Hub ticks a second (sproto_arena TICK_RATE): every `t` counts them from START. */
export const HUB_RATE = 30;
/** A longer record (as JSON text) is not kept: the match pays as if it had not been recorded. */
export const MAX_RECORD_BYTES = 512 * 1024;
/** A longer OP.PIECE is not kept. The page's are 0.2 to 0.8 KB; the longest possible one fits (record.test.ts). */
export const MAX_PIECE_BYTES = 2560;

export interface DuelRecord {
  format: number;
  /** `sim` of the host's HELLO. */
  sim: string;
  seed: number;
  staffs: [string, string];
  hostSeat: 0 | 1;
  /** The guest's frames as passed on to the host, written by MatchRecorder.input and read by readFrames. */
  frames: string;
  /** The host's pieces, each with the hub tick it came at. */
  pieces: (PieceMsg & { t: number })[];
  /** `[seat, t]`: after START that seat's connection closed, or the seat joined again. */
  broken: [number, number][];
  /** Each seat's RESULT, null for a seat that sent none. */
  results: [RecordResult | null, RecordResult | null];
}
export type RecordResult = Pick<ResultMsg, 'winnerSeat' | 'wins' | 'rounds'>;

// ------------------------------------------------------------------ the guest's frames as text

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Order of the fields in a frame's mask, as indexes into packFrames: aim x y z, facing, move x z, buttons, tick. */
const FIELDS = [4, 5, 6, 3, 1, 2, 7, 0];
/** The frame before the first one. */
const START_FRAME = [-1, 0, 0, 0, 0, 0, 0, 0];
/** Aim points are clamped to this (cm), as applyIntentFrame does. */
const AIM_LIMIT = 50000;
/** The recorder looks back this many guest ticks for a frame it has already. */
const SEEN = 256;
/** Most frames under one header; more need another header. */
const HEADER_FRAMES = 7;
/** The highest guest tick there can be: far above any page's, and still exact in the text. */
const MAX_TICK = 1e12;
/**
 * How fast a guest's frames may come. A page makes 2 per hub tick; PACE leaves room for its clock. On top of
 * that SPARE may come at once, after a stall. Ticks that are missing count too, up to GAP in a row: the
 * host's page jumps a longer gap.
 */
const PACE = 2.2, SPARE = 120, GAP = 40;

/** A whole number from 0 up, 5 bits per digit, lowest first; 32 is added to every digit but the last. */
function digits(v: number): string {
  let out = '', x = v;
  while (x >= 32) {
    out += DIGITS.charAt(32 + (x % 32));
    x = Math.floor(x / 32);
  }
  return out + DIGITS.charAt(x);
}
const signed = (v: number) => digits(v < 0 ? -2 * v - 1 : 2 * v);

export interface PassedFrame {
  frame: IntentFrame;
  /** Hub tick it was passed on. */
  t: number;
}

/** The text back into frames, in the order they were passed on. Null when malformed. */
export function readFrames(text: string): PassedFrame[] | null {
  const out: PassedFrame[] = [];
  let at = 0, t = 0, left = 0;
  const number = (): number => {
    let v = 0, scale = 1;
    for (;;) {
      const d = at < text.length ? DIGITS.indexOf(text.charAt(at++)) : -1;
      if (d < 0 || scale > 1e15) throw new Error('bad frames');
      v += (d % 32) * scale;
      if (d < 32) return v;
      scale *= 32;
    }
  };
  let last = START_FRAME;
  try {
    while (at < text.length) {
      if (!left) {
        const head = number();
        t += Math.floor(head / 8);
        left = head % 8;
        if (!left) return null;
      }
      const now = last.slice();
      now[0]++;
      const mask = number();
      for (let k = 0; k < FIELDS.length; k++) {
        if (!(Math.floor(mask / (1 << k)) % 2)) continue;
        const v = number();
        now[FIELDS[k]] += v % 2 ? -(v + 1) / 2 : v / 2;
      }
      const frame = unpackFrames(now)[0];
      if (!frame) return null;
      out.push({ frame, t });
      last = now;
      left--;
    }
  } catch {
    return null;
  }
  return left ? null : out;
}

// ------------------------------------------------------------------ the recorder

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const clamp = (v: number) => Math.max(-AIM_LIMIT, Math.min(AIM_LIMIT, v));

export class MatchRecorder {
  /** One text per message; joined at the end. */
  private readonly frames: string[] = [];
  private readonly pieces: DuelRecord['pieces'] = [];
  private readonly broken: [number, number][] = [];
  private size = 0;
  /** Guest ticks seen, for the last SEEN ticks: every frame is sent twice, and the first copy counts. */
  private readonly seen: Record<number, true> = {};
  private newest = -1;
  /** What came faster than PACE, as of hub tick `loadT`. */
  private load = 0;
  private loadT = 0;
  private last = START_FRAME;
  private lastT = 0;

  constructor(private readonly head: Pick<DuelRecord, 'sim' | 'seed' | 'staffs' | 'hostSeat'>) {}

  /**
   * An OP.INPUT that may go to the host at hub tick `t`: its body, parsed. True: it is written down, pass
   * it on. False: nothing of it is, so leave it out. The host's page then plays from exactly the frames
   * that are in the record. There is room to spare for what the guest's page sends, also after a stall.
   */
  input(t: number, body: unknown): boolean {
    const f = asInput(body)?.f, list = unpackFrames(f);
    if (!f || !list.length || list.length * FRAME_FIELDS !== f.length) return false;
    let newest = this.newest, load = Math.max(0, this.load - PACE * (t - this.loadT));
    for (let i = 0; i < list.length; i++) {
      const tick = list[i].tick;
      if (tick !== f[i * FRAME_FIELDS] || tick < 0 || tick > MAX_TICK || tick <= newest - SEEN) return false;
      if (tick > newest) {
        load += Math.min(tick - newest, GAP);
        newest = tick;
      } else if (!this.seen[tick]) load++;
    }
    if (load > SPARE) return false;
    this.load = load;
    this.loadT = t;

    const fresh: number[][] = [];
    for (let i = 0; i < list.length; i++) {
      const tick = list[i].tick;
      if (this.seen[tick]) continue;
      this.seen[tick] = true;
      if (tick > this.newest) {
        // Frames come in order, so this forgets one tick for every new one.
        for (let k = Math.max(this.newest - SEEN, 0); k <= tick - SEEN && k <= this.newest; k++) delete this.seen[k];
        this.newest = tick;
      }
      const v = packFrames([list[i]]);
      for (let k = 4; k < 7; k++) v[k] = clamp(v[k]);
      fresh.push(v);
    }
    let text = '';
    for (let i = 0; i < fresh.length; i++) {
      if (i % HEADER_FRAMES === 0) {
        text += digits((t - this.lastT) * 8 + Math.min(HEADER_FRAMES, fresh.length - i));
        this.lastT = t;
      }
      let mask = 0, deltas = '';
      for (let k = 0; k < FIELDS.length; k++) {
        const n = FIELDS[k], d = fresh[i][n] - this.last[n] - (n === 0 ? 1 : 0);
        if (!d) continue;
        mask += 1 << k;
        deltas += signed(d);
      }
      text += digits(mask) + deltas;
      this.last = fresh[i];
    }
    if (this.grow(text.length)) this.frames.push(text);
    return true;
  }

  /** An OP.PIECE from the host's seat: its body, parsed, and the length of its text. The first copy counts. */
  piece(t: number, body: unknown, bytes: number): void {
    if (!isObj(body) || bytes > MAX_PIECE_BYTES || typeof body.n !== 'number') return;
    if (this.pieces.length && body.n <= this.pieces[this.pieces.length - 1].n) return;
    const { n, i, g, h } = body as unknown as PieceMsg;
    if (this.grow(bytes + 12)) this.pieces.push({ t, n, i, g, h });
  }

  /** After START: `seat` left, or joined again (matchLeave, matchJoin). */
  broke(seat: number, t: number): void {
    if (this.grow(10)) this.broken.push([seat, t]);
  }

  /** The record once the match is decided; null when it grew too long, or the page sent no pieces (an older one). */
  finish(results: readonly (RecordResult | null)[]): DuelRecord | null {
    if (this.size > MAX_RECORD_BYTES || !this.pieces.length) return null;
    const mine = (r: RecordResult | null) => r && { winnerSeat: r.winnerSeat, wins: r.wins, rounds: r.rounds };
    return { format: RECORD_FORMAT, ...this.head, frames: this.frames.join(''), pieces: this.pieces, broken: this.broken, results: [mine(results[0]), mine(results[1])] };
  }

  /** Count `more` characters; false once the record is too long (then nothing is added any more). */
  private grow(more: number): boolean {
    this.size += more;
    return this.size <= MAX_RECORD_BYTES;
  }
}
