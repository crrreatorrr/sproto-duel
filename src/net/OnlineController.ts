/**
 * Wires an OnlineSession to the Game for one online match.
 *
 * Seats: each client plays its own wizard as `game.player` (camera, HUD "you", blue) and the
 * opponent as `game.enemy`. `seats` maps network seats to those local wizards, so snapshots,
 * events, rounds and results travel by seat.
 *
 * Host: the full sim runs with ONLINE rules and `fixedTimeScale`; the guest's wizard is driven by
 * a RemoteSource from the session's input buffer; every `snapEveryTicks` a snapshot (with the
 * events recorded since the last one) goes out; ROUND after each round and RESULT at the end.
 * Guest (replica): no gameplay runs; local input is sampled per tick and sent; snapshots are
 * applied (the opponent interpolated, projectiles extrapolated) and the host's events re-emitted,
 * so HUD, audio and effects behave as offline. RESULT goes out from the replicated matchEnd.
 * The guest's own wizard is predicted (GuestPredictor: sim-core movement stepped on each local
 * frame, reconciled against every snapshot's `ack`) and shown with corrections eased away, so it
 * answers the guest's input at once instead of a round trip plus the interpolation delay later.
 */
import * as THREE from 'three';
import { CONFIG } from '../config';
import { events, type GameEvents } from '../core/events';
import type { Game } from '../core/Game';
import type { Match } from '../core/Match';
import type { Wizard } from '../wizard/Wizard';
import { PieceWriter } from '../check/pieces';
import { batchHas, EventPlayer, EventRecorder, NET_EVENT_NAMES, type EventWorld } from './events';
import { encodeIntent, pressCounters } from './intent';
import type { OnlineSession } from './OnlineSession';
import { OP, type StartMsg } from './protocol';
import { RemoteSource } from './RemoteSource';
import { GuestPredictor, PredictedView } from './GuestPredictor';
import { GuestTickMap } from './inputProof';
import { applyProjectiles, applySnapshot, captureSnapshot } from './snapshot';
import { emptyPose } from './SnapshotBuffer';
import { encodeSnapshot, type Snapshot } from './state';
import type { Scheduler } from './transport';
import { chunkForWire } from './wire';

const N = CONFIG.net;

/**
 * Guest prediction settings. Kept here, not in CONFIG: CONFIG is part of the server sim bundle
 * (dist/duel-sim.server.js), whose version must not move for a client-only change.
 */
export const PREDICTION = {
  /** The guest predicts its own wizard's movement (GuestPredictor). Visual only. */
  enabled: true,
  /** Time constant (ms) over which a prediction correction is eased away on screen. */
  smoothMs: 90,
  /** A correction longer than this (m) is shown at once (a respawn, a long stall). */
  snapDistance: 2,
};

/**
 * Guest, into a running duel: our first frame's number is this far above the last one the host played, so
 * above any that the old page sent and the host has not played yet, and below what the host takes as forged.
 */
const JOIN_IN_TICKS = 120;

export class OnlineController {
  /** Wizards by network seat. */
  seats: Wizard[] = [];
  private readonly offs: (() => void)[] = [];
  private recorder: EventRecorder<Wizard, THREE.Vector3> | null = null;
  private player: EventPlayer<Wizard, THREE.Vector3> | null = null;
  private lastPresses = pressCounters();
  private rounds = 0;
  private resultSent = false;
  private readonly pose = emptyPose();
  /** Snapshots sent (host) or applied (guest). */
  snapshots = 0;
  /** Guest: this page came into a duel that ran already (`session.resumed`), and has no snapshot of it yet. */
  private joiningIn = false;
  /** Guest: point the camera at the replicated pose on the next frame (match and round starts). */
  private needSnap = true;
  /** Guest: our own wizard's prediction as shown (null on the host, or with PREDICTION.enabled off). */
  view: PredictedView | null = null;
  private readonly shownPrev = [0, 0, 0];
  private readonly shownCur = [0, 0, 0];
  private lastFrameMs = 0;
  /** Host: which guest frame each sim tick played, for the referee (OP.LOG `net.guestFrames`). */
  guestTicks = new GuestTickMap();
  private lastMappedTick = -1;
  /** Host: what both seats did, for a hub that records the match (START `record`). */
  private pieces: PieceWriter | null = null;
  active = false;

  constructor(
    private readonly game: Game,
    private readonly match: Match,
    readonly session: OnlineSession,
    private readonly scheduler: Scheduler,
  ) {}

  get isHost(): boolean {
    return this.session.isHost;
  }

  private world(): EventWorld<Wizard, THREE.Vector3> {
    return {
      seatOf: (w) => this.seats.indexOf(w),
      wizardAt: (s) => this.seats[s] ?? null,
      vec: (x, y, z) => new THREE.Vector3(x, y, z),
    };
  }

