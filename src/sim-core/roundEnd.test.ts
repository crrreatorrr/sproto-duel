/** Nothing happens to a round once it is decided: casts in progress stop, and nobody takes damage. */
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { fx } from './fixed';
import { emptyInput } from './index';
import { A_BLAST, A_ULT } from './wizard';
import { SimWorld } from './world';

const ULT_MAX = fx(CONFIG.spells.ultimate.chargeMax);

function fighting(): SimWorld {
  const w = new SimWorld({ seed: 3, rules: 'versus', arena: 'moonlit', staffs: [null, null] });
  const idle = [emptyInput(), emptyInput()];
  while (w.match.phase !== 'fight') w.step(idle);
  return w;
}

const press = (a: number) => {
  const f = emptyInput();
  f.press = 1 << a;
  return f;
};

/** KO seat `seat` right now (the round is decided in this tick). */
const ko = (w: SimWorld, seat: number) => w.spells.dealDamage(w.wizards[seat], w.wizards[1 - seat], w.wizards[seat].health + fx(1000), { x: 0, y: 0, z: 0 }, 'bolt', null, 0);

describe('round end', () => {
  it('an Ultimate still charging when the round is decided is not released, and its charge carries over', () => {
    expect(CONFIG.match.ultCarriesOver).toBe(true);
    const w = fighting();
    const p = w.wizards[0];
    p.ult = ULT_MAX;
    const idle = emptyInput();
    w.step([press(A_ULT), idle]);
    expect(p.cast?.spell).toBe('ultimate');
    ko(w, 1);
    expect(w.match.phase).toBe('roundEnd');
    let waves = 0;
    w.events.on('ultWave', () => waves++);
    while (w.match.phase !== 'fight' && !w.over) w.step([idle, idle]);
    expect(waves).toBe(0);
    expect(w.match.round).toBe(2);
    expect(p.ult).toBe(ULT_MAX);
  });

  it('a Blast still charging when the round is decided does not fire', () => {
    const w = fighting();
    const idle = emptyInput();
    w.step([press(A_BLAST), idle]);
    expect(w.wizards[0].cast?.spell).toBe('blast');
    ko(w, 1);
    let casts = 0;
    w.events.on('cast', () => casts++);
    while (w.match.phase !== 'fight' && !w.over) w.step([idle, idle]);
    expect(casts).toBe(0);
  });

  it('the winner takes no damage after the KO (fire ring, hazards, spells in flight)', () => {
    const w = fighting();
    const p = w.wizards[0];
    ko(w, 1);
    expect(w.match.phase).toBe('roundEnd');
    // Standing in the fire ring through the whole round-end pause.
    const r = w.arena.fireRadius;
    const idle = emptyInput();
    const before = p.health;
    const ult = p.ult;
    let hurt = 0;
    w.events.on('damage', (e) => { if (e.w === 0 && e.n > 0) hurt++; });
    while (w.match.phase === 'roundEnd') {
      p.pos.x = r;
      p.pos.z = 0;
      w.step([idle, idle]);
    }
    expect(hurt).toBe(0);
    expect(p.alive).toBe(true);
    expect(p.health).toBe(before);
    expect(p.ult).toBe(ult);
  });
});
