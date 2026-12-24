import { mintMockTicket, type HubSdkEnv } from '@metaverse/hub-sdk';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Campaign } from '../campaign/Campaign';
import { BOSSES } from '../campaign/levels';
import { connectHub } from './link';

/**
 * Sproto Duel's own calls into the real SDK.
 * Mock mode stands in for Nakama so init, the Tinubu report, and exit can run here.
 * Outbox, idempotency, and duplicate delivery are covered in the hub repo.
 */
const harness = vi.hoisted(() => ({
  hash: '',
  hubUrl: undefined as string | undefined,
  serverKey: undefined as string | undefined,
  assigned: [] as string[],
  assign: undefined as ((url: string) => void) | undefined,
  games: [] as string[],
  events: [] as { eventId: string; data: object; key: string }[],
}));

vi.mock('@metaverse/hub-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@metaverse/hub-sdk')>();
  return {
    ...actual,
    createHubSdk(env: HubSdkEnv = {}) {
      harness.hubUrl = env.hubUrl;
      harness.assign = env.assign;
      harness.serverKey = env.serverKey;
      const sdk = actual.createHubSdk({
        ...env,
        useMock: true,
        session: globalThis.sessionStorage,
        local: globalThis.localStorage,
        readHash: () => harness.hash,
        writeHash: (next: string) => {
          harness.hash = next;
        },
        assign: (url: string) => {
          harness.assigned.push(url);
        },
        releasePointer: () => undefined,
        clearBeforeUnload: () => undefined,
      });
      const init = sdk.init.bind(sdk);
      const reportEvent = sdk.reportEvent.bind(sdk);
      sdk.init = (gameId) => {
        harness.games.push(gameId);
        return init(gameId);
      };
      sdk.reportEvent = (eventId, data, key) => {
        harness.events.push({ eventId, data, key });
        return reportEvent(eventId, data, key);
      };
      return sdk;
    },
  };
});

function installSessionStorage(): void {
  const map = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  });
}

describe('Sproto Duel hub integration', () => {
  beforeEach(() => {
    harness.hash = '';
    harness.hubUrl = undefined;
    harness.serverKey = undefined;
    harness.assigned.length = 0;
    harness.games.length = 0;
    harness.events.length = 0;
    installSessionStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // The server refuses a ticket redeem without this key, and the game then reports nothing.
  it('passes the Nakama server key to the SDK', async () => {
    await connectHub();
    expect(harness.serverKey).toBe('defaultkey');
  });

  it('calls init with sproto and exits to /hub/#from=sproto', async () => {
    harness.hash = `#t=${await mintMockTicket({ game: 'sproto', playerId: 'player-1' })}`;
    const link = await connectHub();
    expect(link.error).toBeNull();
    expect(link.connected).toBe(true);
    expect(harness.games).toEqual(['sproto']);
    expect(harness.hubUrl).toBe('/hub/');
    link.exitHub();
    expect(harness.assigned).toEqual(['/hub/#from=sproto']);
  });

  // The plaza knows this game by its portal slug. A sign-in has its own address, and must arrive there.
  it('sends the page to the portal when the SDK leaves for the plaza, and anywhere else as told', async () => {
    const went: string[] = [];
    vi.stubGlobal('window', { location: { assign: (url: string) => went.push(url) } });
    await connectHub();
    harness.assign!('/hub/#from=sproto');
    harness.assign!('/hub/#signin=sproto&state=abc');
    harness.assign!('https://hub.example/#signin=sproto&state=from=sproto');
    expect(went).toEqual(['/hub/#from=sproto-duel', '/hub/#signin=sproto&state=abc', 'https://hub.example/#signin=sproto&state=from=sproto']);
  });

  describe('at boot', () => {
    const boot = readFileSync(new URL('../main.ts', import.meta.url), 'utf8').split('async function boot() {')[1].replace(/\/\/.*/g, '').trim();

    // Theme, `?god` and the rest are read while the game is built: the address must be the player's by then.
    it('asks how the visit began before anything else', () => {
      expect(boot).toMatch(/^beginHubPage\(\);/);
    });

    // Without the account, wins stay on this browser. The app itself asks before the notice ends a fight.
    it('says when the page began with an account and got none', () => {
      expect(boot).toMatch(/const visiting = hubVisitStarting\(HUB_GAME_ID\);[^]*await hubPromise;[^]*\sshowNotLinked\(app, hub, campaign, visiting\);/);
      expect(boot).not.toMatch(/location\.reload|exitHub/);
    });

    // Without this line no question, no notice and no "New item" ever shows, and nothing else fails.
    it('draws the account desk with every frame', () => {
      expect(boot).toMatch(/const desk = new AccountDesk\(app, hub, campaign, attached\);\s*game\.onFrame\(\(\) => desk\.frame\(\)\);/);
    });
  });

  it('reports sproto.boss_defeated for tinubu and shows the crown grant', async () => {
    harness.hash = `#t=${await mintMockTicket({ game: 'sproto', playerId: 'player-1', ranked: true })}`;
    const link = await connectHub();
    expect(link.connected).toBe(true);
    const notes: string[] = [];
    await link.onDuelWin(
      { playerWon: true, bossId: 'tinubu', godMode: false, elapsed: 40.4 },
      (title, sub) => notes.push(`${title}|${sub}`),
    );
    expect(harness.events).toEqual([
      {
        eventId: 'sproto.boss_defeated',
        data: { boss: 'tinubu', elapsed: 40 },
        key: expect.stringMatching(/^sproto\.boss_defeated:/),
      },
    ]);
    expect(notes[0]).toContain("Archmage's Crown");
  });

  // Return to Hub closes the session before the page goes, so a save sent from `pagehide` is refused
  // (hub QA HUB-42). The SDK's onBeforeExit sends it first; this needs the store to reach the real SDK.
  it('sends progress won just before Return to Hub', async () => {
    const memory = () => {
      const map = new Map<string, string>();
      return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
    };
    vi.stubGlobal('localStorage', memory()); // the mock hub's own store: it outlives a visit
    const visit = async () => {
      harness.hash = `#t=${await mintMockTicket({ game: 'sproto', playerId: 'player-1' })}`;
      return connectHub();
    };
    const link = await visit();
    const campaign = new Campaign({ storage: memory(), pushDelayMs: 60_000 });
    await campaign.attach(link.sdk, link.playerId!);
    campaign.startNew();
    campaign.recordWin();
    link.exitHub();

    installSessionStorage();
    const elsewhere = new Campaign({ storage: memory() });
    const next = await visit();
    await elsewhere.attach(next.sdk, next.playerId!);
    expect(elsewhere.unlocked).toEqual([BOSSES[0].reward]);
  });
});
