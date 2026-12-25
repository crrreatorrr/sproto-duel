#!/usr/bin/env node
/**
 * The touch controls on a phone, in Chromium with a touch screen: starts the real game (Vite dev
 * server, SwiftShader WebGL) and plays it with fingers only (CDP Input.dispatchTouchEvent, several
 * at once), never a key, a mouse or a call into the fight:
 *
 * - duel: a Quick Duel started from the menu by tap; move, look and hold Bolt with three fingers,
 *   Blast with a fourth; every button; cancel, blur, a turned phone and a pause let go of
 *   everything; pause and resume by tap; a hidden page pauses;
 * - practice: Skip step through every lesson;
 * - versus: player 1 on the left half by touch, player 2 on a (fake) controller; left-handed too;
 * - mouse: a device with a mouse the browser will not hand over: a tap on the notice's buttons is
 *   that button's, a tap beside them starts the fight by touch, also after a finger that slid off a
 *   button; and going back to the mouse mid-fight stops it with "Click to resume";
 * - menus: Settings by finger (a slider dragged, a switch, the graphics level, a scroll), and in a duel
 *   How to play, the feedback window (a stand-in hub: nothing is sent), Restart, Rematch and Main Menu;
 * - cinematic: a tap speeds a boss's transformation up;
 * - layout: at four screen sizes, plain and with every boss spell, no two buttons overlap, none is
 *   under 44 px, and none covers the health bars, the crosshair or the lesson card; at 320x568 both names
 *   and health bars can be read; on phones held upright your own wizard is whole, clear of the buttons.
 *
 *   node scripts/check-touch-e2e.mjs               # all of it
 *   node scripts/check-touch-e2e.mjs duel layout   # only these
 *   TOUCH_PORT=4195                                # the Vite dev server's port
 *   TOUCH_SHOTS=/some/folder                       # keep screenshots there
 *
 * It says what did not happen, step by step. Screenshots otherwise go to a temporary folder that is
 * deleted at the end.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const PORT = Number(process.env.TOUCH_PORT || 4195);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'touch-e2e-'));
const shots = process.env.TOUCH_SHOTS || path.join(work, 'shots');
fs.mkdirSync(shots, { recursive: true });

const PHONE = { width: 844, height: 390, insets: { top: 0, right: 47, bottom: 21, left: 47 } };
const UPRIGHT = { width: 390, height: 844, insets: { top: 47, right: 0, bottom: 34, left: 0 } };
const SIZES = [PHONE, { width: 667, height: 375 }, { width: 1024, height: 768 }, UPRIGHT];
const NARROW = { width: 320, height: 568 };
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
/** Everything is slow under SwiftShader on a busy machine: wait for things, never for a time. */
const PATIENCE = 120_000;

let page, cdp;

function check(ok, what) {
  if (!ok) throw new Error(what);
}

/** What went wrong in the scenario that runs. */
let problems = [];

/** One part of a scenario. If it fails, the fingers lift and the next part still runs: a slow run says all it found. */
async function step(what, fn) {
  try {
    await fn();
  } catch (e) {
    problems.push(`${what}: ${e.message}`);
    await shot(`failed-${what.replace(/\W+/g, '-')}`).catch(() => {});
    await hand.clear().catch(() => {});
    await page.evaluate(() => {
      window.__touch.hide(false);
      if (window.__duel.app.state === 'paused') window.__duel.app.resume();
    });
  }
}

/** Wait until `fn` (in the page) is true; `what` says what did not happen. */
async function until(what, fn, arg = null, timeout = PATIENCE) {
  try {
    await page.waitForFunction(fn, arg, { timeout, polling: 50 });
  } catch (e) {
    if (e.name !== 'TimeoutError') throw e;
    throw new Error(`${what} (waited ${timeout / 1000} s)`);
  }
}

/** The page has drawn `n` more frames of the game. */
async function frames(n = 2) {
  const from = await page.evaluate(() => window.__touch.frames);
  await until('The game stopped drawing', (to) => window.__touch.frames >= to, from + n);
}

const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) });

