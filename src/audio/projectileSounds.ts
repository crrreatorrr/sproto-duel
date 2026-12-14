/**
 * Projectile travel loops keyed by `netId`, flybys and the ult wave emitter
 * (SOUND_ARCHITECTURE.md §6, §11.3). Owned by WP3.
 *
 * There are no spawn or despawn events: every frame `game.spells.pool.active` is diffed by `netId`
 * (pooled objects are reused, so the key is never the object). Each live projectile gets a looping
 * 3D voice whose `follow` getter reads a position this module copies from `p.group.position`; the
 * getter returns null (and the voice is stopped with a short fade) as soon as the id leaves the pool.
 * At most `MAX_TRAVEL_LOOPS` loops play, nearest to the listener first, re-ranked every few frames.
 * Doppler and air absorption are the engine's (`spatial: 'projectile'`, spatial.ts).
 */
import type { Game } from '../core/Game';
import { ONE } from '../sim-core/fixed';
import type { Wizard } from '../wizard/Wizard';
import { IDS as STAFF_SOUND_IDS, boltTravelId, skinTravelId } from './staffSounds';
import type { AudioEngine, SfxPort, SoundId, Vec3Like, VoiceHandle } from './types';

export const BLAST_TRAVEL = 'sfx_blast_travel_loop';
export const FLYBY = 'sfx_bolt_flyby';
export const ULT_WAVE_LOOP = 'sfx_ult_wave_loop';

/** Travel loops playing at once (nearest first). */
export const MAX_TRAVEL_LOOPS = 8;
/** Opponent-owned loops that ask for HRTF (nearest first). */
export const HRTF_TRAVEL_LOOPS = 6;
/** Frames between re-rankings when the set of projectiles did not change. */
export const RERANK_FRAMES = 6;
/** A flyby plays when an opponent projectile's distance to the listener starts rising after a minimum under this (m). */
export const FLYBY_RADIUS = 2.5;
/** Fades (ms): a projectile gone, one dropped by the cap, own loops fading in under the cast. */
export const END_FADE_MS = 40;
export const CULL_FADE_MS = 80;
const OWN_FADE_IN_MS = 120;
const ENEMY_FADE_IN_MS = 30;
/** Own projectiles sit under their cast sound. */
const OWN_TRAVEL_DB = -6;

/** Shared ids (the `combat` scope); per-staff and per-skin loops are in the match and boss scopes. */
export const PROJECTILE_SHARED_IDS: readonly SoundId[] = [BLAST_TRAVEL, FLYBY, ULT_WAVE_LOOP];

/** Every sound id this module can request (coverage test, §10). */
export const IDS: readonly SoundId[] = [
  ...PROJECTILE_SHARED_IDS,
  ...STAFF_SOUND_IDS.filter((id) => id.endsWith('_travel_loop') && id !== 'sfx_staff_momentum_trail_loop'),
];

/** No local seats listed: seat 0 is the player. */
const DEFAULT_SEATS: readonly number[] = [0];
const NO_PROJECTILES: readonly ProjectileView[] = [];
const NO_WAVES: readonly WaveView[] = [];

/** Local seats count as "the player" (Local Versus has two). */
export function isLocal(game: Game, w: Wizard | null | undefined): boolean {
  if (!w) return false;
  const seats = game.localSeats ?? DEFAULT_SEATS;
  for (let i = 0; i < seats.length; i++) if (game.wizards[seats[i]] === w) return true;
  return false;
}

/** Minimal view of a pooled projectile (src/spells/Projectile.ts). */
interface ProjectileView {
  netId: number;
  kind: 'bolt' | 'blast';
  skin: string;
  owner: Wizard | null;
  caster: Wizard | null;
  group: { position: { x: number; y: number; z: number } } | null;
}

/** Minimal view of a sim ultimate wave (fixed-point centre and radius). */
interface WaveView { id: number; owner: { index: number } | null; x: number; z: number; radius: number }

/** Which loop a projectile plays. */
export function travelIdOf(p: Pick<ProjectileView, 'kind' | 'skin' | 'caster'>): SoundId {
  if (p.skin && p.skin !== 'orb') return skinTravelId(p.skin as Parameters<typeof skinTravelId>[0]);
  if (p.kind === 'blast') return BLAST_TRAVEL;
  return boltTravelId(p.caster?.staff ?? null);
}

