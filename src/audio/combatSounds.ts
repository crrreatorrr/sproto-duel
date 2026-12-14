/**
 * Casts, charges, impacts, blocks, hurt, KO, movement, footsteps, pickups and reward spells
 * (SOUND_ARCHITECTURE.md §6.2, §9, §11.3). Owned by WP3.
 *
 * Routing (§6.2): a local seat's own casts, charges, jumps and dodges play `spatial: 'own'` (2D with
 * a little pan); its hurt, noMana, notCharged, ultReady, pickup confirms and footsteps are plain 2D.
 * Everything an opponent does, and every impact, explosion, block, clash and evade, is 3D at the
 * event position (`'combat'`, HRTF requested for opponents), so the player hears where it came from.
 * Projectiles in flight are `projectileSounds.ts`.
 *
 * Bug fixes (§9): 0-damage hits play `sfx_hit_immune`, never hurt; combat never plays a match
 * stinger (victory, defeat and draw are the director's); a windup's charge voice stops on
 * `castCancel`, `cast`, `stunned`, `ko`, `roundEnd` or when `w.cast` is gone for 2 frames; noMana and
 * notCharged play for local seats only, at most once per 700 ms per wizard.
 *
 * Every play goes through the late-bound `sfx` port (the QA harness patches the facade's `play`).
 */
import type { Game } from '../core/Game';
import type { GameEvents } from '../core/events';
import type { SpellId } from '../spells/types';
import type { StaffId } from '../staff/catalog';
import type { Wizard } from '../wizard/Wizard';
import { PROJECTILE_SHARED_IDS, isLocal } from './projectileSounds';
import { boltCastId, boltImpactId, skinBurstId, skinImpactId, skinSound, type ObjectSkin } from './staffSounds';
import type { AudioEngine, BusOn, Disposer, PlayOpts, SfxPort, SoundId, Vec3Like, VoiceHandle } from './types';

/** Ids this module plays directly (per-staff and per-skin ids come from staffSounds). */
export const ID = {
  blastWindup: 'sfx_blast_windup',
  blastCast: 'sfx_blast_cast',
  blastExplode: 'sfx_blast_explode',
  shieldUp: 'sfx_shield_up',
  shieldBlock: 'sfx_shield_block',
  shieldBlockHeavy: 'sfx_shield_block_heavy',
  shieldBlockBeam: 'sfx_shield_block_beam',
  shieldPerfect: 'sfx_shield_perfect',
  shieldReflect: 'sfx_shield_reflect',
  shieldExpire: 'sfx_shield_expire',
  stunWindup: 'sfx_stun_windup',
  stunBeam: 'sfx_stun_beam',
  stunHit: 'sfx_stun_hit',
  stunBeamEnd: 'sfx_stun_beam_end',
  stunRecover: 'sfx_stun_recover',
  ultWindup: 'sfx_ult_windup',
  ultRelease: 'sfx_ult_release',
  ultWaveHit: 'sfx_ult_wave_hit',
  ultReady: 'sfx_ult_ready',
  ultNotCharged: 'sfx_ult_not_charged',
  boltImpactWizard: 'sfx_bolt_impact_wizard',
  boltImpactCover: 'sfx_bolt_impact_cover',
  boltFizzle: 'sfx_bolt_fizzle',
  boltTimeout: 'sfx_bolt_timeout',
  clash: 'sfx_spell_clash',
  clashHeavy: 'sfx_spell_clash_heavy',
  dodgeRoll: 'sfx_dodge_roll',
  dodgeEvade: 'sfx_dodge_evade',
  blink: 'sfx_staff_momentum_blink',
  blinkTrail: 'sfx_staff_momentum_trail_loop',
  opponentHurt: 'sfx_opponent_hurt',
  opponentKo: 'sfx_opponent_ko',
  hitConfirm: 'sfx_hit_confirm',
  hitImmune: 'sfx_hit_immune',
  wizardHurt: 'sfx_wizard_hurt',
  wizardHurtDot: 'sfx_wizard_hurt_dot',
  wizardKo: 'sfx_wizard_ko',
  wizardStunned: 'sfx_wizard_stunned',
  wizardBurn: 'sfx_wizard_burn',
  wizardNoMana: 'sfx_wizard_no_mana',
  wizardJump: 'sfx_wizard_jump',
  wizardLandLight: 'sfx_wizard_land_light',
  wizardLandHeavy: 'sfx_wizard_land_heavy',
  koHit: 'sting_ko_hit',
  coverHit: 'sfx_cover_hit',
  coverCrumble: 'sfx_cover_crumble',
  coverGlass: 'sfx_cover_glass_shatter',
  coverDebris: 'sfx_cover_debris',
  carpetSummon: 'sfx_reward_carpet_summon',
  carpetRide: 'sfx_reward_carpet_ride_loop',
  carpetRam: 'sfx_reward_carpet_ram',
  carpetLand: 'sfx_reward_carpet_land',
  pumpStart: 'sfx_reward_pump_start',
  pumpEnd: 'sfx_reward_pump_end',
  vapeDrop: 'sfx_reward_vape_drop',
  vapeCloud: 'sfx_reward_vape_cloud_loop',
  vapeHeal: 'sfx_reward_vape_heal_tick',
  lockonOn: 'sfx_reward_lockon_on',
  lockonBeep: 'sfx_reward_lockon_beep',
  lockonEnd: 'sfx_reward_lockon_end',
  breathStart: 'sfx_reward_breath_start',
  breathLoop: 'sfx_reward_breath_loop',
  breathEnd: 'sfx_reward_breath_end',
  ticketSpawn: 'sfx_ticket_spawn',
  ticketHover: 'sfx_ticket_hover_loop',
  ticketPickup: 'sfx_ticket_pickup',
  ticketExpire: 'sfx_ticket_expire',
  manaBoostEnd: 'sfx_mana_boost_end',
  lifePackSpawn: 'sfx_lifepack_spawn',
  lifePackPickup: 'sfx_lifepack_pickup',
  lifePackExpire: 'sfx_lifepack_expire',
  phasePotion: 'sfx_phase_potion',
} as const satisfies Record<string, SoundId>;