  /**
   * START arrived: set the game up for this match's role. The caller has dressed the arena and
   * the HUD and starts the Match (host) right after.
   */
  begin(start: StartMsg): void {
    const g = this.game;
    this.stop();
    this.active = true;
    this.rounds = 0;
    this.lastSnapTick = -1;
    this.resultSent = false;
    this.snapshots = 0;
    this.lastPresses = pressCounters();
    this.seats = start.seat === 0 ? [g.player, g.enemy] : [g.enemy, g.player];
    g.fixedTimeScale = true;
    // The host's sim plays seat 0 and seat 1 by network seat, from the server's seed and staffs.
    g.simSeats = this.isHost ? this.seats : null;
    g.simSeed = this.isHost ? start.seed | 0 : null;
    g.simStaffs = this.isHost ? [start.staffs[0] ?? null, start.staffs[1] ?? null] : null;
    g.enemyController = null;
    g.enemy.intent.clear();
    if (this.isHost) {
      g.role = 'host';
      g.controllers[1] = new RemoteSource(g.enemy, this.session.remoteInput);
      this.guestTicks = new GuestTickMap();
      this.lastMappedTick = -1;
      this.pieces = start.record ? new PieceWriter((p) => this.session.sendPiece(p)) : null;
      const rec = (this.recorder = new EventRecorder(this.world()));
      for (const name of NET_EVENT_NAMES) {
        this.offs.push(events.on(name as keyof GameEvents, (p) => rec.record(name, p as unknown as Record<string, unknown>)));
      }
      g.onTick(this.hostTick);
    } else {
      g.role = 'replica';
      g.controllers[1] = null;
      g.spells.pool.releaseAll();
      this.player = new EventPlayer(this.world(), (name, payload) => events.emit(name as keyof GameEvents, payload as never));
      this.joiningIn = this.session.resumed;
      if (this.joiningIn) this.player.startAnywhere();
      // Online duels are fought in the arena dressed for them (moonlit; Match.startSimMatch).
      this.view = PREDICTION.enabled ? new PredictedView(new GuestPredictor(start.seat, g.arena.theme), PREDICTION.smoothMs, PREDICTION.snapDistance) : null;
      this.offs.push(this.session.on('snapshot', (snap) => this.onSnapshot(snap)));
      g.replicaHooks.push(this.guestTick);
      // A new round on the host: clear the replica's arena the way Match.startRound does there.
      this.needSnap = true;
      this.offs.push(events.on('roundIntro', () => {
        if (g.role !== 'replica') return;
        g.resetArena();
        // The host respawned everyone: face the way the replicated wizard does, once it has moved there.
        this.needSnap = true;
      }));
    }
    // Our link came back inside the grace window (OnlineSession already restarted its clock and
    // input queues): predict again from the next snapshot instead of from before the outage.
    this.offs.push(this.session.on('rejoin', () => this.onRejoin()));
    // The other player left for good: the host's log records the forfeit before it goes out.
    // App also calls settleOutcome before it stops this controller, so the log never depends on
    // the order the session's outcome listeners run in.
    this.offs.push(this.session.on('outcome', (o) => this.settleOutcome(o)));
    this.offs.push(events.on('roundEnd', (e) => this.onRoundEnd(e.winner, e.reason)));
    this.offs.push(events.on('matchEnd', (e) => this.onMatchEnd(e.winner)));
  }

  /** Host, every fixed tick (a Game tick hook): stream a snapshot every snapEveryTicks. */
  private readonly hostTick = (): void => {
    if (!this.active || this.game.role !== 'host') return;
    // RemoteSource played this tick's guest frame just before the sim stepped (Game.tick).
    const sim = this.game.sim;
    if (sim && sim.world.tick - 1 > this.lastMappedTick) {
      this.lastMappedTick = sim.world.tick - 1;
      this.guestTicks.record(this.lastMappedTick, this.session.remoteInput.played);
      this.pieces?.tick(sim.world, sim.inputs, this.session.remoteInput.played);
    }
    if (this.session.state !== 'playing') return;
    if (this.game.simTick % N.snapEveryTicks !== 0 || this.game.simTick === this.lastSnapTick) return;
    this.sendSnapshotNow();
  };

  /** Sim tick of the last snapshot sent (a forced one at match end must not be sent twice). */
  private lastSnapTick = -1;

