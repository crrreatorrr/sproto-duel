import { announceEarned, IMPORT_TEXT, SESSION_ENDED_TEXT, type ImportOffer } from '@metaverse/hub-sdk';
import type { Campaign } from '../campaign/Campaign';
import type { ImportText, Menus } from '../ui/Menus';
import { showHubNotice, showSessionEnded } from '../ui/HubNotice';
import { reloadLinks, type HubLink, type SessionEnd } from './link';
import { GAUNTLET_ITEM, GauntletItem, withoutRobe } from './robe';

/** What the desk needs of the App. */
export interface DeskApp {
  /** A fight, or an online search or match. */
  readonly busy: boolean;
  readonly feedbackOpen: boolean;
  readonly menus: Pick<Menus, 'visible' | 'current' | 'toasting' | 'toast' | 'showMain' | 'paintSignIn' | 'sessionEnded' | 'showImport'>;
  signIn(): void;
  onGauntletClear: (() => void) | null;
}

/** The hub refused the ticket this page began with. The second: in a browser that does not store progress. */
const REFUSED = 'The sign-in did not work. You are playing without your account: what you win stays on this device. Sign in to try again.';
const REFUSED_NOT_KEPT = 'The sign-in did not work, and this browser does not keep progress: what you win now is gone when you leave the page. Sign in to keep what you win.';
const NOT_KEPT = 'Your hub session has ended, and this browser does not keep progress: what you win now is gone when you leave the page. Sign in to keep what you win.';

/**
 * The words every game shows when a session ends. `saved`: the last win has reached the cloud. That saves
 * go on does not say so: the connection can be down.
 */
const endedText = (ended: SessionEnd, saved: boolean): string => SESSION_ENDED_TEXT[ended.savesContinue && saved ? 'saved' : ended.atLoad ? 'loaded' : 'device'];

/** The words every game shows for the import question, and Duel's own while the answer is on its way: that can take seconds. */
const importText = (offer: ImportOffer): ImportText => ({ ...IMPORT_TEXT, question: IMPORT_TEXT.question(offer), adding: 'Adding…' });

/**
 * The hub gave no answer, and boot went on without the account this page was to begin with: says so, and how to
 * link it. `visiting`: there was one, by a ticket in the address or a session in this tab. A refused ticket is the
 * desk's to say.
 */
export function showNotLinked(app: { leavePage(to: 'hub' | 'reload'): void }, hub: HubLink, campaign: Pick<Campaign, 'stored'>, visiting: boolean): void {
  const actions = { reload: () => app.leavePage('reload'), toHub: () => app.leavePage('hub') };
  if (hub.late) {
    showHubNotice(reloadLinks() ? 'slow-reload' : 'slow', actions, campaign.stored);
    void hub.late.then((signedIn) => {
      if (signedIn) showHubNotice('answered', actions, campaign.stored);
    });
  } else if (visiting && hub.failed === 'no-answer') showHubNotice('slow-reload', actions, campaign.stored);
}

