/** Regression tests for the December 2026 QA pass (finding ids SD-xx). */
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { REWARD_SPELL_INFO } from '../spells/rewardCatalog';
import { ONE, cos, fx, sec, sin } from './fixed';
import { replay } from './replay';
import type { DuelLog } from './log';
import { BUSY, Bot, quantizeAim } from './testing/bot';
import { recordMatch } from './testing/record';
import { A_BLAST, A_BOLT, A_SHIELD, A_STUN, A_ULT, emptyInput, type SimInput } from './wizard';
import { SimWorld, type SimSetup } from './world';

const any = { anyVersion: true };
const RS = CONFIG.rewardSpells;
const POINT = { x: 0, y: ONE, z: 0 };

function world(o: Partial<SimSetup> = {}, brains = false): SimWorld {
  const w = new SimWorld({ seed: 7, rules: 'online', arena: 'moonlit', staffs: [null, null], ...o });
  if (!brains) w.ais.length = 0;
  while (w.actionsLocked) w.step([null, null]);
  w.events.list.length = 0;
  return w;
}
const boss = (id = 'sahil', o: Partial<SimSetup> = {}) => world({ rules: 'gauntlet', bossId: id, ...o });
const press = (...a: number[]): SimInput => ({ ...emptyInput(), press: a.reduce((p, x) => p | (1 << x), 0) });
const ko = (w: SimWorld, seat: number) => w.spells.dealDamage(w.wizards[seat], w.wizards[1 - seat], fx(9999), POINT, 'bolt', null, 0);
/** Seat `seat` takes the round and the next fight starts (or the match ends). */
const toNextFight = (w: SimWorld) => {
  do w.step([null, null]);
  while (w.match.phase !== 'fight' && !w.over);
};

describe('an absurd speed or position (SD-01)', () => {
  it('a wizard moved by a hostile snapshot still finishes its tick', () => {
    for (const v of [1e12, 1e30, 1e300, Infinity]) {
      for (const set of [(w: SimWorld) => { w.wizards[1].vel.x = v; }, (w: SimWorld) => { w.wizards[1].knock.z = v; }, (w: SimWorld) => { w.wizards[1].pos.x = v; }]) {
        const w = world();
        set(w);
        w.step([null, null]);
        expect(w.tick).toBeGreaterThan(0);
      }
    }
  });
});

describe('attacking shows you in a Vape Cloud (SD-02)', () => {
  it('every attack restarts sinceAttack; a shield does not', () => {
    for (const [a, reveals] of [[A_BOLT, true], [A_BLAST, true], [A_STUN, true], [A_ULT, true], [A_SHIELD, false]] as const) {
      const w = boss();
      const p = w.wizards[0];
      p.mana = p.maxMana;
      if (a === A_ULT) p.ult = fx(CONFIG.spells.ultimate.chargeMax);
      const casts = p.stats.casts;
      w.step([press(a)]);
      let least = p.sinceAttack;
      for (let i = 0; i < 90; i++) {
        w.step([emptyInput()]);
        least = Math.min(least, p.sinceAttack);
      }
      expect(p.stats.casts).toBeGreaterThan(casts);
      if (reveals) expect(least).toBeLessThan(200);
      else expect(least).toBeGreaterThan(1e8);
    }
  });

  it('holding fire inside the cloud stops the healing, and the boss sees you', () => {
    const w = world({ rules: 'gauntlet', bossId: 'agent', learned: ['vape'] }, true);
    const p = w.wizards[0], e = w.wizards[1];
    w.arena.obstacles.length = 0;
    w.rewards.addSmoke(0, p.pos.x, p.pos.z, fx(RS.vape.radius), fx(RS.vape.height), sec(RS.vape.duration));
    let healed = 0, lost = 0, n = 0;
    w.events.on('rewardHeal', (ev) => { healed += ev.n; });
    const ai = w.ais[0] as unknown as { lost: boolean };
    for (let i = 0; i < 180; i++) {
      p.health = fx(100);
      p.stunTime = p.knock.x = p.knock.z = 0;
      const f: SimInput = { ...emptyInput(), held: 1 };
      quantizeAim(w, 0, e.pos.x, e.pos.y + e.chestY, e.pos.z, f);
      f.facing = f.aimYaw;
      w.step([f]);
      if (i < 30) continue;
      n++;
      if (ai.lost) lost++;
    }
    expect(healed).toBe(0);
    expect(lost).toBeLessThan(n / 4);
  });

  it('the New Spell text prints the healing from config (SD-39)', () => {
    expect(REWARD_SPELL_INFO.vape.description).toContain(`You heal ${RS.vape.healPerSecond} HP/s`);
  });
});