/** Footstep surface per arena theme (SOUND_MAP runtime notes); unknown themes walk on stone. */
export const FOOTSTEP_BY_THEME: Readonly<Record<string, SoundId>> = {
  moonlit: 'sfx_wizard_footstep_stone',
  city: 'sfx_wizard_footstep_stone',
  volcano: 'sfx_wizard_footstep_stone',
  grove: 'sfx_wizard_footstep_stone',
  glacier: 'sfx_wizard_footstep_stone',
  desert: 'sfx_wizard_footstep_sand',
  office: 'sfx_wizard_footstep_tile',
  void: 'sfx_wizard_footstep_metal',
};
const FOOTSTEP_STONE = 'sfx_wizard_footstep_stone';
/** Footstep id for a theme (WP4 adds the non-stone ones to its `arena:<theme>` scope). */
export const footstepId = (theme: string | null | undefined): SoundId => FOOTSTEP_BY_THEME[theme ?? ''] ?? FOOTSTEP_STONE;

/** Tuning (client-only; never CONFIG, which is in the server bundle). */
export const TUNING = {
  /** noMana / notCharged: once per this many seconds per wizard (§5, §9.4). */
  noManaGap: 0.7,
  /** DoT and scorch hurt: once per this many seconds per target. */
  dotGap: 0.3,
  /** Breath cone ticks. */
  breathGap: 0.15,
  /** Skin launches of one id closer than this are one sound (was CONFIG.audio.skinLaunchGap). */
  skinLaunchGap: 0.035,
  /** Charge voice fades (ms): cancelled, released. */
  cancelFadeMs: 60,
  releaseFadeMs: 30,
  /** Frames without `w.cast` before the guard stops a charge. */
  chargeGuardFrames: 2,
  /** Own footsteps (2D) sit this far under the rest; sprinting steps are this much louder. */
  ownStepDb: -8,
  sprintStepDb: 2,
  /** Footsteps need at least this horizontal speed (m/s), like WizardVisual's stride. */
  stepMinSpeed: 0.5,
  /** A landing faster than this (m/s) is heavy. */
  heavyLand: 10,
  /** A hurt this big (HP) plays louder. */
  heavyHurt: 16,
  /** Hit-confirm combo: pitch +4 % per hit within this window (s), capped. */
  comboWindow: 1,
  comboStep: 0.04,
  comboMax: 6,
  /** Explosions within this distance of the listener (m) duck the music. */
  explosionDuckRange: 8,
  /** Debris tail delay after a cover hit or crumble (s). */
  debrisDelay: 0.2,
} as const;

const CHARGE_IDS: Partial<Record<SpellId, SoundId>> = { blast: ID.blastWindup, stun: ID.stunWindup, ultimate: ID.ultWindup };
const DOT_KINDS: ReadonlySet<string> = new Set(['toxic', 'pool', 'vent', 'trail']);

/** The `combat` scope's ids from this module (§4): shared spells, hurt, KO, movement, pickups, reward spells. */
export const COMBAT_IDS: readonly SoundId[] = [...new Set([...Object.values(ID), FOOTSTEP_STONE, ...PROJECTILE_SHARED_IDS])];

/** Every sound id this module can request (coverage test, §10). Per-staff and per-skin ids are in staffSounds.IDS. */
export const IDS: readonly SoundId[] = [...new Set([...Object.values(ID), ...Object.values(FOOTSTEP_BY_THEME)])];

/** Snapshot of a pooled projectile, to tell which staff or skin an `impact` came from. Reused. */
interface SeenProjectile {
  x: number; y: number; z: number; kind: string; skin: string; staff: { id: StaffId } | null; local: boolean;
  /** Frame it was last seen in the pool. */
  stamp: number;
}

/** Minimal view of a pooled projectile (src/spells/Projectile.ts). */
interface ProjectileView {
  netId: number; kind: string; skin: string; owner: Wizard | null; caster: Wizard | null;
  group: { position: Vec3Like } | null;
}

type MutVec = { x: number; y: number; z: number };

