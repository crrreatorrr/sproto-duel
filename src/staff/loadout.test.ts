import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOADOUT_STORAGE_KEY, getLoadout, getOwnedStaffs, setLoadoutAccount, setSelectedStaff, setSessionRelics } from './loadout';

function installLocalStorage(): Map<string, string> {
  const map = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  });
  return map;
}

describe('staff ownership from relics', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = installLocalStorage();
  });

  afterEach(() => {
    setSessionRelics(null);
    vi.unstubAllGlobals();
  });

  it('owns only the starter with no relics', () => {
    setSessionRelics([]);
    expect(getOwnedStaffs()).toEqual(['duel_staff_sproto']);
  });

  it("unlocks the Nobu Staff from Cone's Tip", () => {
    setSessionRelics(['cones_tip']);
    expect(getOwnedStaffs()).toEqual(['duel_staff_sproto', 'duel_staff_nobu']);
  });

  it('unlocks the Alien Ray Staff from the Breakwater Coin (Sproto Arcade, Bront beaten)', () => {
    setSessionRelics(['breakwater_coin']);
    expect(getOwnedStaffs()).toEqual(['duel_staff_sproto', 'duel_staff_alien_ray']);
    expect(setSelectedStaff('duel_staff_alien_ray')).toBe(true);
    expect(getLoadout()).toMatchObject({ staff: 'duel_staff_alien_ray', replaced: null });
  });

  it("owns the Nobu Staff and the Alien Ray Staff with Cone's Tip and the Breakwater Coin", () => {
    setSessionRelics(['cones_tip', 'breakwater_coin']);
    const owned = getOwnedStaffs();
    expect(owned).toEqual(['duel_staff_sproto', 'duel_staff_nobu', 'duel_staff_alien_ray']);
    const cached = JSON.parse(store.get(LOADOUT_STORAGE_KEY) ?? '{}') as { owned: string[] };
    expect(cached.owned).toEqual(['duel_staff_sproto', 'duel_staff_nobu', 'duel_staff_alien_ray']);
  });

  it('keeps the other relic staffs alongside the Breakwater Coin', () => {
    setSessionRelics(['hpos10i_core', 'genesis_shard', 'breakwater_coin', 'tinubu_crown']);
    expect(getOwnedStaffs()).toEqual(['duel_staff_sproto', 'duel_staff_momentum', 'duel_staff_moonward', 'duel_staff_alien_ray', 'duel_staff_fighter']);
  });

  it("unlocks Fighter's Might from the Tidebreaker Belt and lets it be equipped", () => {
    setSessionRelics(['tidebreaker_belt']);
    expect(getOwnedStaffs()).toEqual(['duel_staff_sproto', 'duel_staff_fighters_might']);
    expect(setSelectedStaff('duel_staff_fighters_might')).toBe(true);
    expect(getLoadout()).toMatchObject({ staff: 'duel_staff_fighters_might', replaced: null });
  });

  it("does not own Fighter's Might without the Tidebreaker Belt", () => {
    setSessionRelics(['hpos10i_core', 'genesis_shard', 'cones_tip', 'tinubu_crown', 'breakwater_coin']);
    expect(getOwnedStaffs()).not.toContain('duel_staff_fighters_might');
    expect(setSelectedStaff('duel_staff_fighters_might')).toBe(false);
  });

  it('unlocks Shooter with Dragon Scale and Fighter with Tinubu\'s Crown', () => {
    setSessionRelics(['dragon_scale']);
    expect(setSelectedStaff('duel_staff_shooter')).toBe(true);
    expect(setSelectedStaff('duel_staff_fighter')).toBe(false);

    setSessionRelics(['genesis_shard']);
    expect(getOwnedStaffs()).toEqual(['duel_staff_sproto', 'duel_staff_moonward']);
    expect(setSelectedStaff('duel_staff_fighter')).toBe(false);
    setSessionRelics(['tinubu_crown']);
    expect(getOwnedStaffs()).toEqual(['duel_staff_sproto', 'duel_staff_fighter']);
    expect(getLoadout()).toMatchObject({ staff: 'duel_staff_sproto', replaced: 'Shooter Staff' });
    expect(setSelectedStaff('duel_staff_fighter')).toBe(true);
  });

  it('owns every staff with every relic', () => {
    setSessionRelics(['hpos10i_core', 'genesis_shard', 'cones_tip', 'tinubu_crown', 'tidebreaker_belt', 'breakwater_coin', 'dragon_scale']);
    expect(getOwnedStaffs()).toEqual([
      'duel_staff_sproto', 'duel_staff_momentum', 'duel_staff_moonward', 'duel_staff_nobu', 'duel_staff_fighters_might',
      'duel_staff_alien_ray', 'duel_staff_shooter', 'duel_staff_fighter',
    ]);
  });

  it('drops an equipped Alien Ray Staff when the Breakwater Coin is not owned', () => {
    setSessionRelics(['breakwater_coin']);
    expect(setSelectedStaff('duel_staff_alien_ray')).toBe(true);
    setSessionRelics([]);
    expect(getLoadout()).toMatchObject({ staff: 'duel_staff_sproto', replaced: 'Alien Ray Staff' });
  });

  it('drops an equipped Nobu Staff when Cone\'s Tip is not owned', () => {
    setSessionRelics(['cones_tip']);
    expect(setSelectedStaff('duel_staff_nobu')).toBe(true);
    setSessionRelics([]);
    expect(getLoadout()).toMatchObject({ staff: 'duel_staff_sproto', replaced: 'Nobu Staff' });
  });
});

