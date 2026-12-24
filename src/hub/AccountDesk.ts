import type { Campaign } from '../campaign/Campaign';
import type { Menus } from '../ui/Menus';
import { showSessionEnded } from '../ui/HubNotice';
import type { HubLink } from './link';
import { GauntletItem } from './robe';
import { importText, sessionEndedText, type ImportOffer, type ImportResult } from './sdkNext';

/** What the desk needs of the App. */
export interface DeskApp {
  /** A fight, or an online search or match. */
  readonly busy: boolean;
  readonly feedbackOpen: boolean;
  readonly menus: Pick<Menus, 'visible' | 'current' | 'toasting' | 'toast' | 'showMain' | 'paintSignIn' | 'showImport'>;
  signIn(): void;
  onGauntletClear: (() => void) | null;
}

const IMPORT_RESULT: Readonly<Record<ImportResult, readonly [string, string]>> = {
  imported: ['Progress added', 'It is in your account now, on every device.'],
  pending: ['Progress added here', 'Your account does not have all of it yet. Your next visit finishes it.'],
  failed: ['Nothing was added', 'Your account and this device are as they were. We ask again on your next visit.'],
};

/**
 * What one login for every game shows in Duel's menus (SDK 0.17.0): the question about this browser's
 * progress, the notice that the hub session has ended, and items the hub confirmed. All of it waits
 * until no fight, online search or feedback window is up. Without a hub session, and with SDK 0.16.1,
 * nothing here ever shows.
 *
 * When the session ends on an open page the campaign stays attached to the account: calling
 * `release()` there would put new wins into this browser's own copy, and an account that has already
 * taken that copy once would never get them.
 */
export class AccountDesk {
  private readonly item: GauntletItem;
  private readonly news: (readonly [string, string])[] = [];
  private question: 'open' | 'looking' | 'done' = 'open';
  private notice: HTMLElement | null = null;
  /** What the notice on screen says, and what it said when the player closed it. */
  private shown = '';
  private closed = '';

  /** `attached`: the account's save has been read (or could not be). */
  constructor(
    private readonly app: DeskApp,
    private readonly hub: HubLink,
    private readonly campaign: Pick<Campaign, 'owner' | 'saved' | 'sync' | 'subscribe' | 'importOffer'>,
    attached: Promise<unknown>,
  ) {
    const say = (title: string, sub: string) => void this.news.push([title, sub]);
    this.item = new GauntletItem(hub, campaign, say);
    hub.onEarned = (item) => say('New item', item.text);
    app.onGauntletClear = () => void this.item.check(true);
    // The save shows a clear from before: after the first sync, and whenever one arrives later, from
    // another device or added from this browser.
    const look = () => {
      campaign.subscribe(() => void this.item.check());
      return this.item.check();
    };
    void attached.then(look, look);
  }

  /** Once per rendered frame. */
  frame(): void {
    const { app } = this;
    const free = !app.busy && !app.feedbackOpen && app.menus.visible;
    this.sessionNotice(free);
    if (!free) return;
    if (this.news.length && !app.menus.toasting) app.menus.toast(...this.news.shift()!, 'earned');
    if (app.menus.current !== 'main') return;
    app.menus.paintSignIn();
    if (this.item.waiting) void this.item.check();
    this.askImport();
  }

  /** Never takes the focus, and steps aside for a fight. Closed once, it stays closed until it has something else to say. */
  private sessionNotice(free: boolean): void {
    const ended = this.hub.ended;
    const text = ended && free ? sessionEndedText(ended.savesContinue) : '';
    const want = text === this.closed ? '' : text;
    if (want === this.shown) return;
    this.notice?.remove();
    this.shown = want;
    this.notice = want
      ? showSessionEnded(want, {
        signIn: () => this.app.signIn(),
        closed: () => { this.closed = want; },
      })
      : null;
  }

  /** Once per page. Looked up on the main menu itself, so that the question is about the progress of now. */
  private askImport(): void {
    if (this.question !== 'open' || this.campaign.owner().kind !== 'account' || this.campaign.sync() !== 'synced') return;
    this.question = 'looking';
    void this.campaign.importOffer().then((offer) => {
      const { app } = this;
      // The player has gone on meanwhile: the main menu asks when it is back.
      this.question = offer && (app.busy || app.feedbackOpen || app.menus.current !== 'main') ? 'open' : 'done';
      if (offer && this.question === 'done') app.menus.showImport(importText(offer), (choice) => this.answer(offer, choice));
    });
  }

  /** "Not now" stores nothing: the next visit asks again. */
  private answer(offer: ImportOffer, choice: 'add' | 'not-mine' | 'later'): void {
    if (choice === 'not-mine') void offer.decline();
    if (choice === 'add') void offer.accept().then((result) => void this.news.push(IMPORT_RESULT[result]));
    // After accept: the menu already shows what was added.
    this.app.menus.showMain();
  }
}
