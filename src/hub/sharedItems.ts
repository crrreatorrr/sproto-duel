/**
 * The player's items from the other games, as Sproto Duel uses them: what is worn here, and the list
 * behind the Items screen (opened from the Loadout).
 *
 * What is worn comes with the hub's `init`, so nothing waits for it. The inventory is asked for only
 * when the screen opens, or in the background when a title is worn (`init` has its id, not its name).
 * The hub owns all of it: nothing here goes into a save, a fight's setup or an online message, and it
 * is never read by src/staff/loadout.ts. Without a hub session nothing is worn.
 *
 * A list that did not load is `failed` and the last good one stays. It is never shown as empty.
 */
import type { BoltLook } from '../spells/boltLook';
import { HUB_GAME_ID } from './config';
import type { HubLink } from './link';
import { itemsInit, itemsSdk, readLook, usableHere, type Inventory, type ItemDef, type ItemsSdk, type Look } from './sdkItems';

export const SLOT_STAFF = 'staff_look';
export const SLOT_BOLT = 'bolt';
export const SLOT_TITLE = 'title';

/** The items this build can draw. A slot can hold one from a later release: that one is left out. */
export type StaffLookId = 'marina_anchor' | 'pb_gavel';
const STAFF_LOOK_IDS: readonly string[] = ['marina_anchor', 'pb_gavel'] satisfies StaffLookId[];
const BOLT_LOOKS: ReadonlyMap<string, BoltLook> = new Map([['arc_the_remote', 'static']]);
/** 18+ in the hub's catalog, for the time before the catalog is here. */
const ADULT: ReadonlySet<string> = new Set(['pb_gavel']);
/** Duel's own reward: listed although it is worn elsewhere. */
const OWN_REWARD = 'duel_warlock_robe';

/** What to draw on this player. Nobody else sees any of it. */
export interface WornLook {
  staff: StaffLookId | null;
  bolt: BoltLook | null;
}

/** `saved`, a refusal of the hub, or `no_answer`: nobody knows whether it was saved. */
export type WearResult = 'saved' | 'not_owned' | 'bad_slot' | 'stale_seq' | 'no_session' | 'too_many' | 'no_answer';

/** The hub's reasons, and the codes a call can be refused with instead. */
const REFUSALS: ReadonlyMap<unknown, WearResult> = new Map([
  ['not_owned', 'not_owned'],
  ['bad_slot', 'bad_slot'],
  ['stale_seq', 'stale_seq'],
  ['no_session', 'no_session'],
  ['session_closed', 'no_session'],
  ['unauthorized', 'no_session'],
  ['rate_limited', 'too_many'],
]);

const ENDED = 'Your hub session has ended. Sign in again to change your items.';
/** What the Items screen says when a change was not saved. */
export const WEAR_TEXT: Readonly<Record<WearResult, string>> = {
  saved: '',
  not_owned: 'That item is not yours any more.',
  bad_slot: 'The hub does not take that item here.',
  stale_seq: 'You changed this somewhere else. Try again.',
  no_session: ENDED,
  too_many: 'Too many changes at once. Wait a moment.',
  no_answer: 'Not saved: the hub did not answer. Try again.',
};

export interface ItemRow {
  id: string;
  name: string;
  /** What it does here, how to get it, or why it does not show now. */
  line: string;
  status: 'worn' | 'owned' | 'locked';
  /** What pressing the row does. */
  can: 'wear' | 'remove' | null;
  saving: boolean;
}

export interface ItemsView {
  /** Null: no list has arrived in this visit. */
  rows: ItemRow[] | null;
  loading: boolean;
  /** One line about the list itself; '' when there is nothing to say. */
  note: string;
  /** The list did not load, and asking again can help. */
  retry: boolean;
}

/** What else on this player hides a look. */
export interface HiddenBy {
  /** A boss skin holds its own props, so no staff shows. */
  bossSkin: boolean;
  /** The equipped staff throws an object (the Shooter's missile): only its glow takes a bolt look. */
  thrownObject: boolean;
}

export class SharedItems {
  /** What is worn, the list or how loading it goes has changed. */
  changed: () => void = () => {};
  private inventory: Inventory | null = null;
  private state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  /** The item being put on or taken off, until the hub has answered. */
  private saving: string | null = null;
  /** Ends with the loads and the change that are under way. It never fails. */
  private underWay: Promise<unknown> = Promise.resolve();
  private worn: Look;

  constructor(private readonly hub: Pick<HubLink, 'connected' | 'sdk' | 'init'>) {
    this.worn = hub.connected ? readLook(itemsInit(hub.init).worn) : {};
  }

