/**
 * Shields and clashes in the sim (src/sim-core/spells.ts shieldBlock and clash), which no unit test
 * covered (QA DUEL-015): a perfect shield sends a bolt back harder, a late one only deflects it,
 * equal spells cancel in mid-air, and the stronger one goes on weakened.
 */
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { ONE, fx } from './fixed';
import { quantizeAim } from './testing/bot';
import { A_BOLT, A_SHIELD, emptyInput, type SimInput } from './wizard';
import { SimWorld } from './world';

const S = CONFIG.spells;
const m = (v: number) => v / ONE;

/** A Local Versus fight past its intro, the two wizards `gap` m apart on the z axis. */
function fight(gap: number): SimWorld {
  const w = new SimWorld({ seed: 7, rules: 'versus', arena: 'moonlit', staffs: [null, null] });
  while (w.actionsLocked) w.step([null, null]);
  const [a, b] = w.wizards;
  a.pos.x = b.pos.x = 0;
  a.pos.z = -fx(gap / 2);
  b.pos.z = fx(gap / 2);
  a.mana = a.maxMana;
  b.mana = b.maxMana;
  w.events.take();
  return w;
}

/** Seat `seat`'s input, aimed at the other wizard's chest, pressing `actions`. */
function aimed(w: SimWorld, seat: number, ...actions: number[]): SimInput {
  const t = w.wizards[1 - seat];
  const f: SimInput = { ...emptyInput(), press: actions.reduce((p, a) => p | (1 << a), 0) };
  quantizeAim(w, seat, t.pos.x, t.pos.y + t.chestY, t.pos.z, f);
  f.facing = f.aimYaw;
  return f;
}

const run = (w: SimWorld, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.step([aimed(w, 0), aimed(w, 1)]);
};
const events = (w: SimWorld, type: string) => w.events.list.filter((e) => e.type === type);
const damageTo = (w: SimWorld, seat: number) => events(w, 'damage').filter((e) => e.w === seat);

describe('shields', () => {
  it('a shield raised as the bolt flies is perfect: the bolt goes back at its caster, harder', () => {
    const w = fight(5);
    const [a, b] = w.wizards;
    const hpA = a.health, hpB = b.health;
    w.step([aimed(w, 0, A_BOLT), aimed(w, 1, A_SHIELD)]);
    const bolt = w.spells.active.find((p) => p.kind === 'bolt');
    expect(bolt, 'no bolt was cast').toBeDefined();
    run(w, 60);
    const block = events(w, 'block');
    expect(block.length).toBe(1);
    expect(block[0].w).toBe(1);
    expect(block[0].f, 'the block was not perfect').toBe(true);
    expect(events(w, 'perfect').map((e) => e.w)).toEqual([1]);
    expect(b.stats.perfects).toBe(1);
    expect(b.health).toBe(hpB);
    // The reflected bolt hits its own caster for reflectDamageMultiplier x its damage.
    const hits = damageTo(w, 0);
    expect(hits.length).toBe(1);
    expect(m(hits[0].n)).toBeCloseTo(S.bolt.damage * S.shield.reflectDamageMultiplier, 2);
    expect(a.health).toBeLessThan(hpA);
  });

  it('a shield already up for longer than the perfect window only deflects', () => {
    const w = fight(5);
    const [a, b] = w.wizards;
    const hpA = a.health, hpB = b.health;
    w.step([aimed(w, 0), aimed(w, 1, A_SHIELD)]);
    run(w, Math.ceil(S.shield.perfectWindow * 60) + 6);
    expect(b.shielded).toBe(true);
    w.step([aimed(w, 0, A_BOLT), aimed(w, 1)]);
    run(w, 60);
    const block = events(w, 'block');
    expect(block.length).toBe(1);
    expect(block[0].f, 'a late shield gave a perfect block').toBe(false);
    expect(events(w, 'perfect').length).toBe(0);
    expect(b.stats.perfects).toBe(0);
    // Nobody is hurt: the bolt glances off and fizzles.
    expect(b.health).toBe(hpB);
    expect(a.health).toBe(hpA);
  });
});

describe('clashes', () => {
  it('two equal bolts head-on cancel in mid-air', () => {
    const w = fight(12);
    const [a, b] = w.wizards;
    const hpA = a.health, hpB = b.health;
    w.step([aimed(w, 0, A_BOLT), aimed(w, 1, A_BOLT)]);
    expect(w.spells.active.filter((p) => p.kind === 'bolt').length).toBe(2);
    run(w, 60);
    const clash = events(w, 'clash');
    expect(clash.length).toBe(1);
    expect(clash[0].s, 'an equal clash had a winner').toBe('');
    expect(w.spells.active.length).toBe(0);
    expect(a.health).toBe(hpA);
    expect(b.health).toBe(hpB);
  });

  it('the stronger spell wins, slowed and weakened by what it beat', () => {
    const w = fight(12);
    const a = w.wizards[0];
    const hpA = a.health;
    a.clashPowerMultiplier = 2 * ONE;
    w.step([aimed(w, 0, A_BOLT), aimed(w, 1, A_BOLT)]);
    const mine = w.spells.active.find((p) => p.owner === a)!;
    const speed = Math.hypot(mine.vel.x, mine.vel.y, mine.vel.z);
    for (let i = 0; i < 60 && !events(w, 'clash').length; i++) run(w, 1);
    const clash = events(w, 'clash');
    expect(clash.length).toBe(1);
    expect(clash[0].s).toBe('bolt');
    expect(clash[0].n).toBe(mine.id);
    // Power 2 - 1 = 1 of 2: half its damage, and it keeps winnerSpeedKeep of its speed.
    expect(m(mine.damage)).toBeCloseTo(S.bolt.damage / 2, 3);
    expect(Math.hypot(mine.vel.x, mine.vel.y, mine.vel.z) / speed).toBeCloseTo(CONFIG.clash.winnerSpeedKeep, 2);
    run(w, 60);
    const hits = damageTo(w, 1);
    expect(hits.length).toBe(1);
    expect(m(hits[0].n)).toBeCloseTo(S.bolt.damage / 2, 2);
    expect(a.health).toBe(hpA);
  });
});
