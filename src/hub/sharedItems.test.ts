// @vitest-environment happy-dom
import { createHubSdk, equipText, ITEM_TEXT, type EquipResponse, type HubSdk, type InitResult, type Inventory, type ItemDef, type WornRow } from '@metaverse/hub-sdk';
import { createMockHub, type MockHub } from '@metaverse/hub-sdk/mock';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Menus, loadSettings, type MenuHandlers } from '../ui/Menus';
import { SharedItems, SLOT_BOLT, SLOT_STAFF, SLOT_TITLE } from './sharedItems';

type Slots = Record<string, string | null>;

const def = (id: string, name: string, sort: number, uses: ItemDef['uses'], more: Partial<ItemDef> = {}): ItemDef =>
  ({ id, name, type: 'wearable', sourceGame: 'hub', howTo: `How to get ${name}.`, art: {}, uses, maxQty: 1, accountBound: true, mature: false, signedInOnly: false, status: 'live', sort, ...more });
const look = (slot: string, text: string) => ({ slot, kind: 'look' as const, text });
const row = (target: WornRow['target'], slots: Slots): WornRow => ({ target, slots, seq: 0, updatedAt: 0 });

/** Rows as the hub's catalog has them, and some that must not be listed. */
const CATALOG = [
  def('arc_the_remote', 'The Remote', 270, { hub: look('held', 'In your hand.'), sproto: look('bolt', 'Your bolts look like TV static.') }),
  def('marina_anchor', 'Marina Anchor', 160, { sproto: look('staff_look', 'Your staff looks like the Anchor.') }),
  def('pb_gavel', 'The Gavel', 220, { sproto: look('staff_look', 'Your staff looks like the Gavel.') }, { mature: true }),
  def('fighter_duelist_title', 'Duelist', 260, { hub: look('title', 'Under your name.') }),
  def('duel_warlock_robe', 'Warlock Robe', 230, { hub: look('body', 'A robe.'), 'sproto-open-world': look('body', 'A robe.') }),
  def('tinubu_crown', "Archmage's Crown", 10, { hub: look('head', 'A crown.') }),
  def('next_staff', 'Next Staff', 5, { sproto: look('staff_look', 'Not out yet.') }, { status: 'unreleased' }),
  def('old_staff', 'Old Staff', 6, { sproto: look('staff_look', 'Gone.') }, { status: 'retired' }),
];

/** A hub that keeps to docs/contracts/items-rewards.md of the hub repo, as far as Duel asks it. */
class PretendHub {
  owned = ['marina_anchor', 'arc_the_remote', 'pb_gavel', 'fighter_duelist_title', 'duel_warlock_robe'];
  slots: Slots = {};
  /** What the plaza row adds here: The Remote in the hand is also the bolt, and the title. */
  plaza: Record<string, string> = {};
  matureOk: unknown = false;
  catalog = CATALOG;
  status = 'live';
  asked = 0;
  /** Set: the next answers of `getInventory` and `equipItem`. */
  onGet: (() => unknown) | null = null;
  onEquip: ((slot: string, id: string | null) => unknown) | null = null;

  private shown(): Record<string, string> {
    const out: Record<string, string> = { ...this.plaza };
    for (const [slot, id] of Object.entries(this.slots)) {
      if (id) out[slot] = id;
      else delete out[slot];
    }
    return out;
  }

  save(slot: string, id: string | null): EquipResponse {
    this.slots = { ...this.slots, [slot]: id };
    return { ok: true, v: 1, ...row('sproto', this.slots) };
  }

  inventory(): Inventory {
    return {
      catalogVersion: 'test',
      defs: new Map(this.catalog.map((d) => [d.id, d])),
      targetNames: { hub: 'the plaza', 'sproto-open-world': 'Sproto Open World', sproto: 'Sproto Duel' },
      matureOk: this.matureOk as boolean,
      items: this.owned.map((id) => ({ id, qty: 1, acquiredAt: null, from: 'event' })),
      worn: { hub: row('hub', {}), game: row('sproto', this.slots) },
      shown: this.shown(),
    };
  }

