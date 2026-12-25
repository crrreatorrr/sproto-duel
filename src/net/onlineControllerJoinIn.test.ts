/**
 * A guest whose page was loaded again in the middle of a duel (a party's room): what the new page has
 * to know of the rounds before it, so that its RESULT is the host's and the match counts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./snapshot', () => ({
  captureSnapshot: () => ({}),
  applyProjectiles: () => {},
  applySnapshot: (_g: unknown, match: Record<string, unknown>, snap: { match: Record<string, unknown> }) => Object.assign(match, snap.match),
}));

import { events } from '../core/events';
import type { Game } from '../core/Game';
import type { Match } from '../core/Match';
import { WizardIntent, type Wizard } from '../wizard/Wizard';
import { EventRecorder } from './events';
import type { IntentFrame } from './intent';
import { OnlineController, PREDICTION } from './OnlineController';
import type { OnlineSession } from './OnlineSession';
import type { ResultMsg, StartMsg } from './protocol';
import type { Snapshot } from './state';
import type { Scheduler } from './transport';

const START = { seat: 1, hostSeat: 0, names: ['Ada', 'Ben'], staffs: ['', ''], rules: 'online1', seed: 1 } as unknown as StartMsg;

function guest(resumed: boolean) {
  const wizard = (side: number) => ({ side, intent: new WizardIntent(), aimPoint: { x: 0, y: 0, z: 0 } }) as unknown as Wizard;
  const player = wizard(0), enemy = wizard(1);
  const game = { player, enemy, wizards: [player, enemy], simTick: 40, controllers: [], replicaHooks: [] as ((dt: number, tick: number) => void)[], spells: { pool: { releaseAll() {} } }, arena: { theme: 'moonlit' }, resetArena() {}, offTick() {} } as unknown as Game;
  // What Match.prepareReplica leaves.
  const match = { phase: 'intro', round: 1, wins: [0, 0], roundWinners: [], lastWinner: null } as unknown as Match;
  const results: ResultMsg[] = [];
  const frames: IntentFrame[] = [];
  let snapshot: (s: Snapshot) => void = () => {};
  const session = {
    seat: 1, isHost: false, state: 'playing', resumed,
    on: (name: string, fn: (s: Snapshot) => void) => {
      if (name === 'snapshot') snapshot = fn;
      return () => {};
    },
    sendResult: (r: ResultMsg) => results.push(r),
    queueInput: (f: IntentFrame) => frames.push(f),
  } as unknown as OnlineSession;
  const ctl = new OnlineController(game, match, session, { now: () => 0 } as Scheduler);
  ctl.begin(START);
  // The host's side of the events: seat 0 is our enemy, seat 1 our player.
  const rec = new EventRecorder<Wizard, unknown>({ seatOf: (w) => (w === enemy ? 0 : 1), wizardAt: () => null, vec: () => null });
  /** `wins` = [ours, theirs], as the match holds them once applied. */
  const show = (phase: string, round: number, wins: [number, number], last: Wizard | null, ...told: [string, Record<string, unknown>][]) => {
    for (const [name, payload] of told) rec.record(name, payload);
    const ev = rec.take();
    snapshot({ ack: 900, match: { phase, round, wins, lastWinner: last }, ...(ev ? { ev } : {}) } as unknown as Snapshot);
  };
  const strip = () => match.roundWinners.map((w) => (w === player ? 'win' : w ? 'lose' : 'draw'));
  const tick = () => {
    game.simTick++;
    for (const fn of game.replicaHooks) fn(1 / 60, game.simTick);
  };
  return { ctl, session, player, enemy, game, results, frames, rec, show, strip, tick };
}

describe('a guest that comes into a running duel', () => {
  beforeEach(() => {
    PREDICTION.enabled = false;
  });

  it('counts the rounds that ended before it', () => {
    const t = guest(true);
    // A long duel: the host's events are far past what a page takes as its first otherwise.
    t.rec.seq = 9000;
    t.show('fight', 3, [1, 1], t.enemy, ['jump', { wizard: t.enemy, pos: { x: 0, y: 0, z: 0 } }]);
    expect(t.strip()).toEqual(['win', 'lose']);
    t.show('roundEnd', 3, [2, 1], t.player, ['roundEnd', { winner: t.player, reason: 'ko' }]);
    t.show('matchEnd', 3, [2, 1], t.player, ['matchEnd', { winner: t.player }]);
    expect(t.strip()).toEqual(['win', 'lose', 'win']);
    expect(t.results).toEqual([{ winnerSeat: 1, wins: [1, 2], rounds: 3 }]);
    t.ctl.stop();
  });

  it('counts a round once, whether it hears of its end or finds it ended', () => {
    const hears = guest(true);
    hears.show('roundEnd', 2, [1, 1], hears.player, ['roundEnd', { winner: hears.player, reason: 'time' }]);
    expect(hears.strip()).toEqual(['lose', 'win']);
    hears.ctl.stop();
    const finds = guest(true);
    finds.show('roundEnd', 2, [1, 0], null);
    expect(finds.strip()).toEqual(['win', 'draw']);
    finds.show('matchEnd', 2, [1, 0], null, ['matchEnd', { winner: finds.player }]);
    expect(finds.results).toEqual([{ winnerSeat: 1, wins: [0, 1], rounds: 2 }]);
    finds.ctl.stop();
  });

  it('sends the result of a duel that was decided a moment before', () => {
    const t = guest(true);
    let ended = 0;
    const off = events.on('matchEnd', () => ended++);
    t.show('matchEnd', 2, [0, 2], t.enemy);
    t.show('matchEnd', 2, [0, 2], t.enemy);
    expect([ended, t.results]).toEqual([1, [{ winnerSeat: 0, wins: [2, 0], rounds: 2 }]]);
    off();
    t.ctl.stop();
  });

  it('looks where its wizard looks, whatever part of the round it is', () => {
    const t = guest(true);
    const snap = vi.fn();
    const pos = { x: 4, y: 0, z: -3 };
    const mine = { pos: [4, 0, -3] };
    Object.assign(t.player, { pos, facing: 2 });
    Object.assign(t.game, { rig: { snap }, spells: { pool: { active: [] } } });
    Object.assign(t.session, { update() {}, snapshots: { newest: { wizards: [mine, mine] }, sampleWizard: () => false, extrapolatedProjectiles: () => [] } });
    t.show('fight', 2, [1, 0], t.player);
    t.ctl.frame();
    t.ctl.frame();
    expect(snap.mock.calls).toEqual([[pos, 2]]);
    t.ctl.stop();
  });

  it('numbers its input after what the host has played of the old page', () => {
    const t = guest(true);
    t.tick();
    expect(t.frames).toEqual([]);
    t.show('fight', 1, [0, 0], null);
    t.tick();
    expect(t.frames[0].tick).toBeGreaterThan(900 + 60);
    expect(t.frames[0].tick).toBeLessThan(900 + 3600);
    t.ctl.stop();
  });

  it('changes nothing for a guest that was there from the start', () => {
    const t = guest(false);
    t.tick();
    expect(t.frames[0].tick).toBe(41);
    t.show('intro', 1, [0, 0], null, ['roundIntro', { round: 1 }]);
    t.tick();
    expect(t.frames[1].tick).toBe(42);
    expect(t.strip()).toEqual([]);
    t.ctl.stop();
  });
});
