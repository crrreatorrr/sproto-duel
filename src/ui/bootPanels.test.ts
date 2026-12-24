// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { showCrashPanel } from './CrashPanel';
import { showHubNotice, showSessionEnded } from './HubNotice';

const boot = (message: string) => showCrashPanel({ source: 'boot', message, stack: '', count: 1, fatal: true }).querySelector('.note')!.textContent!;

describe('boot failure panel', () => {
  afterEach(() => void (document.body.innerHTML = ''));

  it('names WebGL, not the connection, when the browser gives three.js no context', () => {
    for (const m of ['THREE.WebGLRenderer: Error creating WebGL context.', 'THREE.WebGLRenderer: Error creating WebGL context with your selected attributes.']) {
      expect(boot(m)).toMatch(/WebGL 2.*hardware acceleration/);
      expect(boot(m)).not.toMatch(/connection/);
    }
  });

  it('still points at the connection for anything else', () => {
    expect(boot('Failed to fetch dynamically imported module')).toMatch(/connection/);
  });
});

describe('hub notice', () => {
  afterEach(() => void (document.body.innerHTML = ''));

  it('offers what can link the account: the hub without a session, a reload with one', () => {
    const actions = { reload: vi.fn(), toHub: vi.fn() };
    const first = (kind: 'slow' | 'slow-reload' | 'answered') => showHubNotice(kind, actions).querySelector('button')!;
    first('slow').click();
    expect(actions.toHub).toHaveBeenCalledTimes(1);
    first('slow-reload').click();
    first('answered').click();
    expect(actions.reload).toHaveBeenCalledTimes(2);
    // One notice at a time, closed by the player.
    expect(document.querySelectorAll('.hub-notice')).toHaveLength(1);
    document.querySelectorAll<HTMLElement>('.hub-notice button')[1].click();
    expect(document.querySelector('.hub-notice')).toBeNull();
  });

  it('an ended session: the given words, a sign-in and a close, and the focus stays where it was', () => {
    const own = document.body.appendChild(document.createElement('button'));
    own.focus();
    const actions = { signIn: vi.fn(), closed: vi.fn() };
    const box = showSessionEnded('Your hub session has ended. <b>x</b>', actions);
    expect(document.activeElement).toBe(own);
    expect(box.getAttribute('role')).toBe('status');
    expect(box.querySelector('p')!.textContent).toBe('Your hub session has ended. <b>x</b>');
    const [signIn, close] = box.querySelectorAll('button');
    expect(signIn.textContent).toBe('Sign in');
    signIn.click();
    expect(actions.signIn).toHaveBeenCalledTimes(1);
    expect(actions.closed).not.toHaveBeenCalled();
    close.click();
    expect(actions.closed).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.hub-notice')).toBeNull();
  });
});
