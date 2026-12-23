import { GamepadInput } from './Gamepad';
import { TouchState } from '../input/touch/TouchState';
import { TOUCH } from '../input/touch/touchConfig';
import { coarsePointer, touchOnly } from '../input/touchOnly';

/** Keys whose browser default (scrolling, quick-find, focus change) would interrupt play. */
const BLOCK_DEFAULT = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Slash', 'Quote']);

/** Typing here is not playing: a phone's on-screen keyboard sends keys too. */
function isTextField(target: EventTarget | null): boolean {
  return (target instanceof HTMLInputElement && target.type !== 'checkbox' && target.type !== 'range') || target instanceof HTMLTextAreaElement;
}

/**
 * Raw keyboard + mouse state, and the pad's and the fingers'. Edges ("pressed this frame") are
 * cleared at the end of every rendered frame, so controllers must sample once per frame (they buffer
 * actions themselves).
 */
export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  private mouseDown = [false, false, false];
  private mousePressed = [false, false, false];
  private dx = 0;
  private dy = 0;
  locked = false;
  /** Set by the debug API to drive the game without a real mouse. */
  enabled = true;
  /** Ignore mouse buttons while unlocked, so the click that captures the mouse doesn't cast. */
  mouseNeedsLock = true;
  /** Controller state, polled once per frame; also tracks which device was used last. */
  readonly pad = new GamepadInput();
  /** The fingers on the screen (input/touch/TouchControls feeds it while a fight is played by touch). */
  readonly touch = new TouchState();
  /** Runs on every deliberate key press, click, mouse move and tap, after `pad` followed it. */
  onKeyboardMouse: (() => void) | null = null;
  /** When a finger last came or went, anywhere on the page (ms). */
  private fingerAt = Number.NEGATIVE_INFINITY;
  /** Runs for every finger that lands, with what it landed on, after `pad` followed it. */
  onFinger: ((on: EventTarget | null) => void) | null = null;

  constructor(private readonly element: HTMLElement) {
    // A phone starts on touch, before the first tap: no mouse to capture, no key names on screen.
    if (touchOnly()) this.pad.useTouch();
    window.addEventListener('keydown', (e) => {
      // A menu already used this key (MenuNav: Space / Enter pressed a button that resumed or
      // started a fight): it is held, but it is not also a fresh gameplay press (a jump).
      const usedByMenu = e.defaultPrevented;
      if (BLOCK_DEFAULT.has(e.code) && !(e.target instanceof HTMLInputElement)) e.preventDefault();
      if (!e.repeat && !usedByMenu) this.pressed.add(e.code);
      this.down.add(e.code);
      if (this.pad.device === 'touch' && isTextField(e.target)) return;
      this.useKeyboardMouse();
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => {
      this.down.clear();
      this.mouseDown = [false, false, false];
      this.touch.releaseAll();
    });
    // The page is going away (another app, a locked phone): no finger's up will arrive.
    window.addEventListener('pagehide', () => this.touch.releaseAll());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.touch.releaseAll();
    });
    // Capture: a finger counts as touch in use wherever it lands (menus, buttons, the arena).
    // A pen is a finger on a tablet, and a mouse on a desktop's drawing board.
    const finger = (e: PointerEvent) => e.pointerType === 'touch' || (e.pointerType === 'pen' && coarsePointer());
    window.addEventListener('pointerdown', (e) => {
      if (!finger(e)) return;
      this.fingerAt = performance.now();
      this.pad.useTouch();
      this.onKeyboardMouse?.();
      this.onFinger?.(e.target);
    }, true);
    for (const type of ['pointerup', 'pointercancel'] as const) {
      window.addEventListener(type, (e) => {
        if (finger(e)) this.fingerAt = performance.now();
      }, true);
    }
    element.addEventListener('mousedown', (e) => {
      if (this.emulated(e)) return;
      if (e.button > 2 || (this.mouseNeedsLock && !this.locked)) return;
      this.mouseDown[e.button] = true;
      this.mousePressed[e.button] = true;
    });
    window.addEventListener('mousedown', (e) => {
      if (!this.emulated(e)) this.useKeyboardMouse();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button <= 2) this.mouseDown[e.button] = false;
    });
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (this.emulated(e)) return;
      // Deliberate movement only: browsers send zero-delta moves when the layout shifts.
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) this.useKeyboardMouse();
      if (!this.locked) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.element;
    });
  }

  /** A mouse event the browser made up from a tap (for pages that only know the mouse). */
  private emulated(e: MouseEvent): boolean {
    const from = (e as { sourceCapabilities?: { firesTouchEvents?: boolean } | null }).sourceCapabilities;
    return !!from?.firesTouchEvents || performance.now() - this.fingerAt < TOUCH.emulatedMouseMs;
  }

  private useKeyboardMouse(): void {
    this.pad.useKeyboardMouse();
    this.onKeyboardMouse?.();
  }

  /** Forget every held key, button and finger (an overlay took the keyboard: no key-up will arrive). */
  clearHeld(): void {
    this.down.clear();
    this.pressed.clear();
    this.mouseDown = [false, false, false];
    this.mousePressed = [false, false, false];
    this.dx = 0;
    this.dy = 0;
    this.touch.releaseAll();
  }

  /** This browser has Pointer Lock at all (phone browsers do not). */
  get canLock(): boolean {
    return typeof this.element.requestPointerLock === 'function';
  }

  /** Ask for the mouse. A refusal arrives as `pointerlockerror`, also where the API is missing. */
  requestLock(): void {
    if (this.locked) return;
    if (!this.canLock) {
      // Later, like the browser's own answer: the caller is often still setting up the fight.
      setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')), 0);
      return;
    }
    const req = this.element.requestPointerLock() as unknown as Promise<void> | undefined;
    req?.catch?.(() => {});
  }

  releaseLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  isDown(codes: readonly string[]): boolean {
    if (!this.enabled) return false;
    for (const c of codes) if (this.down.has(c)) return true;
    return false;
  }

  wasPressed(codes: readonly string[]): boolean {
    if (!this.enabled) return false;
    for (const c of codes) if (this.pressed.has(c)) return true;
    return false;
  }

  isMouseDown(button: number): boolean {
    return this.enabled && this.mouseDown[button];
  }

  wasMousePressed(button: number): boolean {
    return this.enabled && this.mousePressed[button];
  }

  consumeMouseDelta(): { x: number; y: number } {
    const d = { x: this.dx, y: this.dy };
    this.dx = 0;
    this.dy = 0;
    return d;
  }

  endFrame(): void {
    this.pressed.clear();
    this.mousePressed = [false, false, false];
    this.touch.endFrame();
    this.pad.endFrame();
  }
}
