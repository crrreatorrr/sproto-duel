// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoGraphics } from '../render/quality';
import { keyboardFit } from './keyboard';
import { Menus, loadSettings, sanitizeSettings, touchControls, type MenuHandlers, type Settings } from './Menus';

const noop = () => {};
const handlers = (over: Partial<MenuHandlers> = {}): MenuHandlers => ({
  start: noop, gauntlet: noop, continueGauntlet: noop,
  gauntletStatus: () => ({ canContinue: false, next: null, nextIndex: 0, clears: 0 }),
  resume: noop, restart: noop, quit: noop, settingsChanged: noop,
  godMode: () => false, setGodMode: noop, uiSound: noop,
  learnedSpells: () => new Set(), savedSpells: () => new Set(), forgetSpells: noop,
  hubStatus: () => ({ connected: false, balance: null, ticketsCapLeft: null, error: null }) as unknown as ReturnType<MenuHandlers['hubStatus']>,
  exchangeTickets: () => Promise.reject(new Error('unused')), exitHub: noop,
  staffRack: () => ({ owned: [], selected: '', ranked: false }), selectStaff: noop,
  ...over,
});

/** Pretend to be a phone: a finger, and nothing finer. */
function phone(): void {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)', addEventListener: noop, removeEventListener: noop }));
  Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
}

function open(over: Partial<MenuHandlers> = {}, settings: Partial<Settings> = {}): Menus {
  document.body.innerHTML = '';
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  return new Menus(parent, { ...loadSettings(), ...settings }, handlers(over));
}

const shown = (m: Menus) => [...m.root.querySelectorAll('h3')].map((h) => h.textContent);
const KEYS = /\b(click|enter|esc|mouse|keyboard|wasd|space)\b/i;
/** The text a player sees: hidden key hints left out. */
function visibleText(m: Menus): string {
  const copy = m.root.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[hidden]').forEach((el) => el.remove());
  return copy.textContent ?? '';
}

afterEach(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true });
  autoGraphics.picked = null;
  localStorage.clear();
});

describe('new settings', () => {
  it('bad saved values fall back, good ones stay', () => {
    const defaults = loadSettings();
    const sanitize = (saved: unknown) => sanitizeSettings(saved, defaults);
    expect(defaults).toMatchObject({ graphics: 'auto', touchSensitivity: 1, touchScale: 1, touchLeftHanded: false });
    expect(sanitize({ graphics: 'ultra', touchSensitivity: 'fast', touchScale: null, touchLeftHanded: 'yes' })).toMatchObject({
      graphics: 'auto', touchSensitivity: 1, touchScale: 1, touchLeftHanded: false,
    });
    expect(sanitize({ graphics: 'low', touchSensitivity: 1.5, touchScale: 1.2, touchLeftHanded: true })).toMatchObject({
      graphics: 'low', touchSensitivity: 1.5, touchScale: 1.2, touchLeftHanded: true,
    });
  });
});

describe('on a phone', () => {
  let m: Menus;
  beforeEach(() => {
    phone();
    m = open();
  });

  it('no screen names a key or a click', () => {
    expect(m.padDevice).toBe('touch');
    const screens: [string, () => void][] = [
      ['pause', () => m.showPause('Round 1')],
      ['online pause', () => m.showOnlinePause({ resume: noop, forfeit: noop })],
      ['settings', () => m.showSettings(noop)],
      ['reveal', () => m.showSpellReveal('carpet', { next: { label: 'Next', action: noop }, menu: noop })],
      ['resume', () => m.showClickToResume()],
      ['how to play', () => m.showHowTo(noop)],
      ['join', () => m.showVersusJoin({ p1: 'Touch', p2: null, pads: 0 }, { start: noop, back: noop })],
    ];
    for (const [name, show] of screens) {
      show();
      expect(visibleText(m), name).not.toMatch(KEYS);
    }
  });

  it('says "Tap to resume", and follows a device change while it is open', () => {
    m.showClickToResume();
    expect(m.root.querySelector('.click-resume')!.textContent).toBe('Tap to resume');
    m.padDevice = 'kbm';
    expect(m.root.querySelector('.click-resume')!.textContent).toBe('Click to resume');
  });

  it('How to Play lists touch first and leaves the keyboard out', () => {
    m.showHowTo(noop);
    expect(shown(m).slice(0, 2)).toEqual(['Touch', 'Controller']);
  });

  it('the bindings screen is the controller list', () => {
    m.showControls({ main: true, hub: false, reopen: noop });
    expect(m.root.querySelector('.controls-panel')!.classList.contains('pad-only')).toBe(true);
    expect(m.root.querySelector('h2')!.textContent).toBe('Controller');
  });

  it('the Controls tab has the touch settings and no mouse', () => {
    m.showSettings(noop, 'Controls');
    for (const key of ['touchSensitivity', 'touchScale', 'touchLeftHanded']) expect(m.root.querySelector(`[data-key="${key}"]`), key).not.toBeNull();
    expect(m.root.querySelector('[data-key="sensitivity"]')).toBeNull();
    expect(m.root.textContent).toContain('Touch and controller');
  });
});

