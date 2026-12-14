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

/** Snapshot of a pooled projectile, to tell which staff or skin an `impact` came from. */
interface SeenProjectile { x: number; y: number; z: number; kind: string; skin: string; staff: { id: StaffId } | null; local: boolean }

interface WizState {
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
const chestOf = (w: Wizard): Vec3Like => ({ x: w.pos.x, y: w.pos.y + 1.2 * (w.sizeScale ?? 1), z: w.pos.z });
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function bindCombatSounds(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn): Disposer {
  const local = (w: Wizard | null | undefined) => isLocal(game, w);
  const play = (id: SoundId, opts?: PlayOpts) => sfx.play(id, opts);

  /** Something `w` does with its own body or staff: 'own' for local seats, 3D (HRTF) for the rest. */
  const actorOpts = (w: Wizard, pos: Vec3Like, extra?: PlayOpts): PlayOpts =>
    local(w)
      ? { pos: v3(pos), spatial: 'own', group: 'player', ...extra }
      : { pos: v3(pos), spatial: 'combat', group: 'enemy', hrtf: true, ...extra };
  /** Something that happens at a point in the world (impacts, blocks...), grouped by who caused it. */
  const at = (pos: Vec3Like, by?: Wizard | null, extra?: PlayOpts): PlayOpts => ({
    pos: v3(pos), spatial: 'combat', group: by === undefined || by === null ? 'world' : local(by) ? 'player' : 'enemy', ...extra,
  });
  /** Local feedback: plain 2D. */
  const own = (extra?: PlayOpts): PlayOpts => ({ group: 'player', ...extra });

  const subs: (() => void)[] = [];
  const sub = <K extends keyof GameEvents>(type: K, fn: (e: GameEvents[K]) => void) => subs.push(on(type, fn));

  // ---------------------------------------------------------------- state

  const charges = new Map<Wizard, Charge>();
  const states = new Map<Wizard, WizState>();
  const lastGate = new Map<string, number>();
  const seen = new Map<number, SeenProjectile>();
  const pendingCover: Pending[] = [];
  const pendingBeams: Pending[] = [];
  const hover = new Map<number, VoiceHandle>();
  const clouds = new Map<Wizard, VoiceHandle>();
  const lastStunImpact = { t: -1e9, pos: { x: 0, y: 0, z: 0 } as Vec3Like };
  /** The last 0-damage hit: the sim emits 'damage' before its bolt's 'impact', so the impact can stay silent. */
  const lastImmune = { t: -1e9, pos: { x: 0, y: 0, z: 0 } as Vec3Like };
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
  const keyOf = (o: object) => {
    let k = keys.get(o);
    if (k === undefined) keys.set(o, (k = nextKey++));
    return k;
  };

  const stateOf = (w: Wizard): WizState => {
    let s = states.get(w);
    if (!s) {
      s = { steps: null, shielded: w.shieldTime > 0, stunned: w.stunTime > 0, pumped: w.pumpTime > 0, locked: w.lockTime > 0, ride: null, rideRate: 1, breath: null, breathOff: 0 };
      states.set(w, s);
    }
    return s;
  };

  const stopCharge = (w: Wizard, fadeMs: number) => {
    const c = charges.get(w);
    if (!c) return;
    c.voice.stop(fadeMs);
    charges.delete(w);
  };
  const stopAllCharges = (fadeMs: number) => {
    for (const w of [...charges.keys()]) stopCharge(w, fadeMs);
  };
  const stopLoops = (fadeMs: number) => {
    for (const s of states.values()) {
      s.ride?.stop(fadeMs);
      s.ride = null;
      s.breath?.stop(fadeMs);
      s.breath = null;
    }
    for (const v of hover.values()) v.stop(fadeMs);
    hover.clear();
    for (const v of clouds.values()) v.stop(fadeMs);
    clouds.clear();
  };

  // ---------------------------------------------------------------- casts

  sub('castStart', (e) => {
    const id = CHARGE_IDS[e.spell];
    if (!id) return;
    stopCharge(e.wizard, TUNING.releaseFadeMs);
    const voice = play(id, actorOpts(e.wizard, e.pos));
    if (voice) charges.set(e.wizard, { voice, spell: e.spell, missing: 0 });
  });

  sub('castCancel', (e) => stopCharge(e.wizard, TUNING.cancelFadeMs));

  sub('cast', (e) => {
    const w = e.wizard;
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
    if (e.skin === 'orb') return;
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
    const live = new Set<number>();
    for (const p of game.spells?.pool?.active ?? []) live.add(p.netId);
    let best: SeenProjectile | null = null;
    let bestD = 8;
    for (const [netId, s] of seen) {
      if (live.has(netId) || s.kind !== kind) continue;
      const d = dist(s, pos);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  };

  const debris = (pos: Vec3Like) => play(ID.coverDebris, at(pos, null, { gainDb: -6, when: engine.now() + TUNING.debrisDelay }));

  sub('impact', (e) => {
    if (e.spell === 'stun') {
      if (e.surface === 'wizard') {
        lastStunImpact.t = engine.now();
        lastStunImpact.pos = v3(e.pos);
        play(ID.stunHit, at(e.pos));
      }
      for (const b of pendingBeams) if (dist(b, e.pos) < 1) b.claimed = true;
      return;
    }
    if (e.spell !== 'bolt') return; // blasts sound on 'explosion'
    const src = goneNear(e.pos, 'bolt');
    const by = src ? { local: src.local } : null;
    const group = by ? (by.local ? 'player' : 'enemy') : 'world';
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

  sub('beam', (e) => pendingBeams.push({ x: e.to.x, y: e.to.y, z: e.to.z, claimed: false }));

  sub('explosion', (e) => {
    const L = engine.listener().pos;
    const me = game.localSeats?.map((i) => game.wizards[i]).filter(Boolean) ?? [];
    const near = dist(L, e.pos) <= TUNING.explosionDuckRange || me.some((w) => w.alive && dist(w.pos, e.pos) <= e.radius + 1);
    play(ID.blastExplode, at(e.pos, e.owner, near ? { duck: 'impact' } : undefined));
    const burst = skinBurstId(e.owner?.skins?.blast);
    if (burst) play(burst, at(e.pos, e.owner));
  });

  sub('block', (e) => {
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
    // Momentum Staff: the paired 'blink' follows in the same tick; blinkTime is already applied.
    const id = e.wizard.blinkTime > 0 ? ID.blink : ID.dodgeRoll;
    play(id, actorOpts(e.wizard, e.wizard.pos));
  });

  sub('blink', (e) => {
    const w = e.wizard;
    const mid = { x: (w.blinkFrom.x + w.pos.x) / 2, y: (w.blinkFrom.y + w.pos.y) / 2 + 0.3, z: (w.blinkFrom.z + w.pos.z) / 2 };
    const v = play(ID.blinkTrail, at(mid, w, { loop: true, fadeInMs: 30 }));
    v?.stop(300, engine.now() + Math.max(0, e.life));
  });

  sub('dodgeEvade', (e) => play(ID.dodgeEvade, at(e.pos, e.wizard)));

  sub('stunned', (e) => {
    const w = e.wizard;
    stopCharge(w, TUNING.cancelFadeMs);
    const c = chestOf(w);
    const hadImpact = engine.now() - lastStunImpact.t < 0.05 && dist(lastStunImpact.pos, c) < 3;
    if (!hadImpact) play(ID.stunHit, at(c));
    play(ID.wizardStunned, local(w) ? own() : at(c, w));
  });

  sub('burn', (e) => {
    if (gate(`burn:${keyOf(e.wizard)}`, TUNING.dotGap)) play(ID.wizardBurn, local(e.wizard) ? own() : at(e.wizard.pos, e.wizard));
  });

  // ---------------------------------------------------------------- damage and KO

  sub('damage', (e) => {
    const t = e.target;
    const tLocal = local(t);
    if (e.amount <= 0) {
      // IMMUNE (an evolving boss, god mode...): a dull tink, never a hurt.
      lastImmune.t = engine.now();
      lastImmune.pos = v3(e.point);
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
  const sideDown = (w: Wizard) => game.wizards.every((o) => o.side !== w.side || !o.active || !o.alive || o === w);

  sub('ko', (e) => {
    const w = e.loser;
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

  sub('pillarHit', (e) => pendingCover.push({ x: e.pos.x, y: e.pos.y, z: e.pos.z, claimed: false }));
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
        s.breath = play(ID.breathLoop, actorOpts(w, chestOf(w), { loop: true, fadeInMs: 80, follow: () => (w.active && w.alive ? chestOf(w) : null) }));
        s.breathOff = 0;
        return;
      }
    }
  });

  sub('rewardEnd', (e) => {
    const w = e.wizard;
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
    if (!w.active || !w.alive) {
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
      const speed = Math.hypot(w.vel.x, w.vel.z);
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
      const rate = 0.85 + 0.3 * clamp(Math.hypot(w.vel.x, w.vel.z) / 9.6, 0, 1);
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

  const onFrame = () => {
    if (engine.gameplayMuted) {
      stopAllCharges(TUNING.cancelFadeMs);
      stopLoops(150);
      pendingCover.length = pendingBeams.length = 0;
      for (const s of states.values()) s.steps = null;
      seen.clear();
      return;
    }
    // Unclaimed cover hits (blasts, waves, powers) and beams that ended on nothing.
    for (const c of pendingCover) {
      if (c.claimed) continue;
      play(ID.coverHit, at(c));
      debris(c);
    }
    pendingCover.length = 0;
    for (const b of pendingBeams) if (!b.claimed) play(ID.stunBeamEnd, at(b));
    pendingBeams.length = 0;
    // Charge guard: a windup gone for 2 frames without an event (online guests, legacy path).
    for (const [w, c] of [...charges]) {
      if (!c.voice.alive) {
        charges.delete(w);
        continue;
      }
      c.missing = w.cast ? 0 : c.missing + 1;
      if (c.missing >= TUNING.chargeGuardFrames) stopCharge(w, TUNING.cancelFadeMs);
    }
    const quiet = !!game.actionsLocked;
    for (const w of game.wizards) frameWizard(w, quiet);
    // Projectile snapshot for impact attribution.
    seen.clear();
    for (const p of game.spells?.pool?.active ?? []) {
      const g = p.group.position;
      seen.set(p.netId, { x: g.x, y: g.y, z: g.z, kind: p.kind, skin: p.skin, staff: p.caster?.staff ?? null, local: local(p.owner) });
    }
  };
  const offFrame = engine.onFrame(onFrame);

  return () => {
    for (const u of subs) u();
    offFrame();
    stopAllCharges(TUNING.cancelFadeMs);
    stopLoops(100);
    states.clear();
  };
}
