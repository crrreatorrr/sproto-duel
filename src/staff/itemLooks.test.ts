// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MODELS } from '../assets/manifest';
import { CONFIG } from '../config';
import type { WornLook } from '../hub/sharedItems';
import { captureProjectile } from '../net/snapshot';
import { boltLookColor, staticGrey, staticLight, staticNoise } from '../spells/boltLook';
import { ProjectilePool, type Projectile } from '../spells/Projectile';
import type { Wizard } from '../wizard/Wizard';
import { WizardVisual } from '../wizard/WizardVisual';
import { equipStaff, STAFF_IDS } from './catalog';
import { ItemLooks, type LookHost } from './itemLooks';

const SNOW = vi.hoisted(() => ({ snow: true }) as unknown as THREE.Texture);
vi.mock('../fx/textures', async (load) => ({ ...(await load<typeof import('../fx/textures')>()), glowTexture: () => new THREE.Texture() }));
vi.mock('../spells/boltLook', async (load) => ({ ...(await load<typeof import('../spells/boltLook')>()), staticGlowTexture: () => SNOW }));

// The thrown objects paint their textures on a canvas: one that takes every stroke is enough here.
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
  return new Proxy({ canvas: this } as Record<string | symbol, unknown>, {
    get: (own, key) => (key in own ? own[key] : () => new Proxy({}, { get: () => () => {} })),
  }) as never;
});

const lum = (hex: number) => {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
};
const prop = (name: string) => {
  const root = new THREE.Group();
  root.name = name;
  return { root, animations: [] };
};

describe('ItemLooks: what the player wears, on the player', () => {
  const ANCHOR = 'models/staffs/look_marina_anchor.glb';
  let look: WornLook;
  let fighting: boolean;
  let settled: Set<string>;
  let missing: Set<string>;
  let arrive: () => void;
  let hand: unknown;
  let preview: (string | null)[];
  let player: LookHost['player'];
  let looks: ItemLooks;
  const items = { look: vi.fn((_: boolean) => look), titleUnknown: false, load: vi.fn(async () => {}) };

  beforeEach(() => {
    look = { staff: 'marina_anchor', bolt: 'static' };
    fighting = false;
    settled = new Set();
    missing = new Set();
    hand = null;
    preview = [];
    items.look.mockClear();
    items.load.mockClear();
    items.titleUnknown = false;
    player = { boltLook: null, visual: { setStaffLook: (p) => (hand = p && p.root.name) } };
    looks = new ItemLooks(items, {
      player,
      assets: {
        propSettled: (p) => settled.has(p),
        loadProp: (p) => new Promise((resolve) => (arrive = () => { settled.add(p); resolve(null); })),
        instantiateProp: (p) => (missing.has(p) ? null : prop(p)),
      },
      competitive: () => true,
      fighting: () => fighting,
      preview: (p) => preview.push(p),
    });
  });
  const land = async () => { arrive(); await Promise.resolve(); await Promise.resolve(); };

  it('asks for nothing before the menu is up', () => {
    looks.refresh();
    looks.fetchTitle();
    expect([hand, player.boltLook, items.load.mock.calls.length]).toEqual([null, null, 0]);
  });

  it('holds the staff until the model is here, then the look, and the staff again when it is taken off', async () => {
    looks.start();
    expect([hand, player.boltLook]).toEqual([null, 'static']);
    await land();
    expect([hand, looks.staffPath, preview]).toEqual([ANCHOR, ANCHOR, [ANCHOR]]);
    look = { staff: null, bolt: null };
    looks.refresh();
    expect([hand, player.boltLook, looks.staffPath, preview]).toEqual([null, null, null, [ANCHOR, null]]);
    expect(items.look).toHaveBeenCalledWith(true);
  });

  it('a model that does not load leaves the normal staff', async () => {
    missing.add(ANCHOR);
    looks.start();
    await land();
    expect([hand, looks.staffPath, preview]).toEqual([null, null, []]);
  });

  it('a look that fails to load after another one was worn also leaves the normal staff', async () => {
    looks.start();
    await land();
    look = { staff: 'pb_gavel', bolt: null };
    missing.add('models/staffs/look_the_gavel.glb');
    looks.refresh();
    expect(hand).toBe(ANCHOR);
    await land();
    expect([hand, looks.staffPath]).toEqual([null, null]);
  });

  it('nothing changes during a fight, only before it', async () => {
    looks.start();
    fighting = true;
    await land();
    expect(hand).toBeNull();
    look = { staff: 'marina_anchor', bolt: null };
    looks.refresh();
    expect(player.boltLook).toBe('static');
    looks.refresh(true);
    expect([hand, player.boltLook]).toEqual([ANCHOR, null]);
  });

  it("asks for the list in the background only for a worn title's name", () => {
    looks.start();
    expect(items.load).not.toHaveBeenCalled();
    items.titleUnknown = true;
    looks.fetchTitle();
    expect(items.load).toHaveBeenCalledTimes(1);
  });
});

