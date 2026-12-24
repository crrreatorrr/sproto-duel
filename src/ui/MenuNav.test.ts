// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import { DirRepeat, MenuNav, menuKey } from './MenuNav';

const M = CONFIG.gamepad.menu;

describe('menu auto-repeat', () => {
  it('steps on the first frame, again after the delay, then at the interval', () => {
    const r = new DirRepeat(M.repeatDelay, M.repeatInterval);
    const dt = 1 / 60;
    const steps: number[] = [];
    for (let f = 0; f < 60; f++) if (r.step('down', dt)) steps.push(f);
    // 1 s held: frame 0, then ~0.35 s, then every ~0.12 s.
    expect(steps[0]).toBe(0);
    expect(steps[1] * dt).toBeCloseTo(M.repeatDelay, 1);
    expect((steps[2] - steps[1]) * dt).toBeCloseTo(M.repeatInterval, 1);
    expect(steps.length).toBe(1 + 1 + Math.floor((60 * dt - steps[1] * dt) / M.repeatInterval + 1e-9));
  });
  it('a new direction steps at once; release resets', () => {
    const r = new DirRepeat(0.35, 0.12);
    expect(r.step('down', 0.016)).toBe(true);
    expect(r.step('down', 0.016)).toBe(false);
    expect(r.step('right', 0.016)).toBe(true);
    expect(r.step(null, 0.016)).toBe(false);
    expect(r.step('right', 0.016)).toBe(true);
  });
  it('hold(): a direction already held when a screen opens does not step until the delay', () => {
    const r = new DirRepeat(0.35, 0.12);
    r.hold('up');
    expect(r.step('up', 0.016)).toBe(false);
    let t = 0.016;
    while (!r.step('up', 0.016)) t += 0.016;
    expect(t).toBeGreaterThan(0.3);
  });
});

describe('menu keys', () => {
  it('arrows and W / S move, Enter / Space press', () => {
    expect(menuKey('ArrowUp', 'button')).toBe('up');
    expect(menuKey('KeyW', 'button')).toBe('up');
    expect(menuKey('ArrowDown', 'button')).toBe('down');
    expect(menuKey('KeyS', 'button')).toBe('down');
    expect(menuKey('ArrowLeft', 'button')).toBe('left');
    expect(menuKey('ArrowRight', 'button')).toBe('right');
    for (const code of ['Enter', 'NumpadEnter', 'Space']) expect(menuKey(code, 'button')).toBe('confirm');
    // A / D and gameplay keys are not menu keys; Esc is App's (back / resume).
    for (const code of ['KeyA', 'KeyD', 'KeyQ', 'Escape', 'KeyP']) expect(menuKey(code, 'button')).toBeNull();
  });
  it('with nothing focused any menu key still counts (it focuses the first control)', () => {
    expect(menuKey('KeyS', 'none')).toBe('down');
    expect(menuKey('Enter', 'none')).toBe('confirm');
    expect(menuKey('KeyX', 'none')).toBeNull();
  });
  it('a slider keeps its own left / right; up / down leave it', () => {
    expect(menuKey('ArrowLeft', 'range')).toBeNull();
    expect(menuKey('ArrowRight', 'range')).toBeNull();
    expect(menuKey('ArrowDown', 'range')).toBe('down');
    expect(menuKey('KeyW', 'range')).toBe('up');
    expect(menuKey('Enter', 'range')).toBeNull();
  });
  it('a text field types W, S, Space and submits Enter itself; only up / down arrows leave it', () => {
    for (const code of ['KeyW', 'KeyS', 'Space', 'Enter', 'ArrowLeft', 'ArrowRight']) expect(menuKey(code, 'text')).toBeNull();
    expect(menuKey('ArrowUp', 'text')).toBe('up');
    expect(menuKey('ArrowDown', 'text')).toBe('down');
  });
});

describe('focus moves', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });
  const modes = () => {
    document.body.innerHTML = '<div id="m"><div class="menu-screen"><button data-mode="a">A</button><button data-mode="b">B</button></div></div>';
    const [a, b] = [...document.querySelectorAll<HTMLElement>('button')];
    for (const el of [a, b]) vi.spyOn(el, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    b.scrollIntoView = () => {};
    const heard = vi.fn();
    b.addEventListener('focus', heard);
    a.focus();
    return { nav: new MenuNav(document.getElementById('m')!), b, heard };
  };
  const right = () => new KeyboardEvent('keydown', { code: 'ArrowRight', cancelable: true });

  it('a screen hears one focus event per move', () => {
    const { nav, b, heard } = modes();
    nav.key(right());
    expect(document.activeElement).toBe(b);
    expect(heard).toHaveBeenCalledTimes(1);
  });
  it('and also while the window lacks focus, when the browser sends none', () => {
    const { nav, b, heard } = modes();
    const swallow = (e: Event) => e.stopImmediatePropagation();
    const real = b.focus.bind(b);
    b.focus = () => {
      window.addEventListener('focus', swallow, true);
      real();
      window.removeEventListener('focus', swallow, true);
    };
    nav.key(right());
    expect(document.activeElement).toBe(b);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  /** The notice about the hub session (HubNotice.ts) is above the menus, not in them. */
  const withNotice = () => {
    document.body.innerHTML = '<div id="m"><div class="menu-screen"><button>Top</button><button class="primary">Start</button></div></div><div class="hub-notice"><button>Sign in</button><button>Keep playing</button></div>';
    const [top, start, signIn, keep] = [...document.querySelectorAll<HTMLElement>('button')];
    const place = (el: HTMLElement, left: number, y: number) => {
      vi.spyOn(el, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(new DOMRect(left, y, 80, 40));
      el.scrollIntoView = () => {};
    };
    place(signIn, 0, 0);
    place(keep, 100, 0);
    place(top, 0, 100);
    place(start, 0, 200);
    return { nav: new MenuNav(document.getElementById('m')!), top, start, signIn, keep };
  };
  const key = (code: string) => new KeyboardEvent('keydown', { code, cancelable: true });

  it('reaches the notice over the menus, presses its buttons and comes back', () => {
    const { nav, top, start, signIn, keep } = withNotice();
    const pressed = vi.fn();
    signIn.addEventListener('click', pressed);
    top.focus();
    nav.key(key('ArrowUp'));
    expect(document.activeElement).toBe(signIn);
    nav.key(key('ArrowRight'));
    expect(document.activeElement).toBe(keep);
    nav.key(key('ArrowLeft'));
    nav.key(key('Enter'));
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(signIn);
    nav.key(key('ArrowDown'));
    expect(document.activeElement).toBe(top);
    // Past the last button the menu starts over, not the notice.
    start.focus();
    nav.key(key('ArrowDown'));
    expect(document.activeElement).toBe(top);
  });
  it('but the notice never gets the focus by itself', () => {
    const { nav, start } = withNotice();
    nav.key(key('ArrowDown'));
    expect(document.activeElement).toBe(start);
  });
});
