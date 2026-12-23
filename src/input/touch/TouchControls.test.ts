// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input } from '../../core/Input';
import { TouchControls, type TouchTarget } from './TouchControls';

const rect = (x: number, y: number, s: number) => ({ left: x - s / 2, top: y - s / 2, width: s, height: s }) as DOMRect;

let ui: HTMLElement;
let input: Input;
let controls: TouchControls;
let targets: TouchTarget[];

function pointer(type: string, id: number, x = 0, y = 0, pointerType = 'touch'): PointerEvent {
  const e = new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, pointerType, bubbles: true, cancelable: true });
  controls.layer.dispatchEvent(e);
  return e;
}

beforeEach(() => {
  Object.assign(window, { innerWidth: 844, innerHeight: 390 });
  ui = document.createElement('div');
  document.body.appendChild(ui);
  input = new Input(document.createElement('canvas'));
  targets = (['bolt', 'blast', 'pause', 'skip'] as const).map((id) => {
    const el = document.createElement('div');
    el.style.borderRadius = '50%';
    ui.appendChild(el);
    return { id, el };
  });
  const at = { bolt: rect(780, 330, 88), blast: rect(780, 244, 60), pause: rect(814, 30, 44), skip: rect(0, 0, 0) };
  for (const t of targets) t.el.getBoundingClientRect = () => at[t.id as keyof typeof at];
  controls = new TouchControls(ui, input, () => targets);
  controls.layer.setPointerCapture = vi.fn();
  controls.setActive(true);
});
afterEach(() => ui.remove());

describe('TouchControls', () => {
  it('measures the buttons that are on the page, and leaves out the hidden ones', () => {
    const l = controls.measure();
    expect(l.buttons.map((b) => b.id)).toEqual(['bolt', 'blast', 'pause']);
    expect(l.buttons[0]).toMatchObject({ x: 780, y: 330, halfW: 44, halfH: 44 });
    targets[1].el.style.visibility = 'hidden';
    expect(controls.measure().buttons.map((b) => b.id)).toEqual(['bolt', 'pause']);
  });

  it('three fingers at once: capture, move, hold and tap', () => {
    const down = pointer('pointerdown', 1, 120, 300);
    expect(down.defaultPrevented).toBe(true);
    expect(controls.layer.setPointerCapture).toHaveBeenCalledWith(1);
    pointer('pointermove', 1, 120, 240);
    pointer('pointerdown', 2, 780, 330);
    pointer('pointerdown', 3, 780, 244);
    pointer('pointerup', 3, 780, 244);
    expect(input.touch.move.y).toBeCloseTo(-1);
    expect(input.touch.isDown('bolt')).toBe(true);
    expect(input.touch.wasPressed('blast')).toBe(true);
    expect(targets[0].el.hasAttribute('data-held')).toBe(true);
    pointer('pointercancel', 2);
    controls.frame();
    expect(input.touch.isDown('bolt')).toBe(false);
    expect(targets[0].el.hasAttribute('data-held')).toBe(false);
    expect(input.touch.move.y).toBeCloseTo(-1);
  });

  it('a lost capture lets go; after an up it takes nothing back', () => {
    pointer('pointerdown', 2, 780, 330);
    pointer('lostpointercapture', 2);
    expect(input.touch.isDown('bolt')).toBe(false);
    expect(input.touch.wasPressed('bolt')).toBe(false);
    pointer('pointerdown', 3, 780, 244);
    pointer('pointerup', 3);
    pointer('lostpointercapture', 3);
    expect(input.touch.wasPressed('blast')).toBe(true);
  });

  it('takes no mouse, and nothing at all while it is off', () => {
    pointer('pointerdown', 1, 780, 330, 'mouse');
    expect(input.touch.count).toBe(0);
    pointer('pointerdown', 1, 780, 330);
    controls.setActive(false);
    expect(input.touch.isDown('bolt')).toBe(false);
    pointer('pointermove', 1, 700, 300);
    pointer('pointerdown', 2, 780, 244);
    expect(input.touch.count).toBe(0);
    // The finger that was down when it went off is not a finger when it is back on.
    controls.setActive(true);
    pointer('pointermove', 1, 600, 200);
    expect(input.touch.consumeLook()).toEqual({ x: 0, y: 0 });
  });

  it('a turned phone lets go of everything', () => {
    pointer('pointerdown', 1, 120, 300);
    pointer('pointerdown', 2, 780, 330);
    Object.assign(window, { innerWidth: 390, innerHeight: 844 });
    window.dispatchEvent(new Event('resize'));
    expect(input.touch.count).toBe(0);
    expect(input.touch.move).toEqual({ x: 0, y: 0 });
  });

  it('Settings: the button size and the hand change the layout', () => {
    const size = () => Number.parseFloat(ui.style.getPropertyValue('--tb-bolt-s'));
    const normal = size();
    expect(normal).toBeGreaterThan(60);
    controls.applySettings({ touchScale: 0.8, touchLeftHanded: true });
    expect(size()).toBeLessThan(normal);
    expect(ui.classList.contains('touch-left')).toBe(true);
    expect(controls.measure().stick.right).toBe(844);
  });

  it('Local Versus: the stick keeps to player 1\'s half', () => {
    controls.split = true;
    controls.applySettings({ touchScale: 1, touchLeftHanded: true });
    const z = controls.measure().stick;
    expect(z.right).toBe(422);
    expect(z.left).toBeGreaterThan(200);
  });
});
