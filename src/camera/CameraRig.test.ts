import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import type { Physics } from '../physics/Physics';
import { CameraRig, framing } from './CameraRig';

describe('CameraRig.rotate', () => {
  it('turns by mouse delta times sensitivity', () => {
    const rig = new CameraRig(new THREE.PerspectiveCamera());
    rig.sensitivity = 0.002;
    rig.rotate(100, 0);
    expect(rig.yaw).toBeCloseTo(-0.2);
  });

  it('ignores a non-finite turn, so a bad sensitivity never turns the camera into NaN', () => {
    const rig = new CameraRig(new THREE.PerspectiveCamera());
    const yaw = rig.yaw;
    const pitch = rig.pitch;
    for (const sensitivity of [Number.NaN, Number.POSITIVE_INFINITY]) {
      rig.sensitivity = sensitivity;
      rig.rotate(12, -7);
      expect(rig.yaw).toBe(yaw);
      expect(rig.pitch).toBe(pitch);
    }
    rig.sensitivity = 0.002;
    rig.rotate(Number.NaN, 5);
    expect(Number.isFinite(rig.yaw)).toBe(true);
    expect(Number.isFinite(rig.pitch)).toBe(true);
  });
});

describe('CameraRig in a narrow picture', () => {
  const open = { sphereCast: () => null } as unknown as Physics;
  const DT = 1 / 60;
  /** Where the left and right side of your own wizard (0.55 m each way) are, in pixels. */
  const sides = (rig: CameraRig, at: THREE.Vector3, width: number) => {
    rig.camera.updateMatrixWorld();
    // The camera looks along +Z here, so its left is +X.
    return [0.55, -0.55].map((x) => ((new THREE.Vector3(at.x + x, 1, at.z).project(rig.camera).x + 1) / 2) * width);
  };
  const stand = (width: number, height: number) => {
    const rig = new CameraRig(new THREE.PerspectiveCamera(CONFIG.camera.fov, width / height, 0.06, 400));
    const at = new THREE.Vector3(0, 0, -8);
    rig.snap(at, 0);
    for (let i = 0; i < 60; i++) rig.update(DT, at, open, false, false);
    return { rig, at };
  };

  it.each([[320, 568], [360, 740], [390, 844], [412, 915]])('keeps your own wizard whole at %i x %i, left of the crosshair', (width, height) => {
    const { rig, at } = stand(width, height);
    const [left, right] = sides(rig, at, width);
    expect(left).toBeGreaterThan(8);
    expect(right).toBeLessThan(width / 2 - 20);
  });

  it('keeps a wizard who runs sideways in the picture', () => {
    for (const way of [1, -1]) {
      const { rig, at } = stand(390, 844);
      for (let i = 0; i < 60; i++) {
        at.x += way * 9 * DT;
        rig.update(DT, at, open, true, false);
      }
      const [left, right] = sides(rig, at, 390);
      expect(left).toBeGreaterThan(8);
      expect(right).toBeLessThan(390 / 2 - 8);
    }
  });

  it.each([[568, 320], [844, 390], [1280, 720], [768, 1024]])('changes nothing at %i x %i', (width, height) => {
    expect(framing(CONFIG.camera.fov, width / height)).toEqual({ fov: CONFIG.camera.fov, shoulder: CONFIG.camera.shoulder });
  });

  it('has an answer for a window with no size', () => {
    for (const aspect of [0, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(framing(CONFIG.camera.fov, aspect)).toEqual({ fov: CONFIG.camera.fov, shoulder: CONFIG.camera.shoulder });
    }
  });
});
