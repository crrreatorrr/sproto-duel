// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import type { GamepadInput } from '../core/Gamepad';
import type { ItemsView } from '../hub/sharedItems';
import { Menus, buttonCue, loadSettings, sanitizeSettings, saveSettings, type FoundView, type ItemsMenu, type MenuHandlers, type RematchView, type ResultData } from './Menus';
import type { MenuCue } from '../audio/uiSounds';

/**
 * Server and hub strings (opponent names, reasons, room codes) reach the menus. They must render as
 * text: all games share one origin with the hub session, so markup in a name must never become DOM.
 */
const PAYLOADS = ['<b>x</b>', '<img src=x onerror=alert(1)>'];

const noop = () => {};
const handlers: MenuHandlers = {
  start: noop,
  gauntlet: noop,
  continueGauntlet: noop,
  gauntletStatus: () => ({ canContinue: false, next: null, nextIndex: 0, clears: 0 }),
  resume: noop,
  restart: noop,
  quit: noop,
  settingsChanged: noop,
  godMode: () => false,
  setGodMode: noop,
  uiSound: noop,
  learnedSpells: () => new Set(),
  savedSpells: () => new Set(),
  forgetSpells: noop,
  hubStatus: () => ({ connected: false, balance: null, ticketsCapLeft: null, error: null }) as unknown as ReturnType<MenuHandlers['hubStatus']>,
  exchangeTickets: () => Promise.reject(new Error('unused')),
  exitHub: noop,
  staffRack: () => ({ owned: [], selected: '', ranked: false }),
  selectStaff: noop,
};

const stats = { damageDealt: 10, casts: 4, hits: 2, perfects: 1, dodges: 0 };

function results(over: Partial<ResultData> = {}): ResultData {
  return {
    title: 'Victory',
    subtitle: 'Confirmed · 0 Tickets',
    eyebrow: 'Online Duel',
    victory: true,
    names: ['You', 'Opponent'],
    rounds: ['win', 'win'],
    player: stats,
    enemy: stats,
    ...over,
  };
}

/** No element anywhere under `root` came from a payload. */
function expectNoInjected(root: ParentNode): void {
  for (const image of root.querySelectorAll('img')) expect(image.closest('.spell-seal')).not.toBeNull();
  expect(root.querySelector('[onerror]')).toBeNull();
  for (const b of root.querySelectorAll('b')) expect(b.textContent).not.toBe('x');
}

