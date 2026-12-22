// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphicsNotice, RELOAD_AFTER_MS } from './GraphicsNotice';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function rig(online = false) {
  const canvas = document.createElement('canvas');
  const ui = document.createElement('div');
  const h = { online: () => online, onLost: vi.fn(), reload: vi.fn() };
  const notice = new GraphicsNotice(canvas, ui, h);
  const fire = (type: string) => canvas.dispatchEvent(new Event(type));
  return { ui, h, notice, fire, box: () => ui.querySelector('.graphics-notice') };
}

describe('graphics context notice (SD-21)', () => {
  it('pauses, says why, and goes away when the picture is back', () => {
    const r = rig();
    r.fire('webglcontextlost');
    expect(r.notice.lost).toBe(true);
    expect(r.h.onLost).toHaveBeenCalledTimes(1);
    expect(r.box()!.textContent).toContain('waits here');
    r.fire('webglcontextrestored');
    expect(r.notice.lost).toBe(false);
    expect(r.box()).toBeNull();
    // Restored in time: no reload button turns up later.
    vi.advanceTimersByTime(RELOAD_AFTER_MS * 2);
    expect(r.ui.querySelector('button')).toBeNull();
  });
  it('offers a reload when it stays away', () => {
    const r = rig();
    r.fire('webglcontextlost');
    expect(r.ui.querySelector('button')).toBeNull();
    vi.advanceTimersByTime(RELOAD_AFTER_MS);
    r.ui.querySelector('button')!.click();
    expect(r.h.reload).toHaveBeenCalledTimes(1);
  });
  it('online: says the duel goes on', () => {
    const r = rig(true);
    r.fire('webglcontextlost');
    expect(r.box()!.textContent).toContain('cannot pause');
  });
});
