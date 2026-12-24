import * as THREE from 'three';
import { CONFIG, type TeamPalette } from '../config';
import type { ProjectileSkin } from '../campaign/levels';
import type { Effects } from '../fx/Effects';
import { glowTexture } from '../fx/textures';
import type { Wizard } from '../wizard/Wizard';
import { boltLookColor, staticGlowTexture, staticLight, staticNoise, stillPicture, type BoltLook } from './boltLook';
import { ProjectileSkins, type SkinSlot, type SkinTarget } from './ProjectileSkins';

export type ProjectileKind = 'bolt' | 'blast';

const ORB_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vP = position;
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ORB_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  void main() {
    float f = abs(dot(normalize(vN), normalize(vV)));
    float n = sin(vP.x * 9.0 + uTime * 7.0) * sin(vP.y * 8.0 - uTime * 6.0) * sin(vP.z * 10.0 + uTime * 5.0);
    float swirl = 0.5 + 0.5 * sin(atan(vP.z, vP.x) * 5.0 + vP.y * 6.0 - uTime * 10.0);
    vec3 c = uColor * (1.5 + n * 0.9 + swirl * 0.8) + vec3(1.0) * pow(f, 5.0) * 2.5;
    gl_FragColor = vec4(c, 1.0);
  }
`;

const tmpBoltColor = new THREE.Color();
const tmpBoltWhite = new THREE.Color(1, 1, 1);

/**
 * Shared visual resources, one set per wizard index so reflection is just a material swap.
 * Indices beyond CONFIG.teams (extra wizards) get a set on first use, in their own palette.
 */
class ProjectileMaterials {
  readonly boltCore: THREE.MeshBasicMaterial[] = [];
  readonly boltGlow: THREE.SpriteMaterial[] = [];
  readonly blastCore: THREE.ShaderMaterial[] = [];
  readonly blastGlow: THREE.SpriteMaterial[] = [];

  constructor() {
    for (const team of CONFIG.teams) this.add(team);
  }

  private add(team: TeamPalette): void {
    const spell = new THREE.Color(team.spell);
    const blast = new THREE.Color(team.blast);
    this.boltCore.push(new THREE.MeshBasicMaterial({ color: spell.clone().lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(3.2), toneMapped: false }));
    this.boltGlow.push(this.glow(spell, 1.8));
    this.blastCore.push(new THREE.ShaderMaterial({
      vertexShader: ORB_VERT,
      fragmentShader: ORB_FRAG,
      uniforms: { uColor: { value: blast.clone() }, uTime: { value: 0 } },
      toneMapped: false,
    }));
    this.blastGlow.push(this.glow(blast, 1.6));
  }

  /** Make sure wizard `index` has materials (created in `team`'s palette if new). */
  ensure(index: number, team: TeamPalette): void {
    while (this.boltCore.length <= index) this.add(team);
  }

  /** Recolour one team's materials in place (campaign bosses). Same formulas as the constructor. */
  setTeam(index: number, team: TeamPalette): void {
    this.ensure(index, team);
    const spell = new THREE.Color(team.spell);
    const blast = new THREE.Color(team.blast);
    this.boltCore[index].color.copy(spell).lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(3.2);
    this.boltGlow[index].color.copy(spell).multiplyScalar(1.8);
    (this.blastCore[index].uniforms.uColor.value as THREE.Color).copy(blast);
    this.blastGlow[index].color.copy(blast).multiplyScalar(1.6);
  }

  private glow(color: THREE.Color, intensity: number): THREE.SpriteMaterial {
    return new THREE.SpriteMaterial({
      map: glowTexture(),
      color: color.clone().multiplyScalar(intensity),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    });
  }

  tick(time: number): void {
    for (const m of this.blastCore) m.uniforms.uTime.value = time;
  }
}

export class Projectile implements SkinTarget {
  active = false;
  /** Stable id for the network (ProjectilePool.spawn: a counter that only goes up). */
  netId = 0;
  owner!: Wizard;
  /** Who originally cast it (for perfect reflects homing back). */
  caster!: Wizard;
  readonly pos = new THREE.Vector3();
  readonly prevPos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  radius = 0;
  damage = 0;
  power = 0;
  /** Power at cast time; clashes shrink a surviving spell relative to this. */
  basePower = 0;
  life = 0;
  reflected = false;
  homing: Wizard | null = null;
  /**
   * Lock-On (a reward spell): the enemy this bolt gently curves toward (CONFIG.rewardSpells.lockon).
   * Dropped when it is reflected or deflected, its target falls, or it flies past it.
   */
  seek: Wizard | null = null;
  /** Ticks alive. */
  age = 0;
  /** Horizontal knockback on a wizard hit. Set at launch (a staff may raise it). */
  knockback = 0;
  /** Staff bolt / trail colours. 0 keeps the team palette. */
  boltColor = 0;
  trailColor = 0;
  /**
   * Staff bolt look (the Alien Ray Staff): orb, glow and trail size ×, and the core's length × on top
   * of its speed stretch. Looks only: the hitbox stays `radius`. 1 = the stock bolt.
   */
  boltScale = 1;
  rayStretch = 1;
  /** An item's look on the caster's bolts (Wizard.boltLook), taken at launch: colour only. */
  private look: BoltLook | null = null;
  /** The look keeps one picture: no flicker for a player who wants less motion. */
  private still = false;
  /** Wizard this projectile already passed through during a dodge (for the EVADE callout). */
  evaded: Wizard | null = null;
  /** Bit per wizard index: set once that wizard's AI has evaluated this projectile. Cleared on spawn. */
  seenMask = 0;
  /**
   * What it looks like in flight: the caster's skin for this kind (`Wizard.skins`), picked at
   * launch and kept for life, so a reflected phone flies back as a phone. 'orb' = the spell orb.
   */
  private staffSkin: ProjectileSkin | null = null;
  skin: ProjectileSkin = 'orb';
  readonly group = new THREE.Group();
  private readonly core: THREE.Mesh;
  private readonly glow: THREE.Sprite;
  /** The object's instance when skinned. */
  private slot: SkinSlot | null = null;
  /** Set by the first refreshLook after spawn (casters set owner/caster/pos/vel, then refresh). */
  private launched = false;
  /** Per-bolt tint, allocated with the pool so a staff colour doesn't repaint the shared team material. */
  private readonly tintCore: THREE.MeshBasicMaterial | null;
  private readonly tintGlow: THREE.SpriteMaterial | null;

  constructor(
    readonly kind: ProjectileKind,
    private readonly mats: ProjectileMaterials,
    geo: THREE.SphereGeometry,
    private readonly skins: ProjectileSkins,
  ) {
    this.core = new THREE.Mesh(geo, kind === 'bolt' ? mats.boltCore[0] : mats.blastCore[0]);
    this.glow = new THREE.Sprite(kind === 'bolt' ? mats.boltGlow[0] : mats.blastGlow[0]);
    this.group.add(this.core, this.glow);
    this.group.visible = false;
    if (kind === 'bolt') {
      this.tintCore = new THREE.MeshBasicMaterial({ toneMapped: false });
      this.tintGlow = new THREE.SpriteMaterial({
        map: glowTexture(),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        toneMapped: false,
      });
    } else {
      this.tintCore = null;
      this.tintGlow = null;
    }
  }

  /** The object's instance while skinned (QA). */
  get skinSlot(): SkinSlot | null {
    return this.slot;
  }

  get color(): number {
    if (this.kind === 'bolt' && this.boltColor) return this.boltColor;
    const team = this.owner.team;
    return this.kind === 'bolt' ? team.spell : team.blast;
  }

  /**
   * Apply owner team materials and scale. Called on spawn, reflect, and clash shrink. The first
   * call after spawn also launches the caster's skin. Objects keep a smaller glow in the owner's
   * colour, so they still read as spells (and show who sent a reflected one back).
   */
  refreshLook(replicaSkin?: ProjectileSkin): void {
    if (!this.launched) this.launch(replicaSkin);
    const team = this.owner.index;
    this.mats.ensure(team, this.owner.team);
    const glow = this.slot ? CONFIG.projectileSkins.glowScale[this.kind] * this.skins.glowSize(this.slot.skin) : 1;
    if (this.kind === 'bolt') {
      if (this.boltColor && this.tintCore && this.tintGlow) {
        this.tintBolt(this.tintCore, this.tintGlow, 1);
        this.tintGlow.map = this.look ? staticGlowTexture() : glowTexture();
        this.tintGlow.rotation = 0;
        this.core.material = this.tintCore;
        this.glow.material = this.tintGlow;
      } else {
        this.core.material = this.mats.boltCore[team];
        this.glow.material = this.mats.boltGlow[team];
      }
      this.glow.scale.setScalar(this.radius * 9 * glow * Math.sqrt(this.boltScale));
    } else {
      this.core.material = this.mats.blastCore[team];
      this.glow.material = this.mats.blastGlow[team];
      this.glow.scale.setScalar(this.radius * 6.5 * glow);
    }
    this.core.scale.setScalar(this.radius * (this.kind === 'bolt' ? this.boltScale : 1));
  }

  /** This bolt's own colour on its core and glow, `light` times as bright. */
  private tintBolt(core: THREE.MeshBasicMaterial, glow: THREE.SpriteMaterial, light: number): void {
    const c = tmpBoltColor.setHex(this.boltColor);
    // A bigger staff bolt keeps more of its colour, so bloom doesn't wash a ray out to white.
    const big = this.boltScale;
    core.color.copy(c).lerp(tmpBoltWhite, 0.55 / big).multiplyScalar((3.2 / Math.sqrt(big)) * light);
    glow.color.copy(c).multiplyScalar((1.8 / big) * light);
  }

  /** The caster's staff bolt look (colours, size), at launch. Reflected bolts keep it. */
  applyStaffLook(staff: { boltColor: number; trailColor: number; boltScale: number; rayStretch: number; boltSkin: ProjectileSkin | null } | null | undefined): void {
    this.boltColor = staff?.boltColor ?? 0;
    this.trailColor = staff?.trailColor ?? 0;
    this.boltScale = staff?.boltScale ?? 1;
    this.rayStretch = staff?.rayStretch ?? 1;
    this.staffSkin = staff?.boltSkin ?? null;
    this.look = this.kind === 'bolt' ? (this.caster?.boltLook ?? null) : null;
    this.still = this.look !== null && stillPicture();
    if (this.look) {
      this.boltColor = boltLookColor(this.look, this.boltColor || this.caster.team.spell);
      this.trailColor = boltLookColor(this.look, this.trailColor || this.boltColor);
    }
  }

  private launch(replicaSkin?: ProjectileSkin): void {
    this.launched = true;
    const skin = replicaSkin ?? this.staffSkin ?? this.caster?.skins?.[this.kind] ?? 'orb';
    this.slot = skin === 'orb' ? null : this.skins.acquire(skin, this.caster.index, this);
    this.skin = this.slot ? skin : 'orb'; // a full batch falls back to the orb
    this.core.visible = !this.slot;
    if (this.slot && replicaSkin === undefined) this.skins.launched(this.slot, this);
  }

  /** Back to the pool: return the object instance. */
  recycle(): void {
    if (this.slot) {
      this.skins.ended(this.slot, this);
      this.skins.release(this.slot);
    }
    this.slot = null;
    this.skin = 'orb';
    this.staffSkin = null;
    this.look = null;
    this.launched = false;
    this.core.visible = true;
    this.knockback = 0;
    this.boltColor = 0;
    this.trailColor = 0;
    this.boltScale = 1;
    this.rayStretch = 1;
  }

  /** Per-tick trail: glowing motes for the orb, the object's own trail (smoke, crumbs...) otherwise. */
  trail(fx: Effects): void {
    if (this.slot) this.skins.trail(this.slot, this);
    else fx.trail(this.pos, this.trailColor || this.color, this.kind === 'bolt' ? 0.22 * this.boltScale : 0.5 * (this.radius / CONFIG.spells.blast.radius), this.kind === 'bolt' ? 1 : 3);
  }

  /** Render-time placement with interpolation; bolts stretch along their velocity. Objects pose in ProjectileSkins.sync. */
  sync(alpha: number, time: number): void {
    this.group.position.lerpVectors(this.prevPos, this.pos, alpha);
    if (this.look && !this.still && this.tintCore && this.tintGlow) {
      // The next picture of the static: a little lighter or darker, the specks turned.
      const n = staticNoise(this.netId, time);
      this.tintBolt(this.tintCore, this.tintGlow, staticLight(n));
      this.tintGlow.rotation = Math.floor(n * 4) * (Math.PI / 2);
    }
    if (this.slot) return;
    if (this.kind === 'bolt') {
      const speed = this.vel.length();
      const r = this.radius * this.boltScale;
      this.core.scale.set(r * 0.8, r * 0.8, r * (1 + speed * 0.06 * this.rayStretch));
      if (speed > 0.01) this.core.lookAt(this.group.position.x + this.vel.x, this.group.position.y + this.vel.y, this.group.position.z + this.vel.z);
    } else {
      const pulse = 1 + Math.sin(time * 18) * 0.06;
      this.core.scale.setScalar(this.radius * pulse);
      this.core.rotation.y = time * 3;
    }
  }
}

/** Fixed pool of projectiles. Nothing is allocated after construction. */
export class ProjectilePool {
  readonly active: Projectile[] = [];
  private readonly free: Record<ProjectileKind, Projectile[]> = { bolt: [], blast: [] };
  private readonly mats = new ProjectileMaterials();
  /** The next Projectile.netId. */
  private nextNetId = 1;
  /** Object looks for skinned projectiles (boss rugs, phones, bullets...). */
  readonly skins: ProjectileSkins;

  /** `fx` draws the objects' launch cues and trails (optional for headless tools). */
  constructor(scene: THREE.Scene, fx: Effects | null = null, boltCount = 64, blastCount = 12) {
    this.skins = new ProjectileSkins(scene, fx);
    const geo = new THREE.SphereGeometry(1, 12, 10);
    for (let i = 0; i < boltCount; i++) this.add(scene, new Projectile('bolt', this.mats, geo, this.skins));
    for (let i = 0; i < blastCount; i++) this.add(scene, new Projectile('blast', this.mats, geo, this.skins));
  }

  private add(scene: THREE.Scene, p: Projectile): void {
    scene.add(p.group);
    this.free[p.kind].push(p);
  }

  spawn(kind: ProjectileKind): Projectile | null {
    const p = this.free[kind].pop();
    if (!p) return null;
    p.active = true;
    p.netId = this.nextNetId++;
    p.reflected = false;
    p.homing = null;
    p.seek = null;
    p.evaded = null;
    p.seenMask = 0;
    p.age = 0;
    p.group.visible = true;
    this.active.push(p);
    return p;
  }

  release(p: Projectile): void {
    if (!p.active) return;
    p.active = false;
    p.group.visible = false;
    p.recycle();
    const i = this.active.indexOf(p);
    if (i >= 0) {
      this.active[i] = this.active[this.active.length - 1];
      this.active.pop();
    }
    this.free[p.kind].push(p);
  }

  releaseAll(): void {
    while (this.active.length) this.release(this.active[this.active.length - 1]);
  }

  /**
   * Re-skin a team's projectiles at runtime (the rival takes each campaign boss's spell colours).
   * Materials are shared per team, so live projectiles change colour too.
   */
  setTeamPalette(index: number, team: TeamPalette): void {
    this.mats.setTeam(index, team);
    this.skins.setTeam(index, team);
  }

  /**
   * Get a team's object looks ready (Game.setupEnemy, with the boss's skins): builds them now so
   * nothing compiles mid-fight, and frees looks the team no longer uses.
   */
  prepareSkins(index: number, skins: Readonly<{ bolt: ProjectileSkin; blast: ProjectileSkin }> | null): void {
    this.skins.prepare(index, skins ? [skins.bolt, skins.blast] : []);
  }

  /** Current bolt glow colour of a team (QA). */
  teamBoltColor(index: number): THREE.Color {
    this.mats.ensure(index, CONFIG.teams[index % CONFIG.teams.length]);
    return this.mats.boltGlow[index].color;
  }

  sync(alpha: number, time: number): void {
    this.mats.tick(time);
    for (const p of this.active) p.sync(alpha, time);
    this.skins.sync(time);
  }
}