  /** Host: capture and send a snapshot of this tick, with the events recorded since the last one. */
  private sendSnapshotNow(): void {
    const snap = captureSnapshot(this.game, this.match, this.game.simTick, this.session.remoteInput.lastApplied, this.seats);
    const ev = this.recorder?.take();
    if (ev) snap.ev = ev;
    this.lastSnapTick = this.game.simTick;
    this.session.sendSnapshot(encodeSnapshot(snap));
    this.snapshots++;
  }

  /** Guest, every fixed tick: sample the local intent and queue it for the host. */
  private readonly guestTick = (_dt: number, simTick: number): void => {
    if (!this.active || this.session.state !== 'playing' || this.joiningIn) return;
    const p = this.game.player;
    const frame = encodeIntent(p.intent, p.aimPoint, this.lastPresses, simTick);
    this.session.queueInput(frame);
    this.view?.record(frame);
  };

  private onSnapshot(snap: Snapshot): void {
    if (!this.active) return;
    applySnapshot(this.game, this.match, snap, { seats: this.seats, skipMovement: [0, 1], projectiles: false });
    const joinedIn = this.joiningIn;
    if (joinedIn) this.joinIn(snap);
    if (snap.ev) this.player?.play(snap.ev);
    // Decided just before we came: nobody tells us again, and the hub waits for our result.
    if (joinedIn && this.match.phase === 'matchEnd' && !this.resultSent) {
      const { wins } = this.match, { player, enemy } = this.game;
      events.emit('matchEnd', { winner: wins[player.side] === wins[enemy.side] ? null : wins[player.side] > wins[enemy.side] ? player : enemy });
    }
    this.snapshots++;
    this.view?.reconcile(snap);
  }

  /**
   * Guest: the first snapshot (already applied) of a duel that ran before this page was opened. The
   * rounds that ended without us count in our RESULT and stand on the results screen.
   */
  private joinIn(snap: Snapshot): void {
    this.joiningIn = false;
    // The host plays our frames by their number, and has played those of the page before this one.
    this.game.simTick = snap.ack + JOIN_IN_TICKS;
    const m = this.match;
    const won: Record<number, number> = { ...m.wins };
    let count = m.phase === 'roundEnd' || m.phase === 'matchEnd' ? m.round : m.round - 1;
    if (batchHas(snap.ev, 'roundEnd')) {
      // That one is about to be told.
      count--;
      if (m.lastWinner) won[m.lastWinner.side]--;
    }
    // Who won how many is known. Of their order only the last is, while the host still says it.
    const list: (Wizard | null)[] = [];
    for (const w of [this.game.player, this.game.enemy]) for (let i = 0; i < won[w.side]; i++) list.push(w);
    while (list.length < count) list.push(null);
    const last = list.indexOf(m.lastWinner);
    if (last >= 0) list.push(...list.splice(last, 1));
    m.roundWinners = list;
    this.rounds = count;
  }

  /** Guest: the predictor (tests, QA). */
  get predictor(): GuestPredictor | null {
    return this.view?.predictor ?? null;
  }

  /** Rejoins handled (QA). */
  rejoins = 0;

  private onRejoin(): void {
    if (!this.active) return;
    this.rejoins++;
    this.view?.reset();
    this.lastFrameMs = 0;
  }

  /** Every rendered frame: PINGs, and on a replica the interpolated wizards and projectiles. */
  frame(): void {
    if (!this.active) return;
    const now = this.scheduler.now();
    this.session.update(now);
    if (this.game.role !== 'replica' || !this.session.snapshots.newest) return;
    const pose = this.pose;
    const view = this.view;
    const predicted = !!view?.ready;
    if (view && predicted) {
      view.smoother.decay(this.lastFrameMs ? now - this.lastFrameMs : 0);
      this.showPredicted(view);
    }
    this.lastFrameMs = now;
    this.seats.forEach((w, seat) => {
      if (predicted && seat === this.session.seat) return;
      if (!this.session.snapshots.sampleWizard(seat, now, pose)) return;
      w.pos.set(pose.pos[0], pose.pos[1], pose.pos[2]);
      w.prevPos.copy(w.pos);
      w.vel.set(pose.vel[0], 0, pose.vel[1]);
      w.vy = pose.vy;
      w.grounded = pose.grounded;
      w.facing = w.prevFacing = pose.facing;
      w.placeBody();
    });
    if (this.needSnap && (this.match.phase === 'intro' || this.session.resumed)) {
      // Our wizard's spawn mark on the host may be the far side (seat 1): snap the camera behind it
      // once the interpolated pose (100 ms behind) has reached the newest snapshot's.
      const p = this.game.player;
      const mine = this.session.snapshots.newest?.wizards[this.session.seat];
      if (mine && Math.hypot(mine.pos[0] - p.pos.x, mine.pos[2] - p.pos.z) < 0.3) {
        this.game.rig.snap(p.pos, p.facing);
        this.needSnap = false;
      }
    }
    applyProjectiles(this.game, this.session.snapshots.extrapolatedProjectiles(now), this.seats);
    for (const p of this.game.spells.pool.active) p.prevPos.copy(p.pos);
  }

