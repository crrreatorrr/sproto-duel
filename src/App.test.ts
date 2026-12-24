// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { Campaign } from './campaign/Campaign';
import { BOSSES } from './campaign/levels';
import { Game } from './core/Game';
import { GamepadInput, PAD_BUTTONS } from './core/Gamepad';
import { LockRefusals } from './input/LockRefusals';
import { TouchState } from './input/touch/TouchState';
import { SlowWatch } from './render/quality';

/** App's own methods on a stand-in with just the fields they read (building a real App needs WebGL). */
type Fake = Record<string, unknown>;
const call = (name: string, self: Fake, ...args: unknown[]) => (App.prototype as unknown as Record<string, (...a: unknown[]) => unknown>)[name].call(self, ...args);

const pad = (index: number) => ({ index, id: 'Xbox', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: PAD_BUTTONS.map(() => ({ pressed: false, touched: false, value: 0 })) });
let slots: (ReturnType<typeof pad> | null)[] = [];
let own: PropertyDescriptor | undefined;
/** Listeners the code under test adds to window / document, removed after each test. */
let added: [EventTarget, string, EventListener][] = [];

beforeEach(() => {
  slots = [null, null];
  own = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => slots });
  for (const t of [window, document] as EventTarget[]) {
    const add = t.addEventListener.bind(t);
    vi.spyOn(t, 'addEventListener').mockImplementation(((type: string, fn: EventListener, o?: boolean) => {
      added.push([t, type, fn]);
      add(type, fn, o);
    }) as typeof t.addEventListener);
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const [t, type, fn] of added) t.removeEventListener(type, fn);
  added = [];
  if (own) Object.defineProperty(navigator, 'getGamepads', own);
  else delete (navigator as unknown as Fake).getGamepads;
});

function fakeApp(over: Fake = {}) {
  const toasts: string[] = [];
  const canvas = document.createElement('canvas');
  const app: Fake = {
    state: 'playing', mode: 'versus', feedbackOpen: false, lockWanted: true, lockRefusals: new LockRefusals(),
    p2Pad: new GamepadInput(),
    game: { qaMode: false, simulating: false, onFrame: () => {}, renderer: { canvas }, input: { pad: new GamepadInput(), touch: new TouchState(), locked: false, canLock: true, requestLock: vi.fn(), releaseLock: vi.fn(), onKeyboardMouse: null } },
    menus: { visible: false, awaitingClick: false, current: null, root: document.createElement('div'), toast: (t: string) => toasts.push(t), showClickToResume: vi.fn(), showStory: vi.fn(), hide: vi.fn() },
    tutorial: { skip: vi.fn() }, godCheat: { press: () => false },
    pause: vi.fn(), relabel: () => {}, bindGamepad: () => {}, bindTouch: () => {}, syncTouch: vi.fn(), tellUnsupportedPad: vi.fn(),
    showLockHelp(this: Fake) { call('showLockHelp', this); },
    playOn(this: Fake) { call('playOn', this); }, holdForMouse(this: Fake) { call('holdForMouse', this); },
    resultsTimer: 0, audio: { setPaused: vi.fn() },
    ...over,
  };
  for (const name of ['requireLock', 'lockHelpOpen']) {
    if (!(name in over)) Object.defineProperty(app, name, { get: () => Object.getOwnPropertyDescriptor(App.prototype, name)!.get!.call(app) });
  }
  return { app, toasts, game: app.game as Fake & { input: Fake & { pad: GamepadInput; onKeyboardMouse: (() => void) | null; onFinger: ((on: EventTarget | null) => void) | null } }, menus: app.menus as Record<string, ReturnType<typeof vi.fn>> };
}

