import { describe, expect, it } from 'vitest';
import * as sdk from '@metaverse/hub-sdk';
import type { KeyValue, ProgressCloud } from '@metaverse/hub-sdk';
import { Campaign } from './Campaign';
import { BOSSES } from './levels';
import { PROGRESS_KEY } from './progress';
import { STORY_STORAGE_KEY, StoryState, emptyStory, mergeStory, normalizeStory } from './storyState';

// Two tabs of one browser (SD-04). Neither gets the other's `storage` event unless the test says so:
// a tab must not undo the other's save even then.

const disk = (seed: Record<string, string> = {}): KeyValue & { values: Map<string, string> } => {
  const values = new Map(Object.entries(seed));
  return { values, getItem: (k) => values.get(k) ?? null, setItem: (k, v) => void values.set(k, v), removeItem: (k) => void values.delete(k) };
};
const cloud: ProgressCloud = {
  loadSave: async () => ({ data: null, updatedAt: 0 }),
  writeSave: async (data) => ({ data, updatedAt: 1 }),
};
const tab = (storage: KeyValue | null) => new Campaign({ storage, pushDelayMs: 0 });
const win = (c: Campaign, fights: number) => {
  for (let i = 0; i < fights; i++) {
    expect(c.recordWin()).toBe(c.isLast ? 'complete' : 'next');
    c.advance();
  }
};

describe('story flags in two tabs', () => {
  it('a tab opened earlier keeps what the other tab saved', () => {
    const d = disk();
    const a = new StoryState(d), b = new StoryState(d);
    a.markChannel();
    a.markPitch('sahil');
    a.beginConnect('sahil', true);
    a.buy();
    b.markPitch('obama');
    b.sipOasis();
    const saved = new StoryState(d).data;
    expect(saved).toMatchObject({ channelChangedSeen: true, paidInFull: true, endingSeen: true, shopWaiting: false });
    expect(saved.items).toMatchObject({ computer: true, floydRug: true, oasisSips: 1 });
    expect(saved.refused.sahilRemote).toBe(true);
    expect(saved.seenPitch).toEqual(['sahil', 'obama']);
    expect(saved.remote).toBe(a.data.remote);
  });

  it('leaving the shop in one tab does not reopen it after the other tab bought', () => {
    const d = disk();
    const a = new StoryState(d), b = new StoryState(d);
    b.deferShop();
    a.buy();
    b.deferShop();
    expect(new StoryState(d).data).toMatchObject({ paidInFull: true, shopWaiting: false });
  });

  it('refresh shows the other tab its flags, so nothing replays or is granted twice', () => {
    const d = disk();
    const a = new StoryState(d), b = new StoryState(d);
    a.markChannel();
    a.beginConnect('sahil', true);
    expect(b.watches(STORY_STORAGE_KEY)).toBe(true);
    expect(b.watches(PROGRESS_KEY)).toBe(false);
    b.refresh();
    expect(b.data.channelChangedSeen).toBe(true);
    expect(b.beginConnect('sahil', true)).toBe(false);
  });

  it('merges every field, in any order, and an old save loads as it was', () => {
    const full = normalizeStory(JSON.parse(JSON.stringify(emptyStory(), (_k, v) => (v === false ? true : v === 0 ? 2 : v))));
    full.shopWaiting = false;
    full.remote = 4;
    full.seenPitch = ['sahil'];
    expect(mergeStory(full, emptyStory())).toEqual(full);
    expect(mergeStory(emptyStory(), full)).toEqual(full);
    const old = JSON.stringify({ channelChangedSeen: true, seenPitch: ['sahil'], remote: 1 });
    expect(new StoryState(disk({ [STORY_STORAGE_KEY]: old })).data).toEqual({ ...emptyStory(), channelChangedSeen: true, seenPitch: ['sahil'], remote: 1 });
  });

  it('keeps the flags for the session when storage throws', () => {
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    const s = new StoryState(blocked);
    s.markChannel();
    s.markPitch('sahil');
    expect(s.data).toMatchObject({ channelChangedSeen: true, seenPitch: ['sahil'] });
  });
});