describe('on a computer', () => {
  it('keeps its key names, its mouse settings and no touch section', () => {
    const m = open();
    m.showPause('Round 1');
    expect(visibleText(m)).toContain('Esc');
    m.showClickToResume();
    expect(m.root.querySelector('.click-resume')!.textContent).toBe('Click to resume');
    m.showHowTo(noop);
    expect(shown(m).slice(0, 2)).toEqual(['Keyboard & Mouse', 'Controller']);
    m.showSettings(noop, 'Controls');
    expect(m.root.querySelector('[data-key="sensitivity"]')).not.toBeNull();
    expect(m.root.querySelector('[data-key="touchScale"]')).toBeNull();
  });
});

describe('the Graphics setting', () => {
  it('names the level Auto picked and saves a new choice', () => {
    autoGraphics.picked = 'medium';
    const seen: Settings[] = [];
    const m = open({ settingsChanged: (s) => seen.push({ ...s }) });
    m.showSettings(noop, 'Display');
    const auto = m.root.querySelector<HTMLButtonElement>('[data-graphics="auto"]')!;
    expect(auto.textContent).toBe('Auto (Medium)');
    expect(auto.getAttribute('aria-checked')).toBe('true');
    m.root.querySelector<HTMLButtonElement>('[data-graphics="high"]')!.click();
    expect(seen[seen.length - 1]!.graphics).toBe('high');
    expect(auto.getAttribute('aria-checked')).toBe('false');
  });

  it('Low turns the Bloom and Shadows switches off, says so, and keeps the choice for later', () => {
    const m = open({}, { graphics: 'low', bloom: true, shadows: false });
    m.showSettings(noop, 'Display');
    const box = (key: string) => m.root.querySelector<HTMLInputElement>(`input[data-key="${key}"]`)!;
    for (const key of ['bloom', 'shadows']) {
      expect(box(key).disabled).toBe(true);
      expect(box(key).checked).toBe(false);
      expect(box(key).closest('label')!.textContent).toContain('Off at Low graphics');
    }
    m.root.querySelector<HTMLButtonElement>('[data-graphics="high"]')!.click();
    expect(box('bloom').disabled).toBe(false);
    expect(box('bloom').checked).toBe(true);
    expect(box('shadows').checked).toBe(false);
  });
});

describe('touch texts', () => {
  it('left-handed swaps the thumbs', () => {
    expect(touchControls(false).slice(0, 2).map(([k]) => k)).toEqual(['Left thumb', 'Drag the right side']);
    expect(touchControls(true).slice(0, 2).map(([k]) => k)).toEqual(['Right thumb', 'Drag the left side']);
  });
});

describe('keyboardFit', () => {
  it('takes what the keyboard leaves, and ignores browser bars and zoom', () => {
    expect(keyboardFit(844, { height: 844, offsetTop: 0, scale: 1 })).toBeNull();
    expect(keyboardFit(844, { height: 790, offsetTop: 0, scale: 1 })).toBeNull();
    expect(keyboardFit(844, { height: 500, offsetTop: 40.4, scale: 1 })).toEqual({ top: 40, height: 500 });
    expect(keyboardFit(844, { height: 400, offsetTop: 0, scale: 2 })).toBeNull();
  });
});

describe('the Items screen on a phone', () => {
  it('names no keys, and every row is a button a thumb can press', () => {
    phone();
    const row = { id: 'a', name: 'Marina Anchor', line: 'Your staff looks like the Anchor.', status: 'owned' as const, can: 'wear' as const, saving: false };
    const menus = open({ items: () => ({ view: () => ({ rows: [row, { ...row, id: 'b', status: 'locked', can: null }], loading: false, note: '', retry: false }), load: async () => {}, toggle: async () => '' }) });
    menus.showItems();
    expect(visibleText(menus)).toContain('Marina Anchor');
    expect(visibleText(menus)).not.toMatch(KEYS);
    expect([...menus.root.querySelectorAll('.item-list > *')].map((el) => el.tagName)).toEqual(['BUTTON', 'BUTTON']);
  });
});
