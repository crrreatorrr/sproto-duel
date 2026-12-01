// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { BOSSES } from './levels';
import {
  CONNECT_SIGNAL,
  DEFERRED_QUESTS,
  STORY_BOSSES,
  STORY_QUESTS,
  allSpokenLines,
  calloutLine,
  connectScript,
  drinkTimeSpirit,
  forbiddenHit,
  gauntletStartLine,
  introCardLine,
  openingLines,
  pickLine,
  pitchLines,
  quickCadenceLine,
  quipsAllowed,
  resultLine,
  sellsComputer,
  skinQuip,
} from './story';
import { StoryState, emptyStory, normalizeStory } from './storyState';
import { Menus, loadSettings, type MenuHandlers } from '../ui/Menus';

const disk = () => {
  const values = new Map<string, string>();
  return {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => void values.set(k, v),
  };
};

describe('story dialogue', () => {
  it('keeps every quest from the approved document, and none of the retired credits', () => {
    expect(STORY_QUESTS).toHaveLength(69);
    expect(STORY_QUESTS.map((q) => q.id)).toEqual(expect.arrayContaining([...DEFERRED_QUESTS]));
    const hits = allSpokenLines().flatMap((l) => {
      const hit = forbiddenHit(`${l.text} ${l.cue ?? ''}`);
      return hit ? [`${hit}: ${l.text}`] : [];
    });
    expect(hits).toEqual([]);
    expect(allSpokenLines().some((l) => /egregore/i.test(l.text))).toBe(false);
    expect(allSpokenLines().some((l) => /never jeet the rug/i.test(l.text))).toBe(false);
    expect(allSpokenLines().some((l) => /hypno/i.test(l.text))).toBe(false);
  });

  it('gives each gauntlet boss a pitch, an intro hook, and a win and a loss', () => {
    for (const id of STORY_BOSSES) {
      expect(pitchLines(id).length).toBeGreaterThan(0);
      expect(introCardLine(id).length).toBeGreaterThan(0);
      expect(resultLine(id, true, () => 0)?.text).toBeTruthy();
      expect(resultLine(id, false, () => 0)?.text).toBeTruthy();
    }
    expect(BOSSES.map((b) => b.intro)).toEqual(STORY_BOSSES.map((id) => introCardLine(id)));
    expect(BOSSES.map((b) => b.intro).join(' ')).not.toMatch(/Shiller shills|\bUnknown\b/);
    expect(openingLines().some((l) => l.text.includes('borrowed'))).toBe(true);
    expect(gauntletStartLine()?.text).toMatch(/Gauntlet begins/);
    expect(calloutLine('sahil', 0, 'Carpet Sweep', () => 0)?.text).toMatch(/Sweep|sweep|PECS|mat/i);
  });

  it('picks a stable line and keeps sport modes from selling a computer', () => {
    const lines = pitchLines('sahil');
    expect(pickLine(lines, () => 0)).toBe(lines[0]);
    expect(pickLine(lines, () => 0.99)).toBe(lines[lines.length - 1]);
    expect(quipsAllowed('gauntlet')).toBe(true);
    expect(quipsAllowed('quick')).toBe(false);
    expect(quipsAllowed('versus')).toBe(false);
    expect(quipsAllowed('online')).toBe(false);
    const cadence = quickCadenceLine();
    expect(cadence).toBeTruthy();
    expect(sellsComputer(cadence!.text)).toBe(false);
    expect(skinQuip('sahil')?.text ?? '').not.toMatch(/computer/i);
    const drink = drinkTimeSpirit();
    expect(drink.opened).toBe(false);
    expect(drink.line?.text.length).toBeGreaterThan(0);
  });

  it('advances the Remote only forward, and only on a saved win', () => {
    const story = new StoryState(disk());
    expect(story.data).toEqual(emptyStory());
    story.markChannel();
    expect(story.data.channelChangedSeen).toBe(true);
    expect(story.data.remote).toBe(0);
    expect(story.beginConnect('sahil', false)).toBe(false);
    expect(story.data.items.floydRug).toBe(false);
    expect(story.beginConnect('sahil', true)).toBe(true);
    expect(story.data.remote).toBe(CONNECT_SIGNAL.sahil);
    expect(story.data.items.floydRug).toBe(true);
    expect(story.data.refused.sahilRemote).toBe(true);
    expect(story.beginConnect('sahil', true)).toBe(false);
    story.beginConnect('tinubu', true);
    expect(story.data.remote).toBe(CONNECT_SIGNAL.tinubu);
    expect(story.data.items.timeSpiritPotion).toBe(true);
    story.beginConnect('sahil', true);
    expect(story.data.remote).toBe(CONNECT_SIGNAL.tinubu);
    story.deferShop();
    expect(story.data.paidInFull).toBe(false);
    expect(story.data.items.computer).toBe(false);
    expect(story.data.shopWaiting).toBe(true);
    story.buy();
    expect(story.data.paidInFull).toBe(true);
    expect(story.data.items.computer).toBe(true);
    expect(story.data.shopWaiting).toBe(false);
    expect(story.data.remote).toBe(6);
    expect(story.beginConnect('obama', true)).toBe(false);
  });

  it('reads a broken save as empty and keeps a third oasis sip', () => {
    expect(normalizeStory(null)).toEqual(emptyStory());
    expect(normalizeStory({ remote: 99, items: { floydRugUnravel: 8 } }).remote).toBe(6);
    expect(normalizeStory({ items: { floydRugUnravel: 8 } }).items.floydRugUnravel).toBe(3);
    const story = new StoryState(disk());
    expect(story.sipOasis()).toBe(false);
    expect(story.sipOasis()).toBe(false);
    expect(story.sipOasis()).toBe(true);
    expect(story.sipOasis()).toBe(false);
    expect(story.data.items.oasisName).toBe(true);
  });

  it('puts the Remote check between Sahil and the next card', () => {
    const lines = connectScript('sahil', true).map((l) => l.text).join(' ');
    expect(lines).toMatch(/NOT A RUG/);
    expect(lines).toMatch(/MAGIC CARPET/);
    expect(connectScript('sahil', false).some((l) => l.text.includes('MAGIC CARPET'))).toBe(false);
    expect(DEFERRED_QUESTS.every((id) => (STORY_QUESTS.find((q) => q.id === id)?.sections.length ?? 0) > 0)).toBe(true);
  });
});

