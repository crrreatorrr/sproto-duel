/**
 * What hub SDK 0.17.0 adds for one login in every game, as far as Duel uses it: signing in from the
 * game, how a session ended, adding this browser's progress to an account, and the item for a reached
 * goal. The vendored 0.16.1 has none of it, so every member is optional here and callers check for
 * it: without it there is no Sign in, no question, no robe, and the texts of before. Once 0.17.0 is
 * vendored, the SDK's own types can replace these.
 *
 * Read the module as `sdk.name` only. Passing the namespace on would keep the whole SDK in the build.
 */
import * as sdk from '@metaverse/hub-sdk';
import type { HubSdk, ProgressStore } from '@metaverse/hub-sdk';
import type { HUB_GAME_ID } from './config';

type Game = typeof HUB_GAME_ID;

export type HubSessionState =
  | { status: 'none' }
  | { status: 'live' }
  /**
   * `savesContinue`: the cloud save still works, only earning stopped. False after a sign-out.
   * `atLoad`: it was over before this page loaded, so the page plays this browser's own progress.
   */
  | { status: 'ended'; savesContinue: boolean; atLoad?: boolean };

export type SessionEnd = Pick<HubSessionState & { status: 'ended' }, 'savesContinue' | 'atLoad'>;

export interface ItemDef {
  id: string;
  name: string;
}

/** An item the hub confirmed, with the SDK's line about it: "You earned X. Use it in ...". */
export interface EarnedItem {
  def: ItemDef;
  text: string;
}

/** The members of the SDK itself. */
export interface HubSdkNext {
  signIn?(gameId: Game): void;
  sessionState?(): HubSessionState;
  onSessionState?(listener: (state: HubSessionState) => void): () => void;
  supports?(feature: string): boolean;
  getInventory?(): Promise<{ defs: ReadonlyMap<string, ItemDef>; items: readonly { id: string }[] }>;
}

export const nextSdk = (api: HubSdk): HubSdkNext => api as unknown as HubSdkNext;

/** How a game adds a browser's progress to an account (createProgressStore's `import`). */
export interface ProgressImport<T> {
  from(device: T, account: T): T | null;
  summary?(device: T, account: T): string[];
}

/** `pending`: added here, and the next visit finishes the job. `failed`: nothing changed. */
export type ImportResult = 'imported' | 'pending' | 'failed';

/** The one question an account is asked about this browser's progress. The SDK owns the rules. */
export interface ImportOffer {
  accountName: string;
  summary: string[];
  accept(): Promise<ImportResult>;
  /** "Not mine": this browser does not ask this account again. */
  decline(): Promise<void>;
}

export type ProgressStoreNext<T> = ProgressStore<T> & { importOffer?(): Promise<ImportOffer | null> };

type Init = Awaited<ReturnType<HubSdk['init']>>;

interface SdkModule {
  beginHubVisit?(gameId: Game, env: { hubUrl: string }): unknown;
  SESSION_ENDED_TEXT?: Readonly<Partial<Record<'saved' | 'device' | 'loaded', string>>>;
  IMPORT_TEXT?: { question(offer: ImportOffer): string } & Readonly<Partial<typeof IMPORT_WORDS>>;
  reportGoal?(api: HubSdk, init: Init, goal: 'sproto.gauntlet_complete'): Promise<string[]>;
  announceEarned?(api: HubSdk, init: Init, show: (item: EarnedItem) => void, granted: readonly string[]): Promise<void>;
}

/**
 * The SDK looks at how this page load began, and puts back the address a sign-in left from. Call it
 * before anything reads the address. With an SDK that cannot, nothing happens.
 */
export function beginVisit(gameId: Game, hubUrl: string): void {
  (sdk as unknown as SdkModule).beginHubVisit?.(gameId, { hubUrl });
}

/** Whether a player can sign in from this game and come back to it. */
export function canSignInHere(api: HubSdk): boolean {
  return typeof (sdk as unknown as SdkModule).beginHubVisit === 'function' && typeof nextSdk(api).signIn === 'function';
}

/**
 * The words every game shows when a session ends ('' with an SDK that has none). `saved`: the last win
 * has reached the cloud. That saves go on does not say so: the connection can be down.
 */
export function sessionEndedText(ended: SessionEnd, saved: boolean): string {
  const text = (sdk as unknown as SdkModule).SESSION_ENDED_TEXT;
  return text?.[ended.savesContinue && saved ? 'saved' : ended.atLoad ? 'loaded' : 'device'] ?? text?.device ?? '';
}

/** Duel's words about an import, for an SDK that lacks some of its own. */
const IMPORT_WORDS = {
  accept: 'Add it',
  /** On the same button while `accept` runs: the account is saved first, which can take seconds. */
  adding: 'Adding…',
  decline: 'Not mine',
  /** Only closes the question: the next visit asks again. */
  later: 'Not now',
  imported: 'It is in your account now, on every device.',
  pending: 'Added here. Your account does not have all of it yet. Your next visit finishes it.',
  failed: 'Nothing was added. We ask again on your next visit.',
};

export type ImportText = Record<'question' | 'accept' | 'adding' | 'decline' | 'later', string>;

/** The words every game shows for the import question. Plain text: it has the account's name in it. */
export function importText(offer: ImportOffer): ImportText {
  const text = (sdk as unknown as SdkModule).IMPORT_TEXT;
  const { accept, adding, decline, later } = { ...IMPORT_WORDS, ...text };
  return { question: text?.question(offer) ?? '', accept, adding, decline, later };
}

/** What became of "Add it". */
export function importResultText(result: ImportResult): string {
  return (sdk as unknown as SdkModule).IMPORT_TEXT?.[result] ?? IMPORT_WORDS[result];
}

/**
 * The items that `init` itself brought: a report that waited in the browser goes out while `init` runs,
 * so what it won is in `init.items` like an old item, and is news. The only reader of that field.
 */
export function newItems(init: Init): string[] {
  const ids = (init as { newItems?: unknown }).newItems;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
}

/** Whether this SDK can tell the hub about a reached goal. */
export function canReportGoals(): boolean {
  const m = sdk as unknown as SdkModule;
  return typeof m.reportGoal === 'function' && typeof m.announceEarned === 'function';
}

/** Tells the hub that the gauntlet was cleared. Never rejects. `[]` can mean many things (see robe.ts). */
export async function reportGauntlet(api: HubSdk, init: Init): Promise<string[]> {
  return (await (sdk as unknown as SdkModule).reportGoal?.(api, init, 'sproto.gauntlet_complete')) ?? [];
}

/**
 * Reads the inventory for `granted` and calls `show` for each one that is new to the player: not owned
 * when the page began (`init.items`), or brought by `init` itself.
 */
export async function announceEarned(api: HubSdk, init: Init, show: (item: EarnedItem) => void, granted: readonly string[]): Promise<void> {
  const fresh = newItems(init);
  const before = fresh.length ? { ...init, items: init.items?.filter((id) => !fresh.includes(id)) } : init;
  await (sdk as unknown as SdkModule).announceEarned?.(api, before, show, granted);
}