  /** The hub and the SDK have items. Without them there is no Items button. A list that is here stays reachable. */
  get available(): boolean {
    return this.inventory !== null || this.sdk() !== null;
  }

  /** The player said they are 18 or older. Anything but a clear yes is a no. */
  get matureOk(): boolean {
    return (this.inventory ? this.inventory.matureOk : itemsInit(this.hub.init).account?.matureOk) === true;
  }

  /** A title is worn and its name is not known yet. */
  get titleUnknown(): boolean {
    return this.inventory === null && this.worn[SLOT_TITLE] !== undefined && this.available;
  }

  /**
   * What to draw now. `competitive`: ranked, Local Versus and Online Duel. Looks stay on there and
   * only a perk would not, through `usableHere`, the one place that decides it.
   */
  look(competitive: boolean): WornLook {
    const staff = this.drawn(SLOT_STAFF, competitive);
    const bolt = this.drawn(SLOT_BOLT, competitive);
    return { staff: STAFF_LOOK_IDS.includes(staff) ? (staff as StaffLookId) : null, bolt: BOLT_LOOKS.get(bolt) ?? null };
  }

  /** The title worn with the player's name; '' for none, and until the list that has its name is here. */
  get title(): string {
    const def = this.inventory?.defs.get(this.worn[SLOT_TITLE] ?? '');
    return def && isTitle(def) && this.mayShow(def) ? def.name : '';
  }

  /**
   * Ask the hub for the list. The last copy stays in use meanwhile, and if this fails. While a load or a
   * change is under way nothing more is asked, and this ends with it: a screen that opens then can wait
   * for it like for its own.
   */
  async load(): Promise<void> {
    if (this.state !== 'loading' && this.saving === null) this.underWay = this.fetch();
    await this.underWay;
  }

  private async fetch(): Promise<void> {
    this.set('loading');
    // An answer older than a change made meanwhile is the SDK's to hold back (0.17.0 does).
    this.take(await this.ask());
  }

  /** The row's button: put the item on, or take it off when it is worn. Resolves with what to say, '' when saved. */
  async toggle(id: string): Promise<string> {
    const use = this.inventory?.defs.get(id)?.uses[HUB_GAME_ID];
    if (!use?.slot || this.saving !== null) return '';
    return WEAR_TEXT[await this.wear(use.slot, this.worn[use.slot] === id ? null : id)];
  }

  /** Put an item on (`id`), or empty the slot (null). It is worn once the hub has saved it. */
  async wear(slot: string, id: string | null): Promise<WearResult> {
    const sdk = this.sdk();
    if (!sdk?.equipItem) return 'no_session';
    if (this.saving !== null) return 'too_many';
    this.saving = id ?? this.worn[slot] ?? '';
    const change = this.change(sdk, slot, id);
    this.underWay = Promise.all([this.underWay, change]);
    return change;
  }

  private async change(sdk: ItemsSdk, slot: string, id: string | null): Promise<WearResult> {
    this.set(this.inventory ? 'ready' : 'idle');
    let result: WearResult;
    try {
      const answer = await sdk.equipItem!({ target: HUB_GAME_ID, slot, itemId: id });
      result = answer.ok ? 'saved' : (REFUSALS.get(answer.reason) ?? 'no_answer');
      // The answer has the hub's own row also when it refused: another device may have changed it.
      if (result !== 'no_session') this.applyRow(answer.slots);
    } catch (err) {
      result = REFUSALS.get((err as { code?: unknown } | null)?.code) ?? 'no_answer';
    }
    if (result === 'no_answer' || result === 'not_owned') {
      // Saved with the answer lost, or this list is old: the hub knows.
      const inventory = await this.ask();
      this.saving = null;
      this.take(inventory);
      return inventory && result === 'no_answer' && (this.worn[slot] ?? null) === id ? 'saved' : result;
    }
    this.saving = null;
    this.changed();
    return result;
  }

  /**
   * The Items screen: everything with a use in Duel, the titles, and Duel's own reward. 18+ items only
   * after the account said yes. An item nobody can get yet, or can no longer get, is left out.
   */
  view(hidden: HiddenBy = { bossSkin: false, thrownObject: false }): ItemsView {
    const loading = this.state === 'loading';
    const retry = this.state === 'failed' && !this.ended;
    if (!this.inventory) {
      const failed = this.state === 'failed';
      return { rows: null, loading, retry, note: !failed ? 'Asking the hub for your items…' : this.ended ? ENDED : 'Could not load your items. They are safe.' };
    }
    const rows = [...this.inventory.defs.values()]
      .filter((def) => (usableHere(def, HUB_GAME_ID, false) || isTitle(def) || def.id === OWN_REWARD) && this.mayShow(def) && def.status === 'live')
      .sort((a, b) => a.sort - b.sort)
      .map((def) => this.row(def, hidden));
    const note = this.ended ? ENDED : this.state === 'failed' ? 'The hub did not answer. This is your last list.' : '';
    return { rows, loading, note, retry };
  }

