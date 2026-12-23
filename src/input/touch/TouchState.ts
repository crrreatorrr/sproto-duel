/**
 * What the fingers on the screen mean, as a plain state machine (no DOM, no three): pointer events
 * go in with their ids, and one frame's worth of controls comes out, read the same way as the
 * keyboard and the pad (Input.ts): held buttons, presses that live for one rendered frame, a move
 * stick and a look delta.
 *
 * A finger gets its job when it lands and keeps it until it lifts:
 * - on (or just beside) a button: presses it. Dragging that finger also turns the camera, so one
 *   thumb can hold Bolt and aim.
 * - in the stick's part of the screen: the move stick, which appears under it.
 * - anywhere else, and a second finger in the stick's part: turns the camera.
 */
import type { RewardSpellId } from '../../spells/rewardCatalog';
import { TOUCH } from './touchConfig';

export type TouchCast = 'bolt' | 'blast' | 'shield' | 'stun' | 'ultimate' | 'jump' | 'dodge' | RewardSpellId;
/** Everything a button on the screen can do. `skip` is Practice's "Skip step". */
export type TouchAction = TouchCast | 'pause' | 'skip';

/** A button's place on the screen: its center, half its size, and its corner radius. */
export interface TouchButton {
  id: TouchAction;
  x: number;
  y: number;
  halfW: number;
  halfH: number;
  round: number;
}