/**
 * What one login for every game shows in Duel's menus: the question about this browser's progress, the
 * notice that the hub session has ended or the sign-in was refused, and items the hub confirmed. All of it
 * waits until no fight, online search or feedback window is up. For a player who never signs in nothing here
 * ever shows.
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
  /** The sentence for the end of the session or a refused sign-in: null without either, '' until it is known what to say. */
  private ended: string | null = null;
  /** What the notice on screen says, and all it said when the player closed it. */
  private shown = '';
  private readonly closed = new Set<string>();
  /** The last win has been sent to the cloud, or its save was under way or had failed already. */
  private sent = false;

  /** `attached`: the account's save has been read (or could not be). */
  constructor(
    private readonly app: DeskApp,
    private readonly hub: HubLink,
    private readonly campaign: Pick<Campaign, 'owner' | 'saved' | 'stored' | 'sync' | 'flush' | 'subscribe' | 'importOffer'>,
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
    void attached.then(() => this.waited(say), () => this.waited(say));
  }

  /** What a report from an earlier visit won while this page's `init` ran. The gauntlet's own item has its own news. */
  private async waited(say: (title: string, sub: string) => void): Promise<void> {
    const { init, sdk } = this.hub;
    const items = (init?.newItems ?? []).filter((id) => id !== GAUNTLET_ITEM);
    if (init) await announceEarned(sdk, withoutRobe(init), (item) => say('New item', item.text), items);
  }

  /** Once per rendered frame. */
  frame(): void {
    const { app } = this;
    const free = !app.busy && !app.feedbackOpen && app.menus.visible;
    this.sessionNotice();
    if (!free) return;
    if (this.news.length && !app.menus.toasting) app.menus.toast(...this.news.shift()!, 'earned');
    if (app.menus.current !== 'main') return;
    app.menus.paintSignIn();
    if (this.item.waiting) void this.item.check();
    this.askImport();
  }

  /**
   * Never takes the focus, and steps aside for a fight, and for a screen that says it itself. A sentence
   * that the player closed does not come back. "Saved" is said only when the cloud has the last win:
   * until that is known, what is on screen stays.
   */
  private sessionNotice(): void {
    const { app } = this;
    const ended = this.hub.ended;
    const refused = this.hub.failed === 'refused';
    if (!(ended || refused) || app.busy || !app.menus.visible) {
      this.sent = false;
      this.ended = ended || refused ? '' : null;
    } else if (!ended) {
      this.ended = this.campaign.stored ? REFUSED : REFUSED_NOT_KEPT;
    } else if (!app.feedbackOpen) {
      const saved = ended.savesContinue && this.inCloud();
      // The SDK's other sentences say that this device keeps the progress.
      if (saved === null) this.ended ??= '';
      else this.ended = saved || this.campaign.stored ? endedText(ended, saved) : NOT_KEPT;
    }
    const onScreen = app.menus.sessionEnded(this.ended);
    const want = !this.ended || onScreen || app.feedbackOpen || this.closed.has(this.ended) ? '' : this.ended;
    if (want === this.shown) return;
    this.notice?.remove();
    this.shown = want;
    this.notice = want
      ? showSessionEnded(want, {
        signIn: () => this.app.signIn(),
        closed: () => void this.closed.add(want),
      })
      : null;
  }

  /**
   * Null while a save is under way. The store sends a win only a moment after it was won and says "synced"
   * until then, so it is sent now, once after each fight.
   */
  private inCloud(): boolean | null {
    if (!this.sent && this.campaign.sync() === 'synced') void this.campaign.flush();
    this.sent = true;
    const sync = this.campaign.sync();
    return sync === 'syncing' ? null : sync === 'synced';
  }

  /** Once per page. Looked up on the main menu itself, so that the question is about the progress of now. */
  private askImport(): void {
    if (this.question !== 'open' || this.campaign.owner().kind !== 'account' || this.campaign.sync() !== 'synced') return;
    this.question = 'looking';
    void this.campaign.importOffer().then((offer) => {
      const { app } = this;
      // The player has gone on meanwhile: the main menu asks when it is back.
      this.question = offer && (app.busy || app.feedbackOpen || app.menus.current !== 'main') ? 'open' : 'done';
      if (offer && this.question === 'done') app.menus.showImport(importText(offer), (choice) => void this.answer(offer, choice));
    });
  }

  /** "Add it" keeps the question on screen until its result is known. The third answer stores nothing: the next visit asks again. */
  private async answer(offer: ImportOffer, choice: 'add' | 'not-mine' | 'later'): Promise<void> {
    const { menus } = this.app;
    if (choice === 'add') {
      const result = await offer.accept().catch(() => 'failed' as const);
      this.news.push(['Your progress', IMPORT_TEXT[result]]);
      if (menus.current !== 'import') return;
    } else if (choice === 'not-mine') {
      void offer.decline().catch((err) => console.warn('[hub] "Not mine" was not kept', err));
    }
    // After accept: the menu already shows what was added.
    menus.showMain();
  }
}
