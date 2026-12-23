/**
 * The touch controls on the page: one see-through layer over the arena that takes every finger and
 * hands it to TouchState (Input.touch), the move stick it draws, and the places of the buttons.
 * The buttons themselves are the HUD's own spell slots (restyled by ui/touch.css while #ui has
 * `touch-ui`), so their cooldowns, mana and charge are the ones the player already reads.
 *
 * It decides nothing about the game: App turns it on while a fight is played by touch, and
 * LocalHumanSource reads Input.touch into the same intent as the keys and the pad.
 */
import type { Input } from '../../core/Input';
import '../../ui/touch.css';
import { arrange, buttonScale, stickRest, stickZone, type Screen } from './layout';
import type { TouchAction, TouchButton, TouchCast, TouchLayout } from './TouchState';
import { TOUCH } from './touchConfig';

/** A button somewhere in the HUD: what it does and its element (its real rectangle is what counts). */
export interface TouchTarget {
  id: TouchAction;
  el: HTMLElement;
}

export interface TouchSettings {
  /** Button size, 1 = default. */
  touchScale: number;
  touchLeftHanded: boolean;
}

export class TouchControls {
  readonly layer: HTMLElement;
  private readonly stickEl: HTMLElement;
  private readonly knob: HTMLElement;
  private scale = 1;
  private leftHanded = false;
  private on = false;
  /** Local Versus: the controls keep to the left half, which is player 1's (the camera turns from anywhere). */
  split = false;
  /** Radius of the move stick for the current size, and the screen the buttons were placed for. */
  private radius: number = TOUCH.stick.radius;
  private placedFor = '';
  private placedSplit = false;
  /** What paint drew last, so a frame in which nothing moved writes nothing. */
  private readonly drawn = { x: Number.NaN, y: 0, dx: 0, dy: 0, sprint: false, changes: -1 };
  private readonly lit = new Set<HTMLElement>();

  constructor(
    private readonly ui: HTMLElement,
    private readonly input: Input,
    /** The buttons on screen now (HUD, lesson card). Hidden ones may be listed: they have no size. */
    private readonly targets: () => readonly TouchTarget[],
  ) {
    this.layer = document.createElement('div');
    this.layer.className = 'touch-layer';
    this.layer.innerHTML = '<div class="touch-stick"><i></i><b>Sprint</b></div>';
    // Under the HUD, which takes no pointer: the fingers reach the layer and the stick covers nothing.
    ui.prepend(this.layer);
    this.stickEl = this.layer.querySelector('.touch-stick') as HTMLElement;
    this.knob = this.stickEl.querySelector('i') as HTMLElement;
    this.bind();
  }

