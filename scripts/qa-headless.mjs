#!/usr/bin/env node
/**
 * Runs the in-browser QA harness (`__duel.qa.runAll()`) in headless Chrome, with no extra
 * dependencies: it starts the Vite dev server (the harness is dev-only), launches Chrome with
 * SwiftShader WebGL2 and a CDP port, and talks to it over Node 22's global WebSocket.
 *
 *   npm run qa:headless                 # every scenario
 *   npm run qa:headless -- versus.      # only scenarios whose name contains "versus."
 *   QA_PERF=10 npm run qa:headless      # also print __duel.qa.perf(10) and renderer.info
 *   QA_URL_QUERY='&netsim=80' ...       # extra query string for the page
 *   QA_FROM=158 / QA_SHARD=0/2          # resume at a position, or run every other scenario
 *   QA_SCENARIO_TIMEOUT_MS=1200000      # per scenario (SwiftShader cinematics take minutes)
 *
 * Exits non-zero when a scenario fails that scripts/qa-known-failures.json does not list, or when one
 * it lists as always failing passes (take it off the list: scripts/qa-verdict.mjs). Perf under SwiftShader is only comparable run to run
 * on the same machine.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { verdict } from './qa-verdict.mjs';

const PORT = Number(process.env.QA_PORT || 4187);
// 0: Chrome picks a free DevTools port and prints it (never another agent's browser on a fixed port).
const CDP_PORT_WANTED = Number(process.env.QA_CDP_PORT || 0);
const filter = process.argv[2] || '';
const perfSeconds = Number(process.env.QA_PERF || 0);
const timeoutMs = Number(process.env.QA_TIMEOUT_MS || 30 * 60 * 1000);
const chromeBin = process.env.CHROME_BIN || 'google-chrome';
const extraQuery = process.env.QA_URL_QUERY || '';

const children = [];
function cleanup() {
  for (const c of children) {
    try { c.kill('SIGKILL'); } catch { /* gone */ }
  }
}
process.on('exit', cleanup);
process.on('SIGINT', () => process.exit(130));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch { /* not yet */ }
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(250);
  }
}

// Through the JS API with HMR and the file watcher off: edits made while a run is going (or a
// dependency re-optimization) must not reload the page under the harness.
const { createServer } = await import('vite');
const vite = await createServer({
  server: { port: PORT, strictPort: true, host: '127.0.0.1', hmr: false, watch: null },
  logLevel: 'warn',
});
await vite.listen();
process.on('exit', () => { void vite.close(); });

const base = `http://127.0.0.1:${PORT}/`;
await waitFor(async () => (await fetch(base)).ok, 180_000, 'vite dev server');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-chrome-'));
const chrome = spawn(chromeBin, [
  '--headless=new', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  `--remote-debugging-port=${CDP_PORT_WANTED}`, `--user-data-dir=${profile}`, '--window-size=' + (process.env.QA_WINDOW || '800,450'), '--force-device-scale-factor=1', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
children.push(chrome);

// "DevTools listening on ws://127.0.0.1:<port>/devtools/browser/<id>" on Chrome's stderr.
let chromeErr = '';
chrome.stderr.on('data', (d) => (chromeErr += d));
const CDP_PORT = await waitFor(() => {
  const m = /DevTools listening on ws:\/\/[^:]+:(\d+)\//.exec(chromeErr);
  return m ? Number(m[1]) : null;
}, 30_000, 'chrome devtools port');
const targets = await waitFor(async () => {
  const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
  const list = await r.json();
  return list.find((t) => t.type === 'page') ? list : null;
}, 30_000, 'chrome devtools');
const page = targets.find((t) => t.type === 'page');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});
let nextId = 1;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(String(ev.data));
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) rej(new Error(msg.error.message));
    else res(msg.result);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    console.error('[page exception]', msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    const text = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
    console.error('[console.error]', text.slice(0, 400));
  }
};
const send = (method, params = {}) => new Promise((res, rej) => {
  const id = nextId++;
  pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params }));
});
async function evaluate(expression, ms = 60_000) {
  const r = await Promise.race([
    send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }),
    sleep(ms).then(() => { throw new Error(`evaluate timed out: ${expression.slice(0, 80)}`); }),
  ]);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}

