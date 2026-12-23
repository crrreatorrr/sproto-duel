import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Input } from '../core/Input';
import type { GamepadInput } from '../core/Gamepad';
import type { IntentSource } from '../input/IntentSource';
import { clamp, wrapAngle } from '../core/math';
import { GROUP, type Physics } from '../physics/Physics';
import type { CameraRig } from '../camera/CameraRig';
import type { TouchAction } from '../input/touch/TouchState';
import { TOUCH } from '../input/touch/touchConfig';
import { REWARD_SPELLS } from '../spells/rewardCatalog';
import type { Wizard } from '../wizard/Wizard';

const K = CONFIG.controls;
const G = CONFIG.gamepad;
const PB = G.bindings;
const AA = G.aimAssist;
const AIM_RANGE = 90;
/** Another enemy must be this much nearer the crosshair (degrees) to take over as the assist target. */
const TARGET_HYSTERESIS_DEG = 3;

/** How much a device helps the aim (the mouse gets none of it but the narrow cone). */
interface AssistProfile {
  coneDegrees: number;
  magnetismDegrees: number;
  magnetismRate: number;
  pitchScale: number;
  friction: number;
}

/** Touch options from the Settings screen. */
export interface TouchLookSettings {
  /** Multiplier on TOUCH.look. */
  touchSensitivity: number;
}

/** Controller options from the Settings screen. */
export interface PadSettings {
  /** Multiplier on CONFIG.gamepad.sensitivity. */
  padSensitivity: number;
  padInvertY: boolean;
  /** Multiplier on CONFIG.gamepad.aimAssist and on touch's own (0 = off). */
  aimAssist: number;
  rumble: boolean;
}

/** The devices one local human plays with (see DeviceBinding; Local Versus gives P2 its own pad). */
export interface LocalDevices {
  /** Reads keyboard, mouse and the touch screen (false: P2 in Local Versus, who has only a pad). */
  keyboardMouse: boolean;
  /** The pad to read; defaults to the shared Input's pad. */
  pad?: GamepadInput;
}

/**
 * A local human seat: turns keyboard + mouse, touch and/or a gamepad into a WizardIntent. All of
 * them work at the same time. Runs once per rendered frame (not per physics tick) so presses are never
 * missed during hit-stop; actions are buffered on the intent.
 */
export class LocalHumanSource implements IntentSource {
  readonly kind = 'local' as const;
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly camFwd = new THREE.Vector3();
  private readonly toEnemy = new THREE.Vector3();
  private readonly enemyChest = new THREE.Vector3();
  private readonly lookDir = new THREE.Vector3();
  /**
   * The enemy aim assist and magnetism work on: the alive one nearest the crosshair (by angle), kept
   * until another is clearly nearer (TARGET_HYSTERESIS_DEG). Null when nobody is standing.
   */
  target: Wizard | null = null;
  private padSensitivity = 1;
  private padInvertY = false;
  private aimAssist: number = AA.strength;
  private touchSensitivity = 1;
  /** Seconds the right stick has been held at the edge (turn acceleration). */
  private edgeTime = 0;
  /** 0..1: how close the crosshair is to the opponent, for look friction. */
  private onTarget = 0;
  private sprintLatched = false;

  constructor(
    private readonly input: Input,
    private readonly rig: CameraRig,
    private readonly wizard: Wizard,
    private readonly physics: Physics,
    /** The player's opponents (Game.enemies: one, or two in a double fight). */
    private readonly getOpponents: () => readonly Wizard[],
    devices: LocalDevices = { keyboardMouse: true },
  ) {
    this.kbm = devices.keyboardMouse;
    this.pad = devices.pad ?? input.pad;
  }

  /** Reads keyboard, mouse and touch: this seat is the one at the machine itself. */
  kbm: boolean;
  /** The pad this seat reads. */
  pad: GamepadInput;

  /** The wizard this seat drives. */
  get driven(): Wizard {
    return this.wizard;
  }

  /** The camera rig this seat aims with. */
  get camera(): CameraRig {
    return this.rig;
  }

  /** IntentSource: one rendered frame of look + intents. */
  frame(): void {
    this.look();
    this.update();
  }

