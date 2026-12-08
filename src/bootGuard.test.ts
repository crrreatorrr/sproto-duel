// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * index.html's inline boot guard (QA DUEL-016). It must work when the entry chunk, or one of its
 * static imports such as the `three` vendor chunk, never loads, so it is a classic inline script
 * that depends on nothing the bundle provides.
 */
const html = readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
const match = /<script id="boot-guard">([\s\S]*?)<\/script>/.exec(html);

type Guard = { done(): void };
const guard = () => (window as unknown as { sprotoBootGuard?: Guard }).sprotoBootGuard;
const panel = () => document.getElementById('boot-fail');

function failLoad(tag: 'script' | 'link', attrs: Record<string, string>): void {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.head.appendChild(el);
  // A failed fetch fires a plain `error` Event at the element; it doesn't bubble, the guard captures.
  el.dispatchEvent(new Event('error'));
}

describe('index.html boot guard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.head.innerHTML = '';
    document.body.innerHTML = '<div id="game"></div><div id="ui"></div>';
    delete (window as unknown as { sprotoBootGuard?: Guard }).sprotoBootGuard;
    expect(match, 'index.html has <script id="boot-guard">').not.toBeNull();
    new Function(match![1])();
  });

  afterEach(() => {
    guard()?.done();
    vi.useRealTimers();
  });

  it('comes before every module script and preload in index.html', () => {
    const at = html.indexOf('<script id="boot-guard">');
    expect(at).toBeGreaterThan(-1);
    for (const re of [/<script type="module"/, /rel="modulepreload"/]) {
      const m = re.exec(html);
      if (m) expect(at).toBeLessThan(m.index);
    }
  });

  it('shows a reload message when a preloaded chunk (the three vendor chunk) fails to load', () => {
    failLoad('link', { rel: 'modulepreload', href: './build/three-abc.js' });
    expect(panel()).not.toBeNull();
    expect(panel()!.textContent).toMatch(/could not load/i);
    const button = panel()!.querySelector('button')!;
    expect(button.textContent).toBe('Reload');
  });

  it('shows it when the entry module script fails to load', () => {
    failLoad('script', { type: 'module', src: './build/index-abc.js' });
    expect(panel()).not.toBeNull();
  });

  it('shows it for an uncaught error before the game starts, and only once', () => {
    window.dispatchEvent(new ErrorEvent('error', { message: 'boom' }));
    window.dispatchEvent(new ErrorEvent('error', { message: 'again' }));
    expect(document.querySelectorAll('#boot-fail').length).toBe(1);
  });

  it('ignores stylesheets, fonts and images (the fonts are optional)', () => {
    failLoad('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2' });
    const img = document.createElement('img');
    document.body.appendChild(img);
    img.dispatchEvent(new Event('error'));
    expect(panel()).toBeNull();
  });

  it('steps aside once main.ts has started: its own crash guard takes over', () => {
    guard()!.done();
    failLoad('script', { type: 'module', src: './build/feedback-abc.js' });
    window.dispatchEvent(new ErrorEvent('error', { message: 'later' }));
    vi.advanceTimersByTime(120_000);
    expect(panel()).toBeNull();
  });

  it('says so when the game has not started after a long wait, and clears that if it then starts', () => {
    vi.advanceTimersByTime(60_000);
    expect(panel()).not.toBeNull();
    expect(panel()!.textContent).toMatch(/longer than usual/i);
    guard()!.done();
    expect(panel()).toBeNull();
  });
});