/** The fingers on the glass. For a landing or a move CDP takes the whole set and works out what changed. */
const hand = {
  down: new Map(),
  points() {
    return [...this.down].map(([id, p]) => ({ id, x: p.x, y: p.y, radiusX: 8, radiusY: 8 }));
  },
  async send(type, points = this.points()) {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  },
  async press(id, p) {
    this.down.set(id, p);
    await this.send('touchStart');
  },
  /** Slide there in steps, like a finger. */
  async slide(id, to, steps = 4) {
    const from = this.down.get(id);
    for (let i = 1; i <= steps; i++) {
      this.down.set(id, { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
      await this.send('touchMove');
    }
  },
  /** One finger lifts, the others stay: the end names it (a move that leaves it out lifts nothing). */
  async lift(id) {
    const p = this.down.get(id);
    if (!p) return;
    this.down.delete(id);
    await this.send('touchEnd', [{ id, x: p.x, y: p.y }]);
  },
  async clear(type = 'touchEnd') {
    if (!this.down.size) return;
    this.down.clear();
    // No points: all of them.
    await this.send(type, []);
  },
  async tap(p) {
    await this.press(90, p);
    await this.lift(90);
  },
};

const middle = (selector) => page.evaluate((sel) => {
  const el = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length);
  if (!el) return null;
  el.scrollIntoView({ block: 'nearest' });
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, selector);

/** Tap something on the page once it is there. */
async function tapOn(selector, what) {
  await until(`${what} is not on the screen (${selector})`, (sel) => [...document.querySelectorAll(sel)].some((e) => e.getClientRects().length), selector);
  await hand.tap(await middle(selector));
}

/** What the fingers do right now, and what the wizard was told. */
const state = () => page.evaluate(() => {
  const { app, game } = window.__duel;
  const i = game.player.intent, t = game.input.touch;
  return {
    app: app.state, simulating: game.simulating, device: game.input.pad.device, live: document.querySelector('.touch-layer').classList.contains('on'),
    fingers: t.count, stick: t.stick, sprintTouch: t.sprint, move: i.move.length(), sprint: i.sprint, bolt: i.holdBolt, yaw: game.rig.yaw, pitch: game.rig.pitch,
    presses: { ...i.presses }, pos: { x: game.player.pos.x, z: game.player.pos.z },
  };
});

async function resize(s) {
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: s.insets ?? NO_INSETS });
  await page.setViewportSize({ width: s.width, height: s.height });
  await until('The window did not change size', ([w, h]) => innerWidth === w && innerHeight === h, [s.width, s.height]);
  await frames();
}

/** From the main menu, by tap: pick a mode and start it. */
async function start(mode, action) {
  await tapOn(`.menu-screen.main [data-mode="${mode}"]`, `The ${mode} mode`);
  await tapOn(`.menu-screen.main [data-act="${action}"]`, `The ${mode} start button`);
}

async function fighting() {
  await until('The fight did not start', () => window.__duel.app.state === 'playing' && window.__duel.app.match.phase === 'fight' && !window.__duel.game.actionsLocked);
  await until('The touch controls did not come up', () => document.querySelector('.touch-layer').classList.contains('on'));
}

async function leave() {
  await hand.clear();
  await page.evaluate(() => window.__duel.app.toMenu());
  await until('No main menu', () => !!document.querySelector('.menu-screen.main'));
}

/** Nothing is held: not in the touch state, and not by the wizard. */
async function letGo(why) {
  await frames();
  const s = await state();
  check(s.fingers === 0 && !s.stick, `${why}: a finger is still held (${s.fingers})`);
  if (s.app === 'playing') check(s.move === 0 && !s.bolt && !s.sprint, `${why}: the wizard still ${s.bolt ? 'fires' : 'moves'}`);
}

/** Stick up and past its edge, Bolt held: two fingers of a player in the middle of a fight. */
async function grip(area) {
  await hand.press(1, { x: area.width * 0.18, y: area.height * 0.72 });
  await hand.slide(1, { x: area.width * 0.18, y: area.height * 0.72 - 100 });
  await hand.press(2, await middle('.slot-bolt'));
  await until('Moving and firing with two fingers does not work', () => {
    const i = window.__duel.game.player.intent;
    return i.move.length() > 0.9 && i.holdBolt;
  });
}

