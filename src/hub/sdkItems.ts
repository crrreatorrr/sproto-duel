/**
 * What hub SDK 0.17.0 adds for items that count in several games, as far as Duel uses it. The
 * vendored 0.16.1 has none of it: every member is optional here and callers check for it, so without
 * it nothing is worn and the Loadout has no Items button. Once 0.17.0 is vendored, the SDK's own
 * types, `readLook` and `usableHere` replace this file.
 */
import type { HubSdk, InitResult } from '@metaverse/hub-sdk';

/** How an item is used at one place. A perk changes play; a look and a title never do. */
export interface ItemUse {
  slot: string | null;
  kind: 'look' | 'perk' | 'key';
  text: string;
}

/** One row of the hub's catalog, for every game. It is not filtered: 18+ rows are marked `mature`. */
export interface ItemDef {
  id: string;
  name: string;
  howTo: string;
  uses: Readonly<Partial<Record<string, ItemUse>>>;
  mature: boolean;
  status: 'live' | 'unreleased' | 'retired';
  sort: number;
}

/** Slot to item id. */
export type Look = Readonly<Record<string, string>>;

export interface Inventory {
  defs: ReadonlyMap<string, ItemDef>;
  /** Target to its name as players read it. */
  targetNames?: Readonly<Record<string, string>>;
  matureOk?: boolean;
  items: readonly { id: string }[];
  /** `game` is null without a session: then the rest is empty too, and says nothing about the player. */
  worn: { game: object | null };
  shown: Look;
}

export interface EquipAnswer {
  ok: boolean;
  /** The row as the hub has it now. Null: empty on purpose. */
  slots: Readonly<Record<string, string | null>>;
  reason?: string;
}

export interface ItemsSdk {
  supports?(feature: 'items.v1'): boolean;
  getInventory?(): Promise<Inventory>;
  equipItem?(input: { target: string; slot: string; itemId: string | null }): Promise<EquipAnswer>;
  sessionState?(): { status: string };
}

/** The two answers of `init` that are new with it. */
export interface ItemsInit {
  worn?: unknown;
  account?: { matureOk?: unknown };
}

export const itemsSdk = (sdk: HubSdk): ItemsSdk => sdk as unknown as ItemsSdk;
export const itemsInit = (init: InitResult | null): ItemsInit => (init ?? {}) as unknown as ItemsInit;

const ID = /^[a-z0-9_]{1,48}$/;

/** Slot to item id, from an answer nobody has checked. Anything else in it is dropped. */
export function readLook(value: unknown): Look {
  const out: Record<string, string> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [slot, id] of Object.entries(value)) {
    if (ID.test(slot) && typeof id === 'string' && ID.test(id)) out[slot] = id;
  }
  return out;
}

/** How `target` uses the item now, or null: no use there, or a perk while the player is in `competitive` play. */
export function usableHere(def: ItemDef | undefined, target: string, competitive: boolean): ItemUse | null {
  const use = def?.uses[target];
  return use && !(competitive && use.kind === 'perk') ? use : null;
}
