/**
 * Story flags for the Boss Gauntlet. Kept on this browser under `arcane-duel-story`, not in the
 * hub progress store: spells, skins and clears keep their own forward-only merge.
 *
 * Flags only move forward. An unsaved win (god mode, or a run that used it) grants nothing.
 * Another open tab may have moved them since this one read them, so every write merges with the
 * stored copy first (`mergeStory`), and a `storage` event merges the other tab's flags in.
 */
import type { StoryBossId } from './story';
import { CONNECT_SIGNAL, REMOTE_LADDER } from './story';

export const STORY_STORAGE_KEY = 'arcane-duel-story';

interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface StorySave {
  channelChangedSeen: boolean;
  gauntletStoryActive: boolean;
  paidInFull: boolean;
  /** The player saw the terminal and left without buying. The shop stays on the main menu. */
  shopWaiting: boolean;
  /** The Paid in Full sermon has played once. Later clears do not replay it. */
  endingSeen: boolean;
  /** Index into REMOTE_LADDER, or -1 before the opening. */
  remote: number;
  voiceTrenchRecognized: boolean;
  refused: {
    sahilRemote: boolean;
    obamaPork: boolean;
    midgetJustBecause: boolean;
    broccoliDonation: boolean;
    glowieSeizure: boolean;
    tinubuSoul: boolean;
  };
  items: {
    floydRug: boolean;
    /** 0 none, 1 picked up, 3 looked at closely. */
    floydRugUnravel: number;
    bundlerChatLog: boolean;
    redactedBrief: boolean;
    timeSpiritPotion: boolean;
    computer: boolean;
    oasisSips: number;
    oasisName: boolean;
    verseSlip: boolean;
    restockStamp: boolean;
    staffMemory: boolean;
  };
  seenPitch: string[];
  seenConnect: string[];
  seenSide: string[];
  pauseRemoteSeen: boolean;
  quickCadenceSeen: boolean;
  skinQuips: string[];
}

const emptyRefused = (): StorySave['refused'] => ({
  sahilRemote: false,
  obamaPork: false,
  midgetJustBecause: false,
  broccoliDonation: false,
  glowieSeizure: false,
  tinubuSoul: false,
});

const emptyItems = (): StorySave['items'] => ({
  floydRug: false,
  floydRugUnravel: 0,
  bundlerChatLog: false,
  redactedBrief: false,
  timeSpiritPotion: false,
  computer: false,
  oasisSips: 0,
  oasisName: false,
  verseSlip: false,
  restockStamp: false,
  staffMemory: false,
});

export function emptyStory(): StorySave {
  return {
    channelChangedSeen: false,
    gauntletStoryActive: false,
    paidInFull: false,
    shopWaiting: false,
    endingSeen: false,
    remote: -1,
    voiceTrenchRecognized: false,
    refused: emptyRefused(),
    items: emptyItems(),
    seenPitch: [],
    seenConnect: [],
    seenSide: [],
    pauseRemoteSeen: false,
    quickCadenceSeen: false,
    skinQuips: [],
  };
}

const flag = (v: unknown) => v === true;
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const clamp = (n: unknown, max: number) => {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.min(max, Math.floor(v));
};

