import { announceEarned, reportGoal, type InitResult } from '@metaverse/hub-sdk';
import type { HubLink } from './link';
import type { Campaign } from '../campaign/Campaign';

/** This game's own item: cleared the Boss Gauntlet once. Worn in other games, it has no use in this one. */
export const GAUNTLET_ITEM = 'duel_warlock_robe';

/** An item the hub has not confirmed is asked for again this often, while the main menu is up. */
const ASK_AGAIN_MS = 60_000;

export const NOT_CONFIRMED = ['Item not confirmed yet', 'Your clear is saved. We will ask the hub again.'] as const;
/** Per account on this browser: `asked` for the item without an answer yet, or the player was `told`. */
const NEWS_KEY = 'sproto-duel-robe';
/** The hub gave the item, but its catalog did not load. */
const NO_NAME = 'You earned a new item. You find it in the plaza.';

/**
 * `init` as `announceEarned` gets it, from every caller. The SDK shows an item once per page and takes all
 * that `init` lists for told, also the robe that this class still has to tell.
 */
export const withoutRobe = (init: InitResult): InitResult => ({ ...init, items: init.items?.filter((id) => id !== GAUNTLET_ITEM) });

/**
 * Asks the hub for the gauntlet's item (the goal `sproto.gauntlet_complete`), for an account whose
 * save has a clear. It does not matter how the clear got there: won just now, on another device, or
 * added from this browser. A god-mode or skipped run saves no clear, so it never gets here, and neither
 * do Local Versus, Online Duel and play without an account.
 *
 * The hub gives the item once, whatever is sent. This class decides what the player is told: "earned"
 * only when the hub's answer or the hub's inventory has the item. An empty answer proves nothing (it may
 * be lost, or the SDK's outbox got there first), so the inventory decides then. The name and the places
 * where the item works come from the hub's catalog.
 *
 * A report without an answer waits in the SDK's outbox and goes out while the next page's `init` runs. Its
 * item is in `init.items` then, like an old one. This browser remembers that it was asked for, so the
 * player still hears of it, once.
 */
export class GauntletItem {
  private state: 'none' | 'asking' | 'waiting' | 'done' = 'none';
  /** The gauntlet was cleared on this page, so "not confirmed yet" is worth saying, once. */
  private won = false;
  private askedAt = 0;

  constructor(
    private readonly link: HubLink,
    private readonly campaign: Pick<Campaign, 'owner' | 'saved'>,
    private readonly say: (title: string, sub: string) => void,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Not confirmed the last time, so `check` is worth calling again. */
  get waiting(): boolean {
    return this.state === 'waiting';
  }

  /** Call it whenever the save may show a clear. `won`: this page just cleared the gauntlet. Asks at most once at a time. */
  async check(won = false): Promise<void> {
    const init = this.link.init;
    if (!init || this.campaign.owner().kind !== 'account' || this.campaign.saved.clears < 1) return;
    this.won ||= won;
    if (this.state === 'done' || this.state === 'asking') return;
    if (this.state === 'waiting' && !won && this.now() - this.askedAt < ASK_AGAIN_MS) return;
    // Every account has items from the start. An empty list means that the hub could not read them. What a
    // report has just brought is in `newItems` all the same.
    const items = init.items ?? [];
    const brought = init.newItems?.includes(GAUNTLET_ITEM) ?? false;
    const has = brought || items.includes(GAUNTLET_ITEM);
    const news = readNews(init.playerId);
    if (has && news !== 'asked' && (news === 'told' || !brought)) {
      this.state = 'done';
      return;
    }
    this.state = 'asking';
    this.askedAt = this.now();
    if (!has && items.length) writeNews(init.playerId, 'asked');
    const api = this.link.sdk;
    const granted = has || (await reportGoal(api, init, 'sproto.gauntlet_complete')).includes(GAUNTLET_ITEM);
    let text = granted ? NO_NAME : '';
    // Shows it only when the inventory has it.
    if (granted || items.length) await announceEarned(api, withoutRobe(init), (item) => { text = item.text; }, [GAUNTLET_ITEM]);
    if (text) {
      this.state = 'done';
      writeNews(init.playerId, 'told');
      this.say('New item', text);
      return;
    }
    const there = await this.inInventory();
    this.state = there === false ? 'waiting' : 'done';
    if (there === false && this.won) {
      this.won = false;
      this.say(...NOT_CONFIRMED);
    }
  }

  /** Null: this hub has no items at all, so there is nothing to wait for. */
  private async inInventory(): Promise<boolean | null> {
    try {
      const inventory = await this.link.sdk.getInventory?.();
      return !!inventory?.items.some((item) => item.id === GAUNTLET_ITEM);
    } catch (err) {
      return (err as { code?: unknown })?.code === 'unsupported' ? null : false;
    }
  }
}

function readNews(playerId: string): string | null {
  try {
    return localStorage.getItem(`${NEWS_KEY}@${playerId}`);
  } catch {
    return null;
  }
}

/** A browser that stores nothing keeps the item quiet when it arrives on a later page. It is in the plaza all the same. */
function writeNews(playerId: string, news: 'asked' | 'told'): void {
  try {
    localStorage.setItem(`${NEWS_KEY}@${playerId}`, news);
  } catch {
    // Full or blocked.
  }
}
