import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { solidDistance } from './arena';
import { ARENA_IDS, ONE, SimWorld, emptyInput } from './index';

const J = CONFIG.wizard.jump;
const APEX = J.velocity ** 2 / (2 * J.gravity);
const HP = CONFIG.wizard.maxHealth * ONE;
const JUMP = 1 << 6, DODGE = 1 << 5;

function seeded(a: number): () => number {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Two wizards mash jump, dodge, sprint and run into each other among the arena's cover for 14 s, with
 * random knockback. Counts jumps that did not start from footing (or within coyote time of it) and
 * jumps that rose past the apex. `fault` hands a wizard false footing in the air now and then.
 */
function mash(seed: number, fault = false) {
  const rnd = seeded(seed);
  const w = new SimWorld({ seed, rules: 'versus', arena: ARENA_IDS[seed % ARENA_IDS.length], staffs: [null, null] });
  while (w.actionsLocked) w.step([null, null]);
  const st = w.wizards.map(() => ({ move: 0, from: 0, air: 99 }));
  const toward = (dx: number, dz: number) => 1 + (((Math.round((Math.atan2(dx, dz) / (2 * Math.PI)) * 32) & 31) << 2) | 3);
  let jumps = 0, badTakeoffs = 0, badRises = 0, side = 0;
  for (let t = 0; t < 840 && !w.actionsLocked; t++) {
    const before = w.wizards.map((z) => ({ y: z.pos.y, jumps: z.jumps, grounded: z.grounded, coyote: z.coyote }));
    w.step(w.wizards.map((z, i) => {
      const o = w.wizards[1 - i], f = emptyInput();
      if (rnd() < 0.05) st[i].move = rnd() < 0.5 ? 1 + ((Math.floor(rnd() * 32) << 2) | 3) : -1;
      f.move = st[i].move === -1 ? toward(o.pos.x - z.pos.x, o.pos.z - z.pos.z) : st[i].move; // -1: press into the other wizard
      if (Math.hypot(z.pos.x, z.pos.z) > 13 * ONE) f.move = toward(-z.pos.x, -z.pos.z);
      f.held = rnd() < 0.5 ? 2 : 0;
      if (rnd() < 0.3) f.press |= JUMP;
      if (rnd() < 0.02) f.press |= DODGE;
      if (rnd() < 0.01) z.addKnockback(Math.round((rnd() - 0.5) * ONE), Math.round((rnd() - 0.5) * ONE), 25 * ONE);
      z.health = HP;
      if (fault && t % 97 === 50 && !z.grounded) z.grounded = true;
      return f;
    }));
    w.wizards.forEach((z, i) => {
      const b = before[i], o = w.wizards[1 - i];
      if (!b.grounded && Math.hypot(z.pos.x - o.pos.x, z.pos.z - o.pos.z) < 0.87 * ONE) side++;
      if (z.jumps > b.jumps) {
        jumps++;
        st[i].from = b.y;
        st[i].air = 0;
        const onTop = w.arena.obstacles.some((q) => q.solids.some((s) => Math.abs(s.y1 - b.y) <= 0.03 * ONE && solidDistance(s, z.pos.x, z.pos.z) < z.radius + 0.35 * ONE));
        if (b.y !== 0 && b.coyote <= 0 && !onTop) badTakeoffs++;
      } else if (z.grounded) st[i].air = 99;
      else if (++st[i].air < 60 && (z.pos.y - st[i].from) / ONE > APEX + 0.02) badRises++;
    });
  }
  return { jumps, badTakeoffs, badRises, side };
}

const total = (seeds: number, fault?: boolean) => {
  const sum = { jumps: 0, badTakeoffs: 0, badRises: 0, side: 0 };
  for (let s = 1; s <= seeds; s++) {
    const r = mash(s, fault);
    for (const k of Object.keys(sum) as (keyof typeof sum)[]) sum[k] += r[k];
  }
  return sum;
};

describe('jump mashing in the match simulation', () => {
  it('never jumps in the air, not even against the other wizard', () => {
    const r = total(150);
    expect(r.jumps).toBeGreaterThan(3000);
    expect(r.side).toBeGreaterThan(300); // they did meet in the air
    expect({ badTakeoffs: r.badTakeoffs, badRises: r.badRises }).toEqual({ badTakeoffs: 0, badRises: 0 });
  });

  it('would notice a double jump', () => {
    expect(total(10, true).badTakeoffs).toBeGreaterThan(10);
  });
});
