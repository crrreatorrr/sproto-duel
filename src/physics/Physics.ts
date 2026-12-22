import type RAPIER from '@dimforge/rapier3d-compat';

/**
 * The Rapier module, loaded by `Physics.create` (a dynamic import, so its ~1.6 MB chunk with the
 * inlined WebAssembly downloads while the boot assets do, instead of before the game's code runs).
 * Only read it after `Physics.create` has resolved.
 */
export let rapier: typeof RAPIER;
import { Vector3 } from 'three';
import type { ObstacleShape, Pillar } from '../arena/Pillar';
import type { Wizard } from '../wizard/Wizard';

/** What a collider belongs to, so query hits can be routed to gameplay objects. */
export type ColliderTag =
  | { kind: 'floor' }
  | { kind: 'wall' }
  | { kind: 'pillar'; pillar: Pillar }
  | { kind: 'wizard'; wizard: Wizard };

/** Collision group bits. */
export const GROUP = {
  WORLD: 1 << 0, // walls + pillars
  WIZARD: 1 << 1,
  GROUND: 1 << 2,
  /** Invisible wall extension that only wizards collide with, so jumps can't clear the low wall. */
  BARRIER: 1 << 3,
} as const;

const groups = (membership: number, filter: number) => ((membership & 0xffff) << 16) | (filter & 0xffff);
const capsuleHalfHeight = (radius: number, height: number) => Math.max(0.05, height / 2 - radius);
/** How far the wizards-only barrier reaches above the visible wall. */
const BARRIER_HEIGHT = 6;
/** Gap (m) within which another wizard can disturb the character controller's footing (moveCharacter). */
const BESIDE_GAP = 0.75;
/** Cover this far below the feet (m) still carries a wizard: the ledge probe plus the capsule's skins. */
const FOOTING = 0.08;

/**
 * A query result. `raycast` and `sphereCast` each reuse one result object: it is valid until the
 * next call of the same method, so copy `point` / `normal` to keep them (lineOfSight and clearPath
 * never touch it).
 */
export interface QueryHit {
  tag: ColliderTag;
  /** Distance along the query direction. */
  distance: number;
  point: Vector3;
  normal: Vector3;
}

/** What the last `moveCharacter` call ended up standing on. */
export interface CharacterSupport {
  /** Resting on a walkable surface (stump top). The floor is handled by the caller. */
  grounded: boolean;
  /** Resting on another wizard's head: not walkable, slide off. */
  onWizard: Wizard | null;
}

export class Physics {
  readonly world: RAPIER.World;
  private readonly tags = new Map<number, ColliderTag>();
  private readonly characterController: RAPIER.KinematicCharacterController;
  /** Every wizard capsule made so far; one removed from the world stays listed (isValid is false). */
  private readonly wizards: RAPIER.Collider[] = [];
  private readonly ball = new Map<number, RAPIER.Ball>();
  private readonly ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  private readonly identity = { x: 0, y: 0, z: 0, w: 1 };
  private readonly unitDir = { x: 0, y: 0, z: 0 };
  private readonly losDir = new Vector3();
  /** The reused results of raycast and sphereCast (see QueryHit). */
  private readonly rayHit: QueryHit = { tag: null as unknown as ColliderTag, distance: 0, point: new Vector3(), normal: new Vector3() };
  private readonly sphereHit: QueryHit = { tag: null as unknown as ColliderTag, distance: 0, point: new Vector3(), normal: new Vector3() };
  private readonly collision = new rapier.CharacterCollision();
  private readonly down = { x: 0, y: -1, z: 0 };
  private readonly probePos = { x: 0, y: 0, z: 0 };
  private readonly feet = new Vector3();
  /** Result of the latest `moveCharacter`. */
  readonly support: CharacterSupport = { grounded: false, onWizard: null };
  /** One persistent predicate so per-projectile queries don't allocate closures. */
  private activeSkip: ((tag: ColliderTag) => boolean) | null = null;
  private readonly predicate = (c: RAPIER.Collider) => {
    const tag = this.tags.get(c.handle);
    return !tag || !this.activeSkip || !this.activeSkip(tag);
  };

  static async create(): Promise<Physics> {
    rapier ??= (await import('@dimforge/rapier3d-compat')).default;
    await rapier.init();
    return new Physics();
  }