  readonly sdk = {
    supports: (feature: string) => feature === 'items.v1',
    sessionState: () => ({ status: this.status }),
    getInventory: async () => {
      this.asked++;
      return this.onGet ? this.onGet() : this.inventory();
    },
    equipItem: async ({ slot, itemId }: { slot: string; itemId: string | null }) => (this.onEquip ? this.onEquip(slot, itemId) : this.save(slot, itemId)),
  };

  /** The page after `init`. */
  visit(): SharedItems {
    const init = { playerId: 'p', worn: this.shown(), account: { matureOk: this.matureOk } } as unknown as InitResult;
    return new SharedItems({ connected: true, init, sdk: this.sdk as unknown as HubSdk });
  }

  async opened(): Promise<SharedItems> {
    const items = this.visit();
    await items.load();
    return items;
  }
}

const later = () => {
  let done!: () => void;
  const wait = new Promise<void>((resolve) => { done = resolve; });
  return { wait, done };
};
const coded = (code: string) => Object.assign(new Error(code), { code });
const status = (items: SharedItems) => Object.fromEntries((items.view().rows ?? []).map((r) => [r.id, r.status]));
const rowOf = (items: SharedItems, id: string) => items.view().rows!.find((r) => r.id === id)!;
const NOTHING = { staff: null, bolt: null };

afterEach(() => vi.restoreAllMocks());

describe('what is worn', () => {
  it('comes with init, before and without the inventory', () => {
    const hub = new PretendHub();
    hub.slots = { [SLOT_STAFF]: 'marina_anchor' };
    hub.plaza = { [SLOT_BOLT]: 'arc_the_remote' };
    expect(hub.visit().look(false)).toEqual({ staff: 'marina_anchor', bolt: 'static' });
    expect(hub.asked).toBe(0);
  });

  it('is nothing without a hub session, and there are no items on a hub that has none', () => {
    const init = { worn: { [SLOT_STAFF]: 'marina_anchor' } } as unknown as InitResult;
    const hub = new PretendHub();
    const alone = new SharedItems({ connected: false, init, sdk: hub.sdk as unknown as HubSdk });
    expect([alone.look(false), alone.available]).toEqual([NOTHING, false]);
    const old = new SharedItems({ connected: true, init: { playerId: 'p' } as InitResult, sdk: { ...hub.sdk, supports: () => false } as unknown as HubSdk });
    expect([old.look(false), old.available, old.title]).toEqual([NOTHING, false, '']);
    expect(hub.visit().available).toBe(true);
  });

  it('looks stay on in ranked, Local Versus and Online Duel; a perk does not', async () => {
    const hub = new PretendHub();
    hub.slots = { [SLOT_STAFF]: 'marina_anchor', [SLOT_BOLT]: 'arc_the_remote' };
    const items = await hub.opened();
    expect(items.look(true)).toEqual({ staff: 'marina_anchor', bolt: 'static' });
    hub.catalog = CATALOG.map((d) => (d.id === 'marina_anchor' ? { ...d, uses: { sproto: { slot: SLOT_STAFF, kind: 'perk', text: 'Stronger.' } } } : d));
    await items.load();
    expect(items.look(true)).toEqual({ staff: null, bolt: 'static' });
    expect(items.look(false).staff).toBe('marina_anchor');
  });

  it('the Gavel is 18+: drawn and listed only after a clear yes', async () => {
    const hub = new PretendHub();
    hub.slots = { [SLOT_STAFF]: 'pb_gavel' };
    for (const answer of [false, undefined, 'yes', 1]) {
      hub.matureOk = answer;
      expect(hub.visit().look(false).staff).toBeNull();
      const items = await hub.opened();
      expect(items.look(false).staff).toBeNull();
      expect(status(items)).not.toHaveProperty('pb_gavel');
    }
    hub.matureOk = true;
    expect(hub.visit().look(false).staff).toBe('pb_gavel');
    expect(status(await hub.opened())).toMatchObject({ pb_gavel: 'worn' });
  });

  it('an item this build cannot draw leaves the staff and the bolts as they are, and its row says so', async () => {
    const hub = new PretendHub();
    hub.catalog = [...CATALOG, def('new_staff', 'New Staff', 1, { sproto: look(SLOT_STAFF, 'New.') })];
    hub.owned.push('new_staff');
    hub.slots = { [SLOT_STAFF]: 'new_staff', [SLOT_BOLT]: 'constructor' };
    const items = await hub.opened();
    expect([hub.visit().look(false), items.look(false)]).toEqual([NOTHING, NOTHING]);
    expect(rowOf(items, 'new_staff').line).toBe('This version of the game cannot show it yet.');
  });

  it('a title is shown once its name is here, and only a title', async () => {
    const hub = new PretendHub();
    hub.plaza = { [SLOT_TITLE]: 'fighter_duelist_title' };
    const items = hub.visit();
    expect([items.title, items.titleUnknown]).toEqual(['', true]);
    await items.load();
    expect([items.title, items.titleUnknown]).toEqual(['Duelist', false]);
    hub.plaza = { [SLOT_TITLE]: 'marina_anchor' };
    await items.load();
    expect(items.title).toBe('');
    expect(new PretendHub().visit().titleUnknown).toBe(false);
  });
});