describe('Local Versus: player 2\'s controller', () => {
  function versus() {
    const f = fakeApp();
    call('bindGamepad', f.app);
    const p2 = f.app.p2Pad as GamepadInput;
    p2.slot = 1;
    p2.setDevice('gamepad');
    slots[1] = pad(1);
    p2.update(16);
    p2.endFrame();
    return { ...f, p2 };
  }
  it('unplugged mid-fight: pauses and says whose it is (SD-24)', () => {
    const { app, toasts, p2 } = versus();
    expect(app.pause).not.toHaveBeenCalled();
    slots[1] = null;
    p2.update(32);
    expect(app.pause).toHaveBeenCalledTimes(1);
    expect(toasts).toEqual(['Controller disconnected']);
  });
  it('a rematch without it goes back to the join screen (SD-24)', () => {
    const again = () => {
      const app = { mode: 'versus', versusDevices: [{ pad: null }, { pad: 1 }], startVersus: vi.fn(), startMatch: vi.fn(), toMenu: vi.fn(), showVersusJoin: vi.fn(), menus: { toast: vi.fn() } };
      call('restart', app);
      return [app.startVersus.mock.calls.length, app.showVersusJoin.mock.calls.length];
    };
    expect(again()).toEqual([0, 1]);
    slots[1] = pad(1);
    expect(again()).toEqual([1, 0]);
  });
  it('the mouse takes over the menus, not player 2\'s device (SD-34)', () => {
    const { game, p2 } = versus();
    game.input.onKeyboardMouse!();
    expect([p2.device, p2.menuDevice]).toEqual(['gamepad', 'kbm']);
  });
});

describe('Practice: Enter', () => {
  it('skips the lesson, unless a menu used that Enter (SD-36)', () => {
    const { app } = fakeApp({ mode: 'practice' });
    call('bindInput', app);
    const skip = (app.tutorial as { skip: ReturnType<typeof vi.fn> }).skip;
    const press = (used: boolean) => {
      const e = new KeyboardEvent('keydown', { code: 'Enter', cancelable: true });
      if (used) e.preventDefault();
      window.dispatchEvent(e);
    };
    press(true);
    expect(skip).not.toHaveBeenCalled();
    press(false);
    expect(skip).toHaveBeenCalledTimes(1);
  });
});

describe('mouse capture refused (SD-22)', () => {
  it('asks for a click once, then explains; without the API it explains at once', () => {
    const f = fakeApp({ mode: 'quick' });
    call('bindInput', f.app);
    const refuse = () => document.dispatchEvent(new Event('pointerlockerror'));
    refuse();
    expect(f.menus.showClickToResume).toHaveBeenCalledTimes(1);
    expect(f.menus.showStory).not.toHaveBeenCalled();
    refuse();
    expect(f.menus.showStory).toHaveBeenCalledTimes(1);

    f.app.lockRefusals = new LockRefusals();
    f.game.input.canLock = false;
    refuse();
    expect(f.menus.showStory).toHaveBeenCalledTimes(2);
    expect(f.menus.showClickToResume).toHaveBeenCalledTimes(1);
  });
});