export function normalizeStory(raw: unknown): StorySave {
  const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const refused = data.refused && typeof data.refused === 'object' ? (data.refused as Record<string, unknown>) : {};
  const items = data.items && typeof data.items === 'object' ? (data.items as Record<string, unknown>) : {};
  const remote = Number(data.remote);
  return {
    channelChangedSeen: flag(data.channelChangedSeen),
    gauntletStoryActive: flag(data.gauntletStoryActive),
    paidInFull: flag(data.paidInFull),
    shopWaiting: flag(data.shopWaiting),
    endingSeen: flag(data.endingSeen),
    remote: Number.isFinite(remote) ? Math.max(-1, Math.min(REMOTE_LADDER.length - 1, Math.floor(remote))) : -1,
    voiceTrenchRecognized: flag(data.voiceTrenchRecognized),
    refused: {
      sahilRemote: flag(refused.sahilRemote),
      obamaPork: flag(refused.obamaPork),
      midgetJustBecause: flag(refused.midgetJustBecause),
      broccoliDonation: flag(refused.broccoliDonation),
      glowieSeizure: flag(refused.glowieSeizure),
      tinubuSoul: flag(refused.tinubuSoul),
    },
    items: {
      floydRug: flag(items.floydRug),
      floydRugUnravel: clamp(items.floydRugUnravel, 3),
      bundlerChatLog: flag(items.bundlerChatLog),
      redactedBrief: flag(items.redactedBrief),
      timeSpiritPotion: flag(items.timeSpiritPotion),
      computer: flag(items.computer),
      oasisSips: clamp(items.oasisSips, 3),
      oasisName: flag(items.oasisName),
      verseSlip: flag(items.verseSlip),
      restockStamp: flag(items.restockStamp),
      staffMemory: flag(items.staffMemory),
    },
    seenPitch: list(data.seenPitch),
    seenConnect: list(data.seenConnect),
    seenSide: list(data.seenSide),
    pauseRemoteSeen: flag(data.pauseRemoteSeen),
    quickCadenceSeen: flag(data.quickCadenceSeen),
    skinQuips: list(data.skinQuips),
  };
}

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];
const either = <T extends object>(a: T, b: T): T =>
  Object.fromEntries((Object.keys(a) as (keyof T)[]).map((k) => {
    const x = a[k];
    const y = b[k];
    return [k, typeof x === 'number' ? Math.max(x, y as number) : x || y];
  })) as T;

/** Two copies of the story, each flag at the furthest either has reached. */
export function mergeStory(a: StorySave, b: StorySave): StorySave {
  const paidInFull = a.paidInFull || b.paidInFull;
  return {
    channelChangedSeen: a.channelChangedSeen || b.channelChangedSeen,
    gauntletStoryActive: a.gauntletStoryActive || b.gauntletStoryActive,
    paidInFull,
    // The one flag that goes back down: buying closes the shop.
    shopWaiting: !paidInFull && (a.shopWaiting || b.shopWaiting),
    endingSeen: a.endingSeen || b.endingSeen,
    remote: Math.max(a.remote, b.remote),
    voiceTrenchRecognized: a.voiceTrenchRecognized || b.voiceTrenchRecognized,
    refused: either(a.refused, b.refused),
    items: either(a.items, b.items),
    seenPitch: union(a.seenPitch, b.seenPitch),
    seenConnect: union(a.seenConnect, b.seenConnect),
    seenSide: union(a.seenSide, b.seenSide),
    pauseRemoteSeen: a.pauseRemoteSeen || b.pauseRemoteSeen,
    quickCadenceSeen: a.quickCadenceSeen || b.quickCadenceSeen,
    skinQuips: union(a.skinQuips, b.skinQuips),
  };
}