describe('gauntlet run in two tabs', () => {
  it('a win in a tab that is behind does not pull the run back', () => {
    const d = disk();
    const a = tab(d), b = tab(d);
    win(a, 2);
    win(b, 1);
    expect(tab(d).saved.next).toBe(2);
    expect(b.saved.next).toBe(2);
  });

  it('New Gauntlet still starts over, and its wins count from there', () => {
    const d = disk();
    const a = tab(d), b = tab(d);
    a.startNew();
    win(a, 3);
    b.startNew();
    expect(tab(d).saved.next).toBe(0);
    win(b, 1);
    expect(tab(d).saved.next).toBe(1);
  });

  it('a win in the replaced run is saved but does not move the new run', () => {
    const d = disk();
    const a = tab(d), b = tab(d);
    a.startNew();
    win(a, 2);
    b.startNew();
    a.refresh(); // the storage event
    expect(a.continuesSave).toBe(true);
    expect(a.recordWin()).toBe('next');
    expect(a.lastLearned).toBe(BOSSES[2].reward);
    expect(tab(d).saved.next).toBe(0);
    expect(tab(d).unlocked).toContain(BOSSES[2].reward);
    a.advance();
    win(a, BOSSES.length - 3);
    win(b, 1);
    expect(tab(d).saved).toMatchObject({ next: 1, clears: 1 });
  });

  it('finishing the gauntlet resets the run, and a tab left behind does not bring it back', () => {
    const d = disk();
    const a = tab(d);
    a.startNew();
    win(a, 1);
    const b = tab(d);
    b.resume();
    win(a, BOSSES.length - 1);
    expect(tab(d).saved).toMatchObject({ next: 0, clears: 1 });
    win(b, 1);
    expect(tab(d).saved).toMatchObject({ next: 0, clears: 1 });
    expect(tab(d).canContinue).toBe(false);
  });

  it('a god-mode win still puts the run ahead of the save', () => {
    const d = disk();
    const a = tab(d);
    a.startNew();
    a.advance(); // App skips recordWin in god mode
    expect(a.continuesSave).toBe(false);
    expect(a.recordWin()).toBe('unsaved');
    expect(tab(d).saved.next).toBe(0);
    expect(tab(d).unlocked).toEqual([]);
  });

  it('keeps each account and the browser on their own run', async () => {
    const d = disk();
    const device = tab(d), alice = tab(d), bob = tab(d);
    device.startNew();
    win(device, 1);
    await alice.attach(cloud, 'alice');
    await bob.attach(cloud, 'bob');
    alice.startNew();
    win(alice, 3);
    bob.startNew();
    win(bob, 2);
    expect(tab(d).saved.next).toBe(1);
    for (const [id, next] of [['alice', 3], ['bob', 2]] as const) {
      const c = tab(d);
      await c.attach(cloud, id);
      expect(c.saved.next).toBe(next);
      expect(c.unlocked).toHaveLength(next);
    }
  });

  it('a win while the account is pending never pulls its run back; a New Gauntlet replaces it', async () => {
    const d = disk({ [`${PROGRESS_KEY}-run@alice`]: '3' });
    const won = tab(d);
    won.hold();
    win(won, 1);
    await won.attach(cloud, 'alice');
    expect(won.saved.next).toBe(3);
    const fresh = tab(d);
    fresh.hold();
    fresh.startNew();
    win(fresh, 1);
    await fresh.attach(cloud, 'alice');
    expect(fresh.saved.next).toBe(1);
  });

  it('loads a run saved before runs were numbered, and stays readable by that build', () => {
    const d = disk({ [`${PROGRESS_KEY}-run`]: '2' });
    const c = tab(d);
    expect(c.saved.next).toBe(2);
    c.resume();
    win(c, 1);
    expect(d.values.get(`${PROGRESS_KEY}-run`)).toBe('3');
  });

  // Needs the import of hub SDK 0.17.0: skipped until that is vendored.
  it.skipIf(!('IMPORT_TEXT' in sdk))('adding this browser\'s progress in one tab moves no run and undoes nothing in the others', async () => {
    let saved: Record<string, unknown> | null = null, writes = 0, decision: 'imported' | null = null;
    const hub = {
      loadSave: async () => ({ data: saved, updatedAt: writes }),
      writeSave: async (data: Record<string, unknown>) => ({ data: (saved = data), updatedAt: ++writes }),
      importStatus: async () => ({ decision, accountName: 'Alice' }),
      recordImport: async (d: 'imported') => void (decision = d),
    };
    const d = disk();
    const device = tab(d);
    device.startNew();
    win(device, 3);
    const a = tab(d), b = tab(d);
    await a.attach(hub, 'alice');
    a.startNew();
    win(a, 1);
    await a.flush();
    await b.attach(hub, 'alice');
    b.resume();
    // The question is up in one tab. The other one wins, and so does a page without an account.
    const offer = (await a.importOffer())!;
    expect(offer.summary).toEqual(['2 spells', '3 characters']); // the double fight is two characters
    win(b, 1);
    win(device, 1);
    expect(await offer.accept()).toBe('imported');
    win(b, 1);
    await b.flush();
    // The account: its own run, and what the question named. The fourth win came after it and stays here.
    const later = tab(d);
    await later.attach(hub, 'alice');
    expect(later.saved.next).toBe(3);
    expect(later.unlocked).toEqual(BOSSES.slice(0, 3).map((boss) => boss.reward));
    expect(await later.importOffer()).toBeNull();
    // This browser: its own run and progress, as before.
    expect(tab(d).saved.next).toBe(4);
    expect(tab(d).unlocked).toHaveLength(4);
  });

  it('plays on in memory when storage is missing or full', () => {
    const full: KeyValue = { getItem: (k) => (k.endsWith('-run') ? '1' : null), setItem: () => { throw new Error('full'); }, removeItem: () => {} };
    for (const storage of [null, full]) {
      const c = tab(storage);
      c.startNew();
      win(c, 2);
      expect(c.saved.next).toBe(2);
      c.startNew();
      expect(c.saved.next).toBe(0);
    }
  });
});