await send('Runtime.enable');
await send('Page.enable');
// The page gets the size asked for: with --window-size alone, headless Chrome takes its window
// chrome out of it and the page was 800x250, too short for the HUD checks.
const [winW, winH] = (process.env.QA_WINDOW || '800,450').split(',').map(Number);
await send('Emulation.setDeviceMetricsOverride', { width: winW, height: winH, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${base}?nolock${extraQuery}` });
const ready = () => waitFor(() => evaluate('!!(window.__duel && window.__duel.qa)', 5_000), 180_000, '__duel.qa');
await ready();
// A first visit can re-optimize dependencies and reload once: settle before measuring.
await sleep(3000);
await ready();

if (perfSeconds > 0) {
  const perf = await evaluate(`(async () => {
    const p = await __duel.qa.perf(${perfSeconds});
    const info = __duel.game.renderer.renderer.info.render;
    return { perf: p, calls: info.calls, triangles: info.triangles };
  })()`, (perfSeconds + 30) * 1000);
  console.log('[perf]', JSON.stringify(perf));
}

if (process.env.QA_EVAL) {
  // Debugging: evaluate an expression in the page (after the harness is up) and print the result.
  console.log(JSON.stringify(await evaluate(process.env.QA_EVAL, timeoutMs), null, 2));
  cleanup();
  process.exit(0);
}

const t0 = Date.now();
// One scenario per evaluate: progress shows as it goes, and QA_SHARD=i/n splits the list.
const all = await evaluate('__duel.qa.list()');
const known = JSON.parse(fs.readFileSync(new URL('./qa-known-failures.json', import.meta.url), 'utf8'));
const results = [];
const names = all.filter((n) => !filter || n.includes(filter));
const shard = /^(\d+)\/(\d+)$/.exec(process.env.QA_SHARD || '');
const from = Math.max(0, Number(process.env.QA_FROM || 1) - 1);
const mine = (shard ? names.filter((_, i) => i % Number(shard[2]) === Number(shard[1])) : names).slice(from);
const scenarioMs = Number(process.env.QA_SCENARIO_TIMEOUT_MS || 20 * 60 * 1000);
const summary = { passed: 0, failed: 0, failures: [] };
for (const [i, name] of mine.entries()) {
  let r;
  try {
    r = await evaluate(`__duel.qa.run(${JSON.stringify(name)}).then((x) => ({ pass: x.pass, detail: String(x.detail).slice(0, 600), ms: x.ms }))`, scenarioMs);
  } catch (err) {
    const timedOut = /timed out/.test(String(err));
    if (!timedOut && !/navigated|closed/i.test(String(err))) throw err;
    // A stuck scenario leaves the page mid-run: reload it and go on with the next one.
    console.warn(`[qa] ${timedOut ? `${name} timed out` : 'page reloaded'}; reloading`);
    await send('Page.reload', { ignoreCache: false });
    await sleep(2000);
    await ready();
    r = { pass: false, detail: timedOut ? `timed out after ${scenarioMs} ms` : `page reloaded during ${name}`, ms: scenarioMs };
  }
  results.push({ name, pass: r.pass });
  if (r.pass) summary.passed++;
  else {
    summary.failed++;
    summary.failures.push({ name, detail: r.detail });
  }
  if (process.env.QA_VERBOSE || !r.pass) console.log(`[${i + 1}/${mine.length}] ${r.pass ? 'PASS' : 'FAIL'} ${name} (${r.ms} ms)${r.pass ? '' : `: ${r.detail}`}`);
  else if ((i + 1) % 20 === 0) console.log(`[${i + 1}/${mine.length}] ...`);
}
if (Date.now() - t0 > timeoutMs) console.warn('[qa] slower than QA_TIMEOUT_MS');
const secs = ((Date.now() - t0) / 1000).toFixed(0);
console.log(`QA: ${summary.passed} passed, ${summary.failed} failed (${secs}s)${filter ? ` [filter "${filter}"]` : ''}`);
const v = verdict({ results, known, all });
for (const f of summary.failures) console.log(`${v.fresh.includes(f.name) ? 'FAIL' : 'KNOWN FAIL'} ${f.name}: ${f.detail}`);
for (const n of v.fixed) console.log(`NOW PASSES ${n}: remove it from scripts/qa-known-failures.json`);
for (const n of v.gone) console.log(`NO SUCH SCENARIO ${n}: remove it from scripts/qa-known-failures.json`);
if (!results.length) console.log('QA verdict: no scenario ran');
else console.log(v.ok ? `QA verdict: nothing new (${v.expected.length} known failures)` : `QA verdict: ${v.fresh.length} new failures, ${v.fixed.length + v.gone.length} stale entries in the known list`);
ws.close();
cleanup();
try {
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
} catch {
  /* Chrome may still be writing its profile; the temp dir is left behind. */
}
process.exit(v.ok ? 0 : 1);