const scenarios = {
  async duel() {
    check((await state()).device === 'touch', 'A phone does not start on touch');
    await start('quick', 'start');
    await fighting();
    await shot('duel');

    await step('four fingers', async () => {
      const before = await state();
      check(before.app === 'playing' && before.simulating, 'The duel waits for something a finger cannot do');
      await grip(PHONE);
      await hand.press(3, { x: 520, y: 110 });
      await hand.slide(3, { x: 440, y: 90 });
      await until('Dragging does not turn the camera while moving and firing', (yaw) => Math.abs(window.__duel.game.rig.yaw - yaw) > 0.2, before.yaw);
      await until('The wizard does not sprint or move', (p) => {
        const { player } = window.__duel.game;
        return player.intent.sprint && Math.hypot(player.pos.x - p.x, player.pos.z - p.z) > 0.5;
      }, before.pos);
      await until('Holding Bolt fires nothing', () => window.__touch.casts.bolt > 1);
      await shot('duel-three-fingers');
      let s = await state();
      check(s.fingers === 3, `Three fingers are down and the game counts ${s.fingers}`);
      // A fourth finger taps Blast: one press, one cast, and the other three go on.
      await hand.tap(await middle('.slot-blast'));
      await until('Blast with a fourth finger does not cast', () => window.__touch.casts.blast > 0);
      await frames(1);
      s = await state();
      check(s.presses.blast - before.presses.blast === 1, `One tap on Blast made ${s.presses.blast - before.presses.blast} presses`);
      check(s.fingers === 3 && s.bolt && s.move > 0.9, `The tap on Blast disturbed the other fingers (${s.fingers} down, move ${s.move.toFixed(2)}, Bolt ${s.bolt ? 'held' : 'let go'})`);
      // The finger on Bolt aims.
      const bolt = hand.down.get(2);
      await hand.slide(2, { x: bolt.x - 60, y: bolt.y });
      await until('Dragging the finger on Bolt does not aim', (y) => Math.abs(window.__duel.game.rig.yaw - y) > 0.15, s.yaw);
      check((await state()).bolt, 'Bolt stops when its finger slides off the button');
      // One finger lifts: only its job ends.
      await hand.lift(1);
      await until('The stick does not let go when its finger lifts', () => window.__duel.game.player.intent.move.length() === 0);
      s = await state();
      check(s.bolt && s.fingers === 2, `Lifting the stick finger did more than that (${s.fingers} down, Bolt ${s.bolt ? 'held' : 'let go'})`);
      await hand.clear();
      await letGo('Every finger lifted');
    });

    await step('the edge of the screen', async () => {
      // A thumb that lands close to the edge has no room for a whole push.
      await hand.press(1, { x: 20, y: 280 });
      await hand.slide(1, { x: 2, y: 280 });
      await until('Pushing out to the edge of the screen does not sprint', () => {
        const i = window.__duel.game.player.intent;
        return i.sprint && i.move.length() > 0.95;
      });
      await hand.clear();
      await letGo('The thumb at the edge lifted');
    });
    await step('cancel', async () => {
      await grip(PHONE);
      await hand.clear('touchCancel');
      await letGo('The browser cancelled the touches');
    });
    await step('blur', async () => {
      await grip(PHONE);
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await letGo('The window lost the focus');
      await hand.clear();
    });
    await step('every button', async () => {
      await page.evaluate(() => window.__touch.learn(true));
      await frames();
      const ids = { shield: '.slot-shield', stun: '.slot-stun', ultimate: '.slot-ultimate', jump: '.tslot-jump', dodge: '.tslot-dodge' };
      for (const id of ['carpet', 'pump', 'vape', 'lockon', 'breath']) ids[id] = `.rslot-${id}`;
      for (const [id, sel] of Object.entries(ids)) {
        const n = (await state()).presses[id];
        await hand.tap(await middle(sel));
        await until(`Tapping ${id} does nothing`, ([k, m]) => window.__duel.game.player.intent.presses[k] === m + 1, [id, n]);
      }
      await page.evaluate(() => window.__touch.learn(false));
    });
    await step('a turned phone', async () => {
      await grip(PHONE);
      await resize(UPRIGHT);
      await letGo('The phone was turned');
      await hand.clear();
      await grip(UPRIGHT);
      await shot('duel-upright');
      await hand.clear();
    });
    await resize(PHONE);

    await step('pause and resume', async () => {
      // With fingers down, and back by tap: nothing is held and nothing casts.
      await grip(PHONE);
      await hand.tap(await middle('.touch-pause'));
      await until('The pause button does not pause', () => window.__duel.app.state === 'paused' && !window.__duel.game.simulating);
      await hand.clear();
      await frames();
      await shot('paused');
      const held = await state();
      check(held.fingers === 0 && !held.live, 'The paused fight still takes fingers');
      await tapOn('.menu-screen.pause [data-act="resume"]', 'Resume');
      await until('A tap on Resume does not go on with the fight', () => window.__duel.app.state === 'playing' && window.__duel.game.simulating);
      await letGo('The fight went on after a pause');
      check(JSON.stringify((await state()).presses) === JSON.stringify(held.presses), 'Resuming cast something nobody pressed');
      await grip(PHONE);
      await hand.clear();
    });
    await step('a hidden page', async () => {
      await page.evaluate(() => window.__touch.hide(true));
      await until('A hidden page does not pause a solo duel', () => window.__duel.app.state === 'paused');
      await page.evaluate(() => window.__touch.hide(false));
    });
    await step('leaving by tap', async () => {
      if ((await state()).app === 'playing') await hand.tap(await middle('.touch-pause'));
      await tapOn('.menu-screen.pause [data-act="quit"]', 'Leave duel');
      await tapOn('.menu-screen [data-act="leave"]', 'The way out');
      await until('Leaving by tap does not reach the main menu', () => !!document.querySelector('.menu-screen.main'));
    });
  },

  async practice() {
    await start('practice', 'practice');
    await fighting();
    await frames();
    await shot('practice');
    const text = await page.evaluate(() => document.querySelector('.lesson-text').textContent);
    check(/Bolt button/.test(text) && !/click/i.test(text), `The first lesson does not name the touch button: ${text}`);
    const count = await page.evaluate(() => window.__duel.app.tutorial.run.count);
    for (let i = 0; i < count; i++) {
      if (i === 6) await shot('practice-longest');
      await hand.tap(await middle('.lesson-skip'));
      await until(`Skip step does not leave step ${i + 1}`, (n) => (window.__duel.app.tutorial.run?.index ?? 99) > n, i);
    }
    await until('Practice does not end after its last step', () => !!document.querySelector('.menu-screen.practice-done, .menu-panel.practice-done'));
    await leave();
  },

  async versus() {
    await page.evaluate(() => window.__touch.plugPad());
    await start('versus', 'versus');
    await until('No join screen', () => !!document.querySelector('.menu-screen.versus-join'));
    await frames();
    await page.evaluate(() => window.__touch.padButton(0, true));
    await until('Player 2 cannot join', () => !document.querySelector('.versus-join [data-act="start"]').disabled);
    await page.evaluate(() => window.__touch.padButton(0, false));
    const p1 = await page.evaluate(() => document.querySelector('[data-seat="1"] .join-dev').textContent);
    check(p1 === 'Touch', `Player 1 is on touch and the join screen says "${p1}"`);
    await tapOn('.versus-join [data-act="start"]', 'Fight');
    await fighting();
    await frames();
    const w = PHONE.width / 2;
    // Pause, in the corner, is for both.
    for (const b of await buttons()) check(b.id === 'pause' || b.x + b.w <= w, `${b.id} is on player 2's half`);
    await grip({ width: w, height: PHONE.height });
    await hand.press(3, { x: 600, y: 150 });
    const yaw = (await state()).yaw;
    await hand.slide(3, { x: 520, y: 150 });
    await until('Player 1 cannot turn the camera', (y) => Math.abs(window.__duel.game.rig.yaw - y) > 0.2, yaw);
    check(await page.evaluate(() => window.__duel.game.enemy.intent.move.length() === 0 && !window.__duel.game.enemy.intent.holdBolt), 'Player 1\'s fingers drive player 2');
    await shot('versus');
    await hand.clear();
    // Left-handed, player 1's buttons start from the notch and reach further toward the crosshair.
    await step('left-handed', async () => {
      await page.evaluate(() => window.__duel.app.menus.updateSettings({ touchLeftHanded: true }));
      await frames();
      await shot('versus-left');
      await overlaps('versus-left', 8);
    });
    await page.evaluate(() => window.__duel.app.menus.updateSettings({ touchLeftHanded: false }));
    await leave();
    await page.evaluate(() => window.__touch.unplugPad());
  },

  async menus() {
    const setting = (key) => page.evaluate((k) => window.__duel.app.menus.settings[k], key);
    const screenIs = (cls, what) => until(what, (c) => !!document.querySelector(`.menu-screen.${c}`), cls);
    const row = (input) => `.menu-screen.settings label:has(${input})`;
    await step('settings', async () => {
      await tapOn('.menu-screen.main [data-act="settings"]', 'Settings');
      await screenIs('settings', 'A tap does not open Settings');
      const box = await page.evaluate(() => {
        const el = document.querySelector('input[data-key="master"]');
        el.scrollIntoView({ block: 'nearest' });
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y + r.height / 2, w: r.width };
      });
      await hand.press(1, { x: box.x + box.w * 0.9, y: box.y });
      await hand.slide(1, { x: box.x + box.w * 0.2, y: box.y });
      await hand.lift(1);
      const volume = await setting('master');
      check(volume > 0.05 && volume < 0.35, `Dragging the volume to a fifth set it to ${volume}`);

      await tapOn('[data-category="Controls"]', 'The Controls tab');
      for (const on of [true, false]) {
        await tapOn(row('[data-key="touchLeftHanded"]'), 'The left-handed switch');
        await until('A tap does not flip the left-handed switch', (v) => window.__duel.app.menus.settings.touchLeftHanded === v, on, 20_000);
      }
      // A swipe scrolls the long list, and not the page.
      const scrolled = () => page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.menu-screen, .menu-screen *')].map((e) => e.scrollTop)));
      const before = await scrolled();
      await hand.press(1, { x: PHONE.width / 2, y: 290 });
      await hand.slide(1, { x: PHONE.width / 2, y: 130 }, 8);
      await hand.lift(1);
      await frames(4);
      check((await scrolled()) > before, 'A swipe does not scroll the settings');
      check(await page.evaluate(() => scrollX === 0 && scrollY === 0 && visualViewport.scale === 1), 'The page itself scrolled or zoomed');

      await tapOn('[data-category="Display"]', 'The Display tab');
      for (const level of ['medium', 'low']) {
        await tapOn(`[data-graphics="${level}"]`, `Graphics: ${level}`);
        await until(`A tap does not choose ${level} graphics`, (v) => window.__duel.app.menus.settings.graphics === v, level, 20_000);
      }
      await tapOn('.menu-screen.settings [data-act="back"]', 'Back');
      await screenIs('main', 'Back does not leave Settings');
    });
    await leave();

    await start('quick', 'start');
    await fighting();
    await step('from the pause menu', async () => {
      await hand.tap(await middle('.touch-pause'));
      await tapOn('.menu-screen.pause [data-act="howto"]', 'How to play');
      await tapOn('.menu-screen.howto [data-act="back"]', 'Back from How to play');
      await screenIs('pause', 'Back does not return to the pause menu');

      await page.evaluate(() => window.__touch.feedback());
      await tapOn('.menu-screen.pause [data-act="more"]', 'More');
      await tapOn('.menu-screen.more [data-act="feedback"]', 'Send feedback');
      await until('A tap does not open the feedback window', () => !!window.__touch.panel()?.querySelector('.foot button'));
      await frames();
      await shot('feedback');
      const close = await page.evaluate(() => {
        const b = [...window.__touch.panel().querySelectorAll('.foot button')].find((e) => !e.classList.contains('primary'));
        const r = b.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, text: b.textContent };
      });
      await hand.tap(close);
      await until(`A tap on "${close.text}" does not close the feedback window`, () => !window.__touch.panel(), null, 20_000);
      await tapOn('.menu-screen.more [data-act="back"]', 'Back from More');

      await tapOn('.menu-screen.pause [data-act="restart"]', 'Restart');
      await tapOn('.menu-screen.confirm [data-act="confirm"]', 'Restart, really');
      await fighting();
    });
    await step('from the results', async () => {
      if ((await state()).app === 'paused') await page.evaluate(() => window.__duel.app.resume());
      await page.evaluate(() => window.__duel.app.showResults());
      await tapOn('.menu-screen.results [data-act="rematch"]', 'Rematch');
      await fighting();
      await page.evaluate(() => window.__duel.app.showResults());
      // They go with the next frame the game draws.
      await until('The touch controls stay up over the results', () => !document.querySelector('.touch-layer').classList.contains('on'), null, 20_000);
      await tapOn('.menu-screen.results [data-act="quit"]', 'Main Menu');
      await screenIs('main', 'Main Menu does not go there');
    });
    await leave();
  },

  async mouse() {
    /** Start a duel with the mouse, on a browser that refuses to hand it over. */
    const refused = async () => {
      const at = async (sel) => {
        await until(`${sel} is not on the screen`, (q) => !!document.querySelector(q)?.getClientRects().length, sel);
        const p = await middle(sel);
        // The mouse events a browser sends right after a tap are not a mouse: be later than those.
        await page.waitForTimeout(1200);
        await page.mouse.click(p.x, p.y);
      };
      await at('.menu-screen.main [data-mode="quick"]');
      await at('.menu-screen.main [data-act="start"]');
      await until('No "Mouse not captured" notice', () => /Mouse not captured/.test(document.querySelector('.menu-screen.story')?.textContent ?? ''));
      const s = await state();
      check(s.device === 'kbm' && !s.simulating, `The duel does not wait for the mouse (${s.device})`);
    };
    // Two refusals in a row are what the notice waits for: count the first as given.
    await page.evaluate(() => {
      const { app, game } = window.__duel;
      game.renderer.canvas.requestPointerLock = () => {
        app.lockRefusals.refused(performance.now() + 60_000);
        setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')), 0);
      };
    });
    try {
      await step('Main menu by tap', async () => {
        await refused();
        await until('The "Mouse not captured" notice stays invisible', () => {
          let seen = 1;
          for (let el = document.querySelector('.menu-screen.story .menu-actions'); el; el = el.parentElement) seen *= Number(getComputedStyle(el).opacity);
          return seen > 0.95;
        });
        await shot('mouse-refused');
        await hand.tap(await middle('.menu-screen.story [data-act="skip"]'));
        await until('A tap on Main menu does not go there', () => !!document.querySelector('.menu-screen.main') && window.__duel.app.state !== 'playing', null, 20_000);
      });
      await leave();
      await step('Try again by tap', async () => {
        await refused();
        await hand.tap(await middle('.menu-screen.story [data-choice="retry"]'));
        await until('A tap on Try again does not start the fight', () => window.__duel.game.simulating && !document.querySelector('.menu-screen.story'), null, 20_000);
        await fighting();
      });
      await leave();
      await step('a tap beside the buttons', async () => {
        await refused();
        await hand.tap({ x: 20, y: 200 });
        await until('A tap does not start the fight', () => window.__duel.game.simulating && !document.querySelector('.menu-screen.story'), null, 20_000);
        await fighting();
      });
      await leave();
      await step('a tap after a finger that slid off a button', async () => {
        await refused();
        await hand.press(5, await middle('.menu-screen.story [data-act="skip"]'));
        await hand.slide(5, { x: 20, y: 200 });
        await hand.lift(5);
        await frames();
        check(await page.evaluate(() => !!document.querySelector('.menu-screen.story')) && !(await state()).simulating, 'A finger that slid off a button counts as a tap');
        await hand.tap({ x: 20, y: 200 });
        await until('The next tap does not start the fight', () => window.__duel.game.simulating && !document.querySelector('.menu-screen.story'), null, 20_000);
        await fighting();
      });
      await step('back to the mouse mid-fight', async () => {
        await page.waitForTimeout(1200);
        await page.mouse.move(300, 200);
        await page.mouse.move(360, 210);
        await until('The fight runs on without the mouse', () => !window.__duel.game.simulating && document.querySelector('.menu-screen.click')?.textContent === 'Click to resume', null, 20_000);
        await shot('mouse-back');
        await hand.tap({ x: 420, y: 200 });
        await until('A tap does not go on with the fight', () => window.__duel.game.simulating && !document.querySelector('.menu-screen'), null, 20_000);
        await fighting();
      });
    } finally {
      await page.evaluate(() => { delete window.__duel.game.renderer.canvas.requestPointerLock; });
    }
    await leave();
  },

  async cinematic() {
    await start('gauntlet', 'gauntlet');
    // The story and the boss's card come first: Skip where there is one, else the main button.
    for (let i = 0; i < 12 && !(await page.evaluate(() => window.__duel.app.state === 'playing')); i++) {
      await tapOn((await middle('.menu-screen [data-act="skip"]')) ? '.menu-screen [data-act="skip"]' : '.menu-screen [data-act="begin"], .menu-screen .primary', 'The way on to the fight');
      await frames(3);
    }
    await fighting();
    await shot('gauntlet');
    await page.evaluate(() => {
      const w = window.__duel.game.sim.world.wizards[1];
      w.health = 1;
      window.__touch.careful = false;
    });
    await grip(PHONE);
    await until('No boss transformation (Bolt does not hit?)', () => {
      const { game } = window.__duel, w = game.sim.world.wizards[1];
      // Running straight on leads past the boss: keep looking at him, like a player.
      const from = game.player.pos, to = game.enemy.pos;
      game.rig.yaw = Math.atan2(to.x - from.x, to.z - from.z);
      if (!window.__duel.app.cinematic.shot) w.health = Math.min(w.health, 1);
      return !!window.__duel.app.cinematic.shot;
    });
    await until('The cinematic does not freeze the fight', () => window.__duel.game.cinematicScale === 0);
    await letGo('A cinematic took over');
    await hand.clear();
    await until('The cinematic cannot be sped up yet', () => Number(document.querySelector('.cine-skip').style.opacity) > 0.1);
    await shot('cinematic');
    check(/^Tap/.test(await page.evaluate(() => document.querySelector('.cine-skip').textContent)), 'The cinematic names a key to a touch player');
    await hand.tap({ x: PHONE.width / 2, y: PHONE.height / 2 });
    await until('A tap does not speed the cinematic up', () => (window.__duel.app.cinematic.shot?.speed ?? 2) > 1);
    await leave();
    await page.evaluate(() => { window.__touch.careful = true; });
  },

  async layout() {
    for (const mode of ['quick', 'practice']) {
      await start(mode, mode === 'quick' ? 'start' : 'practice');
      await fighting();
      for (const left of [false, true]) {
        await page.evaluate((on) => window.__duel.app.menus.updateSettings({ touchLeftHanded: on }), left);
        for (const s of SIZES) {
          const spells = mode === 'quick';
          await page.evaluate((all) => window.__touch.learn(all), spells);
          await resize(s);
          const name = `${mode}-${s.width}x${s.height}${left ? '-left' : ''}`;
          await shot(`layout-${name}`);
          await step(name, () => overlaps(name, spells ? 13 : 8));
        }
      }
      await page.evaluate(() => window.__duel.app.menus.updateSettings({ touchLeftHanded: false }));
      if (mode === 'quick') {
        await resize(NARROW);
        await shot('layout-quick-320x568');
        await step('quick-320x568', plates);
        // Without the boss spells, as most players see it.
        await page.evaluate(() => window.__touch.learn(false));
        for (const s of [NARROW, { width: 360, height: 740 }, UPRIGHT]) {
          await resize(s);
          await step(`wizard-${s.width}x${s.height}`, ownWizard);
        }
      }
      await resize(PHONE);
      await leave();
    }
  },
};