/**
 * One live projectile. Allocated once when its netId shows up (with its `follow` getter, reused by
 * every voice it gets); every frame only overwrites its fields.
 */
class Track {
  readonly pos = { x: 0, y: 0, z: 0 };
  local = false;
  /** Distance to the listener this frame and the last. */
  d = Infinity;
  prevD = Infinity;
  flyby = false;
  live = true;
  seen = 0;
  voice: VoiceHandle | null = null;
  /** Null once the projectile left the pool: the engine then fades the voice out. */
  readonly follow = (): Vec3Like | null => (this.live ? this.pos : null);

  constructor(readonly id: SoundId) {}
}

/** One ultimate wave's loop, at the ring point nearest the listener. */
class WaveVoice {
  readonly pos = { x: 0, y: 0.5, z: 0 };
  live = true;
  seen = 0;
  voice: VoiceHandle | null = null;
  readonly follow = (): Vec3Like | null => (this.live ? this.pos : null);
}

export class ProjectileVoices {
  private readonly tracks = new Map<number, Track>();
  private readonly waves = new Map<number, WaveVoice>();
  /** Rank scratch (nearest first): `order[0..orderLen)`, reused, never shrunk. */
  private readonly order: Track[] = [];
  private orderLen = 0;
  private frameNo = 0;
  private sinceRank = 0;
  private changed = false;

  constructor(
    private readonly engine: AudioEngine,
    private readonly sfx: SfxPort,
    private readonly game: Game,
  ) {}

  /** Live travel voices by netId (tests and debug). */
  voiceOf(netId: number): VoiceHandle | null {
    return this.tracks.get(netId)?.voice ?? null;
  }

  get trackCount(): number {
    return this.tracks.size;
  }

  get waveCount(): number {
    return this.waves.size;
  }

  frame(_dt: number): void {
    if (this.engine.paused) return;
    if (this.engine.gameplayMuted) {
      this.stopAll();
      return;
    }
    const n = ++this.frameNo;
    const L = this.engine.listener().pos;
    this.changed = false;
    const active = (this.game.spells?.pool?.active ?? NO_PROJECTILES) as unknown as readonly (ProjectileView | null)[];
    for (let i = 0; i < active.length; i++) {
      const p = active[i];
      const g = p?.group?.position;
      // Not in the scene (yet): treated as gone, so a voice never sticks to a stale position.
      if (!p || !g) continue;
      let t = this.tracks.get(p.netId);
      if (!t) {
        t = new Track(travelIdOf(p));
        this.tracks.set(p.netId, t);
        this.changed = true;
      }
      t.pos.x = g.x;
      t.pos.y = g.y;
      t.pos.z = g.z;
      t.seen = n;
      // The owner changes on a reflect: the loop keeps going, the flyby test follows the new owner.
      t.local = isLocal(this.game, p.owner);
      t.prevD = t.d;
      t.d = Math.hypot(g.x - L.x, g.y - L.y, g.z - L.z);
      if (!t.local && !t.flyby && t.prevD < FLYBY_RADIUS && t.d > t.prevD) {
        t.flyby = true;
        this.sfx.play(FLYBY, {
          pos: { x: g.x, y: g.y, z: g.z }, spatial: 'projectile', group: 'enemy', hrtf: true,
        });
      }
    }
    this.tracks.forEach(this.dropGone);
    if (this.changed || ++this.sinceRank >= RERANK_FRAMES) this.rank();
    this.frameWaves(n, L);
  }

  /** `tracks.forEach` callback: ends the tracks whose netId left the pool this frame. */
  private readonly dropGone = (t: Track, netId: number): void => {
    if (t.seen === this.frameNo) return;
    t.live = false;
    t.voice?.stop(END_FADE_MS);
    t.voice = null;
    this.tracks.delete(netId);
    this.changed = true;
  };

  private readonly pushOrder = (t: Track): void => {
    this.order[this.orderLen++] = t;
  };