  private row(def: ItemDef, hidden: HiddenBy): ItemRow {
    const use = def.uses[HUB_GAME_ID];
    const owned = this.inventory!.items.some((item) => item.id === def.id);
    const worn = owned && this.worn[use?.slot ?? (isTitle(def) ? SLOT_TITLE : '')] === def.id;
    const line = !owned ? def.howTo : use ? this.about(def, hidden) : isTitle(def)
      ? `${worn ? 'Shown with your name. ' : ''}Titles are chosen in the plaza.`
      : this.elsewhere(def);
    return { id: def.id, name: def.name, line, status: worn ? 'worn' : owned ? 'owned' : 'locked', can: !owned || !use?.slot || this.ended ? null : worn ? 'remove' : 'wear', saving: this.saving === def.id };
  }

  /** What an owned item with a use in Duel does, and what keeps it from showing. */
  private about(def: ItemDef, hidden: HiddenBy): string {
    const use = def.uses[HUB_GAME_ID]!;
    if (use.kind === 'perk') return `${use.text} Off in ranked, Local Versus and Online Duel.`;
    if (use.slot === SLOT_STAFF) {
      if (!STAFF_LOOK_IDS.includes(def.id)) return 'This version of the game cannot show it yet.';
      return hidden.bossSkin ? `${use.text} Your boss skin holds no staff, so it does not show now.` : use.text;
    }
    if (use.slot === SLOT_BOLT) {
      if (!BOLT_LOOKS.has(def.id)) return 'This version of the game cannot show it yet.';
      return hidden.thrownObject ? `${use.text} Your staff throws a missile, so only its glow changes.` : use.text;
    }
    return use.text;
  }

  /** "Wear it in the plaza and Sproto Open World.": where an item without a use here counts. */
  private elsewhere(def: ItemDef): string {
    const names = Object.keys(def.uses).map((target) => this.inventory!.targetNames?.[target]).filter((name): name is string => !!name);
    if (names.length === 0) return 'You earned it here.';
    const last = names.pop()!;
    return `You earned it here. Use it in ${names.length ? `${names.join(', ')} and ` : ''}${last}.`;
  }

  /** The item in a slot if it does something here now, else ''. Before the catalog is here, `init` has filtered it. */
  private drawn(slot: string, competitive: boolean): string {
    const id = this.worn[slot];
    if (!id) return '';
    const def = this.inventory?.defs.get(id);
    if (!def) return ADULT.has(id) && !this.matureOk ? '' : id;
    return usableHere(def, HUB_GAME_ID, competitive) && this.mayShow(def) ? id : '';
  }

  private mayShow(def: ItemDef): boolean {
    return !def.mature || this.matureOk;
  }

  private get ended(): boolean {
    return itemsSdk(this.hub.sdk).sessionState?.().status === 'ended';
  }

  private sdk(): ItemsSdk | null {
    if (!this.hub.connected) return null;
    const sdk = itemsSdk(this.hub.sdk);
    return sdk.supports?.('items.v1') === true && sdk.getInventory && sdk.equipItem ? sdk : null;
  }

  /** The list, or null when there is none to trust: no answer, no session behind it, or an empty catalog. */
  private async ask(): Promise<Inventory | null> {
    try {
      const inventory = (await this.sdk()?.getInventory?.()) ?? null;
      return inventory?.worn.game && inventory.defs.size > 0 ? inventory : null;
    } catch (err) {
      console.info('[items] the list did not load', err);
      return null;
    }
  }

  private take(inventory: Inventory | null): void {
    if (inventory) {
      this.inventory = inventory;
      this.worn = readLook(inventory.shown);
    }
    this.set(inventory ? 'ready' : 'failed');
  }

  private applyRow(slots: Readonly<Record<string, string | null>>): void {
    const next: Record<string, string> = { ...this.worn };
    // A slot the row does not name still shows what is worn in the plaza.
    for (const slot of Object.keys(slots)) delete next[slot];
    this.worn = { ...next, ...readLook(slots) };
  }

  private set(state: SharedItems['state']): void {
    this.state = state;
    this.changed();
  }
}

/** Titles are worn in the plaza and shown with the player's name everywhere. */
function isTitle(def: ItemDef): boolean {
  return def.uses.hub?.slot === SLOT_TITLE;
}
