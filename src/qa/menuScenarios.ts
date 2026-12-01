import * as THREE from 'three';
import type { App } from '../App';
import { Campaign } from '../campaign/Campaign';
import { BOSSES, bossDisplayName } from '../campaign/levels';
import { CONFIG } from '../config';
import { events } from '../core/events';
import type { Game } from '../core/Game';
import type { ResultData } from '../ui/Menus';
import { button, selectMode, withStashedSave } from './campaignScenarios';
import type { QAHarness } from './QAHarness';

/**
 * Problems with the open menu screen's layout: its main button and its Back / Main Menu button must
 * sit fully inside the menus box (and any scrolling ancestor); with `noScroll`, the screen must not
 * scroll at all. Empty when it fits.
 */
export function fitProblems(app: App, name: string, noScroll = false): string[] {
  const root = app.menus.root;
  const problems: string[] = [];
  const screen = root.querySelector('.menu-screen') as HTMLElement;
  const box = root.getBoundingClientRect();
  // The standard options' bar (Main Menu, Hub, Controller Settings, Full Screen) must be reachable too.
  const buttons = [...screen.querySelectorAll<HTMLButtonElement>('button.primary, .rune-launch, [data-act="back"], [data-act="menu"], [data-act="quit"], [data-sys]')].filter((b) => !b.closest('[hidden]'));
  if (!buttons.length) problems.push(`${name}: no buttons`);
  for (const b of buttons) {
    const r = b.getBoundingClientRect();
    let ok = r.height > 0 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
    // Not clipped by a scrolling ancestor either (main menu panel, the screen).
    for (let el = b.parentElement; ok && el && el !== root; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (cs.overflowY === 'visible' && cs.overflowX === 'visible') continue;
      const a = el.getBoundingClientRect();
      if (r.top < a.top - 0.5 || r.bottom > a.bottom + 0.5) ok = false;
    }
    if (!ok) problems.push(`${name}: "${b.textContent?.trim()}" at ${Math.round(r.top - box.top)}..${Math.round(r.bottom - box.top)} of ${Math.round(box.height)}`);
  }
  if (noScroll && screen.scrollHeight > screen.clientHeight + 1) problems.push(`${name}: scrolls (${screen.scrollHeight} > ${screen.clientHeight})`);
  return problems;
}

/** Run `fn` with the menus laid out in a `w` x `h` box (they are a size container), then restore. */
export function withMenuSize(app: App, w: number, h: number, fn: () => void): void {
  const root = app.menus.root;
  const prev = root.getAttribute('style');
  try {
    root.style.cssText = `position:absolute;left:0;top:0;right:auto;bottom:auto;width:${w}px;height:${h}px;`;
    fn();
  } finally {
    if (prev === null) root.removeAttribute('style');
    else root.setAttribute('style', prev);
  }
}

/** Lines of text a node's own text runs over (1 = it doesn't wrap). */
function lineCount(node: Node): number {
  const range = document.createRange();
  range.selectNodeContents(node);
  const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
  return tops.size;
}

/**
 * Menu flow and layout: New Gauntlet keeps the save until Begin, the results always match the save,
 * every boss card fits common laptop screens, the menus' background duel stays out of the menus (no
 * world popups over them, no god mode), and the small label fixes (main menu headings, pause, the
 * results' Next Fight button).
 */