describe('Menus escapes server and user strings', () => {
  let parent: HTMLElement;
  let menus: Menus;

  beforeEach(() => {
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.appendChild(parent);
    menus = new Menus(parent, loadSettings(), handlers);
  });

  it('online results: player names render as literal text, no elements', () => {
    for (const [a, b] of [PAYLOADS, [...PAYLOADS].reverse()]) {
      menus.showResults(results({ names: [a, b] }));
      const you = menus.root.querySelector('.stats .you')!;
      const them = menus.root.querySelector('.stats .them')!;
      expect(you.textContent).toBe(a);
      expect(them.textContent).toBe(b);
      expect(you.children.length).toBe(0);
      expect(them.children.length).toBe(0);
      expectNoInjected(menus.root);
    }
  });

  it('results: every text field (title, subtitle, eyebrow, tag, facts, learned, button) is literal', () => {
    const p = PAYLOADS[1];
    menus.showResults(results({
      title: p,
      subtitle: p,
      eyebrow: p,
      tag: p,
      learned: p,
      facts: [{ label: p, value: p }],
      primary: { label: p, sub: p, action: noop },
    }));
    expectNoInjected(menus.root);
    expect(menus.root.querySelector('.result-title')!.textContent).toBe(p);
    expect(menus.root.querySelector('.tagline')!.textContent).toBe(p);
    expect(menus.root.querySelector('.result-tag')!.textContent).toBe(p);
    expect(menus.root.querySelector('.fight-facts dt')!.textContent).toBe(p);
    expect(menus.root.querySelector('.fight-facts dd')!.textContent).toBe(p);
    expect(menus.root.querySelector('[data-act="rematch"]')!.textContent).toBe(`${p}${p}`);
  });

  it('online menu note, status screen and room code are literal', () => {
    const p = PAYLOADS[1];
    menus.showOnline({ quick: noop, create: noop, join: noop, back: noop }, `Connection ended (${p})`);
    expectNoInjected(menus.root);
    expect(menus.root.querySelector('.online-note')!.textContent).toBe(`Connection ended (${p})`);
    menus.showOnlineStatus(p, p, { cancel: noop }, p);
    expectNoInjected(menus.root);
    expect(menus.root.querySelector('.room-code-big')!.textContent).toBe(p);
  });

  it('match found seats and pause subtitle are literal', () => {
    const p = PAYLOADS[1];
    menus.showMatchFound({ names: [p, PAYLOADS[0]], accepted: [false, false], seat: 1, leftS: 5, totalS: 10, rttMs: -1 }, { accept: noop, decline: noop });
    expectNoInjected(menus.root);
    expect(menus.root.querySelector('[data-seat="0"] b')!.textContent).toBe(p);
    menus.showPause(p, [{ index: 0, name: p, who: p }]);
    expectNoInjected(menus.root);
    expect(menus.root.querySelector('.pause-sub')!.textContent).toBe(p);
  });

  it("the room of a party: the friend's name is literal, Ready is said once, and Back is Leave", () => {
    const p = PAYLOADS[1];
    const pressed: string[] = [];
    menus.showPartyWait(p, { alone: () => void pressed.push('alone') });
    expectNoInjected(menus.root);
    expect(menus.back()).toBe(true);
    menus.showPartyRoom({ friend: p, here: false, gone: false, ready: false }, { ready: () => void pressed.push('ready'), leave: () => void pressed.push('leave') });
    expectNoInjected(menus.root);
    const seats = () => [...menus.root.querySelectorAll('.accept-seats li')].map((li) => li.textContent);
    expect(seats()).toEqual(['YouNot ready', `${p}On the way`]);
    const ready = menus.root.querySelector<HTMLButtonElement>('[data-act="ready"]')!;
    ready.click();
    menus.setPartyRoom({ friend: p, here: true, gone: false, ready: true });
    ready.click();
    expect(seats()).toEqual(['YouReady', `${p}In the room`]);
    menus.setPartyRoom({ friend: p, here: false, gone: true, ready: true });
    expect(seats()).toEqual(['YouReady', `${p}Left, may come back`]);
    expect(menus.back()).toBe(true);
    expect(pressed).toEqual(['alone', 'ready', 'leave']);
  });

  it('Match Found: an answer that was given stays given when the screen is built again', () => {
    let accepts = 0;
    menus.showMatchFound({ names: ['Ann', 'Ben'], accepted: [false, true], seat: 1, leftS: 5, totalS: 10, rttMs: 20 }, { accept: () => accepts++, decline: noop });
    menus.root.querySelector<HTMLButtonElement>('[data-act="accept"]')!.click();
    expect(accepts).toBe(0);
  });

  // The answer that waits for the other player keeps the focus: it must not go on to the button that says no.
  it.each([
    ['Ready in the room of a party', 'ready', 'Waiting for your friend', (yes: () => void, no: () => void) => {
      const view = { friend: 'Ben', here: true, gone: false, ready: false };
      menus.showPartyRoom(view, { ready: () => { yes(); menus.setPartyRoom({ ...view, ready: true }); }, leave: no });
    }],
    ['Accept on Match Found', 'accept', 'Accept', (yes: () => void, no: () => void) => {
      const view: FoundView = { names: ['Ann', 'Ben'], accepted: [false, false], seat: 1, leftS: 5, totalS: 10, rttMs: 20 };
      menus.showMatchFound(view, { accept: () => { yes(); menus.setMatchFound({ ...view, accepted: [false, true] }); }, decline: no });
    }],
    ['Yes to a rematch', 'rematch-yes', 'Yes', (yes: () => void, no: () => void) => {
      const view: RematchView = { leftS: 9, totalS: 10, offeredBy: null, youOffered: false };
      menus.showResults(results({}));
      menus.showRematch(view, { yes: () => { yes(); menus.setRematch({ ...view, offeredBy: 'you', youOffered: true }); }, no });
    }],
  ])('%s: a second A or Enter does not take it back', (_, act, words, show) => {
    const cues: MenuCue[] = [];
    menus = new Menus(parent, loadSettings(), { ...handlers, uiSound: (cue) => void cues.push(cue) });
    const rects = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    Element.prototype.scrollIntoView = noop;
    let down = '';
    const held = (b: readonly string[]) => b.includes(down);
    const pad = { update: noop, menuDevice: 'gamepad', justActivated: false, style: 'xbox', move: { x: 0, y: 0 }, isDown: held, wasPressed: held } as unknown as GamepadInput;
    const a = () => {
      for (down of ['a', '', '']) menus.nav.update(pad, 1 / 60);
    };
    const enter = () => menus.nav.key(new KeyboardEvent('keydown', { code: 'Enter', cancelable: true }));
    try {
      for (const press of [a, enter]) {
        const pressed: string[] = [];
        show(() => void pressed.push('yes'), () => void pressed.push('no'));
        const button = menus.root.querySelector<HTMLButtonElement>(`[data-act="${act}"]`)!;
        button.focus();
        cues.length = 0;
        for (let i = 0; i < 4; i++) press();
        expect(pressed).toEqual(['yes']);
        expect(cues).toEqual(['click', 'click', 'click', 'click']);
        expect(button.disabled, 'a disabled button loses the focus in a browser').toBe(false);
        expect([document.activeElement, button.textContent, button.getAttribute('aria-disabled')]).toEqual([button, words, 'true']);
      }
    } finally {
      rects.mockRestore();
    }
  });
});