/** The narrowest phone: both names are whole and both health bars long enough to read. */
async function plates() {
  const seen = await page.evaluate(() => ['.plate-left', '.plate-right:not(.plate-partner)'].map((sel) => {
    const name = document.querySelector(`${sel} .plate-name`), bar = document.querySelector(`${sel} .bar.hp`);
    return { name: name.textContent, cut: name.scrollWidth - name.clientWidth, bar: bar.offsetWidth };
  }));
  for (const p of seen) check(p.cut <= 0 && p.bar >= 60, `${p.name}: the name is cut by ${p.cut} px, the health bar is ${p.bar} px`);
}

/** Your own wizard, standing still: all of them in the picture, left of the crosshair and beside the buttons. */
async function ownWizard() {
  await page.evaluate(() => { window.__touch.wizard = null; window.__touch.watchWizard = true; });
  // The camera eases to its place, and the rival's hits move the wizard: wait for it, a cut one never gets there.
  await until('Your own wizard is not whole in the picture', () => {
    const b = window.__touch.wizard;
    return b && b.left >= 0 && b.right < innerWidth / 2 && b.top >= 0 && b.bottom <= innerHeight;
  }, null, 20_000).catch(async (e) => {
    const b = await page.evaluate(() => window.__touch.wizard);
    throw new Error(`${e.message}: ${JSON.stringify(b)}`);
  });
  const b = await page.evaluate(() => { window.__touch.watchWizard = false; return window.__touch.wizard; });
  const covered = (await buttons()).filter((k) => k.x < b.right && k.x + k.w > b.left && k.y < b.bottom && k.y + k.h > b.top);
  check(!covered.length, `${covered.map((k) => k.id).join(', ')} on top of your own wizard`);
}