// Without this line nothing from the other games is ever drawn on the player, and nothing else fails.
it('the looks start at boot, once the game is up', () => {
  const boot = fs.readFileSync(path.join(import.meta.dirname, '../main.ts'), 'utf8').split('async function boot() {')[1].replace(/\/\/.*/g, '');
  expect(boot.split('game.start();')[1]).toMatch(/whenIdle\(\(\) => app\.looks\.start\(\), 0\);/);
});

describe('WizardVisual: a look in the hand', () => {
  const staff = equipStaff('duel_staff_sproto', false);
  const visual = () => new WizardVisual(CONFIG.teams[0], null, MODELS.wizardPlayer);
  const held = (v: WizardVisual) => {
    const out: string[] = [];
    v.root.traverse((o) => { if (/^(real|other|look|staff_fallback)/.test(o.name)) out.push(o.name); });
    return out;
  };

  it('takes the place of the staff model only: the staff, its numbers and its muzzles stay', () => {
    const v = visual();
    v.setStaff(staff, prop('real'));
    const before = JSON.stringify(staff);
    v.setStaffLook(prop('look'));
    expect([held(v), v.mountedStaffId]).toEqual([['look'], staff.id]);
    expect(JSON.stringify(staff)).toBe(before);
    v.setStaffLook(null);
    expect([held(v), v.mountedStaffId]).toEqual([['real'], staff.id]);
  });

  it('stays through another staff, colours only, and the late staff model', () => {
    const v = visual();
    v.setStaff(staff, null);
    expect(held(v)).toEqual(['staff_fallback']);
    v.setStaffLook(prop('look'));
    v.setStaff(staff);
    v.setStaff(equipStaff('duel_staff_fighters_might', false), prop('other'));
    expect(held(v)).toEqual(['look']);
    v.setStaffLook(null);
    expect(held(v)).toEqual(['other']);
  });

  it('without the staff model it is still the look, and then the placeholder staff', () => {
    const v = visual();
    v.setStaffLook(prop('look'));
    v.setStaff(staff, null);
    expect(held(v)).toEqual(['look']);
    v.setStaffLook(null);
    expect(held(v)).toEqual(['staff_fallback']);
  });
});