describe('Character rack', () => {
  it('lists skins in the loadout, marks the chosen one, dims locked ones and reports clicks', () => {
    document.body.innerHTML = '';
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    let selected = 'sproto';
    const picked: string[] = [];
    const menus = new Menus(parent, loadSettings(), {
      ...handlers,
      characterRack: () => ({
        skins: [
          { id: 'sproto', name: 'Wizard Sproto', line: 'The original', accent: '#8fb4ff', locked: false },
          { id: 'sahil', name: 'Sahil', line: 'Boss skin · look only', accent: '#ff9a3c', locked: false },
          { id: 'tinubu', name: 'Tinubu', line: 'Beat Tinubu', accent: '#ffffff', locked: true },
        ],
        selected,
      }),
      selectCharacter: (id) => {
        picked.push(id);
        if (id !== 'tinubu') selected = id;
      },
    });
    menus.showMain();
    menus.root.querySelector<HTMLButtonElement>('[data-act="loadout"]')!.click();
    const btn = (id: string) => menus.root.querySelector<HTMLButtonElement>(`[data-skin="${id}"]`)!;
    expect(menus.root.querySelectorAll('[data-char-rack] [data-skin]').length).toBe(3);
    expect(btn('sproto').classList.contains('equipped')).toBe(true);
    expect(btn('tinubu').classList.contains('locked')).toBe(true);
    btn('sahil').click();
    btn('tinubu').click();
    expect(picked).toEqual(['sahil', 'tinubu']);
    expect(btn('sahil').classList.contains('equipped')).toBe(true);
    expect(btn('sproto').classList.contains('equipped')).toBe(false);
  });
});

describe('keyboard', () => {
  it('How to Play lists the real key bindings', async () => {
    const { keyboardControls, keyName } = await import('./Menus');
    const rows = Object.fromEntries(keyboardControls().map(([k, v]) => [v.split(' ')[0], k]));
    expect(rows.Jump).toBe('Space / F');
    expect(rows.Dodge).toBe('C');
    expect(rows.Sprint).toBe('Shift');
    expect(rows.Pause).toBe('Esc / P');
    expect(rows['Shield:']).toBe('Q / 3');
    expect(keyName('NumpadEnter')).toBe('Enter');
  });
  it('Esc (Menus.back) presses the screen\'s Back, and does nothing without one', () => {
    let backs = 0;
    const m = new Menus(document.body, loadSettings(), handlers);
    m.showSettings(() => backs++);
    expect(m.back()).toBe(true);
    expect(backs).toBe(1);
    m.showMain();
    expect(m.back()).toBe(false);
    let resumed = 0;
    const r = new Menus(document.body, loadSettings(), { ...handlers, resume: () => resumed++ });
    r.showPause();
    expect(r.back()).toBe(true);
    expect(resumed).toBe(1);
  });
});