  private constructor() {
    this.world = new rapier.World({ x: 0, y: 0, z: 0 });
    this.characterController = this.world.createCharacterController(0.02);
    this.characterController.setSlideEnabled(true);
    this.characterController.setApplyImpulsesToDynamicBodies(false);
    // Vertical motion is ours (gravity, jumps): no snapping down ledges, no auto-climbing stumps.
    this.characterController.disableSnapToGround();
    this.characterController.disableAutostep();
  }

  /**
   * Build Rapier's search tree afresh from the colliders as they stand (QA). The tree keeps the
   * history of everything that ever moved, and the order it finds cover in decides the last digits
   * of a slide along it, so a seeded fight would depend on the fights before it.
   */
  rebuildSearchTree(): void {
    const tree = this.world.broadPhase;
    tree.raw.free();
    tree.raw = new (tree.constructor as new () => typeof tree)().raw;
    this.world.forEachCollider((c) => c.setShape(c.shape)); // marks it changed: the next step adds it
    this.world.step();
  }

  tagOf(collider: RAPIER.Collider): ColliderTag | undefined {
    return this.tags.get(collider.handle);
  }

  addFloor(radius: number): void {
    const body = this.world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
    const desc = rapier.ColliderDesc.cylinder(0.5, radius).setCollisionGroups(groups(GROUP.GROUND, 0xffff));
    this.tags.set(this.world.createCollider(desc, body).handle, { kind: 'floor' });
  }