describe('the list', () => {
  it('has what counts here, the titles and the own reward, in the hub order', async () => {
    const hub = new PretendHub();
    hub.owned = ['marina_anchor', 'fighter_duelist_title', 'duel_warlock_robe'];
    hub.plaza = { [SLOT_TITLE]: 'fighter_duelist_title' };
    const { rows, note, retry } = (await hub.opened()).view();
    expect([note, retry]).toEqual(['', false]);
    expect(rows).toEqual([
      { id: 'marina_anchor', name: 'Marina Anchor', line: 'Your staff looks like the Anchor.', status: 'owned', can: 'wear', saving: false },
      { id: 'duel_warlock_robe', name: 'Warlock Robe', line: 'You earned it here. Use it in the plaza and Sproto Open World.', status: 'owned', can: null, saving: false },
      { id: 'fighter_duelist_title', name: 'Duelist', line: 'Shown with your name. Titles are chosen in the plaza.', status: 'worn', can: null, saving: false },
      { id: 'arc_the_remote', name: 'The Remote', line: 'How to get The Remote.', status: 'locked', can: null, saving: false },
    ]);
  });

  it('says when something else on the player hides a look', async () => {
    const items = await new PretendHub().opened();
    const lines = items.view({ bossSkin: true, thrownObject: true }).rows!.map((r) => r.line);
    expect(lines).toContain('Your staff looks like the Anchor. Your boss skin holds no staff, so it does not show now.');
    expect(lines).toContain('Your bolts look like TV static. Your staff throws a missile, so only its glow changes.');
  });

  const FAILED: [string, (hub: PretendHub) => unknown][] = [
    ['no answer', () => { throw coded('timeout'); }],
    ['an empty catalog', (hub) => ({ ...hub.inventory(), defs: new Map(), items: [] })],
    // Every account has the starters.
    ['a list without a single item of the player', (hub) => ({ ...hub.inventory(), items: [], shown: {} })],
    ['no session behind it', (hub) => ({ ...hub.inventory(), worn: { game: null }, items: [], shown: {} })],
  ];
  it.each(FAILED)('%s is a failed list, never an empty one, and the last one stays', async (_, answer) => {
    const hub = new PretendHub();
    hub.slots = { [SLOT_STAFF]: 'marina_anchor' };
    vi.spyOn(console, 'info').mockImplementation(() => {});
    hub.onGet = () => answer(hub);
    const items = await hub.opened();
    expect(items.view()).toEqual({ rows: null, loading: false, retry: true, note: ITEM_TEXT.failed });
    expect(items.look(false).staff).toBe('marina_anchor');
    hub.onGet = null;
    await items.load();
    const before = items.view().rows;
    expect(before).toHaveLength(4);
    hub.onGet = () => answer(hub);
    await items.load();
    expect(items.view()).toEqual({ rows: before, loading: false, retry: true, note: 'The hub did not answer. This is your last list.' });
    expect(items.look(false).staff).toBe('marina_anchor');
  });

  it('an ended session keeps the list and takes no presses; the menus have the sentence for it', async () => {
    const hub = new PretendHub();
    const items = await hub.opened();
    hub.status = 'ended';
    const view = items.view();
    expect([view.note, view.retry]).toEqual(['', false]);
    expect(view.rows!.map((r) => r.can)).toEqual([null, null, null, null]);
    hub.onGet = () => { throw coded('session_closed'); };
    vi.spyOn(console, 'info').mockImplementation(() => {});
    await items.load();
    expect([items.view().rows!.length, items.view().retry]).toEqual([4, false]);
  });
});