describe('forfeits', () => {
  it('a CPU seat cannot forfeit in a log (SD-03)', () => {
    for (const [rules, bossId] of [['gauntlet', 'tinubu'], ['gauntlet', 'obama'], ['quick', undefined]] as const) {
      const log = { schema: 1, simVersion: 'x', seed: 1, rules, bossId, staffs: [null, null], ticks: 1, inputs: ['AA=='], forfeit: { tick: 0, seat: 1 } } as unknown as DuelLog;
      const r = replay(log, any);
      expect(r.ok).toBe(false);
      expect(r.error).toBe('a CPU seat cannot forfeit');
    }
  });

  it('a person may still forfeit offline, and loses', () => {
    const rec = recordMatch({ seed: 5, rules: 'quick', arena: 'moonlit', staffs: [null, null] }, [new Bot(5, 0, BUSY)], { forfeit: { tick: 600, seat: 0 } });
    const r = replay(rec.log, any);
    expect(r.error).toBeUndefined();
    expect([r.winnerSeat, r.endReason]).toEqual([1, 'forfeit']);
  });

  it('leaving after the match is decided keeps the result; before that it loses (SD-08)', () => {
    for (const leaver of [0, 1]) {
      const w = world();
      ko(w, 1);
      // 1-0 in the round-end pause: not decided yet.
      expect(w.match.phase).toBe('roundEnd');
      toNextFight(w);
      ko(w, 1);
      expect(w.decidedWinner).toBe(0);
      w.step([null, null]);
      w.forfeit(leaver);
      expect([w.over, w.match.winner, w.match.forfeit]).toEqual([true, 0, -1]);
    }
    const w = world();
    ko(w, 1);
    w.step([null, null]);
    w.forfeit(0);
    expect([w.over, w.match.winner, w.match.forfeit]).toEqual([true, 1, 0]);
  });

  it('a second drawn round has settled the match too', () => {
    const w = world();
    for (let i = 0; i < 2; i++) {
      w.match.timer = 100;
      w.step([null, null]);
      if (i === 0) toNextFight(w);
    }
    expect(w.match.phase).toBe('roundEnd');
    w.forfeit(1);
    expect([w.over, w.match.winner, w.match.forfeit]).toEqual([true, -1, -1]);
  });

  it('a log whose winner left on the victory pose replays to the same win', () => {
    const setup: SimSetup = { seed: 101, rules: 'online', arena: 'moonlit', staffs: [null, null] };
    const bots = () => [new Bot(1, 0, BUSY), new Bot(2, 1, BUSY)];
    const probe = new SimWorld(setup);
    const pb = bots();
    while (probe.decidedWinner < 0) probe.step([pb[0].input(probe), pb[1].input(probe)]);
    const winner = probe.decidedWinner;
    const rec = recordMatch(setup, bots(), { forfeit: { tick: probe.tick + 20, seat: winner } });
    expect(rec.world.match.winner).toBe(winner);
    const r = replay(rec.log, any);
    expect(r.error).toBeUndefined();
    expect(r.winnerSeat).toBe(winner);
    expect(r.endReason).not.toBe('forfeit');
    expect(r.endHash).toBe(rec.world.hash());
  });
});

describe('a log seed (SD-14)', () => {
  it('must fit 32 bits, so two seeds never name the same match', () => {
    const rec = recordMatch({ seed: -5, rules: 'online', arena: 'moonlit', staffs: [null, null] }, [new Bot(5, 0, BUSY), new Bot(6, 1, BUSY)], { forfeit: { tick: 60, seat: 1 } });
    expect(replay(rec.log, any).ok).toBe(true);
    for (const d of [2 ** 32, -(2 ** 32), 2 ** 33]) expect(replay({ ...rec.log, seed: rec.log.seed + d }, any).error).toBe('seed must be a 32-bit integer');
  });
});