  private bind(): void {
    const l = this.layer;
    const touch = this.input.touch;
    const finger = (e: PointerEvent) => this.on && e.pointerType !== 'mouse';
    l.addEventListener('pointerdown', (e) => {
      if (!finger(e)) return;
      e.preventDefault();
      try {
        l.setPointerCapture(e.pointerId);
      } catch {
        /* already gone: its up or cancel still reaches the layer */
      }
      // Buttons are measured as the finger lands: whatever moved them, the press hits what is seen.
      touch.setLayout(this.measure());
      touch.down(e.pointerId, e.clientX, e.clientY);
      this.paint();
    });
    l.addEventListener('pointermove', (e) => {
      if (finger(e)) touch.drag(e.pointerId, e.clientX, e.clientY);
    });
    l.addEventListener('pointerup', (e) => touch.up(e.pointerId));
    l.addEventListener('pointercancel', (e) => touch.cancel(e.pointerId));
    // After an up this finds nothing left to do; without one (the layer was taken away) it lets go.
    l.addEventListener('lostpointercapture', (e) => touch.cancel(e.pointerId));
    // No mouse events, clicks, scrolling, zoom, text selection or long-press menu out of a fight's touches.
    for (const type of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'contextmenu']) {
      l.addEventListener(type, (e) => {
        if (e.cancelable) e.preventDefault();
      }, { passive: false });
    }
    const resized = () => this.place();
    window.addEventListener('resize', resized);
    window.addEventListener('orientationchange', resized);
  }

  applySettings(s: TouchSettings): void {
    this.scale = s.touchScale;
    this.leftHanded = s.touchLeftHanded;
    this.ui.classList.toggle('touch-left', s.touchLeftHanded);
    this.place();
  }

  /** The controls take fingers (a fight is on and played by touch), or let go of them all. */
  setActive(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.layer.classList.toggle('on', on);
    this.input.touch.releaseAll();
    if (on) this.place();
    this.paint();
  }

  get active(): boolean {
    return this.on;
  }

  /** Once per rendered frame, after the game read the fingers. */
  frame(): void {
    if (!this.on) return;
    if (this.split !== this.placedSplit) this.place();
    this.paint();
  }

  private screen(): Screen {
    const css = getComputedStyle(this.layer);
    const px = (v: string) => Number.parseFloat(v) || 0;
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      // The layer's padding is the notch (touch.css): the browser resolves env() for us.
      safe: { top: px(css.paddingTop), right: px(css.paddingRight), bottom: px(css.paddingBottom), left: px(css.paddingLeft) },
    };
  }

  /** The part of the page the controls are laid out in. */
  private area(s: Screen): Screen {
    return this.split ? { ...s, width: s.width / 2, safe: { ...s.safe, right: 0 } } : s;
  }

  /** Put every button and the resting stick where they belong on this screen. */
  private place(): void {
    if (!this.on) return;
    const s = this.area(this.screen());
    const { safe } = s;
    const key = [s.width, s.height, safe.top, safe.right, safe.bottom, safe.left, this.scale, this.leftHanded, this.split].join();
    this.placedSplit = this.split;
    if (key === this.placedFor) return;
    this.placedFor = key;
    const k = buttonScale(s, this.scale, this.leftHanded);
    this.radius = TOUCH.stick.radius * Math.min(1.25, Math.max(0.9, k));
    const spots = arrange(s, k);
    for (const [id, spot] of Object.entries(spots) as [TouchCast, { right: number; up: number; size: number }][]) {
      this.ui.style.setProperty(`--tb-${id}-x`, `${spot.right.toFixed(1)}px`);
      this.ui.style.setProperty(`--tb-${id}-y`, `${spot.up.toFixed(1)}px`);
      this.ui.style.setProperty(`--tb-${id}-s`, `${spot.size.toFixed(1)}px`);
    }
    const rest = stickRest(s, this.leftHanded, this.radius);
    this.stickEl.style.setProperty('--r', `${this.radius.toFixed(1)}px`);
    this.stickEl.style.setProperty('--rest-x', `${rest.x.toFixed(1)}px`);
    this.stickEl.style.setProperty('--rest-y', `${rest.y.toFixed(1)}px`);
    this.drawn.x = Number.NaN;
    // Another screen: every finger is somewhere else now (TouchState lets go of them).
    this.input.touch.setLayout(this.measure());
  }

  /** The controls as they are on the page right now. */
  measure(): TouchLayout {
    const buttons: TouchButton[] = [];
    for (const t of this.targets()) {
      const r = t.el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const css = getComputedStyle(t.el);
      if (css.visibility === 'hidden') continue;
      const halfW = r.width / 2, halfH = r.height / 2;
      const corner = Number.parseFloat(css.borderTopLeftRadius) || 0;
      const round = css.borderTopLeftRadius.endsWith('%') ? Math.min(halfW, halfH) : corner;
      buttons.push({ id: t.id, x: r.left + halfW, y: r.top + halfH, halfW, halfH, round });
    }
    const width = window.innerWidth, height = window.innerHeight;
    const area = this.area({ width, height, safe: { top: 0, right: 0, bottom: 0, left: 0 } });
    return { width, height, stick: stickZone(area, this.leftHanded), radius: this.radius, buttons };
  }

  /** Draw the stick and light the held buttons. */
  private paint(): void {
    const touch = this.input.touch;
    const s = touch.stick;
    const was = this.drawn;
    const x = s ? s.x : -1, y = s ? s.y : -1, dx = s ? s.dx : 0, dy = s ? s.dy : 0;
    if (x !== was.x || y !== was.y || dx !== was.dx || dy !== was.dy || touch.sprint !== was.sprint) {
      was.x = x;
      was.y = y;
      was.dx = dx;
      was.dy = dy;
      was.sprint = touch.sprint;
      this.stickEl.classList.toggle('held', s !== null);
      this.stickEl.classList.toggle('sprint', touch.sprint);
      this.stickEl.style.transform = s ? `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)` : 'translate3d(var(--rest-x), var(--rest-y), 0)';
      this.knob.style.transform = s ? `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` : '';
    }
    if (touch.changes === was.changes) return;
    was.changes = touch.changes;
    for (const t of this.targets()) {
      const held = this.on && touch.isDown(t.id);
      if (held === this.lit.has(t.el)) continue;
      if (held) this.lit.add(t.el);
      else this.lit.delete(t.el);
      // An attribute, not a class: the HUD rewrites its slots' classes as cooldowns change.
      t.el.toggleAttribute('data-held', held);
    }
  }
}