describe('putting an item on', () => {
  it('is worn once the hub has saved it, and pressing it again takes it off', async () => {
    const hub = new PretendHub();
    const items = await hub.opened();
    const changed = vi.fn();
    items.changed = changed;
    const press = items.toggle('marina_anchor');
    expect(items.look(false).staff).toBeNull();
    expect(rowOf(items, 'marina_anchor')).toMatchObject({ status: 'owned', saving: true });
    expect(await press).toBe('');
    expect(changed).toHaveBeenCalled();
    expect(items.look(false).staff).toBe('marina_anchor');
    expect(rowOf(items, 'marina_anchor')).toMatchObject({ status: 'worn', can: 'remove', saving: false });
    expect(await items.toggle('marina_anchor')).toBe('');
    expect([hub.slots, items.look(false).staff]).toEqual([{ [SLOT_STAFF]: null }, null]);
  });

  it('The Remote from the plaza can be taken off here only', async () => {
    const hub = new PretendHub();
    hub.plaza = { [SLOT_BOLT]: 'arc_the_remote', [SLOT_TITLE]: 'fighter_duelist_title' };
    const items = await hub.opened();
    expect(await items.toggle('arc_the_remote')).toBe('');
    expect([items.look(false).bolt, items.title]).toEqual([null, 'Duelist']);
    expect(hub.slots).toEqual({ [SLOT_BOLT]: null });
    expect(hub.visit().look(false).bolt).toBeNull();
  });

  it.each(['not_owned', 'bad_slot', 'stale_seq', 'no_session', 'unauthorized', 'rate_limited', 'anything_else'])('%s has the SDK\'s words, as a reason and as a thrown code, and nothing is put on', async (why) => {
    const hub = new PretendHub();
    hub.slots = { [SLOT_STAFF]: 'marina_anchor' };
    const items = await hub.opened();
    const row = { ...hub.slots };
    hub.onEquip = () => ({ ok: false, reason: why, slots: why === 'no_session' ? {} : row });
    const said = await items.toggle('arc_the_remote');
    expect(said).toBe(equipText({ ok: false, reason: why }));
    expect(said).not.toBe('');
    hub.onEquip = () => { throw coded(why); };
    expect(await items.toggle('arc_the_remote')).toBe(equipText({ code: why }));
    expect(items.look(false)).toEqual({ staff: 'marina_anchor', bolt: null });
    expect(rowOf(items, 'arc_the_remote').saving).toBe(false);
  });

  it('refused because the session is over: no words of its own, the sentence for that is on its way', async () => {
    const hub = new PretendHub();
    const items = await hub.opened();
    hub.onEquip = () => { throw coded('session_closed'); };
    expect(await items.toggle('arc_the_remote')).toBe('');
    expect(items.look(false).bolt).toBeNull();
    expect(rowOf(items, 'arc_the_remote')).toMatchObject({ status: 'owned', saving: false });
  });

  it('a refusal brings the row of the other device', async () => {
    const hub = new PretendHub();
    const items = await hub.opened();
    hub.onEquip = () => ({ ok: false, reason: 'stale_seq', slots: { [SLOT_STAFF]: 'marina_anchor' } });
    await items.toggle('arc_the_remote');
    expect(items.look(false)).toEqual({ staff: 'marina_anchor', bolt: null });
  });

  it('saved with the answer lost counts as saved', async () => {
    const hub = new PretendHub();
    const items = await hub.opened();
    hub.onEquip = (slot, id) => {
      hub.save(slot, id);
      throw coded('timeout');
    };
    expect(await items.toggle('marina_anchor')).toBe('');
    expect(items.look(false).staff).toBe('marina_anchor');
  });

  it('nothing is written on this device', async () => {
    localStorage.clear();
    const hub = new PretendHub();
    const items = await hub.opened();
    await items.toggle('marina_anchor');
    await items.toggle('arc_the_remote');
    expect(localStorage.length).toBe(0);
  });
});