  /** A ring of boxes approximating a circular wall. */
  addRingWall(radius: number, height: number, segments = 40): void {
    const body = this.world.createRigidBody(rapier.RigidBodyDesc.fixed());
    const thickness = 1;
    const halfLen = Math.tan(Math.PI / segments) * (radius + thickness) + 0.05;
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const r = radius + thickness / 2;
      const q = { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) };
      const desc = rapier.ColliderDesc.cuboid(halfLen, height / 2, thickness / 2)
        .setTranslation(Math.sin(a) * r, height / 2, Math.cos(a) * r)
        .setRotation(q)
        .setCollisionGroups(groups(GROUP.WORLD, 0xffff));
      this.tags.set(this.world.createCollider(desc, body).handle, { kind: 'wall' });
      // Wizards-only extension above the visible wall. Spells, camera and line of sight ignore it.
      const barrier = rapier.ColliderDesc.cuboid(halfLen, BARRIER_HEIGHT / 2, thickness / 2)
        .setTranslation(Math.sin(a) * r, height + BARRIER_HEIGHT / 2, Math.cos(a) * r)
        .setRotation(q)
        .setCollisionGroups(groups(GROUP.BARRIER, GROUP.WIZARD));
      this.tags.set(this.world.createCollider(barrier, body).handle, { kind: 'wall' });
    }
  }

  /**
   * An obstacle's colliders: one per part (boxes and cylinders, turned by `shape.yaw` and their own
   * yaw), plus short stump colliders for the floor parts that take over once it crumbles (none if
   * `stumpHeight` is 0). `moving` obstacles get a kinematic body (Pillar.moveTo slides it).
   */
  addPillar(x: number, z: number, shape: ObstacleShape, pillar: Pillar, moving = false) {
    const half = shape.yaw / 2;
    const desc = moving ? rapier.RigidBodyDesc.kinematicPositionBased() : rapier.RigidBodyDesc.fixed();
    const body = this.world.createRigidBody(desc.setTranslation(x, 0, z).setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }));
    const make = (p: ObstacleShape['parts'][number], top: number, scale: number, enabled: boolean) => {
      const h = top - p.y0;
      const d = p.shape === 'box'
        ? rapier.ColliderDesc.cuboid(p.halfX * scale, h / 2, p.halfZ * scale)
        : rapier.ColliderDesc.cylinder(h / 2, p.radius * scale);
      d.setTranslation(p.x, p.y0 + h / 2, p.z)
        .setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) })
        .setCollisionGroups(groups(GROUP.WORLD, 0xffff))
        .setEnabled(enabled);
      const c = this.world.createCollider(d, body);
      this.tags.set(c.handle, { kind: 'pillar', pillar });
      return c;
    };
    const full = shape.parts.map((p) => make(p, p.height, 1, true));
    const stump = shape.stumpHeight > 0
      ? shape.parts.filter((p) => p.y0 === 0).map((p) => make(p, Math.min(p.height, shape.stumpHeight), shape.stumpScale, false))
      : [];
    return { body, full, stump };
  }

  /** True if a wizard's capsule overlaps a box (half extents, turned by `yaw`) centred at (x, y, z). */
  boxTouchesWizard(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw: number): boolean {
    const box = new rapier.Cuboid(hx, hy, hz);
    const hit = this.world.intersectionWithShape(
      { x, y, z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, box,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, GROUP.WIZARD),
    );
    return hit !== null;
  }

  /** Kinematic capsule whose bottom sits on y = 0 when the body is at `capsuleCenterY`. */
  addWizard(radius: number, height: number, wizard: Wizard) {
    const centerY = height / 2 + 0.02;
    const body = this.world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(0, centerY, 0));
    const desc = rapier.ColliderDesc.capsule(capsuleHalfHeight(radius, height), radius).setCollisionGroups(groups(GROUP.WIZARD, 0xffff));
    const collider = this.world.createCollider(desc, body);
    this.tags.set(collider.handle, { kind: 'wizard', wizard });
    this.wizards.push(collider);
    return { body, collider, centerY };
  }

  /** Reshape a wizard capsule (a short boss). Returns the new body centre height (see addWizard). */
  resizeWizard(collider: RAPIER.Collider, radius: number, height: number): number {
    collider.setRadius(radius);
    collider.setHalfHeight(capsuleHalfHeight(radius, height));
    collider.clearShapeCache(); // Rapier keeps the old `shape` otherwise
    return height / 2 + 0.02;
  }

  /**
   * A knocked-out wizard stops being solid: nothing walks into, aims at or hits the body (its own
   * moves still slide against the world). An inactive one (a parked boss partner) is removed from
   * the world entirely with `enabled` false.
   */
  setWizardSolid(collider: RAPIER.Collider, solid: boolean, enabled = true): void {
    collider.setCollisionGroups(groups(solid ? GROUP.WIZARD : 0, 0xffff));
    collider.setEnabled(enabled);
  }

  /**
   * Slide a wizard capsule by `delta` (3D) against walls, pillars, stumps and the other wizard.
   * Writes the allowed movement into `out` and what it ended up resting on into `support`.
   * The floor is not part of this query: callers keep y >= 0 themselves.
   */
  moveCharacter(collider: RAPIER.Collider, delta: Vector3, out: Vector3): Vector3 {
    const kcc = this.characterController;
    kcc.computeColliderMovement(
      collider,
      { x: delta.x, y: delta.y, z: delta.z },
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      groups(0xffff, GROUP.WORLD | GROUP.WIZARD | GROUP.BARRIER),
    );
    const m = kcc.computedMovement();
    this.support.grounded = kcc.computedGrounded();
    this.support.onWizard = null;
    for (let i = 0, n = kcc.numComputedCollisions(); i < n; i++) {
      const hit = kcc.computedCollision(i, this.collision);
      if (!hit?.collider || hit.normal1.y < 0.3) continue;
      const tag = this.tags.get(hit.collider.handle);
      if (tag?.kind === 'wizard') this.support.onWizard = tag.wizard;
    }
    if (this.support.onWizard) this.support.grounded = false;
    out.set(m.x, m.y, m.z);
    if (this.besideWizard(collider)) {
      // Rapier also calls a wizard grounded that only brushes another one's side in the air (it could
      // jump again from there), and separates two pressed together by moving one of them up.
      if (this.support.grounded && !this.coverUnderFeet(collider, out)) this.support.grounded = false;
      const most = Math.max(delta.y, 0);
      if (out.y > most && !this.insideCover(collider, out.x, most, out.z)) out.y = most; // out of cover it may rise
    }
    return out;
  }

  /** Whether another solid wizard is close enough to touch `collider`'s, at any height. */
  private besideWizard(collider: RAPIER.Collider): boolean {
    const p = collider.translation();
    for (const o of this.wizards) {
      if (o.handle === collider.handle || !o.isValid() || !o.isEnabled() || !(o.collisionGroups() >>> 16)) continue;
      const q = o.translation();
      if (Math.hypot(p.x - q.x, p.z - q.z) < collider.radius() + o.radius() + BESIDE_GAP) return true;
    }
    return false;
  }

  /** Whether `collider` would overlap cover or a wall after moving by (dx, dy, dz). */
  private insideCover(collider: RAPIER.Collider, dx: number, dy: number, dz: number): boolean {
    const p = collider.translation();
    this.probePos.x = p.x + dx;
    this.probePos.y = p.y + dy;
    this.probePos.z = p.z + dz;
    return this.world.intersectionWithShape(this.probePos, this.identity, collider.shape, rapier.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, GROUP.WORLD)) !== null;
  }

  /** Whether cover (a stump top, a ledge) is right under the feet once `collider` has moved by `moved`. */
  private coverUnderFeet(collider: RAPIER.Collider, moved: Vector3): boolean {
    const p = collider.translation(), radius = collider.radius();
    const y = p.y - collider.halfHeight() - radius - 0.02 + moved.y;
    const top = this.groundHeightBelow(this.feet.set(p.x + moved.x, y + 1e-3, p.z + moved.z), radius);
    return top > 0 && y - top <= FOOTING;
  }

  /**
   * Height of the highest walkable thing (floor, stump top) under a disc of `radius` at `pos`,
   * searching down from `pos.y`. Used for airborne ground markers and wave clearance.
   */
  groundHeightBelow(pos: Vector3, radius: number): number {
    if (pos.y <= 0) return 0;
    let shape = this.ball.get(radius);
    if (!shape) this.ball.set(radius, (shape = new rapier.Ball(radius)));
    this.probePos.x = pos.x;
    this.probePos.y = pos.y + radius;
    this.probePos.z = pos.z;
    const hit = this.world.castShape(
      this.probePos, this.identity, this.down, shape, 0, pos.y + radius, true,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, GROUP.WORLD),
    );
    return hit ? Math.max(0, Math.min(pos.y, hit.witness1.y)) : 0;
  }

  /**
   * Height of the highest walkable top (WORLD colliders: cover, stumps) under a disc of `radius` at
   * (x, z), looking down from `maxY`; 0 when only the floor is there. Infinity when something there
   * reaches above `maxY` (too tall to stand on from here). The Magic Carpet uses it to hover.
   */
  surfaceBelow(x: number, z: number, radius: number, maxY: number): number {
    if (maxY <= 0) return 0;
    let shape = this.ball.get(radius);
    if (!shape) this.ball.set(radius, (shape = new rapier.Ball(radius)));
    this.probePos.x = x;
    this.probePos.y = maxY + radius;
    this.probePos.z = z;
    const hit = this.world.castShape(
      this.probePos, this.identity, this.down, shape, 0, maxY, true,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, GROUP.WORLD),
    );
    if (!hit) return 0;
    if (hit.time_of_impact < 1e-4) return Infinity;
    return Math.max(0, maxY - hit.time_of_impact);
  }

  /**
   * How far `collider` can travel along horizontal `dir` before a wall, pillar or the wizards-only
   * barrier. `dir` need not be unit length. Returns metres, never more than `maxDist`.
   */
  sweepWizard(collider: RAPIER.Collider, dir: Vector3, maxDist: number): number {
    const len = Math.hypot(dir.x, dir.z);
    if (len < 1e-6 || maxDist <= 0) return 0;
    this.unitDir.x = dir.x / len;
    this.unitDir.y = 0;
    this.unitDir.z = dir.z / len;
    const hit = this.world.castShape(
      collider.translation(),
      collider.rotation(),
      this.unitDir,
      collider.shape,
      0,
      maxDist,
      true,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      groups(0xffff, GROUP.WORLD | GROUP.BARRIER),
      collider,
    );
    return hit ? Math.max(0, hit.time_of_impact) : maxDist;
  }

  /**
   * Sweep a sphere from `origin` along `motion`. Returns the first hit within the motion length.
   * `skip` lets callers ignore colliders (e.g. a wizard with i-frames).
   */
  sphereCast(
    origin: Vector3,
    motion: Vector3,
    radius: number,
    mask: number,
    exclude?: RAPIER.Collider,
    skip?: (tag: ColliderTag) => boolean,
  ): QueryHit | null {
    const len = motion.length();
    if (len < 1e-6) return null;
    let shape = this.ball.get(radius);
    if (!shape) this.ball.set(radius, (shape = new rapier.Ball(radius)));
    this.activeSkip = skip ?? null;
    this.unitDir.x = motion.x / len;
    this.unitDir.y = motion.y / len;
    this.unitDir.z = motion.z / len;
    const hit = this.world.castShape(
      origin,
      this.identity,
      this.unitDir,
      shape,
      0,
      len,
      true,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      groups(0xffff, mask),
      exclude,
      undefined,
      skip ? this.predicate : undefined,
    );
    this.activeSkip = null;
    if (!hit) return null;
    const tag = this.tags.get(hit.collider.handle);
    if (!tag) return null;
    const out = this.sphereHit;
    out.tag = tag;
    out.distance = hit.time_of_impact;
    out.point.set(hit.witness1.x, hit.witness1.y, hit.witness1.z);
    out.normal.set(hit.normal1.x, hit.normal1.y, hit.normal1.z);
    return out;
  }

  raycast(
    origin: Vector3,
    dir: Vector3,
    maxDistance: number,
    mask: number,
    exclude?: RAPIER.Collider,
    skip?: (tag: ColliderTag) => boolean,
  ): QueryHit | null {
    this.setRay(origin, dir);
    this.activeSkip = skip ?? null;
    const hit = this.world.castRayAndGetNormal(
      this.ray,
      maxDistance,
      true,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      groups(0xffff, mask),
      exclude,
      undefined,
      skip ? this.predicate : undefined,
    );
    this.activeSkip = null;
    if (!hit) return null;
    const tag = this.tags.get(hit.collider.handle);
    if (!tag) return null;
    const d = hit.timeOfImpact;
    const out = this.rayHit;
    out.tag = tag;
    out.distance = d;
    out.point.set(origin.x + dir.x * d, origin.y + dir.y * d, origin.z + dir.z * d);
    out.normal.set(hit.normal.x, hit.normal.y, hit.normal.z);
    return out;
  }

  /** Point the shared ray (no allocation: Rapier's ray keeps plain {x,y,z} objects). */
  private setRay(origin: Vector3, dir: Vector3): void {
    const o = this.ray.origin, d = this.ray.dir;
    o.x = origin.x; o.y = origin.y; o.z = origin.z;
    d.x = dir.x; d.y = dir.y; d.z = dir.z;
  }

  /** Does a ray hit anything tagged within `maxDistance`? Leaves raycast's result alone. */
  private rayBlocked(origin: Vector3, dir: Vector3, maxDistance: number, mask: number, skip?: (tag: ColliderTag) => boolean): boolean {
    this.setRay(origin, dir);
    this.activeSkip = skip ?? null;
    const hit = this.world.castRay(this.ray, maxDistance, true, rapier.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, mask), undefined, undefined, skip ? this.predicate : undefined);
    this.activeSkip = null;
    return hit !== null && this.tags.has(hit.collider.handle);
  }

  /** True if nothing in the WORLD group (pillars/walls) blocks the line a -> b. Glass doesn't. */
  lineOfSight(a: Vector3, b: Vector3): boolean {
    const dir = this.losDir.subVectors(b, a);
    const len = dir.length();
    if (len < 1e-4) return true;
    dir.divideScalar(len);
    return !this.rayBlocked(a, dir, len, GROUP.WORLD, this.seeThrough);
  }

  /**
   * True if nothing in the WORLD group blocks a -> b, glass included: for damage that cover stops
   * (Hellfire Breath). Sight (lineOfSight) sees through glass; spells don't pass it.
   */
  clearPath(a: Vector3, b: Vector3): boolean {
    const dir = this.losDir.subVectors(b, a);
    const len = dir.length();
    if (len < 1e-4) return true;
    dir.divideScalar(len);
    return !this.rayBlocked(a, dir, len, GROUP.WORLD);
  }

  /** Skip transparent cover (glass partitions) in sight checks. */
  private readonly seeThrough = (tag: ColliderTag) => tag.kind === 'pillar' && tag.pillar.shape.seeThrough;

  step(): void {
    this.world.step();
  }
}