describe('Quick Duel difficulty select', () => {
  let parent: HTMLElement;

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.appendChild(parent);
  });

  it('starts at Apprentice, remembers the pick and tells the app', () => {
    const settings = loadSettings();
    expect(settings.quickDifficulty).toBe('easy');
    const seen: string[] = [];
    const menus = new Menus(parent, settings, { ...handlers, settingsChanged: (s) => seen.push(s.quickDifficulty) });
    menus.showMain();
    const picks = [...parent.querySelectorAll<HTMLButtonElement>('[data-difficulty]')];
    expect(picks.map((b) => b.textContent)).toEqual(['Apprentice', 'Adept', 'Archmage']);
    expect(picks.map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    picks[2].click();
    expect(picks.map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    expect(parent.querySelector('[data-quick-line]')!.textContent).toContain('Archmage');
    expect(seen).toEqual(['hard']);
    expect(loadSettings().quickDifficulty).toBe('hard');
  });

  it('falls back to Apprentice on a bad saved value', () => {
    localStorage.setItem('arcane-duel-settings', JSON.stringify({ quickDifficulty: 'nightmare', difficulty: 'hard' }));
    expect(loadSettings().quickDifficulty).toBe('easy');
  });

  it('falls back per field on wrong-typed or out-of-range saved settings', () => {
    const defaults = loadSettings();
    localStorage.setItem('arcane-duel-settings', JSON.stringify({
      sensitivity: 'fast', invertY: 'yes', master: null, music: 7, sfx: -1, bloom: 1, shadows: 'false',
      padSensitivity: Number.MAX_VALUE, padInvertY: {}, aimAssist: '0.5', rumble: [], quickDifficulty: 'hard',
    }));
    const s = loadSettings();
    // Wrong types take the default; numbers outside the Settings sliders are clamped into them.
    expect(s.sensitivity).toBe(defaults.sensitivity);
    expect(s.invertY).toBe(defaults.invertY);
    expect(s.master).toBe(defaults.master);
    expect(s.music).toBe(1);
    expect(s.sfx).toBe(0);
    expect(s.bloom).toBe(defaults.bloom);
    expect(s.shadows).toBe(defaults.shadows);
    expect(s.padSensitivity).toBe(2.5);
    expect(s.padInvertY).toBe(defaults.padInvertY);
    expect(s.aimAssist).toBe(defaults.aimAssist);
    expect(s.rumble).toBe(defaults.rumble);
    // Good values next to bad ones are kept.
    expect(s.quickDifficulty).toBe('hard');
    for (const [key, value] of Object.entries(s)) {
      if (typeof defaults[key as keyof typeof defaults] === 'number') expect(Number.isFinite(value), key).toBe(true);
    }
  });

  it('keeps good saved settings and ignores unknown keys and non-object saves', () => {
    localStorage.setItem('arcane-duel-settings', JSON.stringify({ sensitivity: 1.7, invertY: true, bloom: false, extra: 'x', difficulty: 'hard', practiceDone: true }));
    const s = loadSettings();
    expect(s.sensitivity).toBe(1.7);
    expect(s.invertY).toBe(true);
    expect(s.bloom).toBe(false);
    expect('extra' in s).toBe(false);
    expect('difficulty' in s).toBe(false);
    // The campaign's device copy still reads a legacy practiceDone from this key: it survives a save.
    saveSettings(s);
    expect(JSON.parse(localStorage.getItem('arcane-duel-settings')!).practiceDone).toBe(true);
    for (const raw of ['[1,2]', '"fast"', 'null', '{bad json']) {
      localStorage.setItem('arcane-duel-settings', raw);
      expect(Number.isFinite(loadSettings().sensitivity), raw).toBe(true);
    }
  });

  it('keeps settings, help and loadout reachable from the launcher', () => {
    const menus = new Menus(parent, loadSettings(), handlers);
    menus.showMain();
    const click = (act: string) => parent.querySelector<HTMLButtonElement>(`[data-act="${act}"]`)!.click();
    click('more'); click('howto'); expect(menus.current).toBe('howto');
    menus.back(); menus.back(); click('loadout');
    expect(parent.querySelector('[data-staff-rack]')).not.toBeNull();
    menus.back(); click('settings'); expect(menus.current).toBe('settings');
  });
});