describe('play by touch', () => {
  const touching = (over: Fake = {}) => {
    const f = fakeApp({ mode: 'quick', ...over });
    f.game.input.pad.useTouch();
    return f;
  };
  const lost = () => document.dispatchEvent(new Event('pointerlockchange'));

  it('never asks for the mouse, never explains it, and does not pause without it', () => {
    const { app, game, menus } = touching();
    call('bindInput', app);
    (game.renderer as { canvas: HTMLCanvasElement }).canvas.dispatchEvent(new MouseEvent('click'));
    expect(game.input.requestLock).not.toHaveBeenCalled();
    lost();
    expect(app.pause).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i++) document.dispatchEvent(new Event('pointerlockerror'));
    expect(menus.showClickToResume).not.toHaveBeenCalled();
    expect(menus.showStory).not.toHaveBeenCalled();
    expect(Object.getOwnPropertyDescriptor(App.prototype, 'requireLock')!.get!.call(app)).toBe(false);
    // With the mouse, all of that is as it was.
    game.input.pad.useKeyboardMouse();
    lost();
    expect(app.pause).toHaveBeenCalledTimes(1);
    expect(Object.getOwnPropertyDescriptor(App.prototype, 'requireLock')!.get!.call(app)).toBe(true);
  });

  it('a tap starts a fight that waits for a click, and lets go of a captured mouse', () => {
    const { app, game, menus } = fakeApp({ mode: 'quick' });
    call('bindGamepad', app);
    Object.assign(menus, { visible: true, awaitingClick: true });
    game.input.pad.useTouch();
    expect(menus.hide).toHaveBeenCalledTimes(1);
    expect(game.simulating).toBe(true);
    expect(game.input.releaseLock).toHaveBeenCalled();
    expect(app.syncTouch).toHaveBeenCalled();
  });

  describe('back to the mouse during a fight that runs without it', () => {
    /** A fight played by touch (or a pad); then the mouse moves. */
    const back = (over: Fake = {}, from: 'touch' | 'gamepad' = 'touch', canLock = true, menuUp = false) => {
      const f = fakeApp({ mode: 'quick', ...over });
      f.menus.visible = menuUp as never;
      f.game.input.pad.setDevice(from);
      call('bindGamepad', f.app);
      call('bindInput', f.app);
      f.game.simulating = true;
      f.game.input.canLock = canLock;
      f.game.input.pad.useKeyboardMouse();
      return { ...f, sound: (f.app.audio as { setPaused: ReturnType<typeof vi.fn> }).setPaused };
    };

    it('a solo fight stops and says "Click to resume"; the captured mouse goes on', () => {
      const { game, menus, sound } = back();
      expect([game.simulating, menus.showClickToResume.mock.calls.length]).toEqual([false, 1]);
      expect(sound).toHaveBeenLastCalledWith(true);
      game.input.locked = true;
      document.dispatchEvent(new Event('pointerlockchange'));
      expect([game.simulating, menus.hide.mock.calls.length]).toEqual([true, 1]);
      expect(sound).toHaveBeenLastCalledWith(false);
    });

    it('a finger or the controller goes on without the mouse', () => {
      for (const device of ['touch', 'gamepad'] as const) {
        const { game, menus, sound } = back({}, device);
        Object.assign(menus, { visible: true, awaitingClick: true });
        expect(game.simulating).toBe(false);
        game.input.pad.setDevice(device);
        expect([game.simulating, menus.hide.mock.calls.length]).toEqual([true, 1]);
        expect(sound).toHaveBeenLastCalledWith(false);
      }
    });

    it('an online fight says so too, and runs on', () => {
      const { game, menus, sound } = back({ mode: 'online' });
      expect([game.simulating, menus.showClickToResume.mock.calls.length]).toEqual([true, 1]);
      expect(sound).not.toHaveBeenCalled();
    });

    it('a browser that cannot hand the mouse over explains it', () => {
      const { game, menus } = back({}, 'touch', false);
      expect([game.simulating, menus.showStory.mock.calls.length, menus.showClickToResume.mock.calls.length]).toEqual([false, 1, 0]);
    });

    it('nothing stops when the mouse is not needed, under a menu, or once the fight is decided', () => {
      for (const over of [{ lockWanted: false }, { state: 'paused' }, { resultsTimer: 1 }, { feedbackOpen: true }, {}]) {
        const { game, menus } = back(over, 'touch', true, !Object.keys(over).length);
        expect([game.simulating, menus.showClickToResume.mock.calls.length], JSON.stringify(over)).toEqual([true, 0]);
      }
    });
  });

  it('"Mouse not captured": every tap beside its buttons starts the fight, also after one that slid off a button', () => {
    const { app, game, menus } = fakeApp({ mode: 'quick' });
    call('bindGamepad', app);
    Object.assign(menus, { visible: true, current: 'story' });
    const button = document.createElement('button');
    const label = button.appendChild(document.createElement('span'));
    const tap = (on: EventTarget) => {
      game.input.pad.useTouch();
      game.input.onFinger!(on);
      return game.simulating;
    };
    expect(tap(label)).toBe(false);
    expect(tap(button)).toBe(false);
    expect(tap(document.body)).toBe(true);
    expect(menus.hide).toHaveBeenCalledTimes(1);
    // Anywhere else a finger on the page is not this.
    Object.assign(menus, { visible: true, current: 'pause' });
    game.simulating = false;
    expect(tap(document.body)).toBe(false);
  });

  it('a hidden page pauses a solo fight, not an online one, and not on the other devices', () => {
    const hide = () => {
      const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      state.mockRestore();
    };
    const { app, game } = touching();
    call('bindTouch', app);
    hide();
    expect(app.pause).toHaveBeenCalledTimes(1);
    app.mode = 'online';
    hide();
    app.mode = 'quick';
    app.state = 'menu';
    hide();
    app.state = 'playing';
    game.input.pad.useKeyboardMouse();
    hide();
    expect(app.pause).toHaveBeenCalledTimes(1);
  });

  it('Pause and Skip step are buttons; a cinematic takes the fingers off', () => {
    const f = touching({ mode: 'practice', touchControls: { frame: vi.fn() }, wasFrozen: false });
    const { app, game } = f;
    const touch = game.input.touch as TouchState;
    (game as Fake).cinematicScale = 1;
    const btn = (id: 'pause' | 'skip' | 'bolt', x: number) => ({ id, x, y: 20, halfW: 20, halfH: 20, round: 0 });
    touch.setLayout({ width: 800, height: 400, stick: { left: 0, top: 0, right: 0, bottom: 0 }, radius: 50, buttons: [btn('pause', 100), btn('skip', 300), btn('bolt', 500)] });
    const tap = (x: number) => {
      touch.down(1, x, 20);
      call('touchFrame', app);
      touch.up(1);
      touch.endFrame();
    };
    const skip = (app.tutorial as { skip: ReturnType<typeof vi.fn> }).skip;
    tap(300);
    expect([skip.mock.calls.length, (app.pause as ReturnType<typeof vi.fn>).mock.calls.length]).toEqual([1, 0]);
    tap(100);
    expect([skip.mock.calls.length, (app.pause as ReturnType<typeof vi.fn>).mock.calls.length]).toEqual([1, 1]);
    touch.down(2, 500, 20);
    call('touchFrame', app);
    expect(touch.isDown('bolt')).toBe(true);
    (game as Fake).cinematicScale = 0.5;
    call('touchFrame', app);
    expect(touch.isDown('bolt')).toBe(false);
    // A tap during it is not taken back: it speeds the cinematic up.
    touch.down(2, 700, 300);
    call('touchFrame', app);
    expect(touch.tapped).toBe(true);
  });
});

