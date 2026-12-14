import { describe, expect, it } from 'vitest';
import { AUDIO_CONFIG } from './audioConfig';
import { VoicePool, pickVictim, type AdmitRequest, type PooledVoice } from './voices';
import type { BusId, VoiceGroup } from './types';

function voice(id: string, o: Partial<{ group: VoiceGroup; bus: BusId; priority: number; started: number; loop: boolean; distance: number }> = {}) {
  const v: PooledVoice & { stolen: number | null } = {
    id,
    group: o.group ?? 'world',
    bus: o.bus ?? 'sfx',
    priority: o.priority ?? 50,
    started: o.started ?? 0,
    loop: o.loop ?? false,
    distance: o.distance ?? 0,
    stolen: null,
    steal(fade) {
      this.stolen = fade;
    },
  };
  return v;
}

const req = (id: string, o: Partial<AdmitRequest> = {}): AdmitRequest => ({
  id, group: 'world', bus: 'sfx', priority: 50, maxInstances: 4, loop: false, distance: 0, ...o,
});

describe('VoicePool caps and stealing', () => {
  it('per-id cap steals the oldest instance', () => {
    const pool = new VoicePool();
    const vs = [0, 1, 2].map((t) => voice('a', { started: t }));
    vs.forEach((v) => pool.add(v));
    const r = pool.admit(req('a', { maxInstances: 3 }), 10);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.victims).toEqual([vs[0]]);
    pool.evict(r.ok ? r.victims : []);
    expect(vs[0].stolen).toBe(AUDIO_CONFIG.voices.stealFadeMs);
    expect(pool.size).toBe(2);
  });

  it('group cap applies across ids', () => {
    const pool = new VoicePool();
    const cap = AUDIO_CONFIG.voices.groups.focus.cap;
    for (let i = 0; i < cap; i++) pool.add(voice(`f${i}`, { group: 'focus', priority: 100, started: i }));
    const r = pool.admit(req('new', { group: 'focus', priority: 100 }), 10);
    expect(r.ok && r.victims.map((v) => v.id)).toEqual(['f0']);
  });

  it('sfx bus cap counts every sfx voice', () => {
    const pool = new VoicePool();
    const groups: VoiceGroup[] = ['player', 'enemy', 'boss', 'world'];
    for (let i = 0; i < AUDIO_CONFIG.voices.sfxCap; i++) pool.add(voice(`s${i}`, { group: groups[i % 4], priority: 60, started: i }));
    // Group caps are full too, but the bus cap alone needs one victim.
    const r = pool.admit(req('x', { group: 'ui', bus: 'ui', priority: 30 }), 100);
    expect(r.ok && r.victims).toEqual([]);
    const r2 = pool.admit(req('y', { group: 'world', priority: 60 }), 100);
    expect(r2.ok).toBe(true);
  });

  it('steals the lowest priority and drops a newcomer below every candidate', () => {
    const pool = new VoicePool();
    const hi = voice('a', { priority: 90, started: 0 });
    const lo = voice('a', { priority: 40, started: 5 });
    pool.add(hi);
    pool.add(lo);
    const r = pool.admit(req('a', { maxInstances: 2, priority: 60 }), 10);
    expect(r.ok && r.victims).toEqual([lo]);
    const pool2 = new VoicePool();
    pool2.add(voice('b', { priority: 90 }));
    expect(pool2.admit(req('b', { maxInstances: 1, priority: 50 }), 10)).toEqual({ ok: false, reason: 'cap' });
  });

  it('loops: the farthest goes first', () => {
    const near = voice('l', { loop: true, distance: 3, started: 0 });
    const far = voice('l', { loop: true, distance: 30, started: 5 });
    expect(pickVictim([near, far])).toBe(far);
    expect(pickVictim([voice('o', { started: 2 }), voice('o', { started: 1 })])?.started).toBe(1);
  });
});