describe('the Items screen, opened while something is under way', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const screen = () => ({
    note: document.querySelector('.items-note')!.textContent,
    rows: Object.fromEntries([...document.querySelectorAll<HTMLElement>('[data-item]')].map((b) => [b.dataset.item, b.textContent])),
  });
  function menus(items: SharedItems): Menus {
    document.body.innerHTML = '<div></div>';
    const handlers = { uiSound: () => {}, hubStatus: () => ({ connected: true, balance: 0, ticketsCapLeft: 0, error: null }), staffRack: () => ({ owned: [], selected: '', ranked: false }), items: () => items };
    return new Menus(document.body.firstElementChild as HTMLElement, loadSettings(), handlers as unknown as MenuHandlers);
  }

  it('shows the list that the title was already waiting for', async () => {
    const hub = new PretendHub();
    hub.plaza = { [SLOT_TITLE]: 'fighter_duelist_title' };
    const { wait, done } = later();
    hub.onGet = () => wait.then(() => hub.inventory());
    const items = hub.visit();
    void items.load();
    menus(items).showItems();
    await settle();
    expect(screen()).toEqual({ note: ITEM_TEXT.loading, rows: {} });
    done();
    await settle();
    expect(screen().note).toBe('');
    expect(screen().rows).toHaveProperty('marina_anchor');
    expect(hub.asked).toBe(1);
  });

  it('shows what became of a change that was still being saved when the player left and came back', async () => {
    const hub = new PretendHub();
    const items = hub.visit();
    const m = menus(items);
    m.showItems();
    await settle();
    const { wait, done } = later();
    hub.onEquip = (slot, id) => wait.then(() => hub.save(slot, id));
    document.querySelector<HTMLElement>('[data-item="marina_anchor"]')!.click();
    m.showMain();
    m.showItems();
    await settle();
    expect(screen().rows.marina_anchor).toContain('Saving');
    done();
    await settle();
    expect(screen().rows.marina_anchor).not.toContain('Saving');
    expect(rowOf(items, 'marina_anchor').status).toBe('worn');
  });
});