describe('a knockout in the tick a boss transforms (SD-09)', () => {
  /** Stage 2, then the player and the boss's bar fall in the same tick. */
  function bothFall(smoke: boolean): SimWorld {
    const w = boss('sahil', { learned: ['vape'] });
    const [p, e] = w.wizards;
    ko(w, 1);
    e.evolveTime = 0;
    expect(w.stages[0].stage).toBe(1);
    if (smoke) w.rewards.addSmoke(0, p.pos.x, p.pos.z, fx(2.5), fx(3.2), sec(6));
    p.sinceAttack = 1e9;
    w.spells.dealDamage(p, e, fx(9999), POINT, 'bolt', null, 0);
    expect([p.alive, p.health]).toEqual([true, 0]);
    if (!smoke) ko(w, 1);
    return w;
  }

  it('the potion does not undo it: the stage restarts and the checkpoint is spent', () => {
    const w = bothFall(false);
    expect(w.wizards[0].health).toBe(0);
    w.step([null]);
    expect(w.checkpoints).toBe(1);
    expect(w.match.phase).toBe('intro');
    expect(w.wizards[0].health).toBe(w.wizards[0].maxHealth);
  });

  it('nor does the healing of your own Vape Cloud', () => {
    const w = bothFall(true);
    w.step([null]);
    expect(w.checkpoints).toBe(1);
  });
});

describe('god mode and the stun beam (SD-12)', () => {
  it('shows no STUNNED on an immune wizard', () => {
    for (const god of [false, true]) {
      const w = boss('sahil', { godMode: god });
      const [p, e] = w.wizards;
      p.pos.x = e.pos.x;
      p.pos.z = e.pos.z - fx(3);
      w.events.list.length = 0;
      const from = { x: e.pos.x, y: p.pos.y + p.chestY, z: e.pos.z };
      (w.spells as unknown as { fireBeam(c: typeof p, o: typeof from, d: typeof from, r: boolean): void }).fireBeam(e, from, { x: 0, y: 0, z: -ONE }, false);
      expect(w.events.list.some((x) => x.type === 'impact' && x.s === 'stun')).toBe(true);
      expect(p.stunned).toBe(!god);
      expect(w.events.list.some((x) => x.type === 'stunned')).toBe(!god);
    }
  });
});

describe('a boss kept behind cover (SD-07, SD-13)', () => {
  it('Tinubu does not leave a player circling one rock alone for minutes', () => {
    const w = world({ rules: 'gauntlet', bossId: 'tinubu', seed: 900 }, true);
    const [p, e] = w.wizards;
    let hitAt = 0, worst = 0;
    w.events.on('damage', (ev) => {
      if (ev.w === 0) hitAt = w.tick;
    });
    const start = (hitAt = w.tick);
    while (!w.over && w.tick < start + 60 * 60 * 4) {
      // Keep the nearest tall cover between the two.
      const f: SimInput = { ...emptyInput(), held: 1 };
      let best = null as (typeof w.arena.obstacles)[number] | null;
      let bd = Infinity;
      for (const o of w.arena.obstacles) {
        const d = Math.hypot(o.x - p.pos.x, o.z - p.pos.z);
        if (o.alive && o.height >= fx(2) && d < bd) [bd, best] = [d, o];
      }
      const a = Math.round((Math.atan2(best!.x - e.pos.x, best!.z - e.pos.z) / (2 * Math.PI)) * 65536);
      const dx = best!.x + (sin(a) * 1.8) - p.pos.x, dz = best!.z + (cos(a) * 1.8) - p.pos.z;
      if (Math.hypot(dx, dz) > fx(0.3)) f.move = 1 + (((Math.round((Math.atan2(dx, dz) / (2 * Math.PI)) * 32) & 31) << 2) | 3);
      w.step([f]);
      worst = Math.max(worst, w.tick - hitAt);
    }
    // It was the whole nine minutes until the ring closed.
    expect(worst).toBeLessThan(60 * 90);
  });
});