describe('Forget learned spells (SD-40)', () => {
  it('a running fight keeps its spells on the HUD too, and the message says so', () => {
    const forget = (state: string, rewardSpells: boolean) => {
      const sync = vi.fn(), toast = vi.fn();
      call('forgetSpells', { state, match: { rules: { rewardSpells } }, campaign: { forgetSpells: vi.fn() }, syncLearned: sync, menus: { toast } });
      return { synced: sync.mock.calls.length, sub: toast.mock.calls[0][1] as string };
    };
    expect(forget('paused', true)).toEqual({ synced: 0, sub: expect.stringContaining('This fight keeps them') });
    expect(forget('menu', true)).toEqual({ synced: 1, sub: expect.stringContaining('relearn') });
    expect(forget('paused', false).synced).toBe(1);
  });
  it('switching god mode in that fight does not empty them', () => {
    const game = { player: { learned: new Set(['pump']) }, simLearned: ['pump'], setGodMode: vi.fn(), sim: null };
    const app = { state: 'paused', match: { rules: { godModeAllowed: true }, decided: false }, campaign: { unlocked: [] }, game, menus: { toast: vi.fn(), syncGodMode: vi.fn(), current: 'pause' }, godUsed: false, syncLearned(this: Fake, b?: unknown) { call('syncLearned', this, b); }, applySkin: vi.fn() };
    call('setGodMode', app, false);
    expect([[...game.player.learned], game.simLearned]).toEqual([['pump'], ['pump']]);
  });
});

describe('who is online (SD-41)', () => {
  it('"Checking…" shows only while an answer is due, never beside a failure note', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div class="menu-panel online"><p class="online-counts"></p></div>';
    const line = root.querySelector('.online-counts')!;
    const menus = { root, setOnlineCounts: () => (line.textContent = 'Checking') };
    const paint = (countsPending: boolean, quiet?: boolean) => {
      call('paintCounts', { onlineCounts: null, countsPending, menus }, quiet);
      return line.textContent;
    };
    expect(paint(true)).toBe('Checking');
    expect(paint(true, true)).toBe('');
    expect(paint(false)).toBe('');
  });
});

describe('online rematch offer', () => {
  it('reaches the results also while Controls is open over them (SD-20)', () => {
    const offer = (state: string) => {
      const showRematch = vi.fn();
      call('paintRematch', { state, onlineSession: { rematchState: { phase: 'open' } }, rematchView: () => ({}), menus: { current: 'controls', showRematch } });
      return showRematch.mock.calls.length;
    };
    expect(offer('results')).toBe(1);
    expect(offer('menu')).toBe(0);
  });
});