describe("against the SDK's own mock hub", () => {
  async function visit(hub: MockHub): Promise<{ items: SharedItems; sdk: HubSdk }> {
    const page = hub.page('sproto', { hash: await hub.enter('sproto') });
    const sdk = createHubSdk(page.env);
    const init = await sdk.init('sproto');
    return { items: new SharedItems({ connected: true, init, sdk }), sdk };
  }

  it('wears the Anchor and The Remote, and has them on the next visit', async () => {
    const hub = createMockHub();
    hub.player().give('marina_anchor');
    hub.player().give('arc_the_remote');
    const { items } = await visit(hub);
    expect([items.available, items.look(true)]).toEqual([true, NOTHING]);
    await items.load();
    expect(await items.toggle('marina_anchor')).toBe('');
    expect(await items.toggle('arc_the_remote')).toBe('');
    expect(items.look(true)).toEqual({ staff: 'marina_anchor', bolt: 'static' });
    expect((await visit(hub)).items.look(true)).toEqual({ staff: 'marina_anchor', bolt: 'static' });
  });

  it('lists the real catalog: the 18+ Gavel only after a yes, no other Duel items', async () => {
    const hub = createMockHub();
    const ids = async () => {
      const { items } = await visit(hub);
      await items.load();
      return items.view().rows!.map((r) => r.id);
    };
    expect(await ids()).toEqual(['marina_anchor', 'duel_warlock_robe', 'fighter_duelist_title', 'arc_the_remote']);
    hub.player().matureOk = true;
    expect(await ids()).toEqual(['marina_anchor', 'pb_gavel', 'duel_warlock_robe', 'fighter_duelist_title', 'arc_the_remote']);
  });

  it('The Remote and the title worn in the plaza count here', async () => {
    const hub = createMockHub();
    for (const id of ['arc_the_remote', 'fighter_duelist_title']) hub.player().give(id);
    await hub.plaza().rpc('loadout.equip', { v: 1, target: 'hub', slot: 'held', itemId: 'arc_the_remote', seq: 1 });
    await hub.plaza().rpc('loadout.equip', { v: 1, target: 'hub', slot: 'title', itemId: 'fighter_duelist_title', seq: 2 });
    const { items } = await visit(hub);
    expect(items.look(false).bolt).toBe('static');
    await items.load();
    expect(items.title).toBe('Duelist');
    expect(await items.toggle('arc_the_remote')).toBe('');
    expect([items.look(false).bolt, items.title]).toEqual([null, 'Duelist']);
  });

  it('a slow answer from before a change does not undo it', async () => {
    const hub = createMockHub();
    hub.player().give('marina_anchor');
    const page = hub.page('sproto', { hash: await hub.enter('sproto') });
    const client = page.env.client!;
    const read = later(), sent = later();
    let slow = false;
    const rpc: typeof client.rpc = async (id, ...rest) => {
      const answer = await client.rpc(id, ...rest);
      if (slow && id === 'inventory.get') {
        slow = false;
        read.done();
        await sent.wait;
      }
      return answer as never;
    };
    const sdk = createHubSdk({ ...page.env, client: { ...client, rpc } });
    const items = new SharedItems({ connected: true, init: await sdk.init('sproto'), sdk });
    await items.load();
    slow = true;
    const list = items.load();
    await read.wait;
    const change = items.toggle('marina_anchor');
    // The hub has the change before its older answer gets here.
    await vi.waitFor(() => expect(hub.calls('loadout.equip')).toHaveLength(1));
    sent.done();
    expect(await change).toBe('');
    await list;
    expect(items.look(false).staff).toBe('marina_anchor');
    expect(rowOf(items, 'marina_anchor').status).toBe('worn');
  });

  it('a lost answer, a refusal and an ended session', async () => {
    const hub = createMockHub();
    hub.player().give('marina_anchor');
    hub.player().give('arc_the_remote');
    const { items, sdk } = await visit(hub);
    await items.load();
    hub.fail('loadout.equip', 'lost_answer');
    expect(await items.toggle('marina_anchor')).toBe('');
    hub.fail('loadout.equip', { error: 'rate_limited', status: 429 });
    expect(await items.toggle('arc_the_remote')).toBe(equipText({ code: 'rate_limited' }));
    await sdk.rpc!('session.close');
    expect(await items.toggle('marina_anchor')).toBe('');
    expect(sdk.sessionState!().status).toBe('ended');
    expect(items.look(false)).toEqual({ staff: 'marina_anchor', bolt: null });
    await items.load();
    expect(items.view().rows!.map((r) => r.can)).toEqual([null, null, null, null]);
  });

  it('an old hub has no items', async () => {
    const hub = createMockHub({ features: [] });
    expect((await visit(hub)).items.available).toBe(false);
  });
});
