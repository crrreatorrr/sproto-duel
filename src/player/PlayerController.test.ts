// @vitest-environment happy-dom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import { Input } from '../core/Input';
import type { Physics } from '../physics/Physics';
import type { CameraRig } from '../camera/CameraRig';
import type { TouchAction, TouchLayout } from '../input/touch/TouchState';
import { TOUCH } from '../input/touch/touchConfig';
import { WizardIntent, type Wizard } from '../wizard/Wizard';
import { LocalHumanSource } from './PlayerController';

const ACTIONS: TouchAction[] = ['bolt', 'blast', 'shield', 'stun', 'ultimate', 'jump', 'dodge', 'carpet', 'pump', 'vape', 'lockon', 'breath'];
const LAYOUT: TouchLayout = {
  width: 844,
  height: 390,
  stick: { left: 0, top: 80, right: 350, bottom: 390 },
  radius: 50,
  buttons: ACTIONS.map((id, i) => ({ id, x: 400 + i * 36, y: 360, halfW: 14, halfH: 14, round: 14 })),
};
const xOf = (id: TouchAction) => 400 + ACTIONS.indexOf(id) * 36;

/** The camera at the origin looking along +z, and one opponent standing `off` radians beside the crosshair. */
function seat(off = 1) {
  const input = new Input(document.createElement('canvas'));
  input.touch.setLayout(LAYOUT);
  input.pad.useTouch();
  const camera = new THREE.PerspectiveCamera();
  const rig = {
    yaw: 0, pitch: 0, sensitivity: 0.0022, invertY: false, camera,
    rotate: vi.fn(),
    basis: (f: THREE.Vector3, r: THREE.Vector3) => { f.set(0, 0, 1); r.set(-1, 0, 0); },
    getForward: (v: THREE.Vector3) => v.set(Math.sin(rig.yaw) * Math.cos(rig.pitch), Math.sin(rig.pitch), Math.cos(rig.yaw) * Math.cos(rig.pitch)),
  };
  const me = { intent: new WizardIntent(), aimPoint: new THREE.Vector3(), pos: new THREE.Vector3(), collider: null };
  const at = new THREE.Vector3(Math.sin(off) * 10, 0, Math.cos(off) * 10);
  const foe = { alive: true, pos: at, vel: new THREE.Vector3(), chest: (v: THREE.Vector3) => v.copy(at) };
  const physics = { lineOfSight: () => true, raycast: () => null };
  const src = new LocalHumanSource(input, rig as unknown as CameraRig, me as unknown as Wizard, physics as unknown as Physics, () => [foe as unknown as Wizard]);
  return { input, touch: input.touch, rig, intent: me.intent, aim: me.aimPoint, src };
}

let now = 0;
beforeEach(() => {
  now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 16));
});
afterEach(() => vi.restoreAllMocks());