interface WizState {
  /** Breath loop position (the chest), rewritten by its `follow` getter. */
  readonly chest: MutVec;
  steps: number | null;
  shielded: boolean;
  stunned: boolean;
  pumped: boolean;
  locked: boolean;
  ride: VoiceHandle | null;
  rideRate: number;
  breath: VoiceHandle | null;
  breathOff: number;
}

interface Charge { voice: VoiceHandle; spell: SpellId; missing: number }
interface Pending { x: number; y: number; z: number; claimed: boolean }

const v3 = (p: Vec3Like): Vec3Like => ({ x: p.x, y: p.y, z: p.z });
const dist = (a: Vec3Like, b: Vec3Like) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const CHEST = 1.2;
/** Writes `w`'s chest into `out` (no allocation). */
const chestInto = (w: Wizard, out: MutVec): MutVec => {
  out.x = w.pos.x;
  out.y = w.pos.y + CHEST * (w.sizeScale ?? 1);
  out.z = w.pos.z;
  return out;
};
/** A new chest point, or null for a wizard with no position (a despawned seat). */
const chestOf = (w: Wizard | null | undefined): Vec3Like | null => (w?.pos ? chestInto(w, { x: 0, y: 0, z: 0 }) : null);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const NO_PROJECTILES: readonly ProjectileView[] = [];

/** Sizes of the binding's tracking state (tests and the dev log): none of them grows without bound. */
export interface CombatSoundStats { charges: number; wizards: number; seen: number; pendingCover: number; pendingBeams: number; hover: number; clouds: number }
/** The disposer, plus `stats()` for leak checks. */
export type CombatSoundsBinding = Disposer & { stats(): CombatSoundStats };

