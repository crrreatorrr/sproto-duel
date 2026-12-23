/**
 * The on-screen keyboard. It covers half a phone's screen: iOS slides the page up under it and
 * Android only shrinks the visible part, so the text field or its button could end up behind it.
 * While a field in the menus has the focus, the menus take the part of the window that is still
 * visible (their layouts answer to their own size), and give it back when the keyboard goes.
 */

/** Text fields that open the keyboard. */
const TEXT_FIELD = 'input:not([type="range"]):not([type="checkbox"]), textarea';
/** Less than this covered (px) is a browser bar, not a keyboard. */
const MIN_KEYBOARD = 90;

/** Where the menus go when `visible` is what is left of a window `height` high, or null for all of it. */
export function keyboardFit(height: number, visible: { height: number; offsetTop: number; scale: number }): { top: number; height: number } | null {
  // A zoomed page also shows less of the window.
  if (visible.scale > 1.05 || height - visible.height < MIN_KEYBOARD) return null;
  return { top: Math.max(0, Math.round(visible.offsetTop)), height: Math.round(visible.height) };
}

export function followKeyboard(menus: HTMLElement, win: Window = window): void {
  const view = win.visualViewport;
  if (!view) return;
  let fitted = false;
  const update = () => {
    const el = win.document.activeElement as HTMLElement | null;
    const field = el && menus.contains(el) && el.matches(TEXT_FIELD) ? el : null;
    const fit = field && keyboardFit(win.innerHeight, view);
    if (fit) {
      fitted = true;
      Object.assign(menus.style, { top: `${fit.top}px`, bottom: 'auto', height: `${fit.height}px` });
      menus.classList.add('typing');
      field!.scrollIntoView({ block: 'center' });
    } else if (fitted) {
      fitted = false;
      Object.assign(menus.style, { top: '', bottom: '', height: '' });
      menus.classList.remove('typing');
      // iOS can leave the page scrolled where the keyboard had pushed it.
      if (win.scrollX || win.scrollY) win.scrollTo(0, 0);
    }
  };
  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
  menus.addEventListener('focusin', update);
  // Focus may be on its way to another field.
  menus.addEventListener('focusout', () => setTimeout(update, 0));
}