describe('touch makes the same intent as the other devices', () => {
  it('the stick moves (half a push is half speed) and sprints past its edge', () => {
    const { touch, intent, src } = seat();
    touch.down(1, 150, 250);
    touch.drag(1, 150, 250 - 28.5);
    src.frame();
    expect(intent.move.z).toBeCloseTo(0.5, 1);
    expect(intent.sprint).toBe(false);
    touch.drag(1, 150, 150);
    src.frame();
    expect(intent.move.z).toBeCloseTo(1);
    expect(intent.sprint).toBe(true);
    touch.up(1);
    src.frame();
    expect(intent.move.length()).toBe(0);
    expect(intent.sprint).toBe(false);
  });

  it('every button presses its own action, once', () => {
    for (const id of ACTIONS) {
      const { input, touch, intent, src } = seat();
      const press = vi.spyOn(intent, 'press');
      touch.down(1, xOf(id), 360);
      src.frame();
      input.endFrame();
      src.frame();
      expect(press.mock.calls, id).toEqual([[id]]);
      expect(intent.holdBolt, id).toBe(id === 'bolt');
      touch.up(1);
      src.frame();
      expect(intent.holdBolt).toBe(false);
    }
  });

  it('drags turn the camera by distance, scaled by the setting, inside the pitch limits', () => {
    const { touch, rig, src } = seat();
    touch.down(1, 600, 100);
    touch.drag(1, 700, 80);
    src.frame();
    expect(rig.yaw).toBeCloseTo(-100 * TOUCH.look.yaw);
    expect(rig.pitch).toBeCloseTo(20 * TOUCH.look.pitch);
    // Nothing more without another drag, however many frames pass.
    src.frame();
    expect(rig.yaw).toBeCloseTo(-100 * TOUCH.look.yaw);
    rig.yaw = 0;
    src.applyTouchSettings({ touchSensitivity: 2 });
    touch.drag(1, 750, 80);
    src.frame();
    expect(rig.yaw).toBeCloseTo(-100 * TOUCH.look.yaw);
    touch.drag(1, 750, -5000);
    src.frame();
    expect(rig.pitch).toBe(CONFIG.camera.maxPitch);
  });

  it('move, aim and hold Bolt together, then Blast, with four fingers', () => {
    const { input, touch, rig, intent, src } = seat();
    touch.down(1, 150, 250);
    touch.drag(1, 200, 250);
    touch.down(2, xOf('bolt'), 360);
    touch.down(3, 600, 100);
    src.frame();
    input.endFrame();
    const press = vi.spyOn(intent, 'press');
    touch.drag(3, 580, 100);
    touch.down(4, xOf('blast'), 360);
    touch.up(4);
    src.frame();
    expect(intent.move.x).toBeCloseTo(-1);
    expect(intent.holdBolt).toBe(true);
    expect(rig.yaw).toBeCloseTo(20 * TOUCH.look.yaw);
    expect(press.mock.calls).toEqual([['blast']]);
  });

  it('is off with the rest of the input, and never read by player 2', () => {
    const { input, touch, rig, intent, src } = seat();
    input.enabled = false;
    touch.down(1, 150, 250);
    touch.drag(1, 200, 250);
    touch.down(2, xOf('bolt'), 360);
    touch.down(3, 600, 100);
    touch.drag(3, 700, 100);
    src.frame();
    expect([intent.move.length(), intent.holdBolt, rig.yaw]).toEqual([0, false, 0]);
    input.enabled = true;
    src.kbm = false;
    src.frame();
    expect([intent.move.length(), intent.holdBolt, rig.yaw]).toEqual([0, false, 0]);
  });
});

describe('touch aim help', () => {
  const near = THREE.MathUtils.degToRad(4);
  /** Yaw after 30 frames of walking, with the opponent 4 degrees beside the crosshair. */
  const drift = (aimAssist: number, device: 'touch' | 'kbm') => {
    const s = seat(near);
    s.src.applyPadSettings({ padSensitivity: 1, padInvertY: false, rumble: true, aimAssist });
    s.input.pad.setDevice(device);
    s.touch.down(1, 150, 250);
    s.touch.drag(1, 200, 250);
    for (let i = 0; i < 30; i++) {
      s.src.frame();
      s.input.endFrame();
    }
    return s.rig.yaw;
  };

  it('eases toward an opponent near the crosshair, by the Settings strength, and not for the mouse', () => {
    expect(drift(1, 'touch')).toBeGreaterThan(near * 0.05);
    expect(drift(1, 'touch')).toBeLessThan(near);
    expect(drift(0.5, 'touch')).toBeLessThan(drift(1, 'touch'));
    expect(drift(0, 'touch')).toBe(0);
    expect(drift(1, 'kbm')).toBe(0);
  });

  it('never moves the camera with no finger down', () => {
    const s = seat(near);
    for (let i = 0; i < 30; i++) {
      s.src.frame();
      s.input.endFrame();
    }
    expect(s.rig.yaw).toBe(0);
  });

  it('the aim cone is wider than the mouse\'s', () => {
    const aimed = (device: 'touch' | 'kbm') => {
      const s = seat(THREE.MathUtils.degToRad(9));
      s.input.pad.setDevice(device);
      s.src.frame();
      return Math.abs(s.aim.x) > 0.01;
    };
    expect(aimed('touch')).toBe(true);
    expect(aimed('kbm')).toBe(false);
  });
});