/** Every button a finger can press now, as the game measures them. */
const buttons = () => page.evaluate(() => window.__duel.app.touchControls.measure().buttons.map((b) => ({ id: b.id, x: b.x - b.halfW, y: b.y - b.halfH, w: b.halfW * 2, h: b.halfH * 2, round: b.round })));

async function overlaps(name, count) {
  const all = await buttons();
  check(all.length === count + (name.startsWith('practice') ? 1 : 0), `${all.length} buttons (${all.map((b) => b.id).join(', ')})`);
  const size = page.viewportSize();
  for (const b of all) {
    check(Math.min(b.w, b.h) >= 43.5, `${b.id} is only ${b.w.toFixed(0)} x ${b.h.toFixed(0)} px`);
    check(b.x >= 0 && b.y >= 0 && b.x + b.w <= size.width && b.y + b.h <= size.height, `${b.id} is off the screen`);
  }
  const hits = await page.evaluate((list) => {
    const out = [];
    /** How far apart a round button and a rectangle are (negative: they overlap). */
    const gap = (b, r) => {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      if (b.round * 2 < b.w - 1) return Math.max(r.left - b.x - b.w, b.x - r.right, r.top - b.y - b.h, b.y - r.bottom);
      return Math.hypot(Math.max(r.left - cx, 0, cx - r.right), Math.max(r.top - cy, 0, cy - r.bottom)) - b.w / 2;
    };
    const parts = ['.plate', '.hud-center', '.crosshair', '.lesson', '.ping-chip.on'];
    for (const b of list) {
      for (const sel of parts) {
        if (sel === '.lesson' && b.id === 'skip') continue;
        for (const el of document.querySelectorAll(sel)) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || getComputedStyle(el).visibility === 'hidden') continue;
          if (gap(b, r) < 0) out.push(`${b.id} covers ${sel}`);
        }
      }
      for (const c of list) {
        if (b.id >= c.id) continue;
        const d = Math.hypot(b.x + b.w / 2 - c.x - c.w / 2, b.y + b.h / 2 - c.y - c.h / 2);
        if (d < (Math.min(b.w, b.h) + Math.min(c.w, c.h)) / 2 - 0.5) out.push(`${b.id} and ${c.id} overlap`);
      }
    }
    const lesson = document.querySelector('.lesson:not(.hidden)')?.getBoundingClientRect(), cross = document.querySelector('.crosshair').getBoundingClientRect();
    if (lesson && lesson.bottom > cross.top) out.push('the lesson card covers the crosshair');
    for (const p of document.querySelectorAll('.plate')) {
      const r = p.getBoundingClientRect();
      if (lesson && r.width && Math.min(r.right, lesson.right) > Math.max(r.left, lesson.left) && Math.min(r.bottom, lesson.bottom) > Math.max(r.top, lesson.top)) out.push('the lesson card covers a health bar');
    }
    return out;
  }, all);
  check(!hits.length, hits.join('; '));
}