describe('clearing the Boss Gauntlet (its item on the hub)', () => {
  const memory = () => {
    const map = new Map<string, string>();
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
  };
  function gauntlet(over: Fake = {}) {
    const f = fakeApp({
      mode: 'gauntlet', godUsed: false, syncLearned: vi.fn(), onGauntletClear: vi.fn(), hub: { onDuelWin: vi.fn() },
      campaign: new Campaign({ storage: memory() }), match: { boss: BOSSES[0], rules: { reportToHub: true }, elapsed: 60 }, ...over,
    });
    const me = (f.game.player = {});
    const campaign = f.app.campaign as Campaign;
    /** Fight `n` ends. `god`: god mode was on in it. */
    const end = (n: number, { won = true, god = false } = {}) => {
      f.app.godUsed = god;
      f.app.match = { boss: BOSSES[n], rules: { reportToHub: true }, elapsed: 60 };
      call('onMatchEnd', f.app, won ? me : null);
      if (won) campaign.advance();
    };
    campaign.startNew();
    return { ...f, campaign, end, cleared: f.app.onGauntletClear as ReturnType<typeof vi.fn> };
  }

  it('is told once, at the last boss, and again for a later clear', () => {
    const g = gauntlet();
    for (let i = 0; i < BOSSES.length - 1; i++) g.end(i);
    g.end(BOSSES.length - 1, { won: false });
    expect(g.cleared).not.toHaveBeenCalled();
    g.end(BOSSES.length - 1);
    expect(g.cleared).toHaveBeenCalledTimes(1);
    expect(g.campaign.saved.clears).toBe(1);
  });

  it('not with god mode in the last fight, and not in a run that skipped a fight with it', () => {
    const last = gauntlet();
    BOSSES.forEach((_, i) => last.end(i, { god: i === BOSSES.length - 1 }));
    expect(last.app.winUnsaved).toBe('god');
    const skipped = gauntlet();
    BOSSES.forEach((_, i) => skipped.end(i, { god: i === 1 }));
    expect(skipped.app.winUnsaved).toBe('skipped');
    for (const g of [last, skipped]) {
      expect(g.app.gauntletOutcome).toBe('complete');
      expect(g.cleared).not.toHaveBeenCalled();
      expect(g.campaign.saved.clears).toBe(0);
    }
  });

  it('not from Quick Duel, Local Versus, Online Duel, Practice or the test harness', () => {
    for (const mode of ['quick', 'versus', 'online', 'practice']) {
      const g = gauntlet({ mode });
      BOSSES.forEach((_, i) => g.end(i));
      expect(g.cleared).not.toHaveBeenCalled();
      expect(g.campaign.saved.clears).toBe(0);
    }
    const qa = gauntlet();
    qa.game.qaMode = true;
    BOSSES.forEach((_, i) => qa.end(i));
    expect(qa.cleared).not.toHaveBeenCalled();
  });
});

describe('Sign in', () => {
  function signIn(over: Fake = {}, owner = 'device', canContinue = true) {
    const f = fakeApp({
      state: 'menu', busy: false, toMenu: vi.fn(), hub: { signIn: vi.fn() },
      campaign: { owner: () => ({ kind: owner }), canContinue, saved: { next: 2 } }, ...over,
    });
    f.menus.confirmSignIn = vi.fn();
    call('signIn', f.app);
    return { ...f, left: (f.app.hub as { signIn: ReturnType<typeof vi.fn> }).signIn, toMenu: f.app.toMenu as ReturnType<typeof vi.fn> };
  }

  it('asks first when it would leave a gauntlet run on this device, and says which', () => {
    const f = signIn();
    expect(f.left).not.toHaveBeenCalled();
    const [prompt, go] = f.menus.confirmSignIn.mock.calls[0] as [string, () => void];
    expect(prompt).toMatch(/fight 3 of 5\) stays on this device/);
    go();
    expect(f.left).toHaveBeenCalledTimes(1);
  });

  it('goes at once without a run, and for an account whose session ended: its run is its own', () => {
    for (const f of [signIn({}, 'device', false), signIn({}, 'account', true)]) {
      expect(f.menus.confirmSignIn).not.toHaveBeenCalled();
      // The menu first: it saves an open story scene and leaves a search.
      expect(f.toMenu.mock.invocationCallOrder[0]).toBeLessThan(f.left.mock.invocationCallOrder[0]);
    }
  });

  it('asks first when this browser stores nothing and the progress would be gone', () => {
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => {} };
    const campaign = new Campaign({ storage: blocked });
    expect(signIn({ campaign }).left).toHaveBeenCalledTimes(1); // nothing won yet
    campaign.startNew();
    campaign.recordWin();
    const f = signIn({ campaign });
    expect(f.left).not.toHaveBeenCalled();
    expect(f.menus.confirmSignIn.mock.calls[0][0]).toMatch(/does not store your progress/);
  });

  it('never leaves a fight', () => {
    const f = signIn({ busy: true });
    expect(f.toMenu).not.toHaveBeenCalled();
    expect(f.left).not.toHaveBeenCalled();
    const busy = (over: Fake) => Object.getOwnPropertyDescriptor(App.prototype, 'busy')!.get!.call({ state: 'menu', onlineSession: null, ...over });
    expect(busy({})).toBe(false);
    for (const over of [{ state: 'playing' }, { state: 'paused' }, { onlineSession: {} }]) expect(busy(over)).toBe(true);
  });
});

