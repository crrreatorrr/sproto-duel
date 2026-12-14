import type { Vector3 } from 'three';
import type { Wizard } from '../wizard/Wizard';
import type { SpellId } from '../spells/types';
import type { ArenaShiftDef, BossFighter, PowerDef, ProjectileSkin } from '../campaign/levels';
import type { RewardSpellId } from '../spells/rewardCatalog';
import type { CineCue, TransformStyleId } from '../campaign/transformStyles';

/** `breath`: Hellfire Breath's cone; `scorch`: the burning it leaves behind. */
/** `power`: a boss special power; `toxic`: a toxic cloud's ticks; `ram`: the Magic Carpet flown into someone. */
/** `pool` / `vent`: an arena shift's hazard pool and erupting vent (src/arena/ArenaShifts.ts). */
/** `trail`: the Momentum Staff's Blink Dash ribbon. Not a spell, so it is not in SPELL_DAMAGE. */
export type DamageKind = SpellId | 'fire' | 'splash' | 'breath' | 'scorch' | 'power' | 'toxic' | 'ram' | 'pool' | 'vent' | 'trail';

/** Everything gameplay announces. UI, audio and FX subscribe; gameplay never calls them directly. */
export interface GameEvents {
  cast: { wizard: Wizard; spell: SpellId; pos: Vector3 };
  /**
   * A bolt or blast with an object look (a boss's rug, phone, bullet...; see ProjectileSkins) left
   * the caster's hand: one per projectile, volley shots included. Audio plays
   * the object's launch sound instead of the spell's cast sound.
   */
  skinLaunch: { wizard: Wizard; kind: 'bolt' | 'blast'; skin: ProjectileSkin; pos: Vector3 };
  castStart: { wizard: Wizard; spell: SpellId; pos: Vector3 };
  damage: { target: Wizard; source: Wizard | null; amount: number; point: Vector3; kind: DamageKind };
  impact: { pos: Vector3; spell: SpellId; surface: 'wizard' | 'pillar' | 'floor' | 'wall' };
  explosion: { pos: Vector3; radius: number; owner: Wizard };
  shieldUp: { wizard: Wizard };
  block: { wizard: Wizard; pos: Vector3; perfect: boolean; spell: SpellId };
  clash: { pos: Vector3; winner: SpellId | null };
  dodge: { wizard: Wizard };
  /** Momentum Staff: a swept Blink Dash just started. The trail reads `wizard.blinkFrom` / `wizard.pos`. */
  blink: { wizard: Wizard; color: number; width: number; dps: number; life: number };
  dodgeEvade: { wizard: Wizard; pos: Vector3 };
  /** Takeoff. `pos` is the feet. */
  jump: { wizard: Wizard; pos: Vector3 };
  /** Touchdown on the floor or a stump. `speed` is the downward impact speed (m/s). */
  land: { wizard: Wizard; pos: Vector3; speed: number };
  stunned: { wizard: Wizard };
  burn: { wizard: Wizard };
  pillarHit: { pos: Vector3 };
  pillarBreak: { pos: Vector3; glass?: boolean };
  ultReady: { wizard: Wizard };
  noMana: { wizard: Wizard };
  ultWave: { wizard: Wizard; pos: Vector3 };
  ko: { loser: Wizard; winner: Wizard | null };
  roundIntro: { round: number };
  countdown: { value: number };
  roundStart: { round: number };
  /** `reason` 'time': the Quick Duel clock ran out (a gauntlet fight has none; it always ends on a KO). */
  roundEnd: { winner: Wizard | null; reason: 'ko' | 'time' };
  matchEnd: { winner: Wizard | null };
  suddenDeath: Record<string, never>;
  /** The gauntlet's safety cap was reached: the fire ring starts closing in (Quick Duel: suddenDeath). */
  fightCap: Record<string, never>;
  /**
   * A campaign boss's stage was set: 0 at every round start, 1 or 2 when it evolves. `boss` is null
   * (stage 0) when the wizard stops being a boss. The AI and HUD follow it. See BossStages. Fired
   * per boss wizard: the rival, and in a double fight its partner too.
   */
  bossStage: { wizard: Wizard; boss: BossFighter | null; stage: number };
  /**
   * A campaign boss starts transforming from stage `from` into `stage` (its own stage's bar ran out).
   */
  bossEvolve: { wizard: Wizard; boss: BossFighter; stage: number; from: number; pos: Vector3 };
  /** The Magic Carpet flew into an enemy (RewardSpells ram). */
  carpetRam: { wizard: Wizard; target: Wizard; pos: Vector3 };
  /**
   * A boss special power (src/spells/BossPowers.ts): `cast` it starts (telegraphs), `lock` a strike's
   * reticle stops following, `fire` a piece of it goes off (a zone lands, a ring or the sweep sets
   * off, the cone blasts, a seeker launches, the flashbang pops, the cloud forms), `end` a seeker is
   * gone. `hazard` is the piece's id (0 for `cast`).
   */
  bossPower: { wizard: Wizard; power: PowerDef; phase: 'cast' | 'lock' | 'fire' | 'end'; pos: Vector3; hazard: number };
  /** A boss fired its signature multi-shot (levels.ts VolleyDef). */
  volley: { wizard: Wizard; name: string; count: number; pos: Vector3 };
  /** Text popup without damage, e.g. "PERFECT!" or "DODGE". `spell`: a boss reward spell's name as it is cast. */
  callout: { pos: Vector3; text: string; style: 'perfect' | 'info' | 'stun' | 'block' | 'boss' | 'spell' };
  /**
   * A boss reward spell was cast (src/spells/RewardSpells.ts): the carpet summoned, Pump It on, a vape
   * cloud dropped (`pos` is its centre), Lock-On on, the breath started. Audio, FX and the HUD follow it.
   */
  rewardCast: { wizard: Wizard; spell: RewardSpellId; pos: Vector3 };
  /** A reward spell's effect ended early or on time (the carpet lands, the breath stops, a cloud clears...). */
  rewardEnd: { wizard: Wizard; spell: RewardSpellId };
  /** Healing over time from a reward spell (the vape cloud): `amount` HP this tick (popups batch it). */
  rewardHeal: { wizard: Wizard; amount: number };
  /** Golden tickets (src/arena/GoldenTickets.ts). `pos` is the ticket's centre; `id` is unique per ticket. */
  ticketSpawn: { id: number; pos: Vector3 };
  /** A wizard collected a ticket: its mana boost starts (or refreshes). */
  ticketPickup: { id: number; pos: Vector3; wizard: Wizard; refreshed: boolean };
  /** An uncollected ticket vanished: its lifetime ran out, or the closing fire ring reached it. */
  ticketExpire: { id: number; pos: Vector3; reason: 'timeout' | 'fire' };
  /** A wizard's golden-ticket mana boost ran out (mana is back to the normal max). */
  manaBoostEnd: { wizard: Wizard };
  /** A life pack appeared (src/arena/LifePacks.ts). `first`: the fight's first; `left`: packs still to come. */
  lifePackSpawn: { id: number; pos: Vector3; first: boolean; left: number };
  /** The player collected the life pack and healed `healed` HP. */
  lifePackPickup: { id: number; pos: Vector3; wizard: Wizard; healed: number };
  /**
   * A gauntlet checkpoint: the player fell in boss stage `stage` (1 or 2, 0-based) and that stage
   * restarts instead (CONFIG.campaign.checkpoint); `packs` life packs came back.
   */
  checkpoint: { stage: number; packs: number };
  /** A boss phase ended (a transformation): `wizard` drank a heal potion for `healed` HP. */
  phasePotion: { wizard: Wizard; healed: number };
  /** The arena changed for a boss stage (pools and a spring at 1, vents at 2), its new features fading in. */
  arenaShift: { stage: number; shift: ArenaShiftDef };
  /** A vent starts its warning, and erupts. */
  ventWarn: { pos: Vector3; color: number };
  ventErupt: { pos: Vector3; color: number };
  /** A spring healed `wizard` (about once a second while it stands in it). */
  springHeal: { wizard: Wizard; amount: number; pos: Vector3 };
  /** An uncollected life pack vanished (its lifetime ran out, or the closing fire ring reached it). */
  lifePackExpire: { id: number; pos: Vector3 };
  /**
   * A beat of a boss transformation cinematic (BossCinematic): it starts (the world freezes), the
   * boss rises, the old form bursts, he lands, the fight resumes. Audio and the HUD follow it.
   */
  bossCinematic: {
    wizard: Wizard;
    boss: BossFighter;
    stage: number;
    /** `preburst`: the stage-3 pre-hit just before `burst` (BossCinematic, audio overhaul WP2). */
    beat: 'start' | 'preburst' | 'burst' | 'slam' | 'count' | 'resume' | 'end';
  };
  /** A bolt fizzled out (range or lifetime ran out without a hit). Emitted by SimDriver (audio WP3). */
  fizzle: { wizard: Wizard | null; pos: Vector3; spell: 'bolt' };
  /** A wizard tried to cast the ultimate before it was charged. Emitted by SimDriver (audio WP3). */
  notCharged: { wizard: Wizard };
  /** A stun beam was drawn from `from` to `to` (at the sim's `beamEnd`). Emitted by SimDriver (audio WP3). */
  beam: { wizard: Wizard; from: Vector3; to: Vector3 };
  /** A spell was stopped by cover (the sim's `cover` event). Emitted by SimDriver (audio WP3). */
  coverBlock: { pos: Vector3 };
  /** A wizard was infected (the sim's `infected` event). Emitted by SimDriver (audio WP3). */
  infected: { wizard: Wizard | null; pos: Vector3 };
  /** A windup (`castStart`) ended without a `cast`: cancelled, stunned or interrupted. Emitted by SimDriver (audio WP3). */
  castCancel: { wizard: Wizard; spell: SpellId };
  /** A boss's own transformation plays a sound cue (src/campaign/transformStyles.ts); `rate` scales its pitch. */
  bossCinematicCue: { wizard: Wizard; style: TransformStyleId; cue: CineCue; rate: number };
}

type Handler<T> = (payload: T) => void;

export class Emitter<T extends object> {
  private handlers: { [K in keyof T]?: Handler<T[K]>[] } = {};

  on<K extends keyof T>(type: K, fn: Handler<T[K]>): () => void {
    (this.handlers[type] ??= []).push(fn);
    return () => {
      const list = this.handlers[type];
      if (list) list.splice(list.indexOf(fn), 1);
    };
  }

  emit<K extends keyof T>(type: K, payload: T[K]): void {
    const list = this.handlers[type];
    if (!list) return;
    for (let i = 0; i < list.length; i++) list[i](payload);
  }
}

export const events = new Emitter<GameEvents>();
