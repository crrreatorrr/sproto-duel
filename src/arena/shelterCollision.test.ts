import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { layoutSpots } from './layouts';
import type { Pillar } from './Pillar';
import { GROUP, Physics } from '../physics/Physics';
import { SimArena } from '../sim-core/arena';
import { ONE, fx } from '../sim-core/fixed';
import type { Wizard } from '../wizard/Wizard';

it('blocks the bench and both shelter uprights while allowing entry between them in both simulations', async () => {
  const sim = new SimArena('city');
  const spots = layoutSpots('streets').filter(p => p.shape.kind === 'shelter');
  expect(spots.length).toBeGreaterThan(1);
  const physics = await Physics.create();
  try {
    const wizard = physics.addWizard(0.32, 1.6, {} as Wizard);
    for (const spot of spots) {
      physics.addPillar(spot.x, spot.z, spot.shape, {} as Pillar);
      const c = Math.cos(spot.shape.yaw), s = Math.sin(spot.shape.yaw);
      physics.world.step();
      // A low ray between the legs passes under the seat. At seat height it hits the front edge.
      for (const [height, expected] of [[0.2, 2.54], [0.46, 2.11]]) {
        const dir = new Vector3(-s, 0, -c);
        const start = new Vector3(spot.x + 2 * s, height, spot.z + 2 * c);
        const hit = physics.raycast(start, dir, 4, GROUP.WORLD);
        expect(hit?.distance).toBeCloseTo(expected, 2);
        const replay = sim.cast(fx(start.x), fx(height), fx(start.z), fx(-s), 0, fx(-c), fx(4), 0,
          { world: true, bodies: null, floor: false, seeThrough: false }, { kind: 0, index: -1, t: 0 });
        expect(replay.t / ONE).toBeCloseTo(expected, 2);
      }
      for (const [x, distance, min, max] of [
        [-1.56, 4, 0.9, 1.1], [1.56, 4, 0.9, 1.1], // front posts
        [-0.2, 4, 1.69, 1.86], // seat
        [0, 1.5, 1.49, 1.51], // entrance, stopping before the seat
      ]) {
        const wx = spot.x + x * c + 2 * s, wz = spot.z - x * s + 2 * c;
        wizard.body.setTranslation({ x: wx, y: wizard.centerY, z: wz }, true);
        physics.world.step();
        const actual = physics.moveCharacter(wizard.collider, new Vector3(-distance * s, 0, -distance * c), new Vector3());
        const rapierDistance = -actual.x * s - actual.z * c;
        const simDistance = sim.sweepBody(fx(wx), 0, fx(wz), fx(0.32), fx(1.6), fx(-s), fx(-c), fx(distance)) / ONE;
        for (const result of [rapierDistance, simDistance]) {
          expect(result).toBeGreaterThan(min);
          expect(result).toBeLessThan(max);
        }
      }
    }
  } finally {
    physics.world.free();
  }
});
