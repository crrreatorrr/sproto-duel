import type { Game } from '../core/Game';
import type { HubLink } from './link';
import type { PartyApp } from './party';

/**
 * Friends and parties (party.ts) are for an account that came from the hub: a guest, a page opened directly
 * and a page that did not reach the hub load nothing and wait for nothing. Called as soon as the sign-in is
 * through, so that the file loads while boot goes on; what it returns runs once the App is there.
 */
export function loadParty(hub: HubLink): (app: PartyApp, game: Pick<Game, 'onFrame'>) => void {
  if (!hub.connected || hub.init?.account?.guest) return () => {};
  const loading = import('./party').catch((err) => {
    console.warn('[party] not loaded', err);
    return null;
  });
  return (app, game) => {
    // A hub with parties: the title waits for its word whether this player came with one.
    if (hub.sdk.supports?.('party.v1')) app.waitForParty();
    void loading.then((loaded) => {
      const party = loaded?.startParty(app, hub);
      if (party) game.onFrame(() => party.frame());
      else app.endPartyWait();
    });
  };
}