  /** Keep the nearest MAX_TRAVEL_LOOPS voiced; fade the rest out. */
  private rank(): void {
    this.sinceRank = 0;
    this.orderLen = 0;
    this.tracks.forEach(this.pushOrder);
    const order = this.order;
    const n = this.orderLen;
    // Stable insertion sort, nearest first, in place: no allocation for a few dozen projectiles.
    for (let i = 1; i < n; i++) {
      const t = order[i];
      let j = i - 1;
      while (j >= 0 && order[j].d > t.d) {
        order[j + 1] = order[j];
        j--;
      }
      order[j + 1] = t;
    }
    let enemies = 0;
    for (let i = 0; i < n; i++) {
      const t = order[i];
      const hrtf = !t.local && enemies++ < HRTF_TRAVEL_LOOPS;
      if (i < MAX_TRAVEL_LOOPS) {
        if (!t.voice || !t.voice.alive) t.voice = this.start(t, hrtf);
      } else if (t.voice) {
        t.voice.stop(CULL_FADE_MS);
        t.voice = null;
      }
    }
  }

  private start(t: Track, hrtf: boolean): VoiceHandle | null {
    // No file and no placeholder: nothing can sound, so don't ask (and allocate) on every re-rank.
    if (!this.engine.has(t.id)) return null;
    return this.sfx.play(t.id, {
      pos: { x: t.pos.x, y: t.pos.y, z: t.pos.z },
      follow: t.follow,
      spatial: 'projectile',
      group: t.local ? 'player' : 'enemy',
      loop: true,
      gainDb: t.local ? OWN_TRAVEL_DB : 0,
      fadeInMs: t.local ? OWN_FADE_IN_MS : ENEMY_FADE_IN_MS,
      hrtf,
    });
  }

  /** Ultimate waves: one loop each at the point of the expanding ring nearest the listener. */
  private frameWaves(n: number, L: Vec3Like): void {
    const sim = this.game.sim;
    const list = (sim?.world?.spells?.waves ?? NO_WAVES) as unknown as readonly (WaveView | null)[];
    for (let i = 0; i < list.length; i++) {
      const wv = list[i];
      if (!wv) continue;
      let v = this.waves.get(wv.id);
      const cx = wv.x / ONE, cz = wv.z / ONE, r = wv.radius / ONE;
      let dx = L.x - cx, dz = L.z - cz;
      const len = Math.hypot(dx, dz);
      if (len < 1e-3) {
        dx = 1;
        dz = 0;
      } else {
        dx /= len;
        dz /= len;
      }
      if (!v) {
        v = new WaveVoice();
        this.waves.set(wv.id, v);
      }
      v.pos.x = cx + dx * r;
      v.pos.z = cz + dz * r;
      v.seen = n;
      if (!v.voice && this.engine.has(ULT_WAVE_LOOP)) {
        const owner = wv.owner ? sim?.seats?.[wv.owner.index] ?? null : null;
        v.voice = this.sfx.play(ULT_WAVE_LOOP, {
          pos: { x: v.pos.x, y: v.pos.y, z: v.pos.z },
          follow: v.follow,
          spatial: 'combat',
          group: isLocal(this.game, owner) ? 'player' : 'enemy',
          loop: true,
          fadeInMs: 60,
        });
      }
    }
    this.waves.forEach(this.dropWave);
  }

  private readonly dropWave = (v: WaveVoice, id: number): void => {
    if (v.seen === this.frameNo) return;
    v.live = false;
    v.voice?.stop(150);
    v.voice = null;
    this.waves.delete(id);
  };

  private readonly endTrack = (t: Track): void => {
    t.live = false;
    t.voice?.stop(END_FADE_MS);
    t.voice = null;
  };

  private readonly endWave = (v: WaveVoice): void => {
    v.live = false;
    v.voice?.stop(END_FADE_MS);
    v.voice = null;
  };

  /** Stops every loop (gameplay muted, match end, dispose). Cheap when there is nothing to stop. */
  stopAll(): void {
    if (this.tracks.size) {
      this.tracks.forEach(this.endTrack);
      this.tracks.clear();
    }
    if (this.waves.size) {
      this.waves.forEach(this.endWave);
      this.waves.clear();
    }
    this.orderLen = 0;
  }
}
