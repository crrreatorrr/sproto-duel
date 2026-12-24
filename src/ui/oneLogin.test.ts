// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Menus, loadSettings, type MenuHandlers } from './Menus';
import { ticketChipLabel } from './ticketChip';

/** The sign-in button and the question about this browser's progress. */
const noop = () => {};
const handlers = (over: Partial<MenuHandlers> = {}): MenuHandlers => ({
  start: noop, gauntlet: noop, continueGauntlet: noop,
  gauntletStatus: () => ({ canContinue: false, next: null, nextIndex: 0, clears: 0 }),
  resume: noop, restart: noop, quit: noop, settingsChanged: noop,
  godMode: () => false, setGodMode: noop, uiSound: noop,
  learnedSpells: () => new Set(), savedSpells: () => new Set(), forgetSpells: noop,
  hubStatus: () => ({ connected: false, balance: null, ticketsCapLeft: null, error: null }),
  exchangeTickets: () => Promise.reject(new Error('unused')), exitHub: noop,
  staffRack: () => ({ owned: [], selected: '', ranked: false }), selectStaff: noop,
  ...over,
});

function open(over: Partial<MenuHandlers> = {}): Menus {
  document.body.innerHTML = '<div></div>';
  return new Menus(document.body.firstElementChild as HTMLElement, loadSettings(), handlers(over));
}
const button = (m: Menus, act: string) => m.root.querySelector<HTMLButtonElement>(`[data-act="${act}"]`);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('the sign-in button', () => {
  it('is on the main menu only when there is something to sign in to', () => {
    const signIn = vi.fn();
    let label: string | null = 'Sign in';
    const m = open({ signInLabel: () => label, signIn });
    m.showMain();
    expect(button(m, 'sign-in')!.textContent).toBe('Sign in');
    button(m, 'sign-in')!.click();
    expect(signIn).toHaveBeenCalledTimes(1);
    label = 'Create account';
    m.showMain();
    expect(button(m, 'sign-in')!.textContent).toBe('Create account');
    label = null;
    m.showMain();
    expect(button(m, 'sign-in')).toBeNull();
    // The menu of a game without any sign-in is the one of before.
    const today = open();
    today.showMain();
    expect(today.root.innerHTML).toBe(m.root.innerHTML);
  });

  it('follows the session while the menu is open, and leaves the focus where it is', () => {
    const signIn = vi.fn();
    let label: string | null = null;
    const m = open({ signInLabel: () => label, signIn });
    m.showMain();
    const before = m.root.innerHTML;
    const settings = button(m, 'settings')!;
    settings.focus();
    label = 'Sign in';
    m.paintSignIn();
    expect(document.activeElement).toBe(settings);
    // In its usual place: the arrow keys and a pad find it like any other button.
    expect(button(m, 'sign-in')!.nextElementSibling).toBe(button(m, 'loadout'));
    button(m, 'sign-in')!.click();
    expect(signIn).toHaveBeenCalledTimes(1);
    const same = button(m, 'sign-in')!;
    same.focus();
    label = 'Create account';
    m.paintSignIn();
    expect(button(m, 'sign-in')).toBe(same);
    expect(same.textContent).toBe('Create account');
    expect(document.activeElement).toBe(same);
    label = null;
    m.paintSignIn();
    expect(document.activeElement).toBe(m.root.querySelector('[data-mode][aria-pressed="true"]'));
    expect(m.root.innerHTML).toBe(before);
    label = 'Sign in';
    m.showLoadout();
    m.paintSignIn();
    expect(button(m, 'sign-in')).toBeNull();
  });

  it('texts point to it only where it is', () => {
    expect(ticketChipLabel({ connected: false, balance: null, canSignIn: true })).toMatch(/Sign in/);
    expect(ticketChipLabel({ connected: false, balance: null })).toMatch(/portal/);
    const text = (canSignIn: boolean) => {
      const m = open({ hubStatus: () => ({ connected: false, balance: null, ticketsCapLeft: null, error: null, canSignIn }) });
      m.showExchange(noop);
      return m.root.querySelector('.hub-balance')!.textContent;
    };
    expect(text(true)).toMatch(/Sign in from the main menu/);
    expect(text(false)).toMatch(/portal/);
  });

  it('asks before it leaves something behind; Cancel has the focus and goes back', () => {
    const m = open({ signInLabel: () => 'Sign in' });
    const go = vi.fn();
    m.confirmSignIn('Your run stays here.', go);
    expect(m.root.textContent).toContain('Your run stays here.');
    expect(document.activeElement).toBe(button(m, 'stay'));
    button(m, 'stay')!.click();
    expect(m.current).toBe('main');
    expect(go).not.toHaveBeenCalled();
    m.confirmSignIn('Your run stays here.', go);
    button(m, 'confirm')!.click();
    expect(go).toHaveBeenCalledTimes(1);
  });
});

describe('the question about this browser\'s progress', () => {
  const text = { question: 'Add progress from this device to <img src=x onerror=alert(1)>? 3 characters.', accept: 'Add it', decline: 'Not mine', later: 'Ask me later' };
  function ask() {
    const m = open();
    const answers: string[] = [];
    m.showImport(text, (choice) => answers.push(choice));
    return { m, answers };
  }

  it('shows the words as text, says that the run stays, and has the focus on the answer that only closes it', () => {
    const { m } = ask();
    expect(m.current).toBe('import');
    expect(m.root.querySelector('[onerror]')).toBeNull();
    expect(m.root.querySelector('[data-question]')!.textContent).toBe(text.question);
    expect(m.root.textContent).toMatch(/Continue stays on this device/);
    // Below the part that scrolls, or a small phone hides the last of them.
    expect([...m.root.querySelectorAll('.sheet-foot button')].map((b) => b.textContent)).toEqual(['Add it', 'Not mine', 'Ask me later']);
    expect(m.root.querySelector('.sheet-body button')).toBeNull();
    expect(document.activeElement).toBe(button(m, 'import-later'));
  });

  it.each([
    ['a click or tap on Add it', (m: Menus) => button(m, 'import-add')!.click(), 'add'],
    ['a click or tap on Not mine', (m: Menus) => button(m, 'import-not-mine')!.click(), 'not-mine'],
    ['Enter', (m: Menus) => m.nav.key(new KeyboardEvent('keydown', { code: 'Enter', cancelable: true })), 'later'],
    ['Esc, or B on a pad', (m: Menus) => m.back(), 'later'],
  ] as [string, (m: Menus) => void, string][])('%s counts only after the first half second', (_name, press, answer) => {
    const { m, answers } = ask();
    press(m);
    vi.advanceTimersByTime(450);
    press(m);
    expect(answers).toEqual([]);
    expect(m.current).toBe('import');
    vi.advanceTimersByTime(100);
    press(m);
    expect(answers).toEqual([answer]);
  });
});

it('a toast that must be read stays longer, and the next one can wait for it', () => {
  const m = open();
  expect(m.toasting).toBe(false);
  m.toast('Gear unavailable');
  vi.advanceTimersByTime(1900);
  expect(m.toasting).toBe(false);
  m.toast('New item', 'You earned it.', 'earned');
  vi.advanceTimersByTime(4000);
  expect(m.toasting).toBe(true);
  vi.advanceTimersByTime(1100);
  expect(m.toasting).toBe(false);
});