/** Runs in the page: things a script needs and a player does not. */
function install() {
  const { game } = window.__duel;
  const t = (window.__touch = {
    frames: 0,
    casts: { bolt: 0, blast: 0 },
    /** Nobody falls while the fingers are tested: the machine is slow and the rival is not. */
    careful: true,
    learn(all) {
      for (const id of ['carpet', 'pump', 'vape', 'lockon', 'breath']) game.player.learned[all ? 'add' : 'delete'](id);
    },
    hide(on) {
      if (on) Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      else delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    plugPad() {
      const pad = (t.pad = { index: 0, id: 'Xbox', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) });
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad, null, null, null] });
    },
    padButton(i, on) {
      Object.assign(t.pad.buttons[i], { pressed: on, touched: on, value: on ? 1 : 0 });
    },
    /** Send feedback opens the real window, on a stand-in hub. */
    async feedback() {
      const { installGameFeedback } = await import('/src/hub/feedback.ts');
      const handle = installGameFeedback(game, window.__duel.app, { sdk: { feedbackAccess: async () => ({ ok: true }) } });
      window.__duel.app.onFeedback = () => handle.open();
    },
    panel: () => [...document.querySelectorAll('*')].find((el) => el.shadowRoot?.querySelector('.panel'))?.shadowRoot,
    unplugPad() {
      delete navigator.getGamepads;
    },
  });
  /** Where the player's wizard is on the screen, staff and all. */
  const onScreen = () => {
    const { camera } = game.renderer, at = game.player.pos.clone();
    const b = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    game.player.visual.root.updateMatrixWorld(true);
    game.player.visual.body.traverseVisible((m) => {
      if (!m.isMesh) return;
      const n = m.geometry.attributes.position.count;
      for (let i = 0; i < n; i += Math.ceil(n / 2000)) {
        m.getVertexPosition(i, at).applyMatrix4(m.matrixWorld).project(camera);
        const x = ((at.x + 1) / 2) * innerWidth, y = ((1 - at.y) / 2) * innerHeight;
        b.left = Math.min(b.left, x);
        b.right = Math.max(b.right, x);
        b.top = Math.min(b.top, y);
        b.bottom = Math.max(b.bottom, y);
      }
    });
    return b;
  };
  let cd = { bolt: 0, blast: 0 };
  game.onFrame(() => {
    t.frames++;
    const p = game.player;
    if (t.watchWizard) t.wizard = onScreen();
    for (const k of ['bolt', 'blast']) {
      if (p.cd[k] > cd[k] + 0.01) t.casts[k]++;
      cd[k] = p.cd[k];
    }
    const w = game.sim?.world;
    if (!w) return;
    w.match.timer = w.rules.roundTime;
    w.wizards[0].health = w.wizards[0].maxHealth;
    w.wizards[0].mana = w.wizards[0].maxMana;
    if (t.careful) w.wizards[1].health = w.wizards[1].maxHealth;
  });
}