describe('Practice on the menus', () => {
  let parent: HTMLElement;

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.appendChild(parent);
  });

  it('previews Practice, launches explicitly and updates the returning-player hint', () => {
    let started = 0, done = false;
    const menus = new Menus(parent, loadSettings(), { ...handlers, practice: () => started++, practiceDone: () => done });
    menus.showMain();
    parent.querySelector<HTMLButtonElement>('[data-mode="practice"]')!.click();
    expect(started).toBe(0);
    expect(menus.root.textContent).toContain('New here?');
    parent.querySelector<HTMLButtonElement>('[data-act="practice"]')!.click();
    expect(started).toBe(1);
    done = true;
    menus.showMain();
    expect(menus.root.textContent).toContain('Replay the training lessons.');
  });

  it('is left out when the app does not provide it', () => {
    const menus = new Menus(parent, loadSettings(), handlers);
    menus.showMain();
    expect(parent.querySelector('[data-act="practice"]')).toBeNull();
  });

  it('the finish screen leads into a Quick Duel against the chosen rival', () => {
    const menus = new Menus(parent, loadSettings(), handlers);
    const picked: string[] = [];
    menus.showPracticeDone({ earned: 6, count: 8, rival: '<b>x</b>' }, { duel: () => picked.push('duel'), again: () => picked.push('again'), menu: () => picked.push('menu') });
    expect(menus.current).toBe('practice-done');
    expect(parent.textContent).toContain('6 of 8 lessons done');
    expectNoInjected(parent);
    for (const act of ['duel', 'again', 'menu']) parent.querySelector<HTMLButtonElement>(`[data-act="${act}"]`)!.click();
    expect(picked).toEqual(['duel', 'again', 'menu']);
  });
});

describe('Exchange screen', () => {
  it('says how much Verse the exchange bought, apart from the Verse wallet', async () => {
    document.body.innerHTML = '';
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const menus = new Menus(parent, loadSettings(), {
      ...handlers,
      hubStatus: () => ({ connected: true, balance: 70, ticketsCapLeft: 100, error: null }),
      exchangeTickets: async () => ({ ok: true, verse: 3, walletVerse: 33, ticketsLeft: 40, receiptId: 'r1' }),
    });
    menus.showExchange();
    const slider = parent.querySelector<HTMLInputElement>('[data-verse]')!;
    slider.value = '3';
    slider.dispatchEvent(new Event('input'));
    parent.querySelector<HTMLButtonElement>('[data-act="confirm"]')!.click();
    await Promise.resolve();
    await Promise.resolve();
    const text = parent.querySelector('.exchange-result')!.textContent ?? '';
    expect(text).toContain('Received 3 Verse');
    expect(text).toContain('Verse wallet: 33');
    expect(text).toContain('Tickets left: 40');
  });
});

