import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from './CameraRig';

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
