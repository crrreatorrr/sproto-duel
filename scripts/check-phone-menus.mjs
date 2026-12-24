#!/usr/bin/env node
/**
 * Every menu on a phone, in Chromium with touch, a phone's pixel density and a notch: starts the real
 * game (Vite dev server, SwiftShader WebGL), opens each screen at five phone sizes and checks that
 * it can be read and used with a thumb:
 *
 * - every control is at least 40 px high, clear of the notch and home bar, and not covered (after
 *   scrolling to it), and the screen's main button shows without scrolling;
 * - the question about this browser's progress shows all its text and answers without scrolling, on
 *   small phones held upright too;
 * - no text is under 12 px, cut off sideways or shortened with dots; text fields are 16 px or more
 *   (iOS zooms into smaller ones);
 * - no key names or clicks in the texts;
 * - the room code and its button stay above the on-screen keyboard;
 * - the feedback window's buttons and texts are big enough, and clear of the notch;
 * - the notice that the hub session has ended does too, covers no control of any screen and leaves the
 *   main menu's Start button in view; so does the card of a party that goes somewhere else;
 * - the page itself never scrolls, the canvas follows a rotation, Auto graphics picks Medium, and
 *   changing the graphics level over and over leaves no textures behind and no arena half switched.
 *
 *   npm run build:server-sim && node scripts/check-phone-menus.mjs
 *   node scripts/check-phone-menus.mjs settings   # only screens whose name contains "settings" ("feedback", "notice", "card", "graphics": only those)
 *   PHONE_SIZE=667x375                            # only this size
 *   PHONE_PORT=4196                               # the Vite dev server's port
 *   PHONE_SHOTS=/some/folder                      # keep a screenshot of every screen there
 *   PHONE_GPU=1                                   # draw on this computer's graphics chip, not in software (macOS)
 *
 * Screenshots otherwise go to a temporary folder that is deleted when everything passes.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const only = process.argv[2] ?? '';
const PORT = Number(process.env.PHONE_PORT || 4196);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-menus-'));
const shots = process.env.PHONE_SHOTS || path.join(work, 'shots');
fs.mkdirSync(shots, { recursive: true });

const SIZES = [
  { name: '667x375', width: 667, height: 375, insets: { top: 0, right: 47, bottom: 21, left: 47 } },
  { name: '844x390', width: 844, height: 390, insets: { top: 0, right: 47, bottom: 21, left: 47 } },
  { name: '390x844', width: 390, height: 844, insets: { top: 47, right: 0, bottom: 34, left: 0 } },
  // The smallest phone, both ways up.
  { name: '568x320', width: 568, height: 320, insets: { top: 0, right: 0, bottom: 0, left: 0 } },
  { name: '320x568', width: 320, height: 568, insets: { top: 20, right: 0, bottom: 0, left: 0 } },
  // Between the two, for the screens that open by themselves.
  { name: '375x667', width: 375, height: 667, insets: { top: 20, right: 0, bottom: 0, left: 0 }, screens: ['import', 'import-adding'] },
  { name: '360x640', width: 360, height: 640, insets: { top: 24, right: 0, bottom: 0, left: 0 }, screens: ['import', 'import-adding'] },
].filter((s) => !process.env.PHONE_SIZE || s.name === process.env.PHONE_SIZE);
if (!SIZES.length) throw new Error(`No such size: ${process.env.PHONE_SIZE}`);

const vite = await createServer({
  // Its own dependency cache: another run on this folder may be rebuilding the shared one.
  cacheDir: path.join(work, 'vite'),
  server: { port: PORT, strictPort: true, host: '127.0.0.1', hmr: false, watch: null },
  logLevel: 'warn',
});
await vite.listen();
const browser = await chromium.launch({
  args: [...(process.env.PHONE_GPU ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--mute-audio'],
});
const problems = [];
try {
  const context = await browser.newContext({
    // Auto graphics picks its level from the window the game starts in: always the same one.
    viewport: { width: 667, height: 375 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(180_000);
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  const cdp = await context.newCDPSession(page);
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => window.__duel?.app && document.querySelector('.menu-screen'), null, { timeout: 600_000 });
  await page.addStyleTag({ content: '*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition: none !important; }' });
  await page.evaluate(install);

  const size = async (s) => {
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: s.insets });
    await page.setViewportSize({ width: s.width, height: s.height });
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [s.width, s.height]);
  };

  if (!only || only === 'graphics') problems.push(...await page.evaluate(() => window.__phone.graphics()));
  // The software renderer has nothing to add to the menus: stop drawing the arena behind them.
  await page.evaluate(() => window.__phone.stopDrawing());

  const names = (await page.evaluate(() => window.__phone.names())).filter((n) => n.includes(only));
  for (const s of SIZES) {
    const shown = s.screens ? names.filter((n) => s.screens.includes(n)) : names;
    if (s.screens && !shown.length) continue;
    await size(s);
    // The browser tells the game about the new size a little later, on a busy machine a lot later.
    const canvas = await page.evaluate(async ([w, h]) => {
      const { renderer } = window.__duel.game;
      const now = () => {
        const c = renderer.canvas.getBoundingClientRect();
        return [c.width, c.height, renderer.camera.aspect];
      };
      const fits = ([cw, ch, aspect]) => cw === w && ch === h && Math.abs(aspect - w / h) <= 0.01;
      for (let i = 0; i < 200 && !fits(now()); i++) await new Promise((r) => setTimeout(r, 100));
      return fits(now()) ? null : now();
    }, [s.width, s.height]);
    if (canvas) problems.push(`${s.name}: the canvas is ${canvas.join(' x ')}`);
    for (const name of shown) {
      await page.evaluate((n) => window.__phone.show(n), name);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const file = path.join(shots, `${s.name}-${name}`);
      await page.screenshot({ path: `${file}.png` });
      const found = await page.evaluate((insets) => window.__phone.audit(insets), s.insets);
      for (const f of found) problems.push(`${s.name} ${name}: ${f}`);
      if (await page.evaluate(() => window.__phone.toEnd())) await page.screenshot({ path: `${file}-end.png` });
    }
    console.log(`${s.name}: ${shown.length} screens`);
    if (s.screens) continue;
    if (!only) problems.push(...(await page.evaluate(() => window.__phone.typing())).map((f) => `${s.name} ${f}`));
    if (!only || only === 'feedback') {
      await page.evaluate(() => window.__phone.openFeedback());
      await page.screenshot({ path: path.join(shots, `${s.name}-feedback.png`) });
      problems.push(...(await page.evaluate((insets) => window.__phone.auditFeedback(insets), s.insets)).map((f) => `${s.name} feedback: ${f}`));
    }
    for (const kind of ['notice', 'card']) {
      if (only && only !== kind) continue;
      await page.evaluate((k) => window.__phone.openNotice(k), kind);
      await page.screenshot({ path: path.join(shots, `${s.name}-${kind}.png`) });
      problems.push(...(await page.evaluate((insets) => window.__phone.auditNotice(insets), s.insets)).map((f) => `${s.name} ${kind}: ${f}`));
    }
  }
} finally {
  await browser.close();
  await vite.close();
}
for (const p of problems) console.log(`FAIL ${p}`);
console.log(problems.length ? `${problems.length} problems; screenshots in ${shots}` : 'ok');
if (problems.length) fs.rmSync(path.join(work, 'vite'), { recursive: true, force: true });
else fs.rmSync(work, { recursive: true, force: true });
process.exit(problems.length ? 1 : 0);

/** Runs in the page: `__phone` opens the screens (with the real App's data where it has some) and audits them. */
async function install() {
  const { app, game, config } = window.__duel;
  const { BOSSES } = await import('/src/campaign/levels.ts');
  const m = app.menus;
  const noop = () => {};
  const row = { damageDealt: 1234, casts: 88, hits: 41, perfects: 3, dodges: 12 };
  const press = (sel) => m.root.querySelector(sel).click();
  const boss = (index, over = {}) => m.showBossIntro({ boss: BOSSES[index], index, total: BOSSES.length, rewardLearned: false, rewardNote: null, ...over }, { begin: noop, back: noop });
  const results = (over) => m.showResults({ title: 'Victory', subtitle: 'Best of three · 1:42', victory: true, names: ['You', 'Archmage Rival'], rounds: ['win', 'lose', 'win'], player: row, enemy: row, ...over });
  const paused = (fn) => () => {
    app.state = 'paused';
    try { fn(); } finally { app.state = 'menu'; }
  };
  const settings = (tab) => () => m.showSettings(noop, tab);
  const main = (mode) => () => { m.showMain(); press(`[data-mode="${mode}"]`); };
  /** Open a screen with some of the App's answers replaced until the next one opens: an open menu can ask again with every frame. */
  let restore = noop;
  const held = (over, fn) => () => {
    const was = { ...m.h };
    Object.assign(m.h, over);
    restore = () => Object.assign(m.h, was);
    fn();
  };
  /** The same, only while it opens. */
  const given = (over, fn) => () => {
    const was = { ...m.h };
    Object.assign(m.h, over);
    try { fn(); } finally { Object.assign(m.h, was); }
  };
  // The longest sentence about an ended session (src/hub/AccountDesk.ts).
  const ENDED = 'Your hub session has ended, and this browser does not keep progress: what you win now is gone when you leave the page. Sign in to keep what you win.';
  // The longest texts a row can have (src/hub/sharedItems.ts).
  const item = (id, name, status, can, line) => ({ id, name, status, can, line, saving: false });
  const itemsMenu = {
    load: async () => {}, toggle: async () => '',
    view: () => ({
      loading: false, retry: true, note: 'The hub did not answer. This is your last list.',
      rows: [
        item('a', 'Marina Anchor', 'worn', 'remove', 'Your staff looks like the Anchor. Your boss skin holds no staff, so it does not show now.'),
        item('b', 'The Gavel', 'owned', 'wear', 'Your staff looks like the Gavel.'),
        item('c', 'Warlock Robe', 'owned', null, 'You earned it here. Use it in the plaza, Sproto Open World, Sproto Coop Battle and Sproto Fighter.'),
        item('d', 'Duelist', 'worn', null, 'Shown with your name. Titles are chosen in the plaza.'),
        item('e', 'The Remote', 'locked', null, 'Finish the campaign in Sproto Arcade.'),
      ],
    }),
  };
  const screens = {
    'main-quick': main('quick'), 'main-gauntlet': main('gauntlet'), 'main-versus': main('versus'), 'main-online': main('online'), 'main-practice': main('practice'),
    'main-saved': given({ gauntletStatus: () => ({ canContinue: true, next: BOSSES[1], nextIndex: 1, clears: 0 }), pendingShop: () => true, pendingBottle: () => true }, main('gauntlet')),
    loadout: () => m.showLoadout(),
    'loadout-items': given({ items: () => itemsMenu }, () => m.showLoadout()),
    items: given({ items: () => itemsMenu }, () => m.showItems()),
    'items-failed': given({ items: () => ({ ...itemsMenu, view: () => ({ rows: null, loading: false, retry: true, note: 'Your items could not be loaded.' }) }) }, () => m.showItems()),
    'items-ended': given({ items: () => itemsMenu }, () => { m.showItems(); m.sessionEnded(ENDED); }),
    more: () => { m.showMain(); press('[data-act="more"]'); },
    'settings-audio': settings('Audio'), 'settings-controls': settings('Controls'), 'settings-display': settings('Display'), 'settings-progress': settings('Progress'),
    'forget-spells': () => m.confirmSheet('Forget learned spells?', 'This removes all learned boss spells from your saved progress.', 'Forget spells', noop, noop, 'quick'),
    'main-sign-in': held({ signInLabel: () => 'Create account', pendingShop: () => true, pendingBottle: () => true }, main('gauntlet')),
    'sign-in-run': () => m.confirmSignIn('Your Boss Gauntlet run (fight 3 of 5) stays on this device. An account plays its own run. You find this one here again when you play without signing in.', noop),
    import: () => m.showImport({ question: 'Add progress from this device to Archmage of the North? 5 spells, 7 characters, 3 gauntlet clears, Practice done. You can do this once for each game. If you choose Not mine, we will not ask again on this device.', accept: 'Add it', adding: 'Adding…', decline: 'Not mine', later: 'Ask me later' }, noop),
    'import-adding': () => {
      screens.import();
      // It ignores presses in its first half second.
      performance.now = () => Performance.prototype.now.call(performance) + 1000;
      press('[data-act="import-add"]');
      delete performance.now;
    },
    controller: () => m.showControls({ main: true, hub: true, reopen: noop }),
    howto: () => m.showHowTo(noop),
    exchange: () => m.showExchange(noop),
    'exchange-ended': () => { m.showExchange(noop); m.sessionEnded(ENDED); m.root.querySelector('.exchange-result').textContent = 'Not confirmed. Your Tickets show whether it went through.'; },
    'versus-join': () => m.showVersusJoin({ p1: 'Touch', p2: null, pads: 0 }, { start: noop, back: noop }),
    'versus-ready': () => m.showVersusJoin({ p1: 'Touch', p2: 'Controller 1', pads: 1 }, { start: noop, back: noop }),
    ...Object.fromEntries(BOSSES.map((b, i) => [`boss-${i + 1}`, () => boss(i, i === 0 ? { beginNote: 'Replaces your save at fight 3' } : {})])),
    story: () => m.showStory({ kicker: 'After the fight', title: 'Paid in Full', lines: [{ speaker: 'Terminal', text: 'The computer is still for sale. It hums, and the price on the screen has not changed since you walked in.' }], asides: [{ label: 'Look at the desk', speaker: 'You', text: 'Dust.' }, { label: 'Look at the door', speaker: 'You', text: 'Locked.' }], choices: [{ id: 'buy', label: 'Buy the computer' }, { id: 'leave', label: 'Leave it' }], skipLabel: 'Skip' }, { done: noop, skip: noop }),
    pause: paused(() => m.showPause('Round 2 · 1 to 0')),
    'pause-boss': paused(() => m.showPause('Fight 2 of 5', [{ index: 1, name: 'Bazaar Tycoon', who: 'Bitcoin Obama' }, { index: 0, name: 'Tantrum', who: 'The Midget', down: true }], 'Restart Fight', 'gauntlet')),
    'exit-confirm': paused(() => m.showExitConfirm(noop, 'menu')),
    // Its longest text: for a browser that stores nothing.
    'exit-confirm-reload': paused(() => {
      const { progressKept } = m.h;
      m.h.progressKept = () => false;
      m.showExitConfirm(noop, 'reload');
      m.h.progressKept = progressKept;
    }),
    'online-pause': paused(() => m.showOnlinePause({ resume: noop, forfeit: noop })),
    reveal: () => m.showSpellReveal('carpet', { next: { label: 'Next fight', sub: 'Glowie', action: noop }, menu: noop }),
    'results-quick': () => results({}),
    'results-rematch': () => { results({ eyebrow: 'Online Duel' }); m.showRematch({ leftS: 12, totalS: 20, offeredBy: 'them', youOffered: false }, { yes: noop, no: noop }); },
    'results-boss': () => results({ title: 'Defeat', victory: false, boss: BOSSES[1], eyebrow: 'Fight 2 of 5', tag: 'God mode · progress not saved', learned: 'Pump It', facts: [{ label: 'Fight time', value: '3:12' }, { label: 'Stage reached', value: '2 of 3' }, { label: 'Life packs', value: '1 left' }], primary: { label: 'Next Fight', sub: 'Glowie', action: noop } }),
    complete: () => m.showCampaignComplete({ clears: 1, story: 'The bottle on the shelf is still closed.' }, { again: noop, menu: noop }),
    'practice-done': () => m.showPracticeDone({ earned: 6, count: 8, rival: 'Apprentice' }, { duel: noop, again: noop, menu: noop }),
    online: () => { m.showOnline({ quick: noop, create: noop, join: noop, back: noop }, 'The last duel ended: your opponent left.'); m.setOnlineCounts(12, 3); },
    'online-room': () => m.showOnlineStatus('Room Created', 'Waiting for your opponent. Share the code.', { cancel: noop }, 'ABC234'),
    'online-search': () => m.showSearching({ elapsedS: 42, online: 12, queued: 3, note: 'Still looking. Quiet right now.', rttMs: 48 }, { cancel: noop }),
    'match-found': () => m.showMatchFound({ names: ['Archmage of the North', 'Wizard 4821'], accepted: [true, false], seat: 0, leftS: 7, totalS: 10, rttMs: 48 }, { accept: noop, decline: noop }),
    'party-wait': () => m.showPartyWait('Getting you into the duel with your party…', { alone: noop }),
    'party-room': () => m.showPartyRoom({ friend: 'Archmage of the North', here: false, gone: true, ready: false }, { ready: noop, leave: noop }),
    'party-room-ready': () => m.showPartyRoom({ friend: 'Archmage of the North', here: true, gone: false, ready: true }, { ready: noop, leave: noop }),
    'tap-to-resume': () => m.showClickToResume(),
    toast: () => { m.showMain(); m.toast('Controller not supported', 'This browser does not know its buttons. Try an Xbox, PlayStation or Switch Pro controller'); m.toastEl.classList.remove('show'); m.toastEl.style.opacity = 1; },
  };
  const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden]');
  const label = (el) => `"${(el.getAttribute('aria-label') || el.textContent || el.dataset.key || el.className).trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
  const at = (r) => `${Math.round(r.left)},${Math.round(r.top)} to ${Math.round(r.right)},${Math.round(r.bottom)}`;
  const scrollers = () => [m.root.querySelector('.menu-screen'), ...m.root.querySelectorAll('.menu-screen *')].filter((el) => el && /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 2);
  const toTop = () => scrollers().forEach((el) => { el.scrollTop = 0; });

  window.__phone = {
    names: () => Object.keys(screens),
    show(name) {
      m.toastEl.style.opacity = '';
      restore();
      restore = noop;
      this.open = name;
      screens[name]();
      document.activeElement?.blur?.();
      toTop();
    },
    stopDrawing() {
      game.renderer.render = noop;
      game.warmUp = () => 0;
    },
    toEnd() {
      const list = scrollers();
      list.forEach((el) => { el.scrollTop = el.scrollHeight; });
      return list.length > 0;
    },
    /** What is wrong with the open screen (see the top of this file). */
    audit(insets) {
      const out = [];
      const safe = { left: insets.left - 1, right: innerWidth - insets.right + 1, top: insets.top - 1, bottom: innerHeight - insets.bottom + 1 };
      const inside = (r) => r.left >= safe.left && r.right <= safe.right && r.top >= safe.top && r.bottom <= safe.bottom;
      const screen = m.root.querySelector('.menu-screen');
      const primary = [...screen.querySelectorAll('button.primary, .rune-launch, .room-code-big, .click-resume')].filter(visible);
      if (primary.length && !primary.some((b) => inside(b.getBoundingClientRect()))) out.push(`the main button ${label(primary[0])} needs scrolling (${at(primary[0].getBoundingClientRect())})`);
      if (this.open === 'main-sign-in' && !screen.querySelector('[data-act="sign-in"]')) out.push('there is no sign-in button');
      // Nobody opened this one, and one of its answers cannot be taken back: all of it is in view.
      if (screen.matches('.import')) for (const b of screen.querySelectorAll('button, .rune-note')) if (!inside(b.getBoundingClientRect())) out.push(`${label(b)} needs scrolling (${at(b.getBoundingClientRect())})`);
      if (screen.matches('.import') && scrollers().length) out.push('the question needs scrolling');
      for (const el of [...screen.querySelectorAll('button, input, a[href]')].filter(visible)) {
        // A toggle or a slider is pressed on its whole row.
        const target = el.closest('label') ?? el;
        target.scrollIntoView({ block: 'nearest' });
        const r = target.getBoundingClientRect();
        if (r.height < 39.5) out.push(`${label(target)} is ${Math.round(r.height)} px high`);
        if (r.width < 39.5) out.push(`${label(target)} is ${Math.round(r.width)} px wide`);
        if (!inside(r)) out.push(`${label(target)} is outside the safe area (${at(r)})`);
        const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        if (!hit || !(target.contains(hit) || hit.contains(target))) out.push(`${label(target)} is covered by ${hit ? hit.className || hit.tagName : 'nothing'}`);
        if (el.tagName === 'INPUT' && el.type === 'text' && parseFloat(getComputedStyle(el).fontSize) < 16) out.push(`the ${label(el)} field is under 16 px`);
      }
      const walk = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      const seen = new Set();
      while (walk.nextNode()) {
        const node = walk.currentNode, el = node.parentElement;
        if (!node.textContent.trim() || !visible(el) || el.closest('[aria-hidden="true"]')) continue;
        const px = parseFloat(getComputedStyle(el).fontSize);
        const once = (text) => { if (!seen.has(text)) out.push(text); seen.add(text); };
        if (px < 11.95) once(`text ${label(el)} is ${px.toFixed(1)} px`);
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect();
        if (r.width && (r.left < safe.left || r.right > safe.right)) once(`text ${label(el)} runs off the side (${at(r)})`);
        for (let box = el; box && box !== screen; box = box.parentElement) {
          const cs = getComputedStyle(box);
          if (cs.overflowX !== 'visible' && box.scrollWidth > box.clientWidth + 1 && box.clientWidth > 0) { once(`text ${label(el)} is cut off in .${box.className}`); break; }
        }
      }
      const text = screen.innerText;
      const keys = /\b(click\w*|mouse|keyboard|wasd|esc|f11|(press|hit) (enter|space|tab))\b/i.exec(text);
      if (keys) out.push(`says "${keys[0]}" (${text.slice(Math.max(0, keys.index - 20), keys.index + 30).replace(/\s+/g, ' ')})`);
      if (document.scrollingElement.scrollTop || document.scrollingElement.scrollHeight > innerHeight + 1) out.push('the page itself scrolls');
      toTop();
      return out;
    },
    /** The on-screen keyboard over the room code (headless Chromium has none: a stand-in reports it). */
    async typing() {
      const { followKeyboard } = await import('/src/ui/keyboard.ts');
      const view = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 });
      followKeyboard(m.root, { visualViewport: view, document, innerHeight, scrollX: 0, scrollY: 0, scrollTo: noop });
      screens.online();
      const field = m.root.querySelector('.room-code');
      field.focus();
      const left = Math.round(innerHeight * (innerWidth > innerHeight ? 0.42 : 0.55));
      view.height = left;
      view.dispatchEvent(new Event('resize'));
      const out = [];
      for (const el of [field, field.parentElement.querySelector('button')]) {
        const r = el.getBoundingClientRect();
        if (r.top < 0 || r.bottom > left) out.push(`typing a room code: ${label(el)} is behind the keyboard (${at(r)}, ${left} px left)`);
      }
      view.height = innerHeight;
      view.dispatchEvent(new Event('resize'));
      field.blur();
      if (Math.round(m.root.getBoundingClientRect().height) !== innerHeight) out.push('the menus stay small after the keyboard went');
      return out;
    },
    /** The notice about the hub session, or the party's card, over the main menu, with its longest text. */
    async openNotice(kind) {
      const { showPartyCard, showSessionEnded } = await import('/src/ui/HubNotice.ts');
      const { partyGoes } = await import('/src/core/onlineText.ts');
      this.show('main-sign-in');
      this.notice = kind === 'card' ? showPartyCard(partyGoes('peoples-bitcoin'), { go: noop, stay: noop }) : showSessionEnded(ENDED, { signIn: noop, closed: noop });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    },
    /** Its own buttons, then every screen under it: no control may be where the notice is. */
    async auditNotice(insets) {
      const out = [];
      for (const el of [this.notice, ...this.notice.querySelectorAll('button')]) {
        const r = el.getBoundingClientRect();
        if (r.height < 39.5) out.push(`${label(el)} is ${Math.round(r.height)} px high`);
        // The bar itself may run under the notch, its text and buttons may not.
        if (el !== this.notice && (r.left < insets.left || r.right > innerWidth - insets.right || r.top < insets.top || r.bottom > innerHeight - insets.bottom)) out.push(`${label(el)} is outside the safe area (${at(r)})`);
      }
      const start = m.root.querySelector('.rune-launch').getBoundingClientRect();
      if (start.bottom > innerHeight - insets.bottom) out.push(`the Start button needs scrolling (${at(start)})`);
      for (const name of Object.keys(screens).filter((n) => n !== 'tap-to-resume')) {
        this.show(name);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const box = this.notice.getBoundingClientRect();
        for (const el of [...m.root.querySelectorAll('.menu-screen :is(button, input, a[href])')].filter(visible)) {
          const target = el.closest('label') ?? el;
          target.scrollIntoView({ block: 'nearest' });
          const r = target.getBoundingClientRect();
          if (r.left < box.right - 1 && r.right > box.left + 1 && r.top < box.bottom - 1 && r.bottom > box.top + 1) out.push(`covers ${label(target)} on ${name} (${at(r)})`);
          else if (r.top < box.bottom - 1 || r.bottom > innerHeight + 1) out.push(`${label(target)} on ${name} cannot be reached (${at(r)})`);
        }
      }
      this.notice.remove();
      return out;
    },
    /** The hub's feedback window, for a player who is signed in (a stand-in hub: nothing is sent). */
    async openFeedback() {
      const { installGameFeedback } = await import('/src/hub/feedback.ts');
      m.showMain();
      this.feedback = installGameFeedback(game, app, { sdk: { feedbackAccess: async () => ({ ok: true }) } });
      this.feedback.open();
      for (let i = 0; i < 600 && !this.feedback.isOpen(); i++) await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    },
    auditFeedback(insets) {
      const root = [...document.querySelectorAll('*')].find((el) => el.shadowRoot?.querySelector('.panel'))?.shadowRoot;
      if (!root) return ['the window did not open'];
      const out = [];
      const send = root.querySelector('.btn.primary').getBoundingClientRect();
      if (send.bottom > innerHeight - insets.bottom) out.push(`Send needs scrolling (${at(send)})`);
      for (const el of [...root.querySelectorAll('.panel button, .panel textarea')].filter(visible)) {
        el.scrollIntoView({ block: 'nearest' });
        const r = el.getBoundingClientRect();
        if (r.height < 39.5) out.push(`${label(el)} is ${Math.round(r.height)} px high`);
        if (r.left < insets.left || r.right > innerWidth - insets.right || r.top < insets.top || r.bottom > innerHeight - insets.bottom) out.push(`${label(el)} is outside the safe area (${at(r)})`);
        if (el.tagName === 'TEXTAREA' && parseFloat(getComputedStyle(el).fontSize) < 16) out.push('the note field is under 16 px');
      }
      for (const el of root.querySelectorAll('.panel *')) {
        const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (text && visible(el) && parseFloat(getComputedStyle(el).fontSize) < 11.95) out.push(`text ${label(el)} is ${getComputedStyle(el).fontSize}`);
      }
      this.feedback.dispose();
      return out;
    },
    /** Arenas seen before are kept: turning shadows off and on again reaches their materials too. */
    async shadowSwitch() {
      const r = game.renderer, gl = r.renderer.getContext();
      const themes = ['moonlit', ...new Set(BOSSES.slice(0, 2).map((b) => b.theme))];
      const set = (graphics) => r.setQuality({ graphics, bloom: false, shadows: true });
      /** Visible materials whose shader reads a shadow map. */
      const reading = async (theme) => {
        await game.arena.applyTheme(theme);
        // Draws everything, also what the camera does not see.
        r.precompile();
        let n = 0;
        r.scene.traverseVisible((o) => {
          for (const mat of [o.material ?? []].flat()) {
            const program = r.renderer.properties.get(mat).currentProgram?.program;
            const count = program ? gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) : 0;
            for (let i = 0; i < count; i++) if (/ShadowMap/.test(gl.getActiveUniform(program, i).name)) { n++; break; }
          }
        });
        return n;
      };
      const all = async () => { const n = []; for (const t of themes) n.push(await reading(t)); return n; };
      set('high');
      const on = await all();
      set('low');
      const off = await all();
      set('high');
      const again = await all();
      const out = [];
      if (on.some((n) => !n)) out.push(`no shadows on High (${themes}: ${on})`);
      if (off.some((n) => n)) out.push(`materials still read a shadow map after shadows went off (${themes}: ${off})`);
      if (again.some((n, i) => n < on[i])) out.push(`shadows do not come back (${themes}: ${on} then ${again})`);
      await game.arena.applyTheme('moonlit');
      return out;
    },
    /** Auto on a phone, and every level in turn with the arena drawn: nothing piles up. */
    async graphics() {
      const out = [];
      const { autoGraphics } = await import('/src/render/quality.ts');
      if (autoGraphics.level !== 'medium') out.push(`Auto graphics picked ${autoGraphics.level} on a phone`);
      const r = game.renderer;
      const draw = (graphics) => {
        r.setQuality({ graphics, bloom: true, shadows: true });
        r.render();
        r.render();
        return r.renderer.info.memory.textures;
      };
      const levels = ['high', 'medium', 'low'];
      const first = levels.map(draw);
      const last = [...levels, ...levels, ...levels].map(draw).slice(-3);
      if (first.some((n, i) => last[i] > n)) out.push(`textures pile up over graphics changes: ${first} then ${last} (high, medium, low)`);
      if (!(first[2] < first[0])) out.push(`Low keeps as many textures as High (${first})`);
      out.push(...await this.shadowSwitch());
      // Also after that one's arena swaps: an arena that comes back blank raises 1281 (RegenTexture).
      const err = r.renderer.getContext().getError();
      if (err) out.push(`WebGL error ${err}`);
      app.applySettings(app.settings);
      void config;
      return out;
    },
  };
}