describe('Menus audio: mute setting and UI cues', () => {
  let parent: HTMLElement;

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.appendChild(parent);
  });

  const withCues = (over: Partial<MenuHandlers> = {}) => {
    const cues: MenuCue[] = [];
    const muted: boolean[] = [];
    const menus = new Menus(parent, loadSettings(), {
      ...handlers, uiSound: (k) => cues.push(k), setMuted: (m) => muted.push(m), ...over,
    });
    return { menus, cues, muted };
  };

  it('mute defaults off, persists, and a non-boolean save falls back (sanitizeSettings)', () => {
    const defaults = loadSettings();
    expect(defaults.mute).toBe(false);
    expect(sanitizeSettings({ mute: true }, defaults).mute).toBe(true);
    expect(sanitizeSettings({ mute: 'yes' }, defaults).mute).toBe(false);
    expect(sanitizeSettings({ mute: 1 }, defaults).mute).toBe(false);
    expect(sanitizeSettings({ master: 0.4 }, defaults).mute).toBe(false);
    saveSettings({ ...defaults, mute: true, master: 0.3, music: 0.2, sfx: 0.6 });
    const back = loadSettings();
    expect([back.mute, back.master, back.music, back.sfx]).toEqual([true, 0.3, 0.2, 0.6]);
  });

  it('volume defaults: the CONFIG gains as squared-slider positions on the 5 % grid, Ambience and Interface full', () => {
    const d = loadSettings();
    expect(d.master).toBe(0.9); // √0.8 ≈ 0.894
    expect(d.music).toBe(0.65); // √0.4 ≈ 0.632
    expect(d.sfx).toBe(1);
    expect([d.ambience, d.ui, d.mute, d.volumeCurve]).toEqual([1, 1, false, 2]);
    // Within half a dB of the old linear defaults.
    expect(Math.abs(20 * Math.log10((d.music * d.music) / CONFIG.audio.music))).toBeLessThan(0.5);
    expect(Math.abs(20 * Math.log10((d.master * d.master) / CONFIG.audio.master))).toBeLessThan(0.5);
  });

  it('every volume and mute round-trip through storage', () => {
    const s = { ...loadSettings(), master: 0.35, music: 0.2, sfx: 0.75, ambience: 0.4, ui: 0.55, mute: true };
    saveSettings(s);
    const back = loadSettings();
    expect([back.master, back.music, back.sfx, back.ambience, back.ui, back.mute]).toEqual([0.35, 0.2, 0.75, 0.4, 0.55, true]);
  });

  it('a save from the linear sliders keeps its loudness (√v) once, and mute stays as it was', () => {
    localStorage.setItem('arcane-duel-settings', JSON.stringify({ master: 0.64, music: 0.25, sfx: 1, mute: true }));
    const s = loadSettings();
    expect([s.master, s.music, s.sfx, s.mute, s.volumeCurve]).toEqual([0.8, 0.5, 1, true, 2]);
    expect(s.ambience).toBe(1);
    saveSettings(s);
    expect(loadSettings().master).toBe(0.8);
  });

  it('the Audio tab has Ambience and Interface sliders that save like the others', () => {
    const { menus, cues } = withCues();
    menus.showSettings(() => {});
    const keys = [...parent.querySelectorAll<HTMLInputElement>('[data-pane="Audio"] input[data-key]')].map((i) => i.dataset.key);
    expect(keys).toEqual(['mute', 'master', 'music', 'sfx', 'ambience', 'ui']);
    for (const key of ['ambience', 'ui']) {
      const input = parent.querySelector<HTMLInputElement>(`input[data-key="${key}"]`)!;
      expect(input.closest('label')!.classList.contains('rune-slider')).toBe(true);
      input.value = '0.3';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(input.parentElement!.querySelector('output')!.textContent).toBe('30%');
      expect(cues.at(-1)).toBe('slider');
    }
    expect([loadSettings().ambience, loadSettings().ui]).toEqual([0.3, 0.3]);
  });

  it('the Audio tab\'s mute toggle saves, tells the app and keeps the sliders', () => {
    const changed: boolean[] = [];
    const { menus, cues, muted } = withCues({ settingsChanged: (s) => changed.push(s.mute) });
    menus.showSettings(() => {});
    const box = parent.querySelector<HTMLInputElement>('input[data-key="mute"]')!;
    expect(box.checked).toBe(false);
    box.checked = true;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    expect(muted).toEqual([true]);
    expect(changed).toEqual([true]);
    expect(loadSettings().mute).toBe(true);
    expect(cues.at(-1)).toBe('toggle');
    const master = parent.querySelector<HTMLInputElement>('input[data-key="master"]')!;
    master.value = '0.45';
    master.dispatchEvent(new Event('input', { bubbles: true }));
    expect(cues.at(-1)).toBe('slider');
    expect(loadSettings().master).toBeCloseTo(0.45);
    expect(loadSettings().mute).toBe(true);
  });

  it('the pause sheet: one pause cue, a mute button, resume cue on Resume', () => {
    const { menus, cues, muted } = withCues();
    menus.showPause();
    expect(cues).toEqual(['pause']);
    const mute = parent.querySelector<HTMLButtonElement>('[data-act="mute"]')!;
    mute.click();
    expect(muted).toEqual([true]);
    expect(mute.getAttribute('aria-pressed')).toBe('true');
    expect(mute.textContent).toContain('Muted');
    expect(loadSettings().mute).toBe(true);
    expect(cues.at(-1)).toBe('toggleOff');
    mute.click();
    expect(muted).toEqual([true, false]);
    expect(cues.at(-1)).toBe('toggle');
    // Settings from the pause sheet and back: no second pause sound.
    parent.querySelector<HTMLButtonElement>('[data-act="settings"]')!.click();
    expect(cues.at(-1)).toBe('open');
    parent.querySelector<HTMLButtonElement>('[data-act="back"]')!.click();
    expect(cues.filter((c) => c === 'pause')).toHaveLength(1);
    expect(menus.back()).toBe(true);
    expect(cues.at(-1)).toBe('resume');
    menus.hide();
    menus.showPause();
    expect(cues.filter((c) => c === 'pause')).toHaveLength(2);
  });

  it('maps buttons to cues', () => {
    const btn = (html: string, screen = 'main') => {
      parent.innerHTML = `<div class="menu-screen ${screen}">${html}</div>`;
      return parent.querySelector<HTMLElement>('button')!;
    };
    const cases: [string, string, MenuCue][] = [
      ['<button data-act="back">Back</button>', 'more', 'back'],
      ['<button data-act="stay" data-back>Cancel</button>', 'confirm', 'back'],
      ['<button data-act="begin">Begin</button>', 'boss', 'start'],
      ['<button data-act="start">Start duel</button>', 'main', 'start'],
      ['<button data-act="continue">Next fight</button>', 'reveal', 'click'],
      ['<button data-act="continue">Continue</button>', 'main', 'start'],
      ['<button data-act="settings">Settings</button>', 'main', 'open'],
      ['<button data-category="Audio">Audio</button>', 'settings', 'tab'],
      ['<button data-act="next">Next</button>', 'story', 'story'],
      ['<button data-act="skip" data-back>Skip</button>', 'story', 'story'],
      ['<button data-staff="x" class="staff-pick equipped">S</button>', 'loadout', 'equip'],
      ['<button data-staff="x" class="staff-pick">S</button>', 'loadout', 'error'],
      ['<button data-skin="y" aria-disabled="true">Locked</button>', 'loadout', 'error'],
      ['<button data-act="quit" data-sys-main>Leave</button>', 'pause', 'close'],
      ['<button data-act="resume">Resume</button>', 'pause', 'resume'],
      ['<button data-difficulty="hard">Archmage</button>', 'main', 'toggle'],
      ['<button data-act="confirm">Exchange</button>', 'exchange', 'click'],
    ];
    for (const [html, screen, cue] of cases) expect([html, buttonCue(btn(html, screen))]).toEqual([html, cue]);
  });

  it('the spell reveal starts its layers on show and ends them when the screen goes', () => {
    const { menus, cues } = withCues();
    let next = 0;
    menus.showSpellReveal('carpet', { next: { label: 'Next', action: () => { next++; menus.showMain(); } }, menu: () => {} });
    expect(cues).toEqual(['revealStart']);
    parent.querySelector<HTMLButtonElement>('[data-act="continue"]')!.click();
    expect(next).toBe(1);
    expect(cues.slice(0, 3)).toEqual(['revealStart', 'revealEnd', 'click']);
    menus.hide();
    expect(cues.filter((c) => c === 'revealEnd')).toHaveLength(1);
  });

  it('toasts and the staff rack sound', () => {
    const { menus, cues } = withCues({
      staffRack: () => ({ owned: [{ id: 'a', name: 'A', line: '', accent: '#fff', bolt: '#fff' }, { id: 'b', name: 'B', line: '', accent: '#fff', bolt: '#fff' }], selected: 'a', ranked: false }),
    });
    menus.toast('God Mode On');
    menus.toast('Character unlocked', 'Sahil');
    expect(cues).toEqual(['toast', 'unlock']);
    menus.showLoadout();
    const first = parent.querySelector<HTMLButtonElement>('[data-staff="a"]')!;
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(cues.at(-1)).toBe('scroll');
    expect(document.activeElement).toBe(parent.querySelector('[data-staff="b"]'));
  });
});