function defaultStorage(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export class StoryState {
  private save: StorySave;
  private readonly storage: Store | null;
  constructor(storage?: Store | null, private readonly key = STORY_STORAGE_KEY) {
    this.storage = storage === undefined ? defaultStorage() : storage;
    this.save = this.read();
    // The browser's own copy: follow the other tabs, so a scene one of them played does not play again.
    if (storage === undefined && typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (this.watches(e.key)) this.refresh();
      });
    }
  }

  get data(): StorySave {
    return this.save;
  }

  private read(): StorySave {
    if (!this.storage) return emptyStory();
    try {
      const raw = this.storage.getItem(this.key);
      return normalizeStory(raw ? JSON.parse(raw) : null);
    } catch {
      return emptyStory();
    }
  }

  /** Another tab saved the story: merge it in. */
  refresh(): void {
    this.save = mergeStory(this.read(), this.save);
  }

  /** True when a `storage` event with this key changes the story. */
  watches(key: string | null): boolean {
    return key === this.key;
  }

  private write(): void {
    if (!this.storage) return;
    this.refresh();
    try {
      this.storage.setItem(this.key, JSON.stringify(this.save));
    } catch {
      // Private mode: the flags last for this session only.
    }
  }

  private bumpRemote(index: number): void {
    if (index > this.save.remote) this.save.remote = index;
  }

  private add(list: string[], id: string): boolean {
    if (list.includes(id)) return false;
    list.push(id);
    return true;
  }

  /** First New Gauntlet. Skip and finish both call this. */
  markChannel(): void {
    this.save.channelChangedSeen = true;
    this.save.gauntletStoryActive = true;
    this.bumpRemote(0);
    this.write();
  }

  pitchSeen(bossId: string): boolean {
    return this.save.seenPitch.includes(bossId);
  }

  markPitch(bossId: string): void {
    if (!this.add(this.save.seenPitch, bossId)) return;
    this.save.gauntletStoryActive = true;
    this.write();
  }

  /**
   * A saved gauntlet win. Returns true when the connective should play.
   * Unsaved wins, repeats, and a finished story grant nothing and play nothing.
   */
  beginConnect(bossId: string, saved: boolean): boolean {
    if (!saved || this.save.paidInFull || this.save.seenConnect.includes(bossId)) return false;
    if (!(bossId in CONNECT_SIGNAL)) return false;
    const id = bossId as StoryBossId;
    this.save.seenConnect.push(id);
    this.bumpRemote(CONNECT_SIGNAL[id]);
    const r = this.save.refused;
    const items = this.save.items;
    if (id === 'sahil') {
      r.sahilRemote = true;
      items.floydRug = true;
      if (items.floydRugUnravel < 1) items.floydRugUnravel = 1;
    } else if (id === 'obama') {
      r.obamaPork = true;
      r.midgetJustBecause = true;
    } else if (id === 'broccoli') {
      r.broccoliDonation = true;
      items.bundlerChatLog = true;
      this.save.voiceTrenchRecognized = true;
    } else if (id === 'agent') {
      r.glowieSeizure = true;
      items.redactedBrief = true;
    } else if (id === 'tinubu') {
      r.tinubuSoul = true;
      items.timeSpiritPotion = true;
    }
    this.write();
    return true;
  }

  /** Look closer on a connective. The item from the connective is already held. */
  inspect(sideId: string): void {
    if (!this.add(this.save.seenSide, sideId)) return;
    if (sideId === 'sq-1') this.save.items.floydRugUnravel = 3;
    if (sideId === 'sq-3') this.save.items.bundlerChatLog = true;
    if (sideId === 'sq-4') this.save.items.redactedBrief = true;
    this.write();
  }

  sideSeen(sideId: string): boolean {
    return this.save.seenSide.includes(sideId);
  }

  /** Buy the computer. The pull is the ending, not a second shop. */
  buy(): void {
    this.save.paidInFull = true;
    this.save.shopWaiting = false;
    this.save.endingSeen = true;
    this.save.items.computer = true;
    this.save.voiceTrenchRecognized = true;
    this.bumpRemote(REMOTE_LADDER.length - 1);
    this.write();
  }

  /** Leave the terminal up. Does not sell a computer. */
  deferShop(): void {
    this.save.shopWaiting = true;
    this.save.endingSeen = true;
    this.write();
  }

  /** A third drink of the oasis names it. Returns true on that sip only. */
  sipOasis(): boolean {
    if (this.save.items.oasisName || this.save.items.oasisSips >= 3) return false;
    this.save.items.oasisSips += 1;
    const granted = this.save.items.oasisSips >= 3;
    if (granted) this.save.items.oasisName = true;
    this.write();
    return granted;
  }

  /** First successful exchange. */
  noteExchange(): boolean {
    if (this.save.items.verseSlip) return false;
    this.save.items.verseSlip = true;
    this.add(this.save.seenSide, 'sq-7');
    this.write();
    return true;
  }

  /** First relic staff, once the gauntlet story is active. */
  noteStaff(): boolean {
    if (!this.save.gauntletStoryActive || this.save.items.staffMemory) return false;
    this.save.items.staffMemory = true;
    this.add(this.save.seenSide, 'sq-8');
    this.write();
    return true;
  }

  noteQuick(): boolean {
    if (this.save.quickCadenceSeen) return false;
    this.save.quickCadenceSeen = true;
    this.add(this.save.seenSide, 'sq-5');
    this.write();
    return true;
  }

  noteSkin(skinId: string): boolean {
    if (!this.save.paidInFull || this.save.skinQuips.includes(skinId)) return false;
    this.save.skinQuips.push(skinId);
    this.add(this.save.seenSide, 'pg-6');
    this.write();
    return true;
  }

  noteRestock(): boolean {
    if (!this.save.paidInFull || this.save.items.restockStamp) return false;
    this.save.items.restockStamp = true;
    this.add(this.save.seenSide, 'pg-1');
    this.write();
    return true;
  }

  notePauseRemote(): boolean {
    if (this.save.pauseRemoteSeen || !this.save.gauntletStoryActive || this.save.paidInFull) return false;
    this.save.pauseRemoteSeen = true;
    this.write();
    return true;
  }
}