  /** Our wizard at its predicted place (plus the easing offset); the visual interpolates the tick. */
  private showPredicted(view: PredictedView): void {
    const w = this.game.player;
    const a = this.shownPrev, b = this.shownCur;
    view.shown(a, b);
    const cur = view.cur;
    w.prevPos.set(a[0], a[1], a[2]);
    w.pos.set(b[0], b[1], b[2]);
    w.vel.set(cur.vel[0], 0, cur.vel[1]);
    w.vy = cur.vy;
    w.grounded = cur.grounded;
    w.facing = cur.facing;
    w.prevFacing = view.prev.facing;
    w.placeBody();
  }

  private winsBySeat(): [number, number] {
    return [this.match.wins[this.seats[0].side], this.match.wins[this.seats[1].side]];
  }

  private onRoundEnd(winner: Wizard | null, reason: 'ko' | 'time'): void {
    if (!this.active) return;
    this.rounds++;
    if (!this.isHost) {
      // The replica's round strip (the host's Match keeps its own).
      this.match.roundWinners.push(winner);
      return;
    }
    const s = winner ? this.seats.indexOf(winner) : -1;
    this.session.sendRound({ round: this.rounds, winnerSeat: s === 0 || s === 1 ? s : null, reason, wins: this.winsBySeat() });
  }

  private onMatchEnd(winner: Wizard | null): void {
    if (!this.active || this.resultSent) return;
    this.resultSent = true;
    const s = winner ? this.seats.indexOf(winner) : -1;
    // Host: the snapshot carrying matchEnd goes out first. The guest's RESULT waits on it, and if
    // anything after it costs the socket the guest would otherwise never see the match end.
    if (this.isHost && this.session.state === 'playing') this.sendSnapshotNow();
    this.session.sendResult({ winnerSeat: s === 0 || s === 1 ? s : null, wins: this.winsBySeat(), rounds: this.rounds });
    this.sendLog();
  }

  /** Host: the sim's input log for the referee (OP.LOG chunks). */
  private logSent = false;
  sendLog(): void {
    const sim = this.game.sim;
    if (!this.isHost || !sim || this.logSent) return;
    this.logSent = true;
    // `net` rides beside the sim log's fields (the replay ignores keys it does not know): which
    // guest frame each tick played, so the referee can check the guest's inputs (inputProof.ts).
    const guestSeat = 1 - this.session.seat;
    const log = { ...sim.log(), net: { v: 1, guestSeat, guestFrames: this.guestTicks.runs } };
    // Chunked by encoded frame size, under the smallest socket limit (wire.ts, DUEL-ON-002).
    this.session.sendLog(chunkForWire(JSON.stringify(log), `m${this.game.simSeed ?? 0}`, OP.LOG));
  }

  /**
   * The server's OUTCOME. On a forfeit the host's sim records it and the log goes to the referee.
   * Idempotent (a second call finds the sim over), and a no-op once stopped: stop() clears the
   * seed the log's chunk id is made from.
   */
  settleOutcome(o: { status: string; winnerSeat?: number | null }): void {
    const sim = this.game.sim;
    if (!this.active || !this.isHost || !sim || sim.over || o.status !== 'forfeit' || (o.winnerSeat !== 0 && o.winnerSeat !== 1)) return;
    sim.forfeit(o.winnerSeat === 0 ? 1 : 0);
    this.sendLog();
  }

  /** Our own forfeit (Resume / Forfeit): the log records it before it goes to the referee. */
  forfeit(): void {
    const sim = this.game.sim;
    const mine = this.seats.indexOf(this.game.player);
    if (this.isHost && sim && mine >= 0) sim.forfeit(mine);
    this.session.forfeit();
    this.sendLog();
  }

  /** Back to a local game: roles, controllers and hooks undone. */
  stop(): void {
    const g = this.game;
    for (const off of this.offs) off();
    this.offs.length = 0;
    const i = g.replicaHooks.indexOf(this.guestTick);
    if (i >= 0) g.replicaHooks.splice(i, 1);
    g.offTick(this.hostTick);
    if (g.controllers[1] instanceof RemoteSource) g.controllers[1] = null;
    if (this.active) {
      g.role = 'local';
      g.fixedTimeScale = false;
      g.simSeats = g.simStaffs = null;
      g.simSeed = null;
    }
    this.logSent = false;
    this.recorder = null;
    this.player = null;
    this.view = null;
    this.lastFrameMs = 0;
    this.active = false;
  }
}

