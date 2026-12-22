// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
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