const names = process.argv.slice(2);
for (const n of names) {
  if (!scenarios[n]) {
    console.error(`No check called "${n}". There are: ${Object.keys(scenarios).join(', ')}.`);
    process.exit(2);
  }
}
const vite = await createServer({
  // Its own dependency cache: another run on this folder may be rebuilding the shared one.
  cacheDir: path.join(work, 'vite'),
  server: { port: PORT, strictPort: true, host: '127.0.0.1', hmr: false, watch: null },
  logLevel: 'warn',
});
let browser;
let failed = 0;
try {
  await vite.listen();
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
  const context = await browser.newContext({
    viewport: { width: PHONE.width, height: PHONE.height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  });
  page = await context.newPage();
  page.setDefaultTimeout(PATIENCE);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  cdp = await context.newCDPSession(page);
  // A light picture (SwiftShader draws on the processor): what is tested is the fingers.
  await page.addInitScript(() => localStorage.setItem('arcane-duel-settings', JSON.stringify({ graphics: 'low', quickDifficulty: 'apprentice' })));
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => window.__duel?.app && document.querySelector('.menu-screen.main'), null, { timeout: 600_000 });
  await page.evaluate(install);
  await resize(PHONE);
  for (const name of names.length ? names : Object.keys(scenarios)) {
    try {
      problems = [];
      await scenarios[name]();
      check(!problems.length, `\n      ${problems.join('\n      ')}`);
      check(!errors.length, `Errors in the page: ${errors.join(' | ')}`);
      console.log(`ok    ${name}`);
    } catch (e) {
      failed++;
      errors.length = 0;
      console.log(`FAIL  ${name}: ${e.message}`);
      await shot(`failed-${name}`).catch(() => {});
      // Back to a known place for the next one.
      await page.evaluate(() => { window.__touch.careful = true; window.__touch.hide(false); window.__touch.unplugPad(); });
      await resize(PHONE).catch(() => {});
      await leave().catch(() => {});
    }
  }
} catch (e) {
  failed++;
  console.log(`FAIL  ${e.message}`);
} finally {
  await browser?.close();
  await vite.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} failed` : '\nPlaying by touch works.');
process.exit(failed ? 1 : 0);
