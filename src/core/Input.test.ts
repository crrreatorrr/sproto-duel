// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Input } from './Input';

describe('Input', () => {
  it('a key a menu already used (preventDefault) is held but not a fresh gameplay press', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const input = new Input(el);
    const used = (e: KeyboardEvent) => e.preventDefault();
    document.addEventListener('keydown', used);
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }));
    } finally {
      document.removeEventListener('keydown', used);
    }
    expect(input.isDown(['Space'])).toBe(true);
    expect(input.wasPressed(['Space'])).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    input.endFrame();
    // An ordinary press still counts.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', cancelable: true }));
    expect(input.wasPressed(['Space'])).toBe(true);
  });

  it('without the Pointer Lock API a request is refused, not a crash (SD-22)', async () => {
    const el = document.createElement('div');
    (el as { requestPointerLock?: unknown }).requestPointerLock = undefined;
    const input = new Input(el);
    let refused = 0;
    const onError = () => refused++;
    document.addEventListener('pointerlockerror', onError);
    try {
      expect(input.canLock).toBe(false);
      input.requestLock();
      expect(refused).toBe(0); // not while the caller is still starting the fight
      await new Promise((r) => setTimeout(r, 5));
      expect(refused).toBe(1);
    } finally {
      document.removeEventListener('pointerlockerror', onError);
    }
  });

  it('keys and mouse report their use, for pads that share the menus with them (SD-34)', () => {
    const input = new Input(document.createElement('div'));
    let used = 0;
    input.onKeyboardMouse = () => used++;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    window.dispatchEvent(new MouseEvent('mousedown'));
    window.dispatchEvent(new MouseEvent('mousemove', { movementX: 4, movementY: 0 }));
    window.dispatchEvent(new MouseEvent('mousemove', { movementX: 0, movementY: 0 })); // layout shift
    expect(used).toBe(3);
  });
});

describe('Input: touch', () => {
  afterEach(() => vi.restoreAllMocks());

  const finger = (type: string, pointerType = 'touch') => window.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType, bubbles: true }));
  /** A stick, a look finger and a held Bolt, straight into the state (TouchControls does this on the page). */
  function holding(input: Input) {
    const t = input.touch;
    t.setLayout({ width: 800, height: 400, stick: { left: 0, top: 0, right: 300, bottom: 400 }, radius: 50, buttons: [{ id: 'bolt', x: 700, y: 300, halfW: 40, halfH: 40, round: 40 }] });
    t.down(1, 100, 200);
    t.drag(1, 160, 200);
    t.down(2, 700, 300);
    t.down(3, 500, 100);
    t.drag(3, 540, 100);
    return t;
  }

  it('tells what every finger landed on, once touch is the device', () => {
    const input = new Input(document.createElement('div'));
    const button = document.body.appendChild(document.createElement('button'));
    const seen: unknown[] = [];
    input.onFinger = (on) => seen.push([on, input.pad.device]);
    for (const [on, pointerType] of [[button, 'touch'], [document.body, 'touch'], [document.body, 'mouse']] as const) {
      on.dispatchEvent(new PointerEvent('pointerdown', { pointerType, bubbles: true }));
    }
    button.remove();
    expect(seen).toEqual([[button, 'touch'], [document.body, 'touch']]);
  });

  it('a finger makes touch the device; the mouse, a key or a pad take over again', () => {
    const input = new Input(document.createElement('div'));
    const used = vi.fn();
    input.onKeyboardMouse = used;
    const at = vi.spyOn(performance, 'now').mockReturnValue(10_000);
    expect(input.pad.device).toBe('kbm');
    finger('pointerdown', 'mouse');
    expect(input.pad.device).toBe('kbm');
    finger('pointerdown');
    expect(input.pad.device).toBe('touch');
    // Player 2's pad shares the menus with it, as with the mouse.
    expect(used).toHaveBeenCalledTimes(1);
    finger('pointerup');
    // The browser's own mouse events for that tap are not a mouse.
    window.dispatchEvent(new MouseEvent('mousemove', { movementX: 40, movementY: 9 }));
    window.dispatchEvent(new MouseEvent('mousedown'));
    expect(input.pad.device).toBe('touch');
    at.mockReturnValue(13_000);
    window.dispatchEvent(new MouseEvent('mousemove', { movementX: 40, movementY: 9 }));
    expect(input.pad.device).toBe('kbm');
    finger('pointerdown');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    expect(input.pad.device).toBe('kbm');
  });

  it('typing on the on-screen keyboard is still touch', () => {
    const input = new Input(document.createElement('div'));
    finger('pointerdown');
    const box = document.createElement('input');
    document.body.appendChild(box);
    box.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true }));
    expect(input.pad.device).toBe('touch');
    box.remove();
  });

  it('a tap on the arena casts nothing by its emulated mouse button', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const input = new Input(el);
    input.mouseNeedsLock = false;
    finger('pointerdown');
    finger('pointerup');
    el.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    expect(input.wasMousePressed(0)).toBe(false);
    expect(input.isMouseDown(0)).toBe(false);
    el.remove();
  });

  it('on a phone touch is the device from the start', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q === '(pointer: coarse)' }) as MediaQueryList);
    expect(new Input(document.createElement('div')).pad.device).toBe('touch');
  });

  it('endFrame ends the presses, clearHeld lets go of the fingers too', () => {
    const input = new Input(document.createElement('div'));
    const t = holding(input);
    expect(t.wasPressed('bolt')).toBe(true);
    input.endFrame();
    expect(t.wasPressed('bolt')).toBe(false);
    expect(t.isDown('bolt')).toBe(true);
    input.clearHeld();
    expect([t.count, t.isDown('bolt'), t.move.x]).toEqual([0, false, 0]);
  });

  it('a blurred, hidden or closed page holds nothing', () => {
    const hide = () => {
      const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      state.mockRestore();
    };
    for (const leave of [() => window.dispatchEvent(new Event('blur')), () => window.dispatchEvent(new Event('pagehide')), hide]) {
      const t = holding(new Input(document.createElement('div')));
      leave();
      expect([t.count, t.wasPressed('bolt'), t.isDown('bolt'), t.move.x, t.consumeLook().x]).toEqual([0, false, false, 0, 0]);
    }
  });
});
