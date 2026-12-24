/**
 * A small notice about the hub session: the hub did not answer and boot went on without it, the sign-in
 * was refused, or the session has ended. Unlike a toast it stays until it is closed: the player has to know
 * that wins of this visit do not go to the account, or earn nothing more. It never takes the focus. Over a
 * menu it is a bar at the top and the menus take the room below it, so it covers no control; without a menu
 * it sits in the corner (styles.css).
 *
 * - `slow`: no session yet, and the portal ticket is used up: only the hub can start a new visit.
 * - `slow-reload`: this tab still holds an earlier session, or the ticket is back in the address, so a reload
 *   tries it again.
 * - `answered`: the sign-in finished late; a reload links it.
 *
 * `showSessionEnded` is the same box with the words for the end of a session, the SDK's own and the same in
 * every game, or for a refused sign-in. `showPartyCard` is the same box for the party that goes somewhere else.
 */
export type HubNoticeKind = 'slow' | 'slow-reload' | 'answered';

/** `stored`: this browser keeps the wins until then. */
const TEXT: Record<HubNoticeKind, (stored: boolean) => string> = {
  slow: (stored) => `The hub did not answer. You are playing without your account${stored ? ': wins stay on this browser. To link it' : ', and this browser does not keep wins. To keep them'}, go to the hub and come back.`,
  'slow-reload': (stored) => `The hub did not answer. You are playing without your account${stored ? ': wins stay on this browser' : ', and this browser does not keep wins'}. Reload to try again.`,
  answered: (stored) => `The hub answered. Reload to play with your account. ${stored ? 'Until then, wins stay on this browser' : 'This browser does not keep what you win until then'}.`,
};

export function showHubNotice(
  kind: HubNoticeKind,
  actions: { reload: () => void; toHub: () => void },
  stored = true,
  parent: HTMLElement = document.body,
): HTMLElement {
  return noticeBox(TEXT[kind](stored), kind === 'slow' ? ['Back to hub', actions.toHub] : ['Reload', actions.reload], () => {}, parent);
}

/** The hub session has ended, or none began (`text` says what that means for the player's progress). */
export function showSessionEnded(text: string, actions: { signIn: () => void; closed: () => void }, parent: HTMLElement = document.body): HTMLElement {
  return noticeBox(text, ['Sign in', actions.signIn], actions.closed, parent);
}

/** The player's party goes to another game (src/hub/party.ts). */
export function showPartyCard(text: string, actions: { go: () => void; stay: () => void }, parent: HTMLElement = document.body): HTMLElement {
  return noticeBox(text, ['Go', actions.go], actions.stay, parent, 'Stay here');
}

function noticeBox(message: string, [action, act]: [string, () => void], closed: () => void, parent: HTMLElement, close = 'Keep playing'): HTMLElement {
  const doc = parent.ownerDocument;
  parent.querySelector(':scope > .hub-notice')?.remove();
  const box = doc.createElement('div');
  box.className = 'hub-notice';
  box.setAttribute('role', 'status');
  const text = doc.createElement('p');
  text.textContent = message;
  const button = (label: string, onClick: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'notice-button';
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  };
  box.append(
    text,
    button(action, act),
    button(close, () => {
      box.remove();
      closed();
    }),
  );
  parent.appendChild(box);
  const room = () => {
    if (box.isConnected) doc.documentElement.style.setProperty('--notice-h', `${box.offsetHeight}px`);
  };
  room();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(room).observe(box);
  return box;
}
