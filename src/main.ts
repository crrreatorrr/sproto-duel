import './styles.css';
import type { FeedbackHandle } from '@metaverse/hub-sdk';
import { App } from './App';
import { Game } from './core/Game';
import { Campaign } from './campaign/Campaign';
import { beginHubPage, connectHub, reloadLinks } from './hub/link';
import { AccountDesk } from './hub/AccountDesk';
import { HUB_GAME_ID } from './hub/config';
import { hubVisitStarting } from '@metaverse/hub-sdk';
import { crashGuard } from './core/crash';
import { events } from './core/events';
import { peekSavedStaff, setLoadoutAccount } from './staff/loadout';
import { staffModelPath } from './staff/catalog';
import { useRecovered } from './assets/recover';
import { setSkinAccount } from './campaign/skins';
import { setSimVersion } from './sim-core/version';
import { showCrashPanel } from './ui/CrashPanel';
import { showHubNotice } from './ui/HubNotice';

// Uncaught errors and rejections share the loop's counter; the panel opens once the game pauses.
crashGuard.install(window, document);
crashGuard.onFatal((report) => showCrashPanel(report));
// The entry chunk and its static imports loaded: index.html's inline boot guard steps aside.
(window as { sprotoBootGuard?: { done(): void } }).sprotoBootGuard?.done();

// Fight logs name the server sim built from this source.
setSimVersion(__DUEL_SIM_VERSION__);

async function boot() {
  // First: after a sign-in this puts back the address the player left, which the rest reads.
  beginHubPage();
  const container = document.getElementById('game')!;
  const ui = document.getElementById('ui')!;
  const loading = document.createElement('div');
  loading.className = 'loading';
  loading.textContent = 'Summoning the arena…';
  ui.appendChild(loading);

  // Progress belongs to the hub account that earned it. A portal ticket or a live session: hold
  // progress until the account is known, so nothing lands in this browser's own copy.
  const campaign = new Campaign();
  if (hubVisitStarting(HUB_GAME_ID)) campaign.hold();
  addEventListener('storage', (e) => {
    if (campaign.watches(e.key)) campaign.refresh();
  });
  // A keepalive save outlives the page. Return to Hub closes the session first, so there the SDK
  // sends the save before that (onBeforeExit, 0.16.0) and this finds nothing left to send.
  addEventListener('pagehide', () => {
    if (!campaign.flushKeepalive()) void campaign.flush();
  });

  // A portal ticket is redeemed while the arena loads. No ticket: standalone, same as before.
  // The wait is bounded (HUB_INIT_TIMEOUT_MS): a hub that hangs leaves this visit standalone.
  const arena = Game.create(container, ui);
  const hubPromise = connectHub(undefined, undefined, arena);
  const game = await arena;
  loading.textContent = 'Signing in to the hub…';
  const hub = await hubPromise;
  // A live session: the account's own progress, synced with its cloud save. Otherwise this browser's.
  const attached = hub.connected && hub.playerId ? campaign.attach(hub.sdk, hub.playerId) : (campaign.release(), Promise.resolve());
  // The equipped staff and the skin belong to the account too (App reads them as it starts).
  const account = hub.connected && hub.playerId ? hub.playerId : null;
  setLoadoutAccount(account);
  setSkinAccount(account);
  // Boot guessed the staff from the browser's choice; an account's own may differ: load it before
  // the menu shows it (one staff model, as boot did).
  if (account) await game.assets.loadProp(staffModelPath(peekSavedStaff()));
  loading.remove();
  const app = new App(game, campaign, hub);
  const desk = new AccountDesk(app, hub, campaign, attached);
  game.onFrame(() => desk.frame());
  // UI sounds and menu music: fetched now, decoded at the first gesture (audio.unlock).
  app.audio.prefetchBoot();
  game.start();
  // Items from the other games (looks only): their models load now, with the menu up.
  whenIdle(() => app.looks.start(), 0);
  // Boot stopped waiting for the sign-in: say that this visit is not linked, and how to link it.
  if (hub.late) {
    const actions = { reload: () => app.leavePage('reload'), toHub: () => app.leavePage('hub') };
    showHubNotice(reloadLinks() ? 'slow-reload' : 'slow', actions, campaign.stored);
    void hub.late.then((signedIn) => {
      if (signedIn) showHubNotice('answered', actions, campaign.stored);
    });
  }
  // Files that failed to load at boot are placeholders: fetch them again once the menu is up, at
  // every match, and when the browser is back online.
  const retryAssets = async () => {
    const got = await game.assets.retryFailed();
    if (!got) return;
    useRecovered(game, got);
    app.looks.refresh();
    // The title was drawn without its wizard: build it now.
    if (got.models.has('wizardPlayer') && app.state === 'menu' && app.menus.current === 'main') app.toMenu();
  };
  setTimeout(() => void retryAssets(), 4000);
  addEventListener('online', () => void retryAssets());
  events.on('roundIntro', (e) => {
    if (e.round === 1) void retryAssets();
  });
  // Install once, on demand if the player opens More before the idle warm-up.
  let feedback: Promise<FeedbackHandle | null> | undefined;
  const loadFeedback = () => feedback ??= import('./hub/feedback')
    .then(({ installGameFeedback }) => installGameFeedback(game, app, hub))
    .catch((err) => { console.warn('[feedback] not loaded', err); return null; });
  app.onFeedback = () => {
    void loadFeedback().then((handle) => {
      if (handle) handle.open();
      else app.menus.toast('Feedback unavailable');
    });
  };
  whenIdle(() => { void loadFeedback(); }, import.meta.env.DEV ? 0 : 1000);
  // Fight sounds, stingers and the saved staff's set (the `match` scope): once it is idle.
  whenIdle(() => app.audio.loadAll(), import.meta.env.DEV ? 0 : 2500);

  if (import.meta.env.DEV) {
    const netsim = new URLSearchParams(location.search).get('netsim');
    if (netsim !== null) {
      const { netsimLobby } = await import('./net/devNetsim');
      app.devLobby = () => netsimLobby(Math.max(0, Number(netsim) || 80));
      // The title screen was drawn before this lobby existed. Repaint so Online is playable.
      if (app.state === 'menu' && app.menus.current === 'main') app.toMenu();
    }
    // QA scenarios dress bosses synchronously: every model is in before the harness appears.
    await Promise.all([game.assets.prefetchBosses(), game.assets.prefetchStaffs()]);
    const { installDevTools } = await import('./qa/dev');
    installDevTools(game, app);
  } else {
    // The next gauntlet boss's models arrive in the background once the menu is up (not all 18
    // stage models: the other bosses load when the gauntlet reaches them, see App.showBossCard),
    // and once a hub account's cloud save is in, so it is that save's next boss.
    const settled = attached.then(() => undefined, () => undefined);
    setTimeout(() => void settled.then(() => app.prefetchNextBoss()), 1500);
  }
}

/** Run `fn` after `delayMs`, at the next idle moment (rIC where the browser has it). */
function whenIdle(fn: () => void, delayMs: number): void {
  setTimeout(() => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => fn(), { timeout: 2000 });
    else fn();
  }, delayMs);
}

// A failed boot (an asset, the physics module) shows the same panel, with Retry and the details.
boot().catch((err) => {
  document.querySelector('#ui > .loading')?.remove();
  crashGuard.report(err, 'boot');
});
