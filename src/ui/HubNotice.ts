/**
 * A small notice in the corner after the hub did not answer the sign-in in time and boot went on
 * without it. Unlike a toast it stays until it is closed: the player has to know that wins of this
 * visit do not go to the account. It sits under the top-right buttons, clear of the main menu's
 * modes and Start button on small windows too, and never takes the focus.
 *
 * - `slow`: no session yet, and the portal ticket is used up: only the hub can start a new visit.
 * - `slow-reload`: this tab still holds an earlier session, so a reload tries it again.
 * - `answered`: the sign-in finished late; a reload links it.
 */
export type HubNoticeKind = 'slow' | 'slow-reload' | 'answered';

const TEXT: Record<HubNoticeKind, string> = {
  slow: 'The hub did not answer. You are playing without your account: wins stay on this browser. To link it, enter again from the hub.',
  'slow-reload': 'The hub did not answer. You are playing without your account: wins stay on this browser. Reload to try again.',
  answered: 'The hub answered. Reload to play with your account. Until then, wins stay on this browser.',
};

export function showHubNotice(
  kind: HubNoticeKind,
  actions: { reload: () => void; toHub: () => void },
  parent: HTMLElement = document.body,
): HTMLElement {
  const doc = parent.ownerDocument;
  parent.querySelector(':scope > .hub-notice')?.remove();
  const box = doc.createElement('div');
  box.className = 'hub-notice';
  box.setAttribute('role', 'status');
  box.style.cssText = 'position:fixed;right:calc(12px + var(--safe-r, 0px));top:calc(96px + var(--safe-t, 0px));z-index:60;max-width:min(320px,calc(100vw - 24px));padding:12px 14px;'
    + 'border-radius:10px;border:1px solid #5b4b8a;background:rgba(21,18,37,.94);color:#f2eefc;font:14px/1.4 system-ui,sans-serif';
  const text = doc.createElement('p');
  text.style.cssText = 'margin:0 0 10px';
  text.textContent = TEXT[kind];
  const button = (label: string, onClick: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'notice-button';
    b.textContent = label;
    b.style.cssText = 'margin-right:8px;padding:5px 12px;border-radius:7px;border:1px solid #8f6bff;background:none;color:inherit;font:inherit;cursor:pointer';
    b.addEventListener('click', onClick);
    return b;
  };
  box.append(
    text,
    kind === 'slow' ? button('Back to hub', actions.toHub) : button('Reload', actions.reload),
    button('Keep playing', () => box.remove()),
  );
  parent.appendChild(box);
  return box;
}