  /** Angle (radians) between the crosshair ray and the direction from the camera to `w`'s chest. */
  private angleTo(w: Wizard, dir: THREE.Vector3): number {
    const cam = this.rig.camera.position;
    w.chest(this.enemyChest).sub(cam);
    const len = this.enemyChest.length();
    return len < 1e-6 ? 0 : Math.acos(clamp(this.enemyChest.dot(dir) / len, -1, 1));
  }

  /** Pick the assist target (see `target`) for the current camera direction. */
  selectTarget(): Wizard | null {
    const dir = this.rig.getForward(this.lookDir);
    const current = this.target && this.target.alive && this.getOpponents().includes(this.target) ? this.target : null;
    let best = current;
    let bestAngle = current ? this.angleTo(current, dir) - THREE.MathUtils.degToRad(TARGET_HYSTERESIS_DEG) : Infinity;
    for (const w of this.getOpponents()) {
      if (!w.alive || w === current) continue;
      const a = this.angleTo(w, dir);
      if (a < bestAngle) {
        bestAngle = a;
        best = w;
      }
    }
    this.target = best;
    return best;
  }

  get padSettings(): PadSettings {
    return { padSensitivity: this.padSensitivity, padInvertY: this.padInvertY, aimAssist: this.aimAssist, rumble: this.pad.rumbleEnabled };
  }

  applyPadSettings(s: PadSettings): void {
    this.padSensitivity = s.padSensitivity;
    this.padInvertY = s.padInvertY;
    this.aimAssist = s.aimAssist;
    this.pad.rumbleEnabled = s.rumble;
  }

  applyTouchSettings(s: TouchLookSettings): void {
    this.touchSensitivity = s.touchSensitivity;
  }

  /** What helps the aim on the device in use (null: keyboard + mouse, or a pad that is gone). */
  private get assist(): AssistProfile | null {
    if (!this.input.enabled) return null;
    if (this.pad.device === 'touch') return this.kbm ? TOUCH.aimAssist : null;
    return this.pad.device === 'gamepad' && this.pad.connected ? AA : null;
  }

  /** Mouse, touch and right-stick look. Runs even while the wizard is stunned/dead so the camera stays responsive. */
  look(): void {
    if (this.kbm) {
      const d = this.input.consumeMouseDelta();
      this.rig.rotate(d.x, d.y);
    }
    const pad = this.pad;
    pad.update();
    const assist = this.assist;
    const touched = this.kbm && this.touchLook(assist);
    const stick = this.stickLook(assist);
    if (assist) this.magnetism(pad.dt, assist, touched || stick);
    else this.onTarget = 0;
  }

  /** Finger drags since the last frame. True while the player moves or looks by touch. */
  private touchLook(assist: AssistProfile | null): boolean {
    const touch = this.input.touch;
    const { x, y } = touch.consumeLook();
    if (!this.input.enabled) return false;
    if (x !== 0 || y !== 0) {
      const s = this.touchSensitivity * this.friction(assist);
      this.rig.yaw -= x * TOUCH.look.yaw * s;
      this.rig.pitch = clamp(this.rig.pitch - y * TOUCH.look.pitch * s * (this.rig.invertY ? -1 : 1), CONFIG.camera.minPitch, CONFIG.camera.maxPitch);
    }
    return x !== 0 || y !== 0 || touch.move.x !== 0 || touch.move.y !== 0;
  }

  /** Look slows down while the crosshair is on the opponent. */
  private friction(assist: AssistProfile | null): number {
    return assist ? 1 - Math.min(0.9, assist.friction * this.aimAssist) * this.onTarget : 1;
  }

