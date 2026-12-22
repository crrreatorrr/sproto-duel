import { describe, expect, it } from 'vitest';
import { emptyPose, SnapshotBuffer } from './SnapshotBuffer';
import type { Snapshot, WizardState } from './state';

const TICK = 1000 / 60;

function wiz(x: number, facing = 0): WizardState {
  return {
    pos: [x, 0, 0], vel: [0, 0], vy: 0, grounded: true, facing, health: 150, maxHealth: 150, mana: 100, manaBoost: 0, ult: 0,
    cd: [0, 0, 0, 0, 0, 0], stunTime: 0, shieldTime: 0, shieldAge: 0, dodgeTime: 0, iframes: 0, dodgeDir: [0, 0], cast: null,
    castPulse: 0, hitFlash: 0, burning: false, alive: true, sprinting: false, jumps: 0, landings: 0,
  };
}

function snap(tick: number, x: number, facing = 0, projectiles: Snapshot['projectiles'] = []): Snapshot {
  return {
    v: 1, tick, ack: -1, wizards: [wiz(x, facing), wiz(-x, facing)], projectiles,
    arena: { fireRadius: 27, pillars: [], tickets: [] },
    match: { phase: 'fight', round: 1, wins: [0, 0], timer: 60, phaseTime: 0, lastWinnerSeat: -1 },
  };
}

const make = () => new SnapshotBuffer({ interpDelayMs: 100, extrapolateMaxMs: 150, tickMs: TICK });

describe('SnapshotBuffer', () => {
  it('interpolates between the snapshots around render time', () => {
    const b = make();
    // Snapshots every 2 ticks (30 Hz), x advancing 1 m per snapshot, arriving 50 ms after host time.
    for (let i = 0; i < 10; i++) b.push(snap(i * 2, i), i * 2 * TICK + 50);
    const pose = emptyPose();
    // Local now = host 9 snapshots in (tick 18 = 300 ms) + 50 ms; render 100 ms behind = host 200 ms = tick 12 = x 6.
    expect(b.sampleWizard(0, 18 * TICK + 50, pose)).toBe(true);
    expect(pose.pos[0]).toBeCloseTo(6, 1);
    // Halfway between two snapshots.
    b.sampleWizard(0, 18 * TICK + 50 + TICK, pose);
    expect(pose.pos[0]).toBeCloseTo(6.5, 1);
    b.sampleWizard(1, 18 * TICK + 50, pose);
    expect(pose.pos[0]).toBeCloseTo(-6, 1);
  });

  it('wraps facing the short way', () => {
    const b = make();
    b.push(snap(0, 0, Math.PI * 2 - 0.1), 0);
    b.push(snap(2, 0, 0.1), 2 * TICK);
    const pose = emptyPose();
    b.sampleWizard(0, TICK + 100, pose);
    const d = Math.min(pose.facing, Math.PI * 2 - pose.facing);
    expect(d).toBeLessThan(0.02);
  });

  it('ignores out-of-order snapshots and survives jitter', () => {
    const b = make();
    expect(b.push(snap(4, 2), 100)).toBe(true);
    expect(b.push(snap(2, 1), 110)).toBe(false);
    expect(b.size).toBe(1);
    // A late packet does not move the clock estimate backwards.
    b.push(snap(6, 3), 6 * TICK + 200);
    expect(b.renderHostMs(1000)).toBeCloseTo(1000 - (100 - 4 * TICK) - 100, 0);
  });

  it('extrapolates projectiles, clamped', () => {
    const b = make();
    b.push(snap(0, 0, 0, [{ id: 1, kind: 'bolt', owner: 0, pos: [0, 1, 0], vel: [10, 0, 0], radius: 0.16, reflected: false, skin: 'orb' }]), 0);
    expect(b.extrapolatedProjectiles(50)[0].pos[0]).toBeCloseTo(0.5, 3);
    expect(b.extrapolatedProjectiles(5000)[0].pos[0]).toBeCloseTo(1.5, 3);
  });

  it('holds the newest when render time runs past it', () => {
    const b = make();
    b.push(snap(0, 0), 0);
    b.push(snap(2, 4), 2 * TICK);
    const pose = emptyPose();
    b.sampleWizard(0, 10_000, pose);
    expect(pose.pos[0]).toBe(4);
  });
});

describe('SnapshotBuffer clock recovery', () => {
  it('takes a lasting rise in latency after a few late snapshots, not over tens of seconds', () => {
    const b = make();
    for (let i = 0; i < 10; i++) b.push(snap(i * 2, i), i * 2 * TICK + 40);
    const before = b.renderHostMs(20 * TICK + 40);
    // 140 ms instead of 40 from here on.
    for (let i = 10; i < 13; i++) b.push(snap(i * 2, i), i * 2 * TICK + 340);
    expect(b.resyncs).toBe(1);
    expect(b.renderHostMs(26 * TICK + 340)).toBeCloseTo(26 * TICK - 100, 0);
    expect(before).toBeCloseTo(20 * TICK - 100, 0);
  });

  it('ignores one late snapshot (jitter)', () => {
    const b = make();
    for (let i = 0; i < 10; i++) b.push(snap(i * 2, i), i * 2 * TICK + 40);
    b.push(snap(20, 10), 20 * TICK + 400);
    b.push(snap(22, 11), 22 * TICK + 40);
    expect(b.resyncs).toBe(0);
    expect(b.renderHostMs(22 * TICK + 40)).toBeCloseTo(22 * TICK - 100, 0);
  });

  it('resync starts the estimate over from the next snapshot and still refuses old ones', () => {
    const b = make();
    for (let i = 0; i < 5; i++) b.push(snap(i * 2, i), i * 2 * TICK + 40);
    const held = b.renderHostMs(9 * TICK + 40);
    b.resync();
    // Until a new snapshot arrives the old estimate stands (no fall back to the oldest snapshot).
    expect(b.renderHostMs(9 * TICK + 40)).toBe(held);
    expect(b.push(snap(4, 2), 5000)).toBe(false);
    expect(b.push(snap(200, 100), 200 * TICK + 140)).toBe(true);
    expect(b.renderHostMs(200 * TICK + 140)).toBeCloseTo(200 * TICK - 100, 0);
  });

  it('recovers from one snapshot with a tick far in the future', () => {
    const b = make();
    for (let i = 0; i < 10; i++) b.push(snap(i * 2, i), i * 2 * TICK + 40);
    expect(b.push(snap(5e8, 0), 20 * TICK + 40)).toBe(true);
    let taken = -1;
    for (let i = 11; i < 40; i++) if (b.push(snap(i * 2, i), i * 2 * TICK + 40) && taken < 0) taken = i;
    expect(taken).toBeLessThanOrEqual(20); // a third of a second at 30 Hz
    expect(b.newest!.tick).toBe(78);
    expect(b.renderHostMs(78 * TICK + 40)).toBeCloseTo(78 * TICK - 100, 0);
  });

  it('does not start over for the same old snapshot sent again and again', () => {
    const b = make();
    for (let i = 0; i < 10; i++) b.push(snap(i * 2, i), i * 2 * TICK + 40);
    for (let i = 0; i < 50; i++) expect(b.push(snap(4, 2), 500 + i)).toBe(false);
    expect(b.newest!.tick).toBe(18);
  });
});