describe('Back to hub and Reload on the notice about the hub session', () => {
  it('hold a fight that still runs, and then ask like its own menu', () => {
    const { app, menus } = fakeApp({ mode: 'quick' });
    menus.leavePage = vi.fn();
    call('leavePage', app, 'reload');
    expect(app.pause).toHaveBeenCalledTimes(1);
    expect(menus.leavePage).toHaveBeenCalledWith('reload');
    expect((app.pause as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0]).toBeLessThan(menus.leavePage.mock.invocationCallOrder[0]);
  });
});

describe('an online match that ends because the hub session is over', () => {
  it('names Sign in only where the game has it', () => {
    for (const [canSignIn, words] of [[false, /^Your hub visit has ended\. Enter again from the hub\.$/], [true, /Sign in/]] as const) {
      const s = {};
      const openOnline = vi.fn();
      const { app } = fakeApp({ mode: 'online', state: 'menu', onlineSession: s, openOnline, hub: { hasSignIn: canSignIn } });
      call('onOnlineEnded', app, s, 'session_closed');
      expect(openOnline.mock.calls[0][0]).toMatch(words);
    }
  });
});

describe('Auto graphics', () => {
  it('a very slow phone keeps the lower level that helped: the watcher sees real frame times', () => {
    const { app, game } = fakeApp({
      mode: 'quick', graphics: { lost: false }, hud: { update: () => {}, setPing: () => {} }, director: { tick: () => {} },
      audio: { frame: () => {} }, onlineMenuOpen: () => false, tickOnlineScreens: () => {}, touchFrame: () => {}, resultsTimer: 0,
    });
    // 4 frames a second, then 7 once it draws less. Both are "0.1 s a frame" to the rest of the game.
    let fps = 4;
    const watch = new SlowWatch(), said: string[] = [];
    Object.assign(game, { simulating: true, cinematicScale: 1, lastTime: 0, advance: (dt: number) => (call('frame', app, dt), true) });
    (game.renderer as Fake).watchFrameRate = (dt: number, fighting: boolean) => {
      const v = fighting && watch.frame(dt, fps === 4);
      if (!v) return;
      said.push(v);
      fps = 7;
    };
    const animate = (Game.prototype as unknown as { animate: (now: number) => boolean }).animate;
    for (let now = 0, i = 0; i < 1000; i++) animate.call(game as unknown as Game, (now += 1000 / fps));
    expect(said).toEqual(['slow']);
  });
});

describe('the title on the name plate', () => {
  const plates = (title: string, over: Fake = {}) => {
    const setNames = vi.fn();
    const { app } = fakeApp({
      items: { title }, hud: { setNames, setViews: vi.fn() }, settings: { quickDifficulty: 'normal' }, ai: { setProfile: () => {} }, quickProfile: () => {},
      campaign: { boss: { name: 'Sahil', title: 'The Merchant' } }, shouldPitch: () => false, tutorial: { source: null, begin: () => {} },
      endOnline: () => {}, leaveVersus: () => {}, leavePractice: () => {}, dressEnemy: () => {}, beginMatch: () => {}, ...over,
    });
    Object.assign(app.game as Fake, { controllers: [], ui: document.createElement('div'), enemy: { intent: { clear: () => {} } } });
    return { app, setNames };
  };

  it("is the player's own, next to a boss's", () => {
    const { app, setNames } = plates('Duelist');
    call('startMatch', app);
    call('startPractice', app);
    call('startBossFight', app);
    expect(setNames.mock.calls.map(([names, titles]) => [names[0], titles])).toEqual([
      ['You', ['Duelist']], ['You', ['Duelist']], ['You', ['Duelist', 'The Merchant']],
    ]);
  });

  it('is not there without one', () => {
    const { app, setNames } = plates('');
    call('startBossFight', app);
    expect(setNames.mock.calls[0][1]).toEqual(['', 'The Merchant']);
  });
});