  /** The pad's right stick. True while the player moves or looks with the pad. */
  private stickLook(assist: AssistProfile | null): boolean {
    const pad = this.pad;
    if (!this.input.enabled || !pad.connected) {
      this.edgeTime = 0;
      return false;
    }
    const dt = pad.dt;
    const { x, y } = pad.look;
    // Turn acceleration: after a beat at the edge of the stick, ramp in extra yaw speed.
    const A = G.acceleration;
    this.edgeTime = Math.abs(x) >= A.threshold ? this.edgeTime + dt : 0;
    const ramp = clamp((this.edgeTime - A.delay) / A.rampTime, 0, 1);
    const s = this.padSensitivity;
    const friction = this.friction(assist);
    const yawSpeed = (G.sensitivity.yaw * x + Math.sign(x) * A.extraYaw * ramp) * s * (ramp > 0 ? 1 : friction);
    const pitchSpeed = G.sensitivity.pitch * y * s * friction * (this.padInvertY ? -1 : 1);
    this.rig.yaw -= yawSpeed * dt;
    this.rig.pitch = clamp(this.rig.pitch - pitchSpeed * dt, CONFIG.camera.minPitch, CONFIG.camera.maxPitch);
    return pad.move.x !== 0 || pad.move.y !== 0 || x !== 0 || y !== 0;
  }

  update(): void {
    const w = this.wizard;
    const intent = w.intent;
    const input = this.input;
    const pad = this.pad;
    pad.update();
    const usePad = input.enabled && pad.connected;

    this.rig.basis(this.fwd, this.right);
    let f = (this.kDown(K.forward) ? 1 : 0) - (this.kDown(K.back) ? 1 : 0);
    let r = (this.kDown(K.right) ? 1 : 0) - (this.kDown(K.left) ? 1 : 0);
    if (usePad) {
      // Analog: half a stick is half speed. Stick y is +down.
      f -= pad.move.y;
      r += pad.move.x;
    }
    // Fingers: the same reads as the keys, off with the rest of them (Input.enabled).
    const touch = this.kbm && input.enabled ? input.touch : null;
    if (touch) {
      f -= touch.move.y;
      r += touch.move.x;
    }
    intent.move.set(0, 0, 0).addScaledVector(this.fwd, f).addScaledVector(this.right, r);
    if (intent.move.lengthSq() > 1) intent.move.normalize();
    intent.sprint = this.kDown(K.sprint) || (usePad && this.padSprint()) || !!touch?.sprint;
    intent.facing = this.rig.yaw;

    const held = (b: readonly string[]) => usePad && pad.isDown(b);
    const tap = (b: readonly string[]) => usePad && pad.wasPressed(b);
    const finger = (id: TouchAction) => !!touch?.wasPressed(id);
    intent.holdBolt = this.mDown(K.mouseBolt) || this.kDown(K.bolt) || held(PB.bolt) || !!touch?.isDown('bolt');
    if (this.mPressed(K.mouseBolt) || this.kPressed(K.bolt) || tap(PB.bolt) || finger('bolt')) intent.press('bolt');
    if (this.mPressed(K.mouseBlast) || this.kPressed(K.blast) || tap(PB.blast) || finger('blast')) intent.press('blast');
    if (this.kPressed(K.shield) || tap(PB.shield) || finger('shield')) intent.press('shield');
    if (this.kPressed(K.stun) || tap(PB.stun) || finger('stun')) intent.press('stun');
    if (this.kPressed(K.ultimate) || tap(PB.ultimate) || finger('ultimate')) intent.press('ultimate');
    if (this.kPressed(K.dodge) || tap(PB.dodge) || finger('dodge')) intent.press('dodge');
    if (this.kPressed(K.jump) || tap(PB.jump) || finger('jump')) intent.press('jump');
    // Boss reward spells (SpellSystem ignores the ones not learned yet, with a "NOT LEARNED" callout).
    for (const id of REWARD_SPELLS) if (this.kPressed(K[id]) || tap(PB[id]) || finger(id)) intent.press(id);

    this.updateAim(this.assist);
  }

  // Keyboard + mouse reads: always false for a pad-only seat.
  private kDown(c: readonly string[]): boolean {
    return this.kbm && this.input.isDown(c);
  }
  private kPressed(c: readonly string[]): boolean {
    return this.kbm && this.input.wasPressed(c);
  }
  private mDown(b: number): boolean {
    return this.kbm && this.input.isMouseDown(b);
  }
  private mPressed(b: number): boolean {
    return this.kbm && this.input.wasMousePressed(b);
  }