export function bindCombatSounds(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn): CombatSoundsBinding {
  const local = (w: Wizard | null | undefined) => isLocal(game, w);
  /** Null opts (an event with no position, see `at`) play nothing: a binding never throws or guesses. */
  const play = (id: SoundId, opts?: PlayOpts | null) => (opts === null ? null : sfx.play(id, opts));

  /** Something `w` does with its own body or staff: 'own' for local seats, 3D (HRTF) for the rest. */
  const actorOpts = (w: Wizard | null | undefined, pos: Vec3Like | null | undefined, extra?: PlayOpts): PlayOpts | null => {
    if (!pos) return null;
    return local(w)
      ? { pos: v3(pos), spatial: 'own', group: 'player', ...extra }
      : { pos: v3(pos), spatial: 'combat', group: 'enemy', hrtf: true, ...extra };
  };
  /** Something that happens at a point in the world (impacts, blocks...), grouped by who caused it. */
  const at = (pos: Vec3Like | null | undefined, by?: Wizard | null, extra?: PlayOpts): PlayOpts | null => (pos ? {
    pos: v3(pos), spatial: 'combat', group: by === undefined || by === null ? 'world' : local(by) ? 'player' : 'enemy', ...extra,
  } : null);
  /** Local feedback: plain 2D. */
  const own = (extra?: PlayOpts): PlayOpts => ({ group: 'player', ...extra });

  const subs: (() => void)[] = [];
  const sub = <K extends keyof GameEvents>(type: K, fn: (e: GameEvents[K]) => void) => subs.push(on(type, fn));

  // ---------------------------------------------------------------- state

  const charges = new Map<Wizard, Charge>();
  const states = new Map<Wizard, WizState>();
  const lastGate = new Map<string, number>();
  const seen = new Map<number, SeenProjectile>();
  const seenFree: SeenProjectile[] = [];
  /** Scratch for `goneNear`: netIds in the pool right now. */
  const liveIds = new Set<number>();
  let frameNo = 0;
  const pendingCover: Pending[] = [];
  const pendingBeams: Pending[] = [];
  const hover = new Map<number, VoiceHandle>();
  const clouds = new Map<Wizard, VoiceHandle>();
  const lastStunImpact = { t: -1e9, pos: { x: 0, y: 0, z: 0 } };
  /** The last 0-damage hit: the sim emits 'damage' before its bolt's 'impact', so the impact can stay silent. */
  const lastImmune = { t: -1e9, pos: { x: 0, y: 0, z: 0 } };
  const copyInto = (out: MutVec, p: Vec3Like) => {
    out.x = p.x;
    out.y = p.y;
    out.z = p.z;
  };
  let combo = 0;
  let lastConfirm = -1e9;

  /** True (and remembers now) when `key` last passed more than `gap` seconds ago. */
  const gate = (key: string, gap: number): boolean => {
    const now = engine.now();
    if (now - (lastGate.get(key) ?? -1e9) < gap) return false;
    lastGate.set(key, now);
    return true;
  };
  let nextKey = 0;
  const keys = new WeakMap<object, number>();
  const keyOf = (o: object | null | undefined) => {
    if (!o) return -1;
    let k = keys.get(o);
    if (k === undefined) keys.set(o, (k = nextKey++));
    return k;
  };

  const stateOf = (w: Wizard): WizState => {
    let s = states.get(w);
    if (!s) {
      s = { chest: { x: 0, y: 0, z: 0 }, steps: null, shielded: w.shieldTime > 0, stunned: w.stunTime > 0, pumped: w.pumpTime > 0, locked: w.lockTime > 0, ride: null, rideRate: 1, breath: null, breathOff: 0 };
      states.set(w, s);
    }
    return s;
  };

  const stopCharge = (w: Wizard | null | undefined, fadeMs: number) => {
    if (!w) return;
    const c = charges.get(w);
    if (!c) return;
    c.voice.stop(fadeMs);
    charges.delete(w);
  };

  // Stop-all helpers run every frame while gameplay is muted: `forEach` with callbacks made once and
  // a shared fade, so they allocate nothing (no spread copies, no iterators).
  let stopFade = 0;
  const stopChargeVoice = (c: Charge) => c.voice.stop(stopFade);
  const stopStateLoops = (s: WizState) => {
    s.ride?.stop(stopFade);
    s.ride = null;
    s.breath?.stop(stopFade);
    s.breath = null;
  };
  const stopVoice = (v: VoiceHandle) => v.stop(stopFade);
  const stopAllCharges = (fadeMs: number) => {
    if (!charges.size) return;
    stopFade = fadeMs;
    charges.forEach(stopChargeVoice);
    charges.clear();
  };
  const stopLoops = (fadeMs: number) => {
    stopFade = fadeMs;
    states.forEach(stopStateLoops);
    if (hover.size) {
      hover.forEach(stopVoice);
      hover.clear();
    }
    if (clouds.size) {
      clouds.forEach(stopVoice);
      clouds.clear();
    }
  };

  // ---------------------------------------------------------------- casts

  sub('castStart', (e) => {
    const id = CHARGE_IDS[e.spell];
    if (!id || !e.wizard) return;
    stopCharge(e.wizard, TUNING.releaseFadeMs);
    const voice = play(id, actorOpts(e.wizard, e.pos));
    if (voice) charges.set(e.wizard, { voice, spell: e.spell, missing: 0 });
  });

  sub('castCancel', (e) => stopCharge(e.wizard, TUNING.cancelFadeMs));

  sub('cast', (e) => {
    const w = e.wizard;
    if (!w) return;
    const c = charges.get(w);
    if (c && c.spell === e.spell) stopCharge(w, TUNING.releaseFadeMs);
    switch (e.spell) {
      case 'bolt': {
        if (w.lockedOn) play(ID.lockonBeep, actorOpts(w, e.pos, { exactPitch: true }));
        // Object-skinned bolts (boss skins, the Shooter's missile) sound on 'skinLaunch'.
        if (w.staff?.boltSkin || (w.skins?.bolt ?? 'orb') !== 'orb') return;
        play(boltCastId(w.staff), actorOpts(w, e.pos));
        return;
      }
      case 'blast':
        if ((w.skins?.blast ?? 'orb') !== 'orb') return;
        play(ID.blastCast, actorOpts(w, e.pos));
        return;
      case 'shield':
        play(ID.shieldUp, actorOpts(w, e.pos));
        return;
      case 'stun':
        play(ID.stunBeam, actorOpts(w, e.pos));
        return;
      case 'ultimate':
        play(ID.ultRelease, actorOpts(w, e.pos, { duck: 'impact' }));
        return;
    }
  });

  sub('skinLaunch', (e) => {
    if (!e.skin || e.skin === 'orb') return;
    const id = skinSound(e.skin as ObjectSkin);
    if (!gate(`launch:${id}`, TUNING.skinLaunchGap)) return;
    play(id, actorOpts(e.wizard, e.pos));
  });

  sub('notCharged', (e) => {
    if (local(e.wizard) && gate(`notCharged:${keyOf(e.wizard)}`, TUNING.noManaGap)) play(ID.ultNotCharged, own());
  });
  sub('noMana', (e) => {
    if (local(e.wizard) && gate(`noMana:${keyOf(e.wizard)}`, TUNING.noManaGap)) play(ID.wizardNoMana, own());
  });
  sub('ultReady', (e) => {
    if (local(e.wizard)) play(ID.ultReady, own({ exactPitch: true }));
  });

  // ---------------------------------------------------------------- impacts

  /** The projectile that just left the pool nearest `pos` (impacts carry no owner or staff). */
  const goneNear = (pos: Vec3Like, kind: string): SeenProjectile | null => {
    liveIds.clear();
    const active = (game.spells?.pool?.active ?? NO_PROJECTILES) as unknown as readonly (ProjectileView | null)[];
    for (let i = 0; i < active.length; i++) {
      const p = active[i];
      if (p) liveIds.add(p.netId);
    }
    let best: SeenProjectile | null = null;
    let bestD = 8;
    for (const [netId, s] of seen) {
      if (liveIds.has(netId) || s.kind !== kind) continue;
      const d = dist(s, pos);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    liveIds.clear();
    return best;
  };

  const debris = (pos: Vec3Like) => play(ID.coverDebris, at(pos, null, { gainDb: -6, when: engine.now() + TUNING.debrisDelay }));

  sub('impact', (e) => {
    if (!e.pos) return;
    if (e.spell === 'stun') {
      if (e.surface === 'wizard') {
        lastStunImpact.t = engine.now();
        copyInto(lastStunImpact.pos, e.pos);
        play(ID.stunHit, at(e.pos));
      }
      for (const b of pendingBeams) if (dist(b, e.pos) < 1) b.claimed = true;
      return;
    }
    if (e.spell !== 'bolt') return; // blasts sound on 'explosion'
    const src = goneNear(e.pos, 'bolt');
    const group = src ? (src.local ? 'player' : 'enemy') : 'world';
    if (e.surface === 'wizard') {
      // An IMMUNE hit already played sfx_hit_immune on 'damage'; no flesh impact on top of it.
      if (engine.now() - lastImmune.t < 0.02 && dist(lastImmune.pos, e.pos) < 1.5) return;
      const id = src && src.skin !== 'orb' ? skinImpactId(src.skin as ObjectSkin) : boltImpactId(src?.staff ?? null);
      play(id, { pos: v3(e.pos), spatial: 'combat', group });
    } else if (e.surface === 'pillar') {
      // The sim's pillarHit for this bolt came first: this impact claims it, so cover_hit is not doubled.
      let best: Pending | null = null;
      for (const c of pendingCover) if (!c.claimed && dist(c, e.pos) < 1.5 && (!best || dist(c, e.pos) < dist(best, e.pos))) best = c;
      if (best) best.claimed = true;
      play(ID.boltImpactCover, { pos: v3(e.pos), spatial: 'combat', group: 'world' });
      debris(e.pos);
    } else {
      play(ID.boltFizzle, { pos: v3(e.pos), spatial: 'combat', group: 'world' });
    }
  });

  sub('fizzle', (e) => play(ID.boltTimeout, at(e.pos)));

  sub('beam', (e) => {
    if (e.to) pendingBeams.push({ x: e.to.x, y: e.to.y, z: e.to.z, claimed: false });
  });

  /** A local seat's wizard stands within `r` of `pos`. */
  const localWithin = (pos: Vec3Like, r: number): boolean => {
    const seats = game.localSeats ?? [];
    for (let i = 0; i < seats.length; i++) {
      const w = game.wizards[seats[i]];
      if (w?.alive && w.pos && dist(w.pos, pos) <= r) return true;
    }
    return false;
  };

  sub('explosion', (e) => {
    if (!e.pos) return;
    const near = dist(engine.listener().pos, e.pos) <= TUNING.explosionDuckRange || localWithin(e.pos, e.radius + 1);
    play(ID.blastExplode, at(e.pos, e.owner, near ? { duck: 'impact' } : undefined));
    const burst = skinBurstId(e.owner?.skins?.blast);
    if (burst) play(burst, at(e.pos, e.owner));
  });

  sub('block', (e) => {
    if (!e.pos) return;
    const heavy = e.spell === 'blast' || e.spell === 'ultimate' || (e.spell as string) === 'power';
    const id = e.perfect ? ID.shieldPerfect : e.spell === 'stun' ? ID.shieldBlockBeam : heavy ? ID.shieldBlockHeavy : ID.shieldBlock;
    play(id, at(e.pos, e.wizard, e.perfect ? { exactPitch: true } : undefined));
    if (e.perfect && (e.spell === 'bolt' || e.spell === 'blast' || e.spell === 'stun')) play(ID.shieldReflect, at(e.pos, e.wizard));
    if (e.spell === 'stun') for (const b of pendingBeams) if (dist(b, e.pos) < 1) b.claimed = true;
  });

  sub('clash', (e) => {
    const heavy = e.winner === 'blast' || e.winner === 'ultimate';
    play(heavy ? ID.clashHeavy : ID.clash, at(e.pos));
  });

  sub('dodge', (e) => {
    const w = e.wizard;
    if (!w) return;
    // Momentum Staff: the paired 'blink' follows in the same tick; blinkTime is already applied.
    play(w.blinkTime > 0 ? ID.blink : ID.dodgeRoll, actorOpts(w, w.pos));
  });

  sub('blink', (e) => {
    const w = e.wizard;
    if (!w?.blinkFrom || !w.pos) return;
    const mid = { x: (w.blinkFrom.x + w.pos.x) / 2, y: (w.blinkFrom.y + w.pos.y) / 2 + 0.3, z: (w.blinkFrom.z + w.pos.z) / 2 };
    const v = play(ID.blinkTrail, at(mid, w, { loop: true, fadeInMs: 30 }));
    v?.stop(300, engine.now() + Math.max(0, e.life || 0));
  });

  sub('dodgeEvade', (e) => play(ID.dodgeEvade, at(e.pos, e.wizard)));

  sub('stunned', (e) => {
    const w = e.wizard;
    stopCharge(w, TUNING.cancelFadeMs);
    const c = chestOf(w);
    if (!c) return;
    const hadImpact = engine.now() - lastStunImpact.t < 0.05 && dist(lastStunImpact.pos, c) < 3;
    if (!hadImpact) play(ID.stunHit, at(c));
    play(ID.wizardStunned, local(w) ? own() : at(c, w));
  });

  sub('burn', (e) => {
    if (gate(`burn:${keyOf(e.wizard)}`, TUNING.dotGap)) play(ID.wizardBurn, local(e.wizard) ? own() : at(e.wizard?.pos, e.wizard));
  });

  // ---------------------------------------------------------------- damage and KO

  sub('damage', (e) => {
    const t = e.target;
    const tLocal = local(t);
    if (e.amount <= 0) {
      // IMMUNE (an evolving boss, god mode...): a dull tink, never a hurt.
      if (!e.point) return;
      lastImmune.t = engine.now();
      copyInto(lastImmune.pos, e.point);
      play(ID.hitImmune, at(e.point, null, { group: 'enemy' }));
      return;
    }
    const kind = e.kind as string;
    if (kind === 'fire' || kind === 'ram') return; // 'burn' and 'carpetRam' sound for these
    if (kind === 'scorch') {
      if (gate(`scorch:${keyOf(t)}`, TUNING.dotGap)) play(ID.wizardBurn, tLocal ? own({ gainDb: -6 }) : at(e.point, t, { gainDb: -6 }));
      return;
    }
    if (DOT_KINDS.has(kind)) {
      if (!gate(`dot:${keyOf(t)}`, TUNING.dotGap)) return;
      if (tLocal) play(ID.wizardHurtDot, own());
      else play(ID.opponentHurt, at(e.point, t, { gainDb: -8 }));
      return;
    }
    if (kind === 'breath' && !gate(`breath:${keyOf(t)}`, TUNING.breathGap)) return;
    const gainDb = kind === 'breath' ? -4 : e.amount >= TUNING.heavyHurt ? 2 : 0;
    if (kind === 'ultimate') play(ID.ultWaveHit, at(e.point, e.source));
    if (tLocal) play(ID.wizardHurt, own({ gainDb }));
    else play(ID.opponentHurt, at(e.point, t, { gainDb, hrtf: true }));
    if (local(e.source) && !tLocal) {
      const now = engine.now();
      combo = now - lastConfirm <= TUNING.comboWindow ? Math.min(combo + 1, TUNING.comboMax) : 0;
      lastConfirm = now;
      play(ID.hitConfirm, own({ rate: 1 + combo * TUNING.comboStep }));
    }
  });

  /** True when everyone on `w`'s side is down (this KO ends the round). */
  const sideDown = (w: Wizard) => game.wizards.every((o) => !o || o.side !== w.side || !o.active || !o.alive || o === w);

  sub('ko', (e) => {
    const w = e.loser;
    if (!w) return;
    stopCharge(w, TUNING.cancelFadeMs);
    const final = sideDown(w);
    if (local(w)) play(ID.wizardKo, own({ priority: 95 }));
    // A boss's final KO plays its own death (bossSounds); a partner falling first is an opponent KO.
    else if (!(final && game.boss)) play(ID.opponentKo, at(chestOf(w), w, { hrtf: true }));
    if (final) play(ID.koHit, { group: 'focus', priority: 100, exactPitch: true, noGainJitter: true });
  });

  sub('roundEnd', () => {
    stopAllCharges(TUNING.cancelFadeMs);
    stopLoops(250);
  });
  sub('roundIntro', () => stopLoops(100));

  // ---------------------------------------------------------------- movement

  sub('jump', (e) => play(ID.wizardJump, actorOpts(e.wizard, e.pos)));
  sub('land', (e) => {
    if (e.speed > TUNING.heavyLand) {
      play(ID.wizardLandHeavy, actorOpts(e.wizard, e.pos));
      debris(e.pos);
    } else {
      const gainDb = 20 * Math.log10(clamp(e.speed / TUNING.heavyLand, 0.25, 1));
      play(ID.wizardLandLight, actorOpts(e.wizard, e.pos, { gainDb }));
    }
  });

  // ---------------------------------------------------------------- cover

  sub('pillarHit', (e) => {
    if (e.pos) pendingCover.push({ x: e.pos.x, y: e.pos.y, z: e.pos.z, claimed: false });
  });
  sub('coverBlock', (e) => play(ID.coverHit, at(e.pos, null, { gainDb: -3 })));
  sub('pillarBreak', (e) => {
    play(e.glass ? ID.coverGlass : ID.coverCrumble, at(e.pos));
    debris(e.pos);
  });

  // ---------------------------------------------------------------- pickups

  sub('ticketSpawn', (e) => {
    play(ID.ticketSpawn, at(e.pos));
    hover.get(e.id)?.stop(50);
    const v = play(ID.ticketHover, at(e.pos, null, { loop: true, fadeInMs: 400 }));
    if (v) hover.set(e.id, v);
  });
  const endHover = (id: number) => {
    hover.get(id)?.stop(120);
    hover.delete(id);
  };
  sub('ticketPickup', (e) => {
    endHover(e.id);
    play(ID.ticketPickup, local(e.wizard) ? own({ exactPitch: true }) : at(e.pos, e.wizard));
  });
  sub('ticketExpire', (e) => {
    endHover(e.id);
    play(ID.ticketExpire, at(e.pos));
    if (e.reason === 'fire') play(ID.wizardBurn, at(e.pos, null, { gainDb: -8 }));
  });
  sub('manaBoostEnd', (e) => {
    if (local(e.wizard)) play(ID.manaBoostEnd, own());
  });
  sub('lifePackSpawn', (e) => play(ID.lifePackSpawn, at(e.pos, null, { exactPitch: true })));
  sub('lifePackPickup', (e) => play(ID.lifePackPickup, local(e.wizard) ? own({ exactPitch: true }) : at(e.pos, e.wizard)));
  sub('lifePackExpire', (e) => play(ID.lifePackExpire, at(e.pos)));
  sub('phasePotion', (e) => {
    if (local(e.wizard)) play(ID.phasePotion, own({ exactPitch: true }));
  });

  // ---------------------------------------------------------------- reward spells

  sub('rewardCast', (e) => {
    const w = e.wizard;
    if (!w) return;
    switch (e.spell) {
      case 'carpet':
        play(ID.carpetSummon, actorOpts(w, e.pos));
        return; // the ride loop follows `w.riding` (frame)
      case 'pump':
        play(ID.pumpStart, actorOpts(w, e.pos));
        stateOf(w).pumped = true;
        return;
      case 'vape': {
        play(ID.vapeDrop, actorOpts(w, e.pos));
        clouds.get(w)?.stop(300);
        const v = play(ID.vapeCloud, at(e.pos, null, { loop: true, fadeInMs: 500 }));
        if (v) clouds.set(w, v);
        return;
      }
      case 'lockon':
        play(ID.lockonOn, local(w) ? own({ exactPitch: true }) : at(e.pos, w, { exactPitch: true }));
        stateOf(w).locked = true;
        return;
      case 'breath': {
        play(ID.breathStart, actorOpts(w, e.pos));
        const s = stateOf(w);
        s.breath?.stop(50);
        // The follow getter rewrites the state's own chest point: nothing allocated per frame.
        const follow = () => (w.active && w.alive && w.pos ? chestInto(w, s.chest) : null);
        s.breath = play(ID.breathLoop, actorOpts(w, chestOf(w), { loop: true, fadeInMs: 80, follow }));
        s.breathOff = 0;
        return;
      }
    }
  });

  sub('rewardEnd', (e) => {
    const w = e.wizard;
    if (!w) return;
    if (e.spell === 'carpet') {
      if (w.active) play(ID.carpetLand, actorOpts(w, w.pos));
    } else if (e.spell === 'breath') {
      const s = stateOf(w);
      if (s.breath) {
        s.breath.stop(150);
        s.breath = null;
        play(ID.breathEnd, actorOpts(w, chestOf(w)));
      }
    } else if (e.spell === 'vape') {
      clouds.get(w)?.stop(1000);
      clouds.delete(w);
    }
  });

  sub('rewardHeal', (e) => {
    if (local(e.wizard) && gate(`heal:${keyOf(e.wizard)}`, 0.25)) play(ID.vapeHeal, own());
  });

  sub('carpetRam', (e) => play(ID.carpetRam, at(e.pos, e.wizard, local(e.target) ? { duck: 'impact' } : undefined)));

  // ---------------------------------------------------------------- per frame

  const footstep = (w: Wizard) => {
    const id = footstepId(game.arena?.theme);
    const sprint = w.sprinting ? TUNING.sprintStepDb : 0;
    if (local(w)) play(id, own({ gainDb: TUNING.ownStepDb + sprint, priority: 40 }));
    else play(id, { pos: v3(w.pos), spatial: 'combat', group: 'enemy', gainDb: sprint, priority: 45 });
  };

  const frameWizard = (w: Wizard, quiet: boolean) => {
    const s = stateOf(w);
    if (!w.active || !w.alive || !w.pos) {
      s.steps = null;
      s.ride?.stop(150);
      s.ride = null;
      s.shielded = s.stunned = s.pumped = s.locked = false;
      return;
    }
    // Footsteps: one per step-counter change while walking on the ground.
    const count = w.visual?.stepCount;
    if (typeof count === 'number') {
      const prev = s.steps;
      s.steps = count;
      const speed = w.vel ? Math.hypot(w.vel.x, w.vel.z) : 0;
      const walking = w.grounded && speed > TUNING.stepMinSpeed && !w.dodging && !w.flying && !w.riding;
      // A jump of more than 2 is a look swap or a reset, not steps.
      if (prev !== null && count > prev && count - prev <= 2 && walking && !quiet) footstep(w);
    }
    // Edges with no event: shield expiry, stun recovery, Pump and Lock-On ending.
    const shielded = w.shieldTime > 0, stunned = w.stunTime > 0, pumped = w.pumpTime > 0, locked = w.lockTime > 0;
    if (!quiet) {
      if (s.shielded && !shielded) play(ID.shieldExpire, actorOpts(w, chestOf(w)));
      if (s.stunned && !stunned) play(ID.stunRecover, actorOpts(w, chestOf(w)));
      if (s.pumped && !pumped) play(ID.pumpEnd, actorOpts(w, chestOf(w)));
      if (s.locked && !locked) play(ID.lockonEnd, local(w) ? own() : at(chestOf(w), w));
    }
    s.shielded = shielded;
    s.stunned = stunned;
    s.pumped = pumped;
    s.locked = locked;
    // Magic Carpet ride loop while riding; pitch follows speed.
    if (w.riding && !s.ride) {
      s.ride = play(ID.carpetRide, actorOpts(w, w.pos, { loop: true, fadeInMs: 250, follow: () => (w.active && w.riding ? w.pos : null) }));
      s.rideRate = 1;
    } else if (!w.riding && s.ride) {
      s.ride.stop(300);
      s.ride = null;
    }
    if (s.ride) {
      const rate = 0.85 + 0.3 * clamp((w.vel ? Math.hypot(w.vel.x, w.vel.z) : 0) / 9.6, 0, 1);
      if (Math.abs(rate - s.rideRate) > 0.02) {
        s.rideRate = rate;
        s.ride.setRate(rate, 120);
      }
    }
    // Breath guard: the loop never outlives the channel (rewardEnd normally stops it).
    if (s.breath) {
      s.breathOff = w.breathTime > 0 ? 0 : s.breathOff + 1;
      if (s.breathOff >= 2) {
        s.breath.stop(150);
        s.breath = null;
      }
    }
  };

  /** Per-frame `forEach` callbacks, made once. */
  const resetSteps = (s: WizState) => {
    s.steps = null;
  };
  const guardCharge = (c: Charge, w: Wizard) => {
    if (!c.voice.alive) {
      charges.delete(w);
      return;
    }
    c.missing = w.cast ? 0 : c.missing + 1;
    if (c.missing >= TUNING.chargeGuardFrames) stopCharge(w, TUNING.cancelFadeMs);
  };
  /** Drops snapshots not refreshed this frame (deleting the visited entry is safe in `forEach`). */
  const dropStale = (s: SeenProjectile, netId: number) => {
    if (s.stamp === frameNo) return;
    seen.delete(netId);
    seenFree.push(s);
  };
  /** Snapshot of the pool for impact attribution: entries are reused, keyed by netId. */
  const snapshotProjectiles = () => {
    const n = ++frameNo;
    const active = (game.spells?.pool?.active ?? NO_PROJECTILES) as unknown as readonly (ProjectileView | null)[];
    for (let i = 0; i < active.length; i++) {
      const p = active[i];
      const g = p?.group?.position;
      if (!p || !g) continue;
      let s = seen.get(p.netId);
      if (!s) {
        s = seenFree.pop() ?? { x: 0, y: 0, z: 0, kind: '', skin: '', staff: null, local: false, stamp: 0 };
        seen.set(p.netId, s);
      }
      s.x = g.x;
      s.y = g.y;
      s.z = g.z;
      s.kind = p.kind;
      s.skin = p.skin;
      s.staff = p.caster?.staff ?? null;
      s.local = local(p.owner);
      s.stamp = n;
    }
    if (seen.size) seen.forEach(dropStale);
  };

  const onFrame = () => {
    if (engine.gameplayMuted) {
      stopAllCharges(TUNING.cancelFadeMs);
      stopLoops(150);
      pendingCover.length = pendingBeams.length = 0;
      states.forEach(resetSteps);
      if (seen.size) {
        ++frameNo;
        seen.forEach(dropStale);
      }
      return;
    }
    // Unclaimed cover hits (blasts, waves, powers) and beams that ended on nothing.
    if (pendingCover.length) {
      for (let i = 0; i < pendingCover.length; i++) {
        const c = pendingCover[i];
        if (c.claimed) continue;
        play(ID.coverHit, at(c));
        debris(c);
      }
      pendingCover.length = 0;
    }
    if (pendingBeams.length) {
      for (let i = 0; i < pendingBeams.length; i++) if (!pendingBeams[i].claimed) play(ID.stunBeamEnd, at(pendingBeams[i]));
      pendingBeams.length = 0;
    }
    // Charge guard: a windup gone for 2 frames without an event (online guests, legacy path).
    if (charges.size) charges.forEach(guardCharge);
    const quiet = !!game.actionsLocked;
    const wizards = game.wizards ?? [];
    for (let i = 0; i < wizards.length; i++) {
      const w = wizards[i];
      if (w) frameWizard(w, quiet);
    }
    snapshotProjectiles();
  };
  const offFrame = engine.onFrame(onFrame);

  const dispose = () => {
    for (const u of subs.splice(0)) u();
    offFrame();
    stopAllCharges(TUNING.cancelFadeMs);
    stopLoops(100);
    states.clear();
    seen.clear();
    seenFree.length = 0;
  };
  const stats = (): CombatSoundStats => ({
    charges: charges.size, wizards: states.size, seen: seen.size, pendingCover: pendingCover.length,
    pendingBeams: pendingBeams.length, hover: hover.size, clouds: clouds.size,
  });
  return Object.assign(dispose, { stats });
}