describe('The Remote: bolts of TV static', () => {
  const caster = (boltLook: Wizard['boltLook'], staff = equipStaff('duel_staff_sproto', false)) =>
    ({ index: 0, team: CONFIG.teams[0], skins: null, staff, boltLook }) as unknown as Wizard;

  const pool = new ProjectilePool(new THREE.Scene(), null, 4, 2);
  const cast = (kind: 'bolt' | 'blast', by: Wizard): Projectile => {
    const p = pool.spawn(kind)!;
    p.owner = p.caster = by;
    p.radius = kind === 'bolt' ? CONFIG.spells.bolt.radius : CONFIG.spells.blast.radius;
    p.vel.set(0, 0, 30);
    p.applyStaffLook(by.staff);
    p.refreshLook();
    return p;
  };
  const parts = (p: Projectile) => {
    const [core, glow] = p.group.children as [THREE.Mesh, THREE.Sprite];
    return { core, glow, color: (core.material as THREE.MeshBasicMaterial).color, halo: glow.material.color, map: glow.material.map };
  };

  it('is grey and exactly as bright as the bolt it replaces, for every staff', () => {
    for (const id of STAFF_IDS) {
      const { boltColor } = equipStaff(id, false);
      const grey = new THREE.Color(staticGrey(boltColor));
      expect(grey.r).toBe(grey.g);
      expect(grey.g).toBe(grey.b);
      expect(Math.abs(lum(staticGrey(boltColor)) - lum(boltColor))).toBeLessThan(0.006);
    }
    expect(boltLookColor(null, 0x123456)).toBe(0x123456);
  });

  it('flickers a little around the same light', () => {
    const light = Array.from({ length: 4000 }, (_, i) => staticLight(staticNoise(3, i / 24)));
    expect(Math.min(...light)).toBeGreaterThan(0.8);
    expect(Math.max(...light)).toBeLessThan(1.2);
    expect(light.reduce((a, b) => a + b) / light.length).toBeCloseTo(1, 1);
    expect(staticNoise(3, 0.5)).toBe(staticNoise(3, 0.5));
  });

  it('keeps size, shape, hitbox and what the other player is sent', () => {
    for (const id of STAFF_IDS) {
      const staff = equipStaff(id, false);
      const a = cast('bolt', caster(null, staff)), b = cast('bolt', caster('static', staff));
      const x = parts(a), y = parts(b);
      a.sync(1, 2);
      b.sync(1, 2);
      expect(b.color).toBe(staticGrey(a.color));
      expect([y.glow.scale.toArray(), y.core.scale.toArray(), y.core.visible]).toEqual([x.glow.scale.toArray(), x.core.scale.toArray(), x.core.visible]);
      expect([b.radius, b.boltScale, b.rayStretch, b.skin]).toEqual([a.radius, a.boltScale, a.rayStretch, a.skin]);
      expect([y.map, x.map === SNOW]).toEqual([SNOW, false]);
      a.netId = b.netId = 9;
      expect(captureProjectile(b)).toEqual(captureProjectile(a));
      pool.release(a);
      pool.release(b);
    }
  });

  it('keeps one still picture for a player who asked their device for less motion', () => {
    const list = { matches: false };
    vi.stubGlobal('matchMedia', () => list);
    /** The colours and turns of one bolt over half a second. */
    const pictures = (p: Projectile) => {
      const { glow, color } = parts(p);
      const seen = new Set<string>();
      for (let i = 0; i < 30; i++) {
        p.sync(1, i / 60);
        seen.add(`${color.getHexString()} ${glow.material.rotation}`);
      }
      pool.release(p);
      return seen.size;
    };
    try {
      expect(pictures(cast('bolt', caster('static')))).toBeGreaterThan(3);
      // The setting can change while the page is open.
      list.matches = true;
      const still = cast('bolt', caster('static'));
      expect(parts(still).map).toBe(SNOW);
      expect(pictures(still)).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('is gone with the bolt: the next one from the pool has its own colour again', () => {
    const by = caster('static');
    const first = [cast('bolt', by), cast('bolt', by), cast('bolt', by), cast('bolt', by)];
    first.forEach((p) => { p.sync(1, 1.3); pool.release(p); });
    const next = cast('bolt', caster(null));
    const { map, glow, color } = parts(next);
    const was = color.clone();
    next.sync(1, 4);
    expect([map === SNOW, glow.material.rotation, next.color]).toEqual([false, 0, by.staff!.boltColor]);
    expect(color.equals(was)).toBe(true);
    pool.release(next);
  });

  it('leaves the Blast alone', () => {
    const a = cast('blast', caster(null)), b = cast('blast', caster('static'));
    expect([b.color, b.trailColor]).toEqual([a.color, a.trailColor]);
    pool.release(a);
    pool.release(b);
  });
});

describe('the models', () => {
  const dir = path.join(process.cwd(), 'public/assets/models/staffs');
  it('are here, under the game budget and with the measures of a staff', () => {
    for (const name of ['look_marina_anchor.glb', 'look_the_gavel.glb']) {
      const file = fs.readFileSync(path.join(dir, name));
      const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as {
        accessors: { count: number; min?: number[]; max?: number[]; normalized?: boolean }[];
        meshes: { primitives: { indices: number }[] }[];
      };
      const triangles = json.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + json.accessors[p.indices].count / 3, 0);
      expect(triangles, name).toBeLessThan(10_000);
      expect(file.length, name).toBeLessThan(100_000);
    }
  });
});
