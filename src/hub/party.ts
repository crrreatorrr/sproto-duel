import { HubSdkError } from '@metaverse/hub-sdk';
import { runPartyArrival, socialFromSdk, type HubSocial, type PartyArrival, type TravelView } from '@metaverse/hub-sdk/social';
import type { App, PartyRoom } from '../App';
import { partyGoes, partyReason } from '../core/onlineText';
import { NET_VERSION } from '../net/protocol';
import { showPartyCard } from '../ui/HubNotice';
import type { Menus } from '../ui/Menus';
import { HUB_GAME_ID } from './config';
import type { HubLink } from './link';

/** What this file needs of the App. */
export interface PartyApp extends Pick<App, 'busy' | 'cardFree' | 'partyWait' | 'onPlayAlone' | 'waitForParty' | 'endPartyWait' | 'leavePage'> {
  readonly menus: Pick<Menus, 'toastNext'>;
  joinParty(room: PartyRoom): Promise<void>;
}

/**
 * Friends and party trips, for a player with an account who came from the hub (partyStart.ts): the
 * heartbeat, by which friends see "in Sproto Duel"; the way into the duel of two friends who travelled here
 * together; and the card when the party goes somewhere else. All of it is off as long as the hub does not
 * have it. Null without a hub session.
 *
 * Everything goes over HTTP: the socket is only for a duel. Nothing here has a timer; what the SDK has
 * stops when the session ends.
 */
export function startParty(app: PartyApp, hub: Pick<HubLink, 'sdk' | 'playerId' | 'ended'>): Party | null {
  const social = socialFromSdk(hub.sdk);
  if (!social) return null;
  social.start();
  const party = new Party(app, hub, social);
  void party.arrive();
  return party;
}

export class Party {
  /** The trip that brought this page here, once the hub has named it. */
  private trip = '';
  private card: { travelId: string; el: HTMLElement } | null = null;
  /** The trips whose card the player has answered. */
  private readonly answered = new Set<string>();

  constructor(
    private readonly app: PartyApp,
    private readonly hub: Pick<HubLink, 'playerId' | 'ended'>,
    private readonly social: HubSocial,
  ) {
    app.onPlayAlone = () => {
      const trip = this.tripHere();
      if (trip) this.stay(trip);
    };
  }

  /** The trip to this game, when the hub or its heartbeat has named one. The party may be on its way to another game. */
  private tripHere(): string {
    const seat = this.trip ? null : this.seat('entered');
    return seat?.game === HUB_GAME_ID ? seat.travelId : this.trip;
  }

  /** Once per page. Never throws. The waiting line is up meanwhile, unless this hub does not list parties. */
  async arrive(): Promise<void> {
    const { app } = this;
    const end = await runPartyArrival(this.social, { versions: { v: NET_VERSION }, join: (arrival) => this.join(arrival) });
    // They said it themselves, and the title is up already.
    if (app.partyWait === 'alone') return;
    const waited = app.partyWait === 'on';
    app.endPartyWait();
    if (end.result !== 'failed' || (app.busy && !waited)) return;
    const why = partyReason(end.code, this.tripHere() ? undefined : '');
    if (why) app.menus.toastNext('Your party', why, 'earned');
    // Nothing says that this player came with a party. Whoever has waited still hears why.
    else if (waited && end.code === 'room_failed') app.menus.toastNext('The hub did not answer', 'If you came with a friend, reload the page to try again.', 'earned');
  }

  private async join(arrival: PartyArrival): Promise<void> {
    const { app } = this;
    this.trip = arrival.travelId;
    // "Play alone" before the hub named the trip; or no waiting line, and the player has begun something else.
    if (app.partyWait === 'alone' || (app.partyWait === 'off' && app.busy)) {
      this.stay(arrival.travelId);
      throw new HubSdkError('declined', 'declined');
    }
    app.waitForParty('Getting you into the duel with your party…');
    const friend = arrival.seats.find((s) => s.userId !== this.hub.playerId)?.name || 'Your friend';
    try {
      await app.joinParty({ matchId: arrival.matchId ?? '', friend });
    } catch (err) {
      const code = (err as { code?: unknown } | null)?.code;
      // Without a code (the online code did not load) the SDK tries again.
      throw typeof code === 'string' ? new HubSdkError(code, code) : err;
    }
  }

  /** This player does not come along. If that is lost, their place is free when the trip or the room ends. */
  private stay(travelId: string): void {
    void this.social.party.stay(travelId).catch(() => undefined);
  }

  /** The party's trip, when this player's place in it is `state`. */
  private seat(state: 'held' | 'entered'): TravelView | null {
    const travel = this.social.party.current?.travel ?? null;
    return travel?.seats.some((s) => s.userId === this.hub.playerId && s.state === state) ? travel : null;
  }

  /**
   * Once per rendered frame: the card, on a menu and never over a duel or a search. It does not take the
   * focus (HubNotice.ts). "Go" leaves as every way to the hub does: a fight asks first, and what was won is
   * saved. The plaza then brings the player to the others.
   */
  frame(): void {
    const { app } = this;
    // The notice that the session has ended has the same place on the screen.
    const trip = app.cardFree && !this.hub.ended ? this.seat('held') : null;
    const show = trip && !this.answered.has(trip.travelId) ? trip : null;
    if (show?.travelId === this.card?.travelId) return;
    this.card?.el.remove();
    this.card = show && {
      travelId: show.travelId,
      el: showPartyCard(partyGoes(show.game), {
        go: () => app.leavePage('hub'),
        stay: () => {
          this.answered.add(show.travelId);
          this.stay(show.travelId);
        },
      }),
    };
  }
}
