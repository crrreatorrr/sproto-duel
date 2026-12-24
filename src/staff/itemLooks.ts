import type { AssetLoader } from '../assets/AssetLoader';
import type { SharedItems, StaffLookId } from '../hub/sharedItems';
import { staticGlowTexture } from '../spells/boltLook';
import type { Wizard } from '../wizard/Wizard';

/**
 * Models of the items that can be worn as the staff's look, built by tools/item-staffs/build.mjs with
 * a staff's measures (grip at the origin, head where the orbs are).
 */
const STAFF_LOOK_MODELS: Record<StaffLookId, string> = {
  marina_anchor: 'models/staffs/look_marina_anchor.glb',
  pb_gavel: 'models/staffs/look_the_gavel.glb',
};

/** What this needs of the running game (App). */
export interface LookHost {
  /** The local player. Nobody else ever wears a look here. */
  readonly player: Pick<Wizard, 'boltLook'> & { visual: Pick<Wizard['visual'], 'setStaffLook'> };
  readonly assets: Pick<AssetLoader, 'propSettled' | 'loadProp' | 'instantiateProp'>;
  /** Ranked, Local Versus or Online Duel. */
  competitive(): boolean;
  /** A fight is on screen: what is worn stays as it is until it is over. */
  fighting(): boolean;
  /** The menus' own picture of the wizard: the look's model file, or null for the staff itself. */
  preview(path: string | null): void;
}

/**
 * Draws the worn items on the local player: another model in place of the staff's, and static on the
 * bolts. Drawing only: `wizard.staff`, its numbers, the fight's setup and log, the sounds and the
 * online messages never hear of it.
 *
 * Nothing is loaded before the menu is up (`start`). Until a model is here, and when it does not
 * load, the player holds the staff itself.
 */
export class ItemLooks {
  /** The look model in the player's hand, or null: the staff itself. */
  staffPath: string | null = null;
  private started = false;

  constructor(private readonly items: Pick<SharedItems, 'look' | 'titleUnknown' | 'load'>, private readonly host: LookHost) {}

  /** The menu is up: dress the player, and fetch the name of a worn title. */
  start(): void {
    this.started = true;
    this.refresh();
    this.fetchTitle();
  }

  /** The worn title's name comes with the list; a list that failed is asked for again at the next menu. */
  fetchTitle(): void {
    if (this.started && this.items.titleUnknown) void this.items.load();
  }

  /** Follow what is worn. In a fight nothing changes; `now` is for a fight that is about to start. */
  refresh(now = false): void {
    if (!this.started || (!now && this.host.fighting())) return;
    const { player, assets } = this.host;
    const look = this.items.look(this.host.competitive());
    if (look.bolt === 'static') staticGlowTexture(); // built here, not with the first bolt
    player.boltLook = look.bolt;

    const path = look.staff && STAFF_LOOK_MODELS[look.staff];
    if (path === this.staffPath) return;
    if (path && !assets.propSettled(path)) {
      // Back here once it has landed, or has not: by then something else may be worn, or a fight be on.
      void assets.loadProp(path).then(() => this.refresh());
      return;
    }
    const prop = path ? assets.instantiateProp(path) : null;
    const next = prop ? path : null;
    if (next === this.staffPath) return;
    this.staffPath = next;
    player.visual.setStaffLook(prop);
    this.host.preview(next);
  }
}
