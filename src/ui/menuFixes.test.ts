// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { applyControlPrefs, defaultControlPrefs } from '../input/controlPrefs';
import { lessonKeys } from '../tutorial/Tutorial';
import { Menus, keyboardControls, loadSettings, saveSettings, type MenuHandlers, type ResultData } from './Menus';

const noop = () => {};
const handlers = {
  start: noop, gauntlet: noop, continueGauntlet: noop, resume: noop, restart: noop, quit: noop,
  gauntletStatus: () => ({ canContinue: false, next: null, nextIndex: 0, clears: 0 }),
  settingsChanged: noop, godMode: () => false, setGodMode: noop, uiSound: noop,
  learnedSpells: () => new Set(), savedSpells: () => new Set(), forgetSpells: noop,
  hubStatus: () => ({ connected: false, balance: null, ticketsCapLeft: null, error: null }),
  exchangeTickets: () => Promise.reject(new Error('unused')), exitHub: noop,
  staffRack: () => ({ owned: [], selected: '', ranked: false }), selectStaff: noop,
} as unknown as MenuHandlers;

const KEY = 'arcane-duel-settings';
const stats = { damageDealt: 10, casts: 4, hits: 2, perfects: 1, dodges: 0 };
const online: ResultData = {
  title: 'Defeat', subtitle: 'Confirming with the server…', eyebrow: 'Online Duel', victory: false,
  names: ['You', 'Opponent'], rounds: [], player: stats, enemy: stats,
};
const offer = { leftS: 12, totalS: 15, offeredBy: null, youOffered: false };

let menus: Menus;
let root: HTMLElement;
const click = (sel: string) => root.querySelector<HTMLButtonElement>(sel)!.click();
const text = (sel: string) => root.querySelector(sel)?.textContent;

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  menus = new Menus(document.body, loadSettings(), handlers);
  root = menus.root;
});
afterEach(() => applyControlPrefs(defaultControlPrefs()));

describe('online results after Controls (SD-20)', () => {
  it('Back rebuilds them from the current state, not the first snapshot', () => {
    let yes = 0;
    menus.showResults(online);
    menus.showRematch(offer, { yes: () => yes++, no: noop });
    click('[data-sys="controls"]');
    expect(menus.current).toBe('controller');
    // The verdict lands while Controls is open.
    menus.setResultNote('Draw · 0 Tickets');
    menus.updateResults({ title: 'Draw', victory: true });
    expect(menus.current).toBe('controller');
    menus.back();
    expect(text('.result-title')).toBe('Draw');
    expect(text('.tagline')).toBe('Draw · 0 Tickets');
    expect(root.querySelector('.results.victory')).not.toBeNull();
    click('[data-act="rematch-yes"]');
    expect(yes).toBe(1);
  });

  it('a rematch asked while Controls is open shows on Back, with the latest answer', () => {
    menus.showResults(online);
    click('[data-sys="controls"]');
    menus.showRematch(offer, { yes: noop, no: noop });
    menus.showRematch({ ...offer, offeredBy: 'them' }, { yes: noop, no: noop });
    menus.back();
    expect(text('[data-rematch-note]')).toBe('Opponent wants a rematch.');
  });

  it('updates the open screen in place, and new results start without the old question', () => {
    menus.showResults(online);
    menus.showRematch(offer, { yes: noop, no: noop });
    menus.updateResults({ title: 'Victory', victory: true });
    expect(text('.result-title')).toBe('Victory');
    expect(root.querySelector('.results.defeat')).toBeNull();
    menus.showResults(online);
    expect(root.querySelector('[data-rematch]')).toBeNull();
    expect(text('.result-title')).toBe('Defeat');
  });
});

describe('settings from two tabs (SD-27)', () => {
  const stored = () => JSON.parse(localStorage.getItem(KEY)!);

  it("saves only what this tab changed over another tab's save", () => {
    saveSettings(loadSettings());
    const mine = loadSettings();
    // Another tab turns Music down (and carries the campaign's legacy flag).
    localStorage.setItem(KEY, JSON.stringify({ ...mine, music: 0.1, practiceDone: true }));
    mine.sensitivity = 2;
    saveSettings(mine);
    expect(stored()).toMatchObject({ music: 0.1, sensitivity: 2, practiceDone: true });
    // Saving again without a change (App saves after Menus did) undoes nothing either.
    saveSettings(mine);
    expect(stored()).toMatchObject({ music: 0.1, sensitivity: 2 });
    // Changing the same setting here still wins.
    mine.music = 0.4;
    saveSettings(mine);
    expect(stored().music).toBe(0.4);
  });

  it('writes everything when nothing readable is stored', () => {
    const mine = loadSettings();
    localStorage.setItem(KEY, '{bad json');
    saveSettings(mine);
    expect(stored()).toEqual(mine);
  });
});

describe('movement keys (SD-38)', () => {
  it('How to Play and Practice name the keys as bound', () => {
    const move = () => keyboardControls().find(([, v]) => v === 'Move')![0];
    expect(move()).toBe('W A S D / arrows');
    expect(lessonKeys('kbm', 'xbox').move).toBe('W A S D');
    const p = defaultControlPrefs();
    p.keys.forward = ['KeyI', ''];
    applyControlPrefs(p);
    expect(move()).toBe('I A S D / ← ↓ →');
    expect(lessonKeys('kbm', 'xbox').move).toBe('I A S D');
    expect(CONFIG.controls.forward).toEqual(['KeyI']);
  });
});

describe('small texts (SD-42)', () => {
  it('states keep their space, and the restart question names what restarts', () => {
    menus.showPause('', [], 'Restart Practice', 'practice');
    // Inside a flex button only an element of its own keeps the space before the state.
    expect(root.querySelector('[data-act="mute"]')!.children[0].textContent).toBe('Sound: On');
    click('[data-act="restart"]');
    expect(text('h2')).toBe('Restart Practice?');
  });

  it("the Loadout's notice goes with the Loadout; others stay over a new screen", () => {
    const toast = document.querySelector('.toast')!;
    menus.showLoadout();
    menus.toast('Character locked', 'Beat Sahil in the Boss Gauntlet');
    menus.back();
    expect(toast.classList.contains('show')).toBe(false);
    menus.toast('Character unlocked', 'Sahil');
    menus.showResults(online);
    expect(toast.classList.contains('show')).toBe(true);
  });
});

describe('reduced motion (SD-33)', () => {
  it('every endless animation in the stylesheet is stopped', () => {
    const css = readFileSync('src/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const calm = css.split('@media (prefers-reduced-motion: reduce)').slice(1).join('');
    const looping = [...css.matchAll(/([^{}]+)\{[^{}]*animation:[^;}]*\binfinite\b/g)].map((m) => m[1].trim());
    expect(looping.length).toBeGreaterThan(10);
    for (const sel of looping) expect(calm, sel).toContain(sel);
  });
});
