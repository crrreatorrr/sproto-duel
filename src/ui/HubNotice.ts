/**
 * A small notice in the corner about the hub session: the hub did not answer in time and boot went on
 * without it, or the session has ended. Unlike a toast it stays until it is closed: the player has to
 * know that wins of this visit do not go to the account, or earn nothing more. It sits under the top-right buttons, clear of the main menu's
 * modes and Start button on small windows too, and never takes the focus.
 *
 * - `slow`: no session yet, and the portal ticket is used up: only the hub can start a new visit.
 * - `slow-reload`: this tab still holds an earlier session, so a reload tries it again.
 * - `answered`: the sign-in finished late; a reload links it.
 *
 * `showSessionEnded` is the same box with the SDK's own words, the same in every game.
 */
export type HubNoticeKind = 'slow' | 'slow-reload' | 'answered';

const TEXT: Record<HubNoticeKind, string> = {
  slow: 'The hub did not answer. You are playing without your account: wins stay on this browser. To link it, go to the hub and come back.',
  'slow-reload': 'The hub did not answer. You are playing without your account: wins stay on this browser. Reload to try again.',
  answered: 'The hub answered. Reload to play with your account. Until then, wins stay on this browser.',
};

export function showHubNotice(
  kind: HubNoticeKind,
  actions: { reload: () => void; toHub: () => void },
  parent: HTMLElement = document.body,
): HTMLElement {
  return noticeBox(TEXT[kind], kind === 'slow' ? ['Back to hub', actions.toHub] : ['Reload', actions.reload], () => {}, parent);
}

/** The hub session has ended (`text` says what that means for the player's progress). */
export function showSessionEnded(text: string, actions: { signIn: () => void; closed: () => void }, parent: HTMLElement = document.body): HTMLElement {
  return noticeBox(text, ['Sign in', actions.signIn], actions.closed, parent);
}

function noticeBox(message: string, [action, act]: [string, () => void], closed: () => void, parent: HTMLElement): HTMLElement {
  const doc = parent.ownerDocument;
  parent.querySelector(':scope > .hub-notice')?.remove();
  const box = doc.createElement('div');
  box.className = 'hub-notice';
  box.setAttribute('role', 'status');
  box.style.cssText = 'position:fixed;right:calc(12px + var(--safe-r, 0px));top:calc(96px + var(--safe-t, 0px));z-index:60;max-width:min(320px,calc(100vw - 24px));padding:12px 14px;'
    + 'border-radius:10px;border:1px solid #5b4b8a;background:rgba(21,18,37,.94);color:#f2eefc;font:14px/1.4 system-ui,sans-serif';
  const text = doc.createElement('p');
  text.style.cssText = 'margin:0 0 10px';
  text.textContent = message;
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
    button(action, act),
    button('Keep playing', () => {
      box.remove();
      closed();
    }),
  );
  parent.appendChild(box);
  return box;
}