describe('Items from the other games (Loadout > Items)', () => {
  const ROW = { id: 'marina_anchor', name: 'Marina Anchor', line: 'Your staff looks like the Anchor.', status: 'owned' as const, can: 'wear' as const, saving: false };
  let menus: Menus;
  let view: ItemsView;
  let calls: string[];
  let answer: (said: string) => void;
  let loaded: () => void;
  const items: ItemsMenu = {
    view: () => view,
    load: () => { calls.push('load'); return new Promise((resolve) => (loaded = resolve)); },
    toggle: (id) => { calls.push(id); return new Promise((resolve) => (answer = resolve)); },
  };
  const build = (over: Partial<MenuHandlers>) => {
    document.body.innerHTML = '<div></div>';
    return new Menus(document.body.firstElementChild as HTMLElement, loadSettings(), { ...handlers, ...over });
  };
  const $ = (sel: string) => menus.root.querySelector<HTMLButtonElement>(sel)!;
  const settle = async () => { await Promise.resolve(); await Promise.resolve(); };

  beforeEach(() => {
    calls = [];
    view = { rows: [ROW], loading: false, note: '', retry: false };
    menus = build({ items: () => items });
  });

  it('has a button in the Loadout only when the hub has items', () => {
    for (const over of [{}, { items: () => null }]) {
      menus = build(over);
      menus.showLoadout();
      expect($('[data-act="items"]')).toBeNull();
      menus.showItems();
      expect(menus.current).toBe('loadout');
    }
    menus = build({ items: () => items });
    menus.showLoadout();
    $('[data-act="items"]').click();
    expect([menus.current, $('h2').textContent, calls]).toEqual(['items', 'Items', ['load']]);
    $('[data-act="back"]').click();
    expect([menus.current, document.activeElement]).toEqual(['loadout', $('[data-act="items"]')]);
  });

  it('puts an item on with one press, and the row waits for the hub', async () => {
    menus.showItems();
    $('[data-item]').focus();
    view = { ...view, rows: [{ ...ROW, saving: true }] };
    $('[data-item]').click();
    expect([calls, $('[data-item] em').textContent, $('[data-item]').getAttribute('aria-disabled')]).toEqual([['load', 'marina_anchor'], 'Saving…', 'true']);
    $('[data-item]').click();
    expect(calls).toHaveLength(2);
    view = { ...view, rows: [{ ...ROW, status: 'worn', can: 'remove' }] };
    answer('');
    await settle();
    expect([$('[data-item] em').textContent, $('[data-item]').getAttribute('aria-pressed'), $('.items-note').textContent]).toEqual(['Take off', 'true', '']);
    expect(document.activeElement).toBe($('[data-item]'));
  });

  it('says why a change was not saved, until the next press', async () => {
    menus.showItems();
    $('[data-item]').click();
    answer('That item is not yours any more.');
    await settle();
    expect($('.items-note').textContent).toBe('That item is not yours any more.');
    $('[data-item]').click();
    expect($('.items-note').textContent).toBe('');
  });

  it('a list that did not load says so and can be asked for again; it is no empty list', async () => {
    view = { rows: null, loading: false, note: 'Could not load your items. They are safe.', retry: true };
    menus.showItems();
    loaded();
    await settle();
    expect([$('.items-note').textContent, $('[data-act="retry"]').hidden, $('[data-item]')]).toEqual(['Could not load your items. They are safe.', false, null]);
    $('[data-act="retry"]').focus();
    view = { rows: null, loading: true, note: 'Asking the hub for your items…', retry: false };
    $('[data-act="retry"]').click();
    expect([calls, $('[data-act="retry"]').hidden, document.activeElement]).toEqual([['load', 'load'], true, $('[data-act="back"]')]);
  });

  it('rows that do nothing here take no press, and names from the hub stay text', () => {
    view = { ...view, rows: [{ ...ROW, name: PAYLOADS[1], line: PAYLOADS[0], status: 'locked', can: null }] };
    menus.showItems();
    $('[data-item]').click();
    expect(calls).toEqual(['load']);
    expect([$('[data-item] b').textContent, $('[data-item] small').textContent, $('[data-item] em').textContent]).toEqual([PAYLOADS[1], PAYLOADS[0], 'Locked']);
    expect(menus.root.querySelector('img')).toBeNull();
  });

  it('an answer that comes after the screen closed changes nothing', async () => {
    menus.showItems();
    $('[data-item]').click();
    menus.showLoadout();
    const html = menus.root.innerHTML;
    answer('That item is not yours any more.');
    loaded();
    await settle();
    expect(menus.root.innerHTML).toBe(html);
  });
});