describe('story menus', () => {
  const handlers: MenuHandlers = {
    start: () => {},
    gauntlet: () => {},
    continueGauntlet: () => {},
    gauntletStatus: () => ({ canContinue: false, next: null, nextIndex: 0, clears: 0 }),
    resume: () => {},
    restart: () => {},
    quit: () => {},
    settingsChanged: () => {},
    godMode: () => false,
    setGodMode: () => {},
    uiSound: () => {},
    learnedSpells: () => new Set(),
    savedSpells: () => new Set(),
    forgetSpells: () => {},
    hubStatus: () => ({ connected: false, balance: null, ticketsCapLeft: null, error: null }),
    exchangeTickets: () => Promise.reject(new Error('unused')),
    exitHub: () => {},
    staffRack: () => ({ owned: [], selected: '', ranked: false }),
    selectStaff: () => {},
  };

  it('says staff on the clear screen and lets a story beat be skipped', () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const menus = new Menus(parent, loadSettings(), handlers);
    menus.showCampaignComplete({ clears: 1 }, { again() {}, menu() {} });
    expect(menus.root.textContent).toMatch(/fallen to your staff/);
    expect(menus.root.textContent).not.toMatch(/wand/);
    let skipped = false;
    menus.showStory({
      kicker: 'Test',
      title: 'Beat',
      lines: [{ speaker: 'Sahil', text: '<img src=x onerror=alert(1)>' }],
    }, { done() {}, skip() { skipped = true; } });
    expect(menus.root.querySelector('img')).toBeNull();
    expect(menus.root.querySelector('.story-line')!.textContent).toBe('<img src=x onerror=alert(1)>');
    (menus.root.querySelector('[data-act="skip"]') as HTMLButtonElement).click();
    expect(skipped).toBe(true);
  });

  it('keeps the waiting shop and the potion on the sigil menu, and the receipt keeps the wallet and the story line', async () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    let shop = 0;
    let bottle = 0;
    const menus = new Menus(parent, loadSettings(), {
      ...handlers,
      pendingShop: () => true,
      openShop: () => { shop += 1; },
      pendingBottle: () => true,
      touchBottle: () => { bottle += 1; },
      storyExchange: () => 'The first exchange.',
      hubStatus: () => ({ connected: true, balance: 70, ticketsCapLeft: 100, error: null }),
      exchangeTickets: async () => ({ ok: true, verse: 3, walletVerse: 33, ticketsLeft: 40, receiptId: 'r1' }),
    });
    menus.showMain();
    expect(menus.root.querySelector('[data-mode="gauntlet"]')).not.toBeNull();
    expect(menus.root.textContent).toContain('The terminal is still for sale');
    expect(menus.root.textContent).toContain('Buy the computer, or leave it');
    expect(menus.root.textContent).toContain('Time Spirit Potion');
    expect(menus.root.textContent).toContain('It will not open here');
    (menus.root.querySelector('[data-act="shop"]') as HTMLButtonElement).click();
    (menus.root.querySelector('[data-act="bottle"]') as HTMLButtonElement).click();
    expect(shop).toBe(1);
    expect(bottle).toBe(1);
    menus.showExchange();
    menus.root.querySelector<HTMLButtonElement>('[data-act="confirm"]')!.click();
    await Promise.resolve();
    await Promise.resolve();
    const text = menus.root.querySelector('.exchange-result')!.textContent ?? '';
    expect(text).toContain('Received 3 Verse');
    expect(text).toContain('Verse wallet: 33');
    expect(text).toContain('Tickets left: 40');
    expect(text).toContain('The first exchange.');
  });
});
