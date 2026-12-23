/**
 * The browser took the WebGL context away (GPU reset, driver update, too many tabs): the arena goes
 * black until it gives it back. App pauses the fight; this says why, over menus and HUD, for as long
 * as it lasts. three.js rebuilds the picture by itself on restore. After RELOAD_AFTER_MS without one
 * it offers a reload.
 */
export const RELOAD_AFTER_MS = 4000;

export class GraphicsNotice {
  /** The context is gone right now. */
  lost = false;
  private box: HTMLElement | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** `online`: a match is running that cannot pause. `onLost` runs before the notice shows. */
  constructor(
    canvas: HTMLElement,
    private readonly parent: HTMLElement,
    private readonly h: { online(): boolean; onLost(): void; reload(): void },
  ) {
    canvas.addEventListener('webglcontextlost', () => {
      if (this.lost) return;
      this.lost = true;
      this.h.onLost();
      this.show();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      clearTimeout(this.timer);
      this.box?.remove();
      this.box = null;
    });
  }

  private show(): void {
    const doc = this.parent.ownerDocument;
    const box = (this.box = doc.createElement('div'));
    box.className = 'graphics-notice';
    box.setAttribute('role', 'alert');
    box.style.cssText = 'position:absolute;left:50%;top:calc(16px + var(--safe-t, 0px));transform:translateX(-50%);width:max-content;z-index:60;max-width:min(440px,calc(100% - 24px - var(--safe-l, 0px) - var(--safe-r, 0px)));padding:12px 16px;'
      + 'border-radius:10px;border:1px solid var(--edge,#5b4b8a);background:rgba(14,10,28,.95);color:#f2eefc;font:15px/1.4 system-ui,sans-serif;text-align:center;pointer-events:auto';
    const text = doc.createElement('p');
    text.style.margin = '0';
    text.textContent = this.h.online()
      ? 'The browser stopped the graphics. An online duel cannot pause: it goes on while the picture is gone.'
      : 'The browser stopped the graphics. The game waits here until the picture is back.';
    box.appendChild(text);
    this.parent.appendChild(box);
    this.timer = setTimeout(() => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'notice-button';
      b.textContent = 'Reload the page';
      b.style.cssText = 'margin-top:10px;padding:6px 14px;border-radius:7px;border:1px solid #8f6bff;background:none;color:inherit;font:inherit;cursor:pointer;pointer-events:auto';
      b.addEventListener('click', () => this.h.reload());
      box.appendChild(b);
    }, RELOAD_AFTER_MS);
  }
}