describe('VoicePool global cap and admission', () => {
  it('a global cap of 32 counts every bus; the lowest priority, then the oldest, is stolen', () => {
    expect(AUDIO_CONFIG.voices.globalCap).toBe(32);
    const pool = new VoicePool();
    const groups: VoiceGroup[] = ['ambience', 'ui', 'sting', 'voice', 'player', 'enemy', 'boss', 'world'];
    const prio: Record<string, number> = { ambience: 40, ui: 30, sting: 95, voice: 85, player: 80, enemy: 70, boss: 90, world: 50 };
    for (let i = 0; i < 32; i++) {
      const group = groups[i % groups.length];
      const bus: BusId = ['player', 'enemy', 'boss', 'world'].includes(group) ? 'sfx' : group === 'sting' ? 'musicSting' : (group as BusId);
      pool.add(voice(`v${i}`, { group, bus, priority: prio[group], started: i }));
    }
    const r = pool.admit(req('new', { group: 'enemy', priority: 70 }), 100);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.victims.map((v) => [v.group, v.started])).toEqual([['ui', 1]]);
    // A smaller cap from the constructor (low-end devices).
    const small = new VoicePool(AUDIO_CONFIG.voices, Math.random, 2);
    small.add(voice('a', { started: 0 }));
    small.add(voice('b', { started: 1 }));
    const r2 = small.admit(req('c'), 5);
    expect(r2.ok && r2.victims.map((v) => v.id)).toEqual(['a']);
  });

  it('picks victims first and changes nothing when the newcomer is refused', () => {
    const pool = new VoicePool();
    const lo = voice('x', { priority: 10, started: 0 });
    const hi = voice('y', { group: 'focus', priority: 100, started: 1 });
    pool.add(lo);
    for (let i = 0; i < AUDIO_CONFIG.voices.groups.focus.cap; i++) pool.add(i === 0 ? hi : voice(`f${i}`, { group: 'focus', priority: 100, started: 2 + i }));
    // The id cap alone would steal `lo`, but the focus group cap has no victim below 60: refused.
    const r = pool.admit(req('x', { group: 'focus', priority: 60, maxInstances: 1 }), 10);
    expect(r).toEqual({ ok: false, reason: 'cap' });
    expect(lo.stolen).toBeNull();
    expect(pool.size).toBe(1 + AUDIO_CONFIG.voices.groups.focus.cap);
    // Refusal did not record a start: an acceptable retry right away is not rate-limited.
    expect(pool.admit(req('x', { priority: 60, maxInstances: 1 }), 10).ok).toBe(true);
    expect(lo.stolen).toBeNull();
  });

  it('one victim can satisfy several caps at once', () => {
    const pool = new VoicePool();
    for (let i = 0; i < AUDIO_CONFIG.voices.groups.focus.cap; i++) pool.add(voice('k', { group: 'focus', priority: 100, started: i }));
    const r = pool.admit(req('k', { group: 'focus', priority: 100, maxInstances: AUDIO_CONFIG.voices.groups.focus.cap }), 10);
    expect(r.ok && r.victims).toHaveLength(1);
  });

  it('50 casts in one frame: one admitted, 49 dropped by the repeat gap, no voices stolen', () => {
    const pool = new VoicePool();
    const vs = [0, 1].map((t) => voice('sfx_bolt_cast', { started: t }));
    vs.forEach((v) => pool.add(v));
    let ok = 0;
    for (let i = 0; i < 50; i++) {
      const r = pool.admit(req('sfx_bolt_cast', { maxInstances: 6 }), 5);
      if (r.ok) {
        ok++;
        pool.evict(r.victims);
        pool.add(voice('sfx_bolt_cast', { started: 5 }));
      }
    }
    expect(ok).toBe(1);
    expect(pool.dropped.rate).toBe(49);
    expect(vs.every((v) => v.stolen === null)).toBe(true);
  });

  it('reuses its result and scratch arrays (no allocation per admit)', () => {
    const pool = new VoicePool();
    pool.add(voice('a', { started: 0 }));
    const r1 = pool.admit(req('a', { maxInstances: 1 }), 1);
    const v1 = r1.ok ? r1.victims : null;
    const r2 = pool.admit(req('b', { maxInstances: 1 }), 2);
    expect(r2).toBe(r1);
    expect(r2.ok && r2.victims).toBe(v1);
    expect(r2.ok && r2.victims).toHaveLength(0);
  });
});

describe('VoicePool rate limits', () => {
  it('default 25 ms between starts of one id', () => {
    const pool = new VoicePool();
    expect(pool.admit(req('a'), 1).ok).toBe(true);
    expect(pool.admit(req('a'), 1.01)).toEqual({ ok: false, reason: 'rate' });
    expect(pool.admit(req('a'), 1.03).ok).toBe(true);
  });

  it('per-id and prefix overrides', () => {
    const pool = new VoicePool();
    expect(AUDIO_CONFIG.voices.minGapMs).toBe(25);
    expect(pool.minGapMs('sfx_wizard_no_mana')).toBe(700);
    expect(pool.minGapMs('ui_slider_tick')).toBe(50);
    expect(pool.minGapMs('sfx_skin_pig_launch')).toBe(35);
    expect(pool.minGapMs('sfx_blast_cast')).toBe(25);
    expect(pool.minIntervalMs('sfx_blast_cast')).toBe(25);
    expect(pool.admit(req('sfx_wizard_no_mana'), 0).ok).toBe(true);
    expect(pool.admit(req('sfx_wizard_no_mana'), 0.5).ok).toBe(false);
    expect(pool.admit(req('sfx_wizard_no_mana'), 0.71).ok).toBe(true);
  });
});

describe('VoicePool variation', () => {
  it('round-robins every variant per bag with no immediate repeat', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pool = new VoicePool(AUDIO_CONFIG.voices, rand);
    const picks = Array.from({ length: 300 }, () => pool.pickVariant('v', 3));
    for (let i = 1; i < picks.length; i++) expect(picks[i]).not.toBe(picks[i - 1]);
    for (let b = 0; b < 100; b++) expect(new Set(picks.slice(b * 3, b * 3 + 3)).size).toBe(3);
    expect(pool.pickVariant('one', 1)).toBe(0);
  });

  it('pitch and gain jitter stay in bounds', () => {
    for (const r of [0, 0.25, 0.999]) {
      const pool = new VoicePool(AUDIO_CONFIG.voices, () => r);
      const rate = pool.pitchJitter(0.06);
      expect(rate).toBeGreaterThanOrEqual(0.94);
      expect(rate).toBeLessThanOrEqual(1.06);
      expect(Math.abs(pool.gainJitter())).toBeLessThanOrEqual(1.5);
      expect(pool.pitchJitter(0)).toBe(1);
    }
  });
});