describe('loadout per hub account', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = installLocalStorage();
  });
  afterEach(() => {
    setLoadoutAccount(null);
    setSessionRelics(null);
    vi.unstubAllGlobals();
  });

  it("keeps each account's equipped staff apart from the browser's and each other's", () => {
    setSessionRelics(['cones_tip']);
    expect(setSelectedStaff('duel_staff_nobu')).toBe(true);
    setLoadoutAccount('player-a');
    // An account with no choice of its own starts from the browser's (checked against its relics).
    expect(getLoadout().staff).toBe('duel_staff_nobu');
    expect(setSelectedStaff('duel_staff_sproto')).toBe(true);
    setLoadoutAccount('player-b');
    // Player A's choice stays A's: B still starts from the browser's.
    expect(getLoadout().staff).toBe('duel_staff_nobu');
    setLoadoutAccount('player-a');
    expect(getLoadout().staff).toBe('duel_staff_sproto');
    expect(store.has(`${LOADOUT_STORAGE_KEY}@player-a`)).toBe(true);
    expect(store.has(`${LOADOUT_STORAGE_KEY}@player-b`)).toBe(false);
    setLoadoutAccount(null);
    expect(getLoadout().staff).toBe('duel_staff_nobu');
  });

  it("an account without the relic does not get the browser's staff", () => {
    setSessionRelics(['cones_tip']);
    expect(setSelectedStaff('duel_staff_nobu')).toBe(true);
    setLoadoutAccount('player-c');
    setSessionRelics([]);
    expect(getLoadout().staff).toBe('duel_staff_sproto');
  });

  it('keeps the equipped staff for the session when storage is blocked or full', () => {
    setSessionRelics(['cones_tip', 'breakwater_coin']);
    const throws = () => { throw new Error('QuotaExceededError'); };
    for (const getItem of [throws, () => null]) {
      vi.stubGlobal('localStorage', { getItem, setItem: throws, removeItem: throws });
      expect(setSelectedStaff('duel_staff_nobu')).toBe(true);
      expect(getLoadout().staff).toBe('duel_staff_nobu');
      expect(setSelectedStaff('duel_staff_alien_ray')).toBe(true);
      expect(getLoadout().staff).toBe('duel_staff_alien_ray');
    }
    // Another owner does not get it, and a saved choice takes over once storage works.
    setLoadoutAccount('player-d');
    expect(getLoadout().staff).toBe('duel_staff_sproto');
    setLoadoutAccount(null);
    store = installLocalStorage();
    expect(setSelectedStaff('duel_staff_nobu')).toBe(true);
    expect(JSON.parse(store.get(LOADOUT_STORAGE_KEY)!).slots.staff).toBe('duel_staff_nobu');
    expect(getLoadout().staff).toBe('duel_staff_nobu');
  });
});