export function registerMenuScenarios(qa: QAHarness, game: Game, app: App): void {
  qa.add('menu.new_gauntlet_back_keeps_continue', (c) => {
    withStashedSave(app, () => {
      const camp = app.campaign;
      camp.reset();
      app.toMenu();
      selectMode(app, 'gauntlet');
      c.expect(!button(app, 'continue') && !!button(app, 'gauntlet'), 'fresh gauntlet did not offer the first fight');
      // A saved run at fight 3.
      camp.index = 0;
      camp.recordWin();
      camp.index = 1;
      camp.recordWin();
      app.toMenu();
      selectMode(app, 'gauntlet');
      c.expect(!!button(app, 'continue') && !!button(app, 'gauntlet'), 'saved gauntlet did not offer Continue and New');
      // New Gauntlet shows fight 1's card but leaves the save alone...
      button(app, 'gauntlet')!.click();
      c.expect(app.menus.current === 'boss' && camp.index === 0, `New Gauntlet showed ${app.menus.current} at fight ${camp.index + 1}`);
      c.expect(camp.saved.next === 2 && new Campaign().saved.next === 2, `New Gauntlet wiped the save before Begin: ${JSON.stringify(camp.saved)}`);
      const begin = button(app, 'begin')!;
      c.expect(/replaces your save at fight 3/i.test(begin.textContent ?? ''), `Begin does not warn it replaces the save: "${begin.textContent}"`);
      // ...so backing out keeps Continue at fight 3.
      button(app, 'menu')!.click();
      const cont = button(app, 'continue');
      c.expect(app.menus.current === 'main' && !!cont && app.menus.root.querySelector('.spell-setup')!.textContent!.includes(BOSSES[2].name), `Continue lost after backing out of New Gauntlet: "${cont?.textContent}"`);
      cont!.click();
      c.expect(app.menus.current === 'boss' && camp.index === 2, 'Continue did not resume at fight 3');
      c.expect(!/replaces/i.test(button(app, 'begin')!.textContent ?? ''), 'the Continue card warns about replacing the save');
      // New Gauntlet, then Begin: now the run starts over (the learned spells stay).
      button(app, 'menu')!.click();
      button(app, 'gauntlet')!.click();
      button(app, 'begin')!.click();
      c.expect(app.state === 'playing' && app.match.boss === BOSSES[0], 'Begin did not start fight 1');
      c.expect(camp.saved.next === 0 && new Campaign().saved.next === 0 && camp.unlocked.length === 2, `Begin did not start over (or forgot the spells): ${JSON.stringify(camp.saved)}`);
      // A boss fight's pause menu restarts the fight, not a match.
      app.pause();
      const restart = button(app, 'restart')!.textContent ?? '';
      c.expect(restart === 'Restart Fight', `pause in a boss fight: "${restart}"`);
      button(app, 'quit')!.click();
      button(app, 'leave')!.click();
      c.expect(app.menus.current === 'main' && !button(app, 'continue'), 'Continue still offered after starting over');
      app.startMatch();
      app.pause();
      c.expect(button(app, 'restart')!.textContent === 'Restart Match', 'Quick Duel pause lost "Restart Match"');
    });
  });

  qa.add('menu.result_while_a_sheet_is_open', (c) => {
    try {
      for (const mode of ['quick', 'online'] as const) {
        app.startMatch();
        app.mode = mode;
        app.pause();
        button(app, 'settings')!.click();
        app.match.phase = 'matchEnd';
        events.emit('matchEnd', { winner: game.enemy });
        game.advance(2.3);
        if (mode === 'quick') {
          c.expect(app.menus.current === 'settings', 'a frozen local fight dismissed Settings');
          app.resume();
          game.advance(2.3);
        }
        c.expect(app.menus.current === 'results', `${mode} failed to display the result after the duel ended`);
        app.toMenu();
      }
    } finally {
      app.toMenu();
    }
  });

  qa.add('results.god_toggle_after_match_end_matches_save', (c) => {
    // God mode toggled (F9 / 99) in the ~2 s between the fight's end and the results changes nothing:
    // the result was settled (and saved) when the fight ended, and the screen says what was saved.
    const prev = CONFIG.debug.godMode;
    /** The final KO (the round ends, the match is decided), then `between` (the round-end pause), then the match's end. */
    const end = (between = () => {}) => {
      const m = app.match;
      m.wins[0] = m.roundsToWin;
      m.wins[1] = 0;
      m.roundWinners = [game.player];
      m.phase = 'roundEnd';
      between();
      m.phase = 'matchEnd';
      events.emit('matchEnd', { winner: game.player });
    };
    const root = app.menus.root;
    const tag = () => root.querySelector('.result-tag')?.textContent ?? '';
    const eyebrow = () => root.querySelector('.results-boss .boss-fight')?.textContent ?? '';
    withStashedSave(app, () => {
      try {
        app.setGodMode(false);
        app.campaign.reset();
        app.newGauntlet();
        button(app, 'begin')!.click();
        // God mode on after the boss fell, before the fight's end is announced: the fight was fair.
        end(() => app.setGodMode(true));
        c.expect(!app.godUsed, 'god mode turned on after the final KO marked the fight');
        c.expect(app.campaign.saved.next === 1 && app.campaign.hasLearned(BOSSES[0].reward), `the fair win was not saved: ${JSON.stringify(app.campaign.saved)}`);
        // F9 (off), then on, off, on again before the results come up.
        window.dispatchEvent(new KeyboardEvent('keydown', { code: CONFIG.debug.godHotkey }));
        c.expect(!CONFIG.debug.godMode, 'F9 did not toggle god mode off');
        app.setGodMode(true);
        app.setGodMode(false);
        app.setGodMode(true);
        c.expect(!app.godUsed, 'a god-mode toggle after the fight ended marked it');
        app.showResults();
        c.expect(!tag() && /cleared/i.test(eyebrow()) && !/not saved/i.test(eyebrow()), `results contradict the save: tag "${tag()}", eyebrow "${eyebrow()}"`);
        c.expect((root.querySelector('.result-learned')?.textContent ?? '').includes('Magic Carpet'), 'results do not name the spell the save learned');
        // The other way round: god mode on during the fight, off once it ended: not saved, and said so.
        app.campaign.index = 1;
        app.startBossFight();
        c.expect(app.godUsed, 'god mode at the start not noted');
        end();
        app.setGodMode(false);
        app.showResults();
        c.expect(app.campaign.saved.next === 1 && !app.campaign.hasLearned(BOSSES[1].reward), `a god-mode win was saved: ${JSON.stringify(app.campaign.saved)}`);
        c.expect(/god mode/i.test(tag()) && /not saved/i.test(eyebrow()) && !root.querySelector('.result-learned'), `results: tag "${tag()}", eyebrow "${eyebrow()}"`);
      } finally {
        app.setGodMode(prev);
      }
    });
  });

  qa.add('ui.boss_cards_fit_1280x800_and_1366x768', (c) => {
    // Every boss card (the double fight's two-name card is the tallest; fight 1's New Gauntlet card
    // carries a note under Begin) fits common laptop screens without scrolling, as do the results
    // with the Next Fight button, whose label and boss name each stay on one line.
    const problems: string[] = [];
    const sizes: string[] = [];
    const stats = { damageDealt: 120, casts: 300, hits: 120, perfects: 2, dodges: 9 };
    const results = (i: number): ResultData => ({
      title: 'Victory', subtitle: `${bossDisplayName(BOSSES[i])}, ${BOSSES[i].title}, falls.`, victory: true, names: ['You', bossDisplayName(BOSSES[i])], rounds: [],
      eyebrow: `Fight ${i + 1} of 5 · not saved`, boss: BOSSES[i], tag: 'Not saved · earlier wins used god mode',
      facts: [{ label: 'Fight time', value: '17:42' }, { label: 'Stage reached', value: '3 of 3 · Final Form' }, { label: 'Life packs', value: '3 of 3' }, { label: 'Health left', value: '12%' }],
      primary: { label: 'Next Fight', sub: bossDisplayName(BOSSES[i + 1]), action() {} }, player: stats, enemy: stats,
    });
    try {
      for (const [w, h] of [[1280, 800], [1366, 768]]) {
        withMenuSize(app, w, h, () => {
          BOSSES.forEach((b, i) => {
            app.menus.showBossIntro({ boss: b, index: i, total: BOSSES.length, rewardNote: i % 2 ? 'skipped' : null, beginNote: i === 0 ? 'Replaces your save at fight 4' : undefined }, { begin() {}, back() {} });
            const screen = app.menus.root.querySelector('.menu-screen') as HTMLElement;
            sizes.push(`${w}x${h} #${i + 1} ${screen.scrollHeight}`);
            problems.push(...fitProblems(app, `${w}x${h} boss card ${i + 1}`, true));
            // The duo's names stay one per line.
            const name = app.menus.root.querySelector('.boss-name')!;
            const lines = [...name.querySelectorAll('span')].map((s) => lineCount(s));
            if (lines.some((n) => n > 1)) problems.push(`${w}x${h} boss card ${i + 1}: a name wraps (${lines.join('/')} lines)`);
          });
          for (const i of [0, 1]) {
            app.menus.showResults(results(i));
            problems.push(...fitProblems(app, `${w}x${h} results ${i + 1}`, true));
            const btn = app.menus.root.querySelector('[data-act="rematch"]')!;
            const label = lineCount(btn.firstChild!), sub = lineCount(btn.querySelector('small')!);
            if (label !== 1 || sub !== 1) problems.push(`${w}x${h} results ${i + 1}: Next Fight button runs ${label} + ${sub} lines`);
          }
        });
      }
      c.note(sizes.join(', '));
      c.expect(problems.length === 0, problems.join(' | '));
    } finally {
      app.toMenu();
    }
  });

  qa.add('ui.no_world_popups_over_menus', (c) => {
    // The menus' background duel (and a paused fight) keep their damage numbers and callouts
    // ("EVADED", "190", "IMMUNE") under the menus, and the background duel ignores god mode.
    const prev = CONFIG.debug.godMode;
    const p = game.player, e = game.enemy;
    const pos = new THREE.Vector3();
    const layer = game.ui.querySelector<HTMLElement>('.popups')!;
    /** Spawn a callout and a damage number in the world: whether they would show. */
    const shows = (): boolean => {
      game.popups.clear();
      events.emit('callout', { pos: e.chest(pos), text: 'EVADED', style: 'perfect' });
      events.emit('damage', { target: e, source: p, amount: 190, point: e.chest(pos), kind: 'blast' });
      game.popups.update(1 / 60);
      const spawned = [...layer.querySelectorAll<HTMLElement>('.popup')].map((el) => el.textContent);
      c.expect(spawned.includes('EVADED') && spawned.includes('190'), 'test setup: no popups spawned');
      return getComputedStyle(layer).visibility !== 'hidden';
    };
    try {
      app.setGodMode(false);
      const menus: [string, () => void][] = [
        ['main menu', () => app.toMenu()],
        ['boss card', () => {
          app.campaign.index = 0;
          app.showBossCard();
        }],
        ['settings', () => {
          app.toMenu();
          app.menus.showSettings(() => app.toMenu());
        }],
        ['pause', () => {
          app.startMatch();
          app.pause();
        }],
      ];
      for (const [name, show] of menus) {
        show();
        c.expect(!shows(), `${name}: world popups over the menu`);
      }
      // In play they show as usual.
      app.resume();
      app.menus.hide();
      c.expect(shows(), 'popups hidden during play');
      // God mode: never on the background duel's wizard; back on it once a match starts.
      app.toMenu();
      app.setGodMode(true);
      c.expect(!p.immune && p.damageMultiplier === 1 && p.clashPowerMultiplier === 1 && !p.infiniteMana && !p.noCooldowns, `the menu's background wizard has god mode (x${p.damageMultiplier}, immune ${p.immune})`);
      app.campaign.index = 0;
      app.showBossCard();
      c.expect(!p.immune && p.damageMultiplier === 1, 'the boss card background wizard has god mode');
      app.startMatch();
      c.expect(p.immune && p.infiniteMana && p.noCooldowns && p.damageMultiplier === CONFIG.debug.godPowerMultiplier, 'god mode not back on the player in a match');
      app.toMenu();
      c.expect(!p.immune && p.damageMultiplier === 1, 'god mode stayed on the background wizard after the match');
    } finally {
      app.setGodMode(prev);
      app.toMenu();
    }
  });
  /** A key press the way a browser delivers it: keydown on the focused element, bubbling to window. */
  const key = (code: string): KeyboardEvent => {
    const t = (document.activeElement as HTMLElement | null) ?? document.body;
    const e = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true });
    t.dispatchEvent(e);
    t.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    return e;
  };
  const focusedLabel = () => {
    const el = document.activeElement as HTMLElement | null;
    return el ? `${el.tagName.toLowerCase()}${el.dataset.act ? `[${el.dataset.act}]` : ''}${el.dataset.key ? `{${el.dataset.key}}` : ''}` : 'none';
  };

  qa.add('keys.menu_navigation', (c) => {
    // Menus by keyboard alone: arrows / W / S move, Enter / Space press, Esc backs out; the Space
    // that pressed a button is not also a gameplay press.
    if (app.state !== 'menu') {
      c.note(`skipped (app state ${app.state})`);
      return;
    }
    try {
      let backs = 0;
      app.menus.showSettings(() => backs++);
      (document.activeElement as HTMLElement | null)?.blur();
      const first = key('KeyS');
      c.expect(first.defaultPrevented && app.menus.root.contains(document.activeElement), `S with nothing focused did not focus the screen (${focusedLabel()})`);
      const was = document.activeElement;
      key('ArrowUp');
      c.expect(document.activeElement !== was && app.menus.root.contains(document.activeElement), `ArrowUp did not move (${focusedLabel()})`);
      const slider = app.menus.root.querySelector<HTMLInputElement>('input[type="range"][data-key="master"]')!;
      slider.focus();
      c.expect(!key('ArrowLeft').defaultPrevented, 'ArrowLeft on a slider was taken from the slider');
      c.expect(key('ArrowDown').defaultPrevented && document.activeElement !== slider, `ArrowDown did not leave the slider (${focusedLabel()})`);
      app.menus.root.querySelector<HTMLButtonElement>('[data-category="Controls"]')!.click();
      const box = app.menus.root.querySelector<HTMLInputElement>('input[type="checkbox"][data-key="invertY"]')!;
      box.focus();
      const on = box.checked;
      key('Enter');
      c.expect(box.checked !== on, 'Enter did not toggle a checkbox');
      key('Space');
      c.expect(box.checked === on, 'Space did not toggle it back');
      key('Escape');
      c.expect(backs === 1, `Esc on Settings pressed Back ${backs} time(s)`);

      app.menus.showMain();
      (document.activeElement as HTMLElement | null)?.blur();
      key('Enter');
      c.expect(app.state === 'menu' && !!(document.activeElement as HTMLElement | null)?.hasAttribute('data-mode'), `Enter with nothing focused: state ${app.state}, focus ${focusedLabel()}`);
      c.expect(!key('Tab').defaultPrevented, 'gameplay input blocked native Tab navigation on the focused sigil');
      const stops = [...app.menus.root.querySelectorAll<HTMLButtonElement>('[data-mode]')].filter((b) => b.tabIndex === 0);
      c.expect(stops.length === 1 && stops[0] === document.activeElement, 'inactive sigils intercepted tab traversal into duel setup');
      button(app, 'more')!.click();
      app.menus.root.querySelector<HTMLElement>('[data-act="howto"]')!.focus();
      game.input.endFrame();
      key('Space');
      c.expect(app.menus.current === 'howto', `Space on How to Play opened "${app.menus.current}"`);
      c.expect(!game.input.wasPressed(['Space']), 'the Space that pressed a menu button also counted as a gameplay press');
      key('Escape');
      c.expect(app.menus.current === 'more', `Esc on How to Play went to "${app.menus.current}"`);
      key('Escape');
      c.expect(app.menus.current === 'main' && app.state === 'menu', 'Esc did not return to the launcher');
    } finally {
      (document.activeElement as HTMLElement | null)?.blur();
      game.input.endFrame();
      app.menus.showMain();
    }
  });

  qa.add('keys.gameplay_layout', (c) => {
    // Space jumps, C rolls, F still jumps, the arrows move like WASD.
    const pc = game.playerController;
    const intent = c.player.intent;
    c.setup();
    const tap = (code: string) => {
      intent.clear();
      window.dispatchEvent(new KeyboardEvent('keydown', { code, cancelable: true }));
      pc.update();
      game.input.endFrame();
      window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    };
    tap('Space');
    c.expect(intent.wants('jump') && !intent.wants('dodge'), 'Space did not jump');
    tap('KeyF');
    c.expect(intent.wants('jump'), 'F did not jump');
    tap('KeyC');
    c.expect(intent.wants('dodge') && !intent.wants('jump'), 'C did not roll');
    for (const [code, wasd] of [['ArrowUp', 'KeyW'], ['ArrowLeft', 'KeyA']] as const) {
      tap(wasd);
      const want = intent.move.clone();
      tap(code);
      c.expect(intent.move.lengthSq() > 0.5 && intent.move.distanceTo(want) < 1e-6, `${code} did not move like ${wasd}`);
    }
  });

  qa.add('results.pause_during_ko_beat_still_shows_results', (c) => {
    // Esc (or a lost mouse, or an unplugged pad) in the ~2 s between the final KO and the results:
    // the beat waits for the pause menu, and the results come up once the fight resumes.
    const frame = (dt: number) => (app as unknown as { frame(dt: number): void }).frame(dt);
    const lock = app.requireLock;
    app.requireLock = false;
    try {
      app.startMatch();
      c.expect(app.state === 'playing', `the match did not start: ${app.state}`);
      const m = app.match;
      m.wins[0] = m.roundsToWin;
      m.roundWinners = [game.player];
      m.phase = 'matchEnd';
      events.emit('matchEnd', { winner: game.player });
      app.pause();
      c.expect(app.state === 'paused', `pause() during the KO beat did not pause: ${app.state}`);
      for (let i = 0; i < 20; i++) frame(0.25);
      c.expect(app.state === 'paused' && app.menus.current === 'pause', `the results replaced the pause menu: ${app.state} / ${app.menus.current}`);
      app.resume();
      for (let i = 0; i < 20 && app.state !== 'results'; i++) frame(0.25);
      c.expect(app.state === 'results' && app.menus.current === 'results', `no results after resuming: ${app.state} / ${app.menus.current}`);
    } finally {
      app.toMenu();
      app.requireLock = lock;
    }
  });

  qa.add('keys.god_cheat_ignored_in_text_fields', (c) => {
    // "99" typed into Online Duel's room code is a code, not the god-mode cheat (and keeps both 9s).
    const prev = CONFIG.debug.godMode;
    try {
      app.setGodMode(false);
      app.openOnline();
      const input = app.menus.root.querySelector<HTMLInputElement>('input.room-code');
      c.expect(!!input, 'no room code field');
      if (!input) return;
      input.focus();
      for (let i = 0; i < 2; i++) {
        const e = new KeyboardEvent('keydown', { code: 'Digit9', key: '9', bubbles: true, cancelable: true });
        input.dispatchEvent(e);
        c.expect(!e.defaultPrevented, 'a 9 typed into the room code was swallowed');
      }
      c.expect(!CONFIG.debug.godMode, '"99" typed into the room code turned god mode on');
    } finally {
      app.setGodMode(prev);
      app.toMenu();
    }
  });

  qa.add('menu.slow_boss_load_does_not_jump_screens', async (c) => {
    // Continue while the boss models are still loading, then open another screen: the boss card
    // must not replace it when the load finishes.
    const assets = game.assets as unknown as { modelsReady(k: unknown): boolean; ensureModels(k: unknown): Promise<unknown> };
    const ready = assets.modelsReady, ensure = assets.ensureModels;
    let finish = () => {};
    assets.modelsReady = () => false;
    assets.ensureModels = () => new Promise<void>((r) => { finish = r; });
    try {
      app.toMenu();
      app.showBossCard();
      c.expect(app.menus.current === 'main', `the card did not wait for the models: ${app.menus.current}`);
      app.showVersusJoin();
      const opened = app.menus.current;
      assets.modelsReady = ready;
      assets.ensureModels = ensure;
      finish();
      await new Promise((r) => setTimeout(r, 0));
      c.expect(app.menus.current === opened, `the boss card replaced ${opened}: now ${app.menus.current}`);
    } finally {
      assets.modelsReady = ready;
      assets.ensureModels = ensure;
      app.toMenu();
    }
  });
}
