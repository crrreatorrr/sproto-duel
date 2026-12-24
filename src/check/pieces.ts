/**
 * What the host's page tells a hub that records the match (OP.PIECE, docs/DUEL-CHECK.md): both seats'
 * sim inputs and the guest frame each tick played, 60 sim ticks at a time. The check file reads the
 * pieces back with the same constants.
 */
import { Hasher } from '../sim-core/hash';
import { SeatWriter } from '../sim-core/log';
import type { SimInput } from '../sim-core/wizard';
import type { SimWorld } from '../sim-core/world';

/** Sim ticks in every piece. Piece `n` holds ticks `n * 60` to `n * 60 + 59` (0-based). */
export const PIECE_TICKS = 60;

export interface PieceMsg {
  /** Piece number, from 0. */
  n: number;
  /** Both seats' inputs, one SeatWriter stream each, by network seat. */
  i: [string, string];
  /**
   * The guest frame behind each tick, as `[guestTick, ticks, guestTick, ticks, ...]`: within a pair the
   * guest tick rises by one per sim tick. -1 and -2 are holds (RemoteInputBuffer `played`).
   */
  g: number[];
  /** The match after the piece's last tick (fingerprint). */
  h: string;
}

/** The sim's state and what the match was set up with. */
export function fingerprint(world: SimWorld): string {
  const s = world.setup;
  return new Hasher().str(world.hash()).int(s.seed).str(String(s.staffs[0])).str(String(s.staffs[1])).hex();
}

const writers = (): [SeatWriter, SeatWriter] => [new SeatWriter(), new SeatWriter()];

export class PieceWriter {
  private n = 0;
  private ticks = 0;
  private seats = writers();
  private guest: number[] = [];

  constructor(private readonly send: (piece: PieceMsg) => void) {}

  /** The sim just stepped with `inputs`, and the guest's input came from frame `played` (or -1 / -2). */
  tick(world: SimWorld, inputs: readonly (SimInput | null)[], played: number): void {
    for (let seat = 0; seat < 2; seat++) {
      const w = world.wizards[seat], input = inputs[seat];
      if (input) this.seats[seat].push(input, w.facingRead, w.aimRead);
    }
    const g = this.guest, end = g.length - 2;
    if (end >= 0 && (played < 0 ? g[end] === played : g[end] >= 0 && g[end] + g[end + 1] === played)) g[end + 1]++;
    else g.push(played, 1);
    if (++this.ticks < PIECE_TICKS) return;
    // The ticks after the last whole piece are the victory pose (3.2 s): nothing in them counts.
    this.send({ n: this.n++, i: [this.seats[0].encode(), this.seats[1].encode()], g, h: fingerprint(world) });
    this.ticks = 0;
    this.seats = writers();
    this.guest = [];
  }
}