  private padSprint(): boolean {
    const pad = this.pad;
    if (!G.sprintToggle) return pad.isDown(PB.sprint);
    if (pad.wasPressed(PB.sprint)) this.sprintLatched = !this.sprintLatched;
    if (Math.hypot(pad.move.x, pad.move.y) < 0.2) this.sprintLatched = false;
    return this.sprintLatched;
  }

  /**
   * Camera magnetism (pad and touch): inside a small cone around the crosshair, ease the view toward
   * the target's chest, strongest mid-cone and fading to nothing at the center and the edge. Only
   * while the player is moving or looking, so the camera never drifts on its own.
   */
  private magnetism(dt: number, assist: AssistProfile, hasInput: boolean): void {
    this.onTarget = 0;
    const enemy = this.selectTarget();
    if (this.aimAssist <= 0 || !enemy || !enemy.alive || dt <= 0) return;
    const cam = this.rig.camera.position;
    enemy.chest(this.enemyChest);
    const dx = this.enemyChest.x - cam.x;
    const dy = this.enemyChest.y - cam.y;
    const dz = this.enemyChest.z - cam.z;
    const yawErr = wrapAngle(Math.atan2(dx, dz) - this.rig.yaw);
    const pitchErr = Math.atan2(dy, Math.hypot(dx, dz)) - this.rig.pitch;
    const err = Math.hypot(yawErr * Math.cos(this.rig.pitch), pitchErr);
    const cone = THREE.MathUtils.degToRad(assist.magnetismDegrees);
    if (err >= cone || !this.physics.lineOfSight(cam, this.enemyChest)) return;
    const t = 1 - err / cone;
    this.onTarget = t;
    if (!hasInput) return;
    const pull = 1 - Math.exp(-assist.magnetismRate * this.aimAssist * t * dt);
    this.rig.yaw += yawErr * pull;
    this.rig.pitch = clamp(this.rig.pitch + pitchErr * pull * assist.pitchScale, CONFIG.camera.minPitch, CONFIG.camera.maxPitch);
  }

  /** Aim-assist cone: wider with a pad or by touch, scaled by the Settings strength. */
  private aimCone(assist: AssistProfile | null): number {
    const base = CONFIG.camera.aimAssistDegrees;
    const deg = assist ? base + (assist.coneDegrees - base) * this.aimAssist : base;
    return THREE.MathUtils.degToRad(Math.max(0, deg));
  }

  /** Raycast through the crosshair; nudge toward the target (see selectTarget) inside the aim-assist cone. */
  private updateAim(assist: AssistProfile | null): void {
    const cam = this.rig.camera;
    const dir = this.rig.getForward(this.camFwd);
    const hit = this.physics.raycast(cam.position, dir, AIM_RANGE, GROUP.WORLD | GROUP.WIZARD | GROUP.GROUND, this.wizard.collider);
    const aim = this.wizard.aimPoint;
    if (hit) aim.copy(hit.point);
    else aim.copy(cam.position).addScaledVector(dir, AIM_RANGE);

    const enemy = this.selectTarget();
    if (!enemy || !enemy.alive) return;
    enemy.chest(this.enemyChest);
    this.toEnemy.subVectors(this.enemyChest, cam.position);
    const dist = this.toEnemy.length();
    this.toEnemy.divideScalar(dist);
    const angle = Math.acos(Math.min(1, this.toEnemy.dot(dir)));
    const cone = this.aimCone(assist);
    if (angle < cone && (!hit || hit.distance > dist - 1) && this.physics.lineOfSight(cam.position, this.enemyChest)) {
      // Lead assist: aim where the opponent will be when a bolt arrives, so on-target shots land.
      const travel = this.wizard.pos.distanceTo(enemy.pos) / CONFIG.spells.bolt.speed;
      this.enemyChest.addScaledVector(enemy.vel, travel);
      // Blend strength: full at the center of the cone, none at its edge.
      const t = 1 - angle / cone;
      aim.lerp(this.enemyChest, Math.min(1, t * 1.6));
    }
  }
}

/** The single-player name for the local human seat (QA and App still use it). */
export const PlayerController = LocalHumanSource;
export type PlayerController = LocalHumanSource;