export interface TouchZone {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface TouchLayout {
  width: number;
  height: number;
  /** Where a finger becomes the move stick. */
  stick: TouchZone;
  /** The stick's radius (TOUCH.stick.radius x the button size setting). */
  radius: number;
  buttons: readonly TouchButton[];
}

type Finger =
  /** `x`/`y`: where it landed. */
  | { role: 'stick'; x: number; y: number }
  | { role: 'look'; x: number; y: number }
  /** `free`: it has moved past the slop and turns the camera now. `fresh`: its press has not been read yet. */
  | { role: 'button'; id: TouchAction; x: number; y: number; free: boolean; fresh: boolean };

/** Buttons that only press: dragging them never turns the camera. */
const PRESS_ONLY: ReadonlySet<TouchAction> = new Set(['pause', 'skip']);

const S = TOUCH.stick;

/** Distance from a point to a button's edge (negative inside), corners rounded. */
export function buttonDistance(b: TouchButton, x: number, y: number): number {
  const r = Math.min(b.round, b.halfW, b.halfH);
  const qx = Math.abs(x - b.x) - (b.halfW - r);
  const qy = Math.abs(y - b.y) - (b.halfH - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** The button under a finger: the nearest edge wins, up to `slop` px outside it. */
export function buttonAt(buttons: readonly TouchButton[], x: number, y: number, slop: number = TOUCH.buttonSlop): TouchButton | null {
  let best: TouchButton | null = null;
  let bestD = slop;
  for (const b of buttons) {
    const d = buttonDistance(b, x, y);
    if (d <= bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

export class TouchState {
  /** The move stick, length 0..1 (+y = down, like a pad's). */
  readonly move = { x: 0, y: 0 };
  /** The stick is pushed past its edge. */
  sprint = false;
  /** Where the stick is drawn while a finger holds it (null: at rest). `x`/`y` is its center, `dx`/`dy` the finger from there. */
  stick: { x: number; y: number; dx: number; dy: number } | null = null;

  private layout: TouchLayout = { width: 0, height: 0, stick: { left: 0, top: 0, right: 0, bottom: 0 }, radius: S.radius, buttons: [] };
  private readonly fingers = new Map<number, Finger>();
  private readonly pressed = new Set<TouchAction>();
  private lookX = 0;
  private lookY = 0;
  private readonly look = { x: 0, y: 0 };
  private landed = false;
  /** Goes up whenever a finger lands or lifts: what is held can only have changed then. */
  changes = 0;

  /**
   * The screen as it is now. A screen of another size (the phone turned, the button size changed)
   * lets go of everything, since the fingers are no longer where the controls are; buttons coming
   * and going (a new spell, Skip step) leave the fingers alone.
   */
  setLayout(next: TouchLayout): void {
    const was = this.layout;
    this.layout = next;
    if (was.width !== next.width || was.height !== next.height || was.radius !== next.radius || was.stick.left !== next.stick.left) this.releaseAll();
  }

  down(id: number, x: number, y: number): void {
    // An id used again without its up: the old finger is gone.
    this.up(id);
    this.changes++;
    const l = this.layout;
    const hit = buttonAt(l.buttons, x, y);
    if (hit?.id !== 'pause') this.landed = true;
    if (hit) {
      this.fingers.set(id, { role: 'button', id: hit.id, x, y, free: false, fresh: true });
      this.pressed.add(hit.id);
      return;
    }
    const z = l.stick;
    if (!this.stick && x >= z.left && x <= z.right && y >= z.top && y <= z.bottom) {
      const room = l.radius * S.edge;
      const cx = Math.max(room, Math.min(l.width - room, x));
      const cy = Math.max(room, Math.min(l.height - room, y));
      this.stick = { x: cx, y: cy, dx: 0, dy: 0 };
      this.fingers.set(id, { role: 'stick', x, y });
      this.steer(x, y, 0);
      return;
    }
    this.fingers.set(id, { role: 'look', x, y });
  }

  drag(id: number, x: number, y: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    if (f.role === 'stick') return this.steer(x, y, Math.hypot(x - f.x, y - f.y));
    if (f.role === 'button') {
      if (PRESS_ONLY.has(f.id)) return;
      if (!f.free) {
        if (Math.hypot(x - f.x, y - f.y) < TOUCH.buttonDragSlop) return;
        // From here on: the slop itself is not turned, so the view does not jump.
        f.free = true;
        f.x = x;
        f.y = y;
        return;
      }
    }
    this.lookX += x - f.x;
    this.lookY += y - f.y;
    f.x = x;
    f.y = y;
  }

  /** The finger lifted. Its press still counts, even when the whole tap fell between two frames. */
  up(id: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    this.fingers.delete(id);
    this.changes++;
    if (f.role === 'stick') this.centerStick();
  }

  /**
   * The browser took the finger away (a system gesture, a call, too many fingers): it lets go like
   * `up`, and a press nobody has read yet did not happen, unless another finger made it too.
   */
  cancel(id: number): void {
    const f = this.fingers.get(id);
    this.up(id);
    if (f?.role !== 'button' || !f.fresh) return;
    for (const other of this.fingers.values()) if (other.role === 'button' && other.id === f.id && other.fresh) return;
    this.pressed.delete(f.id);
  }

  /** Let go of everything: no movement, no fire, no press left over. Fingers still down count again once they lift and land. */
  releaseAll(): void {
    this.fingers.clear();
    this.changes++;
    this.pressed.clear();
    this.centerStick();
    this.lookX = this.lookY = 0;
    this.landed = false;
  }

  isDown(id: TouchAction): boolean {
    for (const f of this.fingers.values()) if (f.role === 'button' && f.id === id) return true;
    return false;
  }

  /** Pressed since the last rendered frame. */
  wasPressed(id: TouchAction): boolean {
    return this.pressed.has(id);
  }

  /** A finger landed anywhere but on Pause since the last rendered frame ("tap to skip"). */
  get tapped(): boolean {
    return this.landed;
  }

  /** Fingers that have a job right now. */
  get count(): number {
    return this.fingers.size;
  }

  /** Pixels dragged since the last call (the same object every time: read it at once). */
  consumeLook(): { readonly x: number; readonly y: number } {
    const d = this.look;
    d.x = this.lookX;
    d.y = this.lookY;
    this.lookX = this.lookY = 0;
    return d;
  }

  /** The end of a rendered frame: presses are over, and look nobody read (a cinematic) is dropped. */
  endFrame(): void {
    this.pressed.clear();
    this.landed = false;
    this.lookX = this.lookY = 0;
    for (const f of this.fingers.values()) if (f.role === 'button') f.fresh = false;
  }

  private centerStick(): void {
    this.stick = null;
    this.move.x = this.move.y = 0;
    this.sprint = false;
  }

  /** The stick finger is at (x, y), `moved` px from where it landed. */
  private steer(x: number, y: number, moved: number): void {
    const s = this.stick!;
    const l = this.layout;
    const R = l.radius;
    let dx = x - s.x, dy = y - s.y;
    let d = Math.hypot(dx, dy);
    const far = R * S.follow;
    if (d > far) {
      s.x += dx * (1 - far / d);
      s.y += dy * (1 - far / d);
      dx = x - s.x;
      dy = y - s.y;
      d = far;
    }
    s.dx = dx;
    s.dy = dy;
    // Near the screen's edge there may be no room for a whole push: the edge counts as one. Only when
    // the finger went there, though: a hand that holds the phone also touches its edges.
    const atEdge = d >= R * S.edgePush && moved > R * S.deadzone && (x < 6 || y < 6 || x > l.width - 6 || y > l.height - 6);
    const n = atEdge ? 1 : Math.min(1, Math.max(0, (d / R - S.deadzone) / (1 - S.deadzone)));
    this.move.x = d > 0 ? (dx / d) * n : 0;
    this.move.y = d > 0 ? (dy / d) * n : 0;
    this.sprint = atEdge || d > R * (this.sprint ? S.sprintOff : S.sprintOn);
  }
}
