# Sproto Duel: sound architecture

Step B of the audio overhaul. It builds on [SOUND_QA.md](SOUND_QA.md) and its sub-reports in `qa/`, and follows
`~/games/audio-overhaul/AUDIO_SPEC.md` (§3 buses, §4 engine, §5 director, §7 manifest, §8 tests). Line numbers refer to
`9d1f9e6` in this worktree. **Sound ids** in this document are the binding contract. When `src/audio/sound_manifest.json`
(written in parallel) names something differently, the manifest wins: update the binding tables and let the coverage test
(§10) confirm it.

---

## 1. Current state and problems

From SOUND_QA §1–§7. Details are in `qa/01-audio-code.md`, `qa/02-gameplay-events.md` and `qa/03-levels-bosses.md`.

| Area | Today | Problem |
|---|---|---|
| Engine | `src/audio/AudioManager.ts` (380 lines), Howler 2.2.4, one `Howl` per key | No bus graph, limiter, ducking, scopes, unloading, PannerNode, variants, gain jitter, mute or tab-hidden handling (01 §7) |
| Content | 54 synth placeholders in `public/assets/audio/placeholder/`, 22 kHz mono MP3 | All placeholder. 25 of 54 fail QA targets (00). The manifest paths `audio/<snake>.mp3` do not exist |
| Resolution | `resolveAudio` (`AssetLoader.ts:24-31`) returns one URL and picks the first extension | No Opus+AAC pair. Safari can be handed `.ogg` |
| Music | `musicMenu` and `musicBattle`, 900 ms crossfade (`AudioManager.ts:192-210`) | One battle loop for every mode and boss. Plays at full level under the cinematics. Victory/defeat stingers sound over it (03 §6) |
| Ambience | one global `fireLoop` (`AudioManager.ts:212-223`), never turned off | Plays under the menus. No per-arena beds and no positional fire ring |
| Spatial | `stereo()` pan ±0.7, sampled once at start (`AudioManager.ts:165-173`) | No front/back. Projectiles in flight are silent. Moving sources are not tracked |
| Events | 40 of 53 bound. `ko`, `roundIntro`, `suddenDeath`, `fightCap`, `dodgeEvade`, `volley` and others are silent | SimDriver drops `fizzle`, `notCharged`, `beamEnd`, `cover` and `infected` (`SimDriver.ts:307,345-353,369,403,485`) |
| Bugs | — | `hurt` plays on 0-damage hits. A draw plays `defeat`. A cancelled windup keeps its charge sound. Held bolt with no mana plays `noMana` about 3×/s (02 §12.13) |
| Tests | none for audio | AUDIO_SPEC §8 needs coverage, director and asset QA tests |
| Constraints | `CONFIG.audio` is in `src/config.ts`, which is bundled into `dist/duel-sim.server.js` | Any edit changes `DUEL_SIM_VERSION`. New tuning must go in a client-only module (02 §10) |

---

## 2. Target architecture

### 2.1 Decision: drop Howler and build a native WebAudio graph with one AudioContext

Howler is removed: the import, and `howler` plus `@types/howler` in `package.json`. Reasons:

1. **Buses and the limiter need node access.** Howler connects every sound to `Howler.masterGain` → destination. Routing
   a sound into a music, sfx or ui bus means reaching into private `_node` fields.
2. **The director needs sample-accurate scheduling.** It must call `AudioBufferSourceNode.start(when, offset)` on a bar
   line, set `loopStart` and `loopEnd` to whole bars, and use `ctx.currentTime` as its clock. Howler exposes none of these.
3. **Moving 3D voices** need a PannerNode per voice that is updated every frame, a per-voice air-absorption filter, and
   Doppler applied through `playbackRate`. The engine controls all of these directly.
4. **Format choice and fallback** (Opus/AAC, then placeholder, then silence) and **scopes with refcounted unloading** are
   simpler when the cache holds plain `AudioBuffer`s.
5. **Sharing `Howler.ctx` gains nothing.** Every Howler feature we use would be replaced anyway. Keeping it would leave
   a second library able to create a second context.

**One AudioContext**, created lazily by `engine.unlock()` on the first gesture (`App.ts:523-531`). Creating it lazily
avoids Chrome's "AudioContext was not allowed to start" warning in the playtest console. It uses
`latencyHint: 'interactive'`, is never closed, and is a module singleton (a test asserts this). Bytes may be fetched
before the gesture; decoding waits until the context exists.

On iOS:
- Set `navigator.audioSession.type = 'playback'` where it exists, so the ringer switch does not mute WebAudio.
- Keep passive `pointerdown`/`keydown`/`touchend` listeners that call `ctx.resume()` whenever the state is not
  `running` (covers `suspended` and `interrupted`).

### 2.2 Module layout (`src/audio/`)

| File | WP | Role |
|---|---|---|
| `types.ts` | 1 (phase 0) | Frozen contract: ids, buses, `PlayOpts`, `VoiceHandle`, `AudioEngine`, `MusicDirector`, `UiCue`, ports (§11.2) |
| `audioConfig.ts` | 1 | Client-only tuning: bus trims, ducks, voice caps, spatial presets, HRTF budget, format order, debug flags. **Not** `CONFIG` |
| `manifest.ts` | 1 | Reads `sound_manifest.json`. Tolerates a top-level array or `{sounds\|entries:[…]}`. Groups `files` by stem into variants. Reads music meta (`bpm`, `beatsPerBar` default 4, `loopBars`), falling back to `MUSIC_META` in `musicConfig.ts` |
| `legacy.ts` | 1 | `ALIASES: Record<SoundKey, SoundId>` (§2.5), `FALLBACKS` (new id → placeholder key, rate, gain) and prefix rules |
| `engine.ts` | 1 | Context, bus graph, limiter, ducks, volumes, mute, pause, `visibilitychange`, `play`/`playTrack`, frame loop |
| `loader.ts` | 1 | Format choice, fetch (4 at a time), decode, refcounted scopes, fallback chain, "missing id" logged once in dev |
| `voices.ts` | 1 | Per-id, per-group and per-bus caps, priority steal, round-robin variants, pitch and gain jitter, per-id rate limits |
| `spatial.ts` | 1 | Listener from the camera, panner presets, HRTF budget, distance cull, air absorption, Doppler, `follow` emitters |
| `AudioManager.ts` | 1 | Legacy facade, composition root and `bind(game)` (§2.4). Re-exports `skinSound` |
| `testing/fakeAudio.ts`, `testing/fakeEngine.ts` | 1 (phase 0) | Fake `AudioContext` with a manual clock, and a recording `AudioEngine` for WP2–4 tests |
| `musicConfig.ts` | 2 | `MUSIC_META`, director timings, per-boss tension table |
| `director.ts` | 2 | Music state machine, stingers, low-health and urgency modifiers, final blow, dev log, `isFinalBlow` |
| `bossSounds.ts` | 2 | Power tells, fires and hazard loops; cinematic beats and cues; volleys; boss deaths; intro tags |
| `combatSounds.ts` | 3 | Casts, charges, impacts, blocks, hurt, KO, movement, footsteps, pickups, reward spells |
| `staffSounds.ts` | 3 | Per-staff and per-skin id tables, `skinSound()`, `matchScopeIds()` |
| `projectileSounds.ts` | 3 | Travel loops keyed by `netId`, flybys, Doppler, ult wave emitter |
| `uiSounds.ts` | 4 | Menu, HUD, countdown, clock tick, pause, online and loadout cues |
| `ambience.ts` | 4 | Per-theme beds and shift layers, fire ring emitter, braziers, pools, springs, vents, ring closing |
| `eventCoverage.ts` | 1 | `ALL_GAME_EVENTS`, `HANDLED` ∪ `IGNORED`, and a compile-time exhaustiveness check against `keyof GameEvents` |

Nothing under `src/audio/` may be imported by `src/sim-core/**`, `src/config.ts`, `campaign/levels.ts`,
`arena/layouts.ts`, `spells/rewardCatalog.ts`, `assets/manifest.ts` or `wizard/muzzleSets.ts`. Types flow one way:
audio imports `type` from those files, never the reverse.

### 2.3 Graph

```
voice: BufferSource → voiceGain → [airLPF] → [Panner(HRTF|equalpower) | StereoPanner] → group input
  sfx.player ┐
  sfx.enemy  ├→ sfxDuck → sfx (Effects slider) ─┐
  sfx.boss   │                                  │
  sfx.world  ┘                                  │
  sfx.focus ─────────────→ sfx (skips sfxDuck) ─┤   (KO hit and heartbeat skip the final-blow duck)
  ambience.bed, ambience.emitters → ambDuck → ambience (× Effects slider) ─┤
  musicTrack: trackDuck → trackLPF → trackShelf ┐                          │
  musicSting ───────────────────────────────────┴→ music (Music slider) ───┤
  ui (× Effects slider, never ducked) ─────────────────────────────────────┤
  voice (reserved: future boss barks) ─────────────────────────────────────┤
                    master (Master slider) → muteGain → hiddenGain → DynamicsCompressor → destination
```

Limiter (AUDIO_SPEC §3): threshold −6 dB, knee 3, ratio 8, attack 0.003 s, release 0.25 s.

### 2.4 Legacy facade (`AudioManager.ts`, keeps every current call site compiling)

| Member | New behaviour |
|---|---|
| `constructor()` | Builds engine, loader and voices. No context yet |
| `bind(game)` | Creates the director, boss, combat, projectile, UI and ambience modules. Registers one `game.onFrame`-driven update through `frame()` |
| `play(key: SoundKey \| SoundId, opts?)` | Legacy key → `ALIASES[key]`. `volume` → `gainDb = 20·log10(volume)`. `pos` → `spatial: 'combat'`. Returns `VoiceHandle \| null`. **All bindings call through this method using a late-bound `SfxPort` (`(id,o) => this.play(id,o)`), so the QA harness's monkey-patch (`skinScenarios.ts:337`) still sees every play** |
| `playMusic(key)` | `'musicMenu'` → `director.screen('menu')`. `'musicBattle'` → dev warning, no-op. `null` → `director.stop()` |
| `setAmbient(on)` | `ambience.setEnabled(on)` |
| `loadAll()` | Loads the `combat` scope, plus a `match` prefetch for the saved staff (`peekSavedStaff()`). Called from `main.ts:70` |
| `setVolumes(m,s,mu)` + new `setMuted(b)` | Bus gains. Mute is a separate `muteGain`, so slider values are kept |
| `setListener(pos,right)` | Kept for compatibility. New `frame(dt, camera)` sets position, forward and up from `camera.matrixWorld` |
| `setPaused(b)` | Engine, director, projectile and ambience pause (§3) |
| `gameplayMuted` | Accessor onto `engine.gameplayMuted`. Bindings skip; the director and ambience do not (menus still have music and a quiet bed) |
| new: `unlock()`, `screen(s, ctx?)`, `matchBegin(info)`, `theme(id)`, `bossCard(boss)`, `ui(cue)`, `frame(dt, cam)` | App-level entry points (§8.3) |

`skinSound(skin)` moves to `staffSounds.ts` and now returns a `SoundId`. `AudioManager.ts` re-exports it, so the import at
`skinScenarios.ts:5` keeps working.

`CONFIG.audio.maxDistance`, `pitchVariance` and `skinLaunchGap` become unused. **Leave them in `config.ts`.** Removing them
changes the server bundle. `master`, `sfx` and `music` remain the slider defaults (`Menus.ts:101-103`).

### 2.5 Legacy alias table (`legacy.ts`, the 54 `SoundKey`s)

| Legacy key → id | Legacy key → id |
|---|---|
| boltCast → `sfx_bolt_cast_sproto` | uiHover → `ui_hover` |
| boltHit → `sfx_bolt_impact_wizard` | uiClick → `ui_click` |
| fizzle → `sfx_bolt_fizzle` | gunshot → `sfx_skin_bullet_launch` |
| blastCharge / blastCast / blastExplode → `sfx_blast_charge` / `_cast` / `_explode` | grenadeThump → `sfx_skin_grenade_launch` |
| shieldUp → `sfx_shield_up` | rugWhoosh → `sfx_skin_rugroll_launch` |
| shieldBlock → `sfx_block` | phoneBlip → `sfx_skin_phone_launch` |
| shieldPerfect → `sfx_block_perfect` | pigOink → `sfx_skin_pig_launch` |
| stunCharge / stunBeam / stunHit → `sfx_stun_charge` / `_beam` / `_hit` | veggieCrunch → `sfx_skin_floret_launch` |
| ultReady / ultCharge / ultWave → `sfx_ult_ready` / `_charge` / `_wave` | fireRoar → `sfx_skin_hellfire_launch` |
| clash → `sfx_clash` | ticketSpawn / Pickup / Expire → `sfx_ticket_spawn` / `_pickup` / `_expire` |
| dodge → `sfx_dodge_roll` | bossRise / bossRoar / bossSlam → `sfx_boss_transform_rise` / `_burst` / `_slam` |
| hurt → `sfx_player_hurt` | lifePackSpawn / Pickup → `sfx_lifepack_spawn` / `_pickup` |
| noMana → `sfx_no_mana` | carpetWhoosh → `sfx_reward_carpet_cast` |
| pillarHit → `sfx_cover_hit` | pumpCoin → `sfx_reward_pump_cast` |
| pillarCrumble → `sfx_cover_break` | vapePuff → `sfx_reward_vape_cast` |
| fireBurn → `sfx_fire_burn` | lockBeep → `sfx_reward_lockon_cast` |
| fireLoop → `amb_fire_ring_loop` | breathRoar → `sfx_reward_breath_cast` |
| countdown → `ui_countdown` | spellLearned → `sting_spell_learned` |
| roundStart → `sting_countdown_go` (uiSounds) | musicMenu → `mus_menu` |
| roundWin / roundLose → `sting_round_won` / `sting_round_lost` | musicBattle → `mus_duel_moonlit` |
| victory / defeat → `sting_victory` / `sting_defeat` | |

`FALLBACKS` runs the other way: new id → placeholder.
- Explicit entries are the inverse of the table above.
- Prefix rules cover the rest:
  - `sfx_bolt_cast_*` → boltCast (alien_ray rate 0.85, fighters_might 0.8)
  - `sfx_skin_<skin>_launch` → today's `SKIN_SOUNDS` rows (`AudioManager.ts:29-41`)
  - `mus_boss_*` → musicBattle
  - `sting_match_point` / `sting_final_round` / `sting_sudden_death` → roundStart (rates 0.9 / 0.85 / 0.75)
  - `sting_draw` → roundLose at 1.1
  - `sting_checkpoint` → lifePackSpawn
- Travel loops, ambience beds and new stingers with no sensible stand-in are silent.

Placeholders resolve through `resolveAudio('audio/placeholder/<key>.mp3')`. Drop today's first attempt at `spec.path`
(`AudioManager.ts:115`).

---

## 3. Buses, gains and ducking (AUDIO_SPEC §3)

| Bus | Default trim (`audioConfig.buses`) | Slider | Ducked by |
|---|---|---|---|
| master | 0 dB | Master (`Settings.master`) + `mute` | tab hidden (to −∞) |
| music → musicTrack | 0 dB | Music | voice, impact, sting, transform, final blow, low health, pause |
| music → musicSting | 0 dB | Music | never (it ducks the track) |
| ambience | −4 dB | Effects | final blow, transform, pause, screen level (§7.4) |
| sfx (player/enemy/boss/world) | 0 dB; world −2 dB | Effects | final blow (focus exempt), pause |
| ui | −2 dB | Effects | never |
| voice | 0 dB | Master only (no content yet) | — |

Ducks are keyed (`engine.duck(key, spec)`). Per bus the **deepest active duck wins**; ducks do not add up. Re-triggering a
key extends its hold. Attack and release use `setTargetAtTime` with τ = ms/3.

| Duck key | Bus | Depth | Attack / hold / release | Trigger |
|---|---|---|---|---|
| `voice` | musicTrack | −6 dB | 30 / line / 300 ms | any `voice` bus play (future barks) |
| `impact` | musicTrack | −4 dB | 30 / 250 / 300 ms | blast within 8 m of the listener or hitting the local player; ult cast; power `fire` of strike/cone/flash; cinematic `slam`; `pillarBreak` within 10 m; `carpetRam` on the local player |
| `sting` | musicTrack | −9 dB | 50 / (sting length − 300) / 600 ms | every music-bus stinger |
| `transform` | musicTrack, ambience | −15 dB + LPF 1.2 kHz; amb −6 dB | 250 / until burst / — | `bossCinematic:start` (§7) |
| `finalBlow` | musicTrack −30 dB; sfxDuck −18 dB; ambience −12 dB | — | 30 / 200 / 400 ms | final blow (§7.5) |
| `lowHealth` | musicTrack | −3 dB + LPF 1.2 kHz (1.6 kHz in p3) | 150 / while / 400 ms | low-health modifier |
| `pause` | musicTrack −8 dB + LPF 900 Hz; sfx −∞; ambience −10 dB | — | 80 / while / 120 ms | `setPaused(true)` |

**Pause semantics** (replaces `AudioManager.ts:226-242`):
- While paused: the sfx bus fades to −∞ over 80 ms, then every **one-shot** sfx voice is stopped. This keeps the old
  "stop, don't resume" intent.
- Loops (travel, hazard, ambience emitters) keep running silently. The projectile and ambience frame updates freeze.
- On resume: 120 ms fade-in.
- UI is never paused.

**Tab hidden** (`engine.ts`, `document.visibilitychange`):
- Hidden: `hiddenGain` → 0 over 50 ms, then `ctx.suspend()`.
- Visible: `ctx.resume()`, then fade in over 200 ms.
- The director clock is `ctx.currentTime`, so it freezes along with the context.

**Mute:** `Settings.mute` (WP4). A toggle in Settings → Audio and on the pause sheet. It drives `muteGain` only.

---

## 4. Loading scopes

**Format choice.** `canPlayType('audio/ogg; codecs="opus"')` non-empty → `.ogg`; otherwise `audio/mp4; codecs="mp4a.40.2"`
→ `.m4a` (Safari/iOS). If decoding an `.ogg` fails once, set `oggBroken`, retry with `.m4a` and use `.m4a` from then on.

**Existence.** A file counts as present only if it is in `virtual:asset-index` (`AssetLoader.ts:10`), so there are no 404
probes.

**Fallback chain per variant stem:** chosen format → other format → `FALLBACKS` placeholder → silent no-op (`console.debug`
once per id in dev).

**Cache.** Decoded `AudioBuffer`s are keyed by URL and refcounted per scope. `unloadScope` drops buffers that reach zero
refs; voices still playing keep their own reference. Fetches run 4 at a time. Decoding uses the promise form of
`decodeAudioData`.

**Music memory.** Music is decoded whole, because the director needs loop points and scheduled starts. One 74 s stereo
48 kHz track is about 28 MB as PCM. At most mus_menu plus two match tracks are resident (≈85 MB), and SFX add about 20 MB.

| Scope | Ids (owner exports the list) | Load | Unload |
|---|---|---|---|
| `boot` | `UI_IDS` (WP4) + `mus_menu` | Bytes fetched at `main.ts` right after `new App` (`whenIdle` 0 ms). Decoded at `unlock()`. Menu music starts when decoded (≈100–300 ms after the gesture) | never |
| `combat` | `COMBAT_IDS` (WP3: shared spells, hurt, KO, movement, footsteps, pickups, reward spells) + `STING_IDS` (WP2) + `ui_countdown` | `loadAll()` at `main.ts:70` (idle, 2.5 s prod) and again in `matchBegin` (cheap repeat) | never |
| `match` | `matchScopeIds(staffs)` (WP3: cast, travel and impact sets for the player's and every opponent's equipped staff, from `wizard.staff?.id`; online from `StartMsg.staffs`) + `mus_duel_moonlit` when the mode is not gauntlet | `matchBegin`. The saved-staff set is prefetched in `loadAll` | Replaced at the next `matchBegin`. The last 3 staff sets are kept (LRU) because the attract duel reuses them. `mus_duel_moonlit` is unloaded when `bossCard` loads a boss scope |
| `arena:<theme>` | `ambience.scopeIds(theme)` (WP4): `amb_<theme>` bed, `amb_<theme>_shift2/3` layers, theme footsteps, `amb_brazier_loop`, `amb_fire_ring_loop` | `audio.theme(id)` from `dressEnemy` (`App.ts:1292`). `moonlit` loads in boot idle | The previous theme is unloaded when another theme loads. `moonlit` is pinned (menus) |
| `gauntlet` | `GAUNTLET_IDS` (WP2): `sting_boss_intro`, `sting_phase_riser`, `sting_phase_hit`, `sting_checkpoint`, `sting_spell_learned`, `sting_gauntlet_complete`, generic power tells and fires, transform beats, `sfx_pulse_hit`, `sfx_heartbeat_loop` | first `bossCard` or story opening in gauntlet mode | `toMenu()` (`App.ts:1466`) |
| `boss:<id>` | `bossScopeIds(boss)` (WP2: `mus_boss_<id>_base/intense`, per-fighter power tells and fires, cinematic cues of its styles, death and intro tags, pulse sample) ∪ `skinScopeIds(boss)` (WP3: launch and travel for its bolt and blast skins) | `audio.bossCard(boss)` when the card shows (`App.ts:1180`, after models are ready). The fight does not wait: whatever has not decoded is dropped (one-shots) or starts late (loops) | When another boss card loads, and on `toMenu()` |

Boss music id: `sahil→sahil`, `obama(+midget)→pumpdump`, `broccoli`, `agent`, `tinubu` (`levels.ts:232,286,395,442,495`).
`grove` and `glacier` have no bed; ambience is silent there.

---

## 5. Voices: limits and priorities (`voices.ts`, `audioConfig.voices`)

| Group | Default priority | Group cap | Notes |
|---|---|---|---|
| boss | 90 (power tells 95) | 10 | Tells must never be stolen by bolts |
| player (local wizards) | 80 (footsteps 40) | 12 | own casts, hurt, noMana, pickups |
| enemy | 70 (footsteps 45) | 14 | rival and partner casts and impacts |
| world | 50 | 10 | cover, pickups spawn, debris, vents |
| focus | 100 | 3 | KO hit, heartbeat. Exempt from the final-blow duck |
| travel loops (projectileSounds) | owner's group − 10 | 16 loops in total | the nearest 16 are kept, re-ranked every 6 frames, extras fade out over 80 ms |
| ambience | 40 | bed 3 + emitters 10 | emitters culled beyond the preset distance |
| ui | 30 (hover 20) | 6 | hover: max 2 instances, 40 ms gap |
| music | — | 2 tracks + 3 stings | director-managed, never stolen |

**Global sfx cap** is 40. **Per-id cap** is manifest `maxInstances`, default 4 (bolt cast 6, bolt impact 6, footsteps 4,
heartbeat 1, skin launches 6).

**Stealing.** When any cap is full:
- Choose the victim by lowest priority, then oldest; for loops, the farthest.
- A new voice whose priority is lower than every candidate is dropped.
- Stolen voices fade out over 15 ms (no clicks).

**Variation** (AUDIO_SPEC §4):
- Variants round-robin through a shuffle bag with no immediate repeat.
- Pitch jitter is ±3 % by default; footsteps and impacts use ±6 % (manifest `pitchJitter`). It is applied through
  `playbackRate`, replacing today's ±7 %.
- Gain jitter is ±1.5 dB.
- `exactPitch` and `noGainJitter` turn the jitter off.

**Rate limits** (`minIntervalMs` per id, default 25):
- skin launches: 35 ms (replaces `CONFIG.audio.skinLaunchGap`)
- `sfx_no_mana`: 700 ms per wizard (bug fix §9)
- `ui_slider_tick`: 50 ms
- `sfx_toxic_tick`: 300 ms

**Cull.** A 3D voice whose start attenuation is below −40 dB is never started.

---

## 6. Spatial model (`spatial.ts`)

### 6.1 Listener

Updated every frame in `AudioManager.frame()`. It runs from `App.frame` via `game.onFrame` (`App.ts:282`), after
`spells.sync` (`Game.ts:758`) and the camera rig, before hooks finish (`Game.ts:803`).
- Position: `camera.position`.
- Forward: −Z column of `camera.matrixWorld`. Up: its Y column.
- Split screen: position is `feel.listener` (the midpoint, `Game.ts:786-793`), orientation is rig 0.
- AudioParam path: `setTargetAtTime(v, now, 0.015)`. Fallback: `setPosition`/`setOrientation` where `positionX` is
  missing.
- `audioConfig.listenerPull` (default 0) can move the listener toward the player's head later if distances feel off.
  The camera sits 4.9 m behind with a 1.3 m shoulder (`config.ts:1057-1059`).

### 6.2 3D vs 2D

| 3D (PannerNode) | 2D |
|---|---|
| Opponent `castStart`, `cast`, `skinLaunch`, `volley`, opponent footsteps, jumps and lands | The local player's own casts and charges: `spatial:'own'`, a StereoPanner with pan = clamp(listener-local x / d) × 0.25, no distance attenuation. Split screen pans by seat: P1 −0.35, P2 +0.35 |
| **Every projectile in flight**: travel loop keyed by `netId`, own projectiles included (−6 dB, 120 ms fade-in so they do not mask the cast). Flybys | Own hurt, heartbeat, noMana, notCharged, ultReady, pickup confirms, own footsteps (−8 dB) |
| Impacts, explosions, clashes, blocks, stuns, dodge-evades, KO body at the loser | UI, countdown, stingers, music |
| Boss power tells (at the boss, or at the reticle for strike), fires (at each piece), hazard loops (cloud, sweep, seekers following `game.spells.powers` views) | Ambience beds (stereo files) |
| Cover hits and breaks, ticket and life-pack spawn and expire, vents, springs, pools | Transform beats `rise`/`burst`/`slam` and cinematic cues (the camera is choreographed; 2D wide reads better), `arenaShift` rumble |
| Fire ring: **one emitter at the ring point nearest the listener**, moved every frame (`center + dir(listener) × arena.fireRadius`). 10 braziers as static emitters | — |
| Ult wave: an emitter at the nearest point of the expanding ring | Own ult cast |

### 6.3 Panner presets (arena radius 27.8 m, so up to about 56 m across)

All presets use `distanceModel 'inverse'`. Gain = ref / (ref + rolloff·(d − ref)). `maxDistance` is enforced by
`spatial.ts` as a cull, because WebAudio ignores it for the inverse model.

| Preset | ref | rolloff | cull | Gain at 10 / 20 / 40 m | Panning | Air LPF |
|---|---|---|---|---|---|---|
| `combat` | 6 | 0.75 | 60 m | −3.6 / −8.8 / −14 dB | HRTF if d < 25 m and budget allows, else equalpower | yes |
| `projectile` | 3 | 1.2 | 45 m | −11.6 / −17 / −23 dB (whoosh grows as it nears) | HRTF for the 6 nearest opponent-owned, else equalpower | yes, + Doppler |
| `boss` | 8 | 0.6 | 80 m | −1.2 / −6 / −11 dB | HRTF always (up to 4, exempt from the budget) | yes |
| `world` | 4 | 1.0 | 50 m | −8.8 / −15 / −21 dB | equalpower | no |
| `emitter` | 2 | 1.6 | 20 m | −17 / −23 dB / culled | equalpower | no |

- **HRTF budget:** `audioConfig.hrtfBudget = 12` (4 when `hardwareConcurrency ≤ 4` or the UA is mobile). The panning
  model is chosen at voice start and never switched mid-voice.
- **Air absorption:** one Biquad lowpass per 3D voice. 18 kHz at ≤ 10 m, falling exponentially to 5 kHz at 50 m,
  updated per frame for moving voices.
- **Doppler** (projectiles only): `rate × (1 + clamp(−v_radial/343 × 0.5, ±0.06))`, smoothed with τ 30 ms. Bolts fly at
  52 m/s.
- **Flyby:** an opponent projectile whose distance to the listener starts rising after a minimum under 2.5 m plays
  `sfx_bolt_flyby` once at that point (HRTF).
- **`follow`:** `PlayOpts.follow` returns a position each frame, or `null` to end the voice with a 50 ms fade.

---

## 7. Music director (`director.ts`, WP2)

### 7.1 Tracks and grid

| Id | BPM | Bars | Bar (s) | Loop (s) |
|---|---|---|---|---|
| `mus_menu` | 96 | 28 | 2.500 | 70.0 |
| `mus_duel_moonlit` | 132 | 48 | 1.818 | 87.3 |
| `mus_boss_sahil_base/intense` | 120 | 36 | 2.000 | 72.0 |
| `mus_boss_pumpdump_*` | 128 | 36 | 1.875 | 67.5 |
| `mus_boss_broccoli_*` | 140 | 40 | 1.714 | 68.6 |
| `mus_boss_agent_*` | 120 | 36 | 2.000 | 72.0 |
| `mus_boss_tinubu_*` | 100 | 30 | 2.400 | 72.0 |

Bars come from `docs/audio/prompts_music.json`; the manifest overrides them.

- Each track loops with `loopStart 0`, `loopEnd = loopBars·beatsPerBar·60/bpm`. This also guards against a seam tail left
  in the file.
- Each `TrackHandle` exposes `t0` (the ctx time of bar 0, adjusted for `offset`).
- Quantise: `next(grid) = t0 + ceil((now + 0.05 − t0)/unit)·unit`, where unit is a bar or a beat.
- `'bar'` waits at most one bar; if that is over 2.5 s, it falls back to the next beat.
- With no metadata (placeholder fallback), transitions become a 1.5 s crossfade (AUDIO_SPEC §5).
- New starts that follow a game beat ("Duel!", "Fight!") **define** the downbeat. They start bar 0 at the event time
  rather than waiting for the old grid.

### 7.2 States and modifiers

Base states: `silent, menu, story, prefight, duel, duel_final_round, boss_intro, boss_p1, boss_p2, boss_p3, transform,
victory, defeat, draw, reward, complete`.

Modifiers:
- `low_health`: enter when the local player is alive and hp < 0.30 (matches the vignette at `HUD.ts:644`). Exit when hp
  > 0.40 (the life-pack threshold, `config.ts:1022`), or on KO, `roundEnd`, `checkpoint` or a screen change. Only in
  duel and boss states. Thresholds live in `musicConfig.ts`.
- `urgency`: `suddenDeath` or `fightCap` until `roundEnd`.
- `paused`.

Inputs:
- App calls through the facade: `screen()`, `matchBegin()`, `setPaused()`.
- Bus events: `roundIntro, countdown, roundStart, roundEnd, matchEnd, ko, suddenDeath, fightCap, checkpoint, bossStage,
  bossEvolve, bossCinematic`.
- `update(dt)` polls health through `DirectorHost`.

### 7.3 Transitions

| From → to | Trigger | Rule |
|---|---|---|
| silent → menu | `unlock()` + `screen('menu')` | `mus_menu` fades in over 1.5 s |
| menu ↔ story | `screen('story')` / next screen | Same track: LPF 2.5 kHz and −6 dB over 1.0 s, undone on return |
| menu/story/results → prefight | `bossCard(boss)` | 2.0 s crossfade to `mus_boss_<id>_base` "stripped": −10 dB, LPF 700 Hz (rhythm muffled), not quantised |
| prefight → boss_intro | `matchBegin({boss})` | Dip to −18 dB over 0.5 s. `sting_boss_intro` at now+0.1, plus the per-boss tag (§7.6) |
| boss_intro → boss_p1 | `roundStart` | The stripped track stops (60 ms). Base starts at bar 0 **at roundStart**, so the downbeat lands on "Duel!", with no filters |
| boss_pN → transform | `bossCinematic:start` (`BossCinematic.ts:592`) | `transform` duck. `sting_phase_riser` scheduled so its peak lands on the predicted burst: `start(now, max(0, riserLen − burstAt))`, where burstAt = 0.46×3.2 = 1.47 s (stage 2) or 0.46×4.4 = 2.02 s (stage 3) |
| transform | `preburst` (new, stage 3, `BossCinematic.ts:750`) | bossSounds plays the pre-hit. The riser dips 3 dB for 150 ms |
| transform | `burst` (`:846`) | Riser stops (40 ms). `sting_phase_hit`. The old track stops (150 ms) or runs its per-boss stage-3 exit effect (§7.6). Skip at 3.5× is handled because the hit fires on the beat, not on a prediction |
| transform → boss_p2/p3 | `resume` (`:652`) | If `furthestStage()` rose: `mus_boss_<id>_intense` starts at bar 0 (p3 starts at `p3StartBar`, default 0) on "Fight!". Otherwise (double fight, second boss catching up): restore the ducked track over 400 ms |
| headless boss_pN → N+1 | `bossEvolve` while `!cinematicsLive()` | `sting_phase_hit` now. Crossfade to intense at the current track's next bar (0.3 s) |
| p3 processing | entering boss_p3 | intense + trackGain +1.5 dB + high-shelf +2.5 dB @ 5 kHz + `sfx_pulse_<boss>` (falling back to `sfx_pulse_hit`) at −12 dB on every bar downbeat (100 ms lookahead scheduler). Low-health LPF becomes 1.6 kHz |
| menu → duel | `matchBegin({kind:'duel'})` | `mus_menu` fades out over 1.5 s. Ambience only through the intro |
| duel | `roundIntro` | Match point / final round from `match()` (same test as `HUD.ts:418`): both on `roundsToWin−1` → `sting_final_round`; one side → `sting_match_point`. Skipped when `single` or practice. Arms `duel_final_round` |
| → duel / duel_final_round | `roundStart` | Round 1: `mus_duel_moonlit` starts at bar 0 on roundStart; uiSounds plays `sting_countdown_go` ("Duel!") on the same beat. Later rounds: the track keeps playing and un-ducks. Final round: p3-style processing from the next bar |
| duel* / boss_p* | `suddenDeath` / `fightCap` | `sting_sudden_death`. `urgency` modifier: p3 processing from the next bar |
| any match | `roundEnd`, not decided | `sting_round_won` / `_lost` / `_draw` (+ `ui_time_buzzer` if reason `time`). Track ducked −9 dB until the next roundStart |
| any match | `roundEnd`, decided (`wins[i] ≥ roundsToWin`, `Match.ts:189`) | **Final blow** (§7.5) |
| any | `matchEnd` | Plays `sting_victory` / `_defeat` / `_draw` **only if final blow did not already**. Fixes the double stinger |
| victory/defeat/draw → results | `screen('results')` (`App.ts:1824`) | After the sting ends: `mus_menu` at −6 dB, fading in over 2.5 s |
| results → reward | `screen('reward',{spell})` (`App.ts:1568`) | mus_menu −14 dB and LPF 2 kHz (0.3 s). `sting_spell_learned`. At +1.2 s, bossSounds' `sfx_reward_<spell>_cast` tag (2D). At sting end + 0.2 s, menu returns to −4 dB unfiltered, the "triumphant soft loop", until the button |
| any → complete | `screen('complete')` | `sting_gauntlet_complete`, then mus_menu at 0 dB |
| boss_pN | `checkpoint` | `sting_checkpoint`. Phase track fades out over 400 ms. At the next `roundStart` (the sim replays the intro and countdown, `world.ts:265-269`) the same phase track restarts at bar 0 |
| any | rapid successive screen calls | The newest wins. Pending scheduled starts are cancelled. A transition to the current state is a no-op |

### 7.4 Ambience levels per screen

Called by the facade on `ambience.setMode()`.

| Screen | Ambience level |
|---|---|
| silent, story | off |
| menu | bed −10 dB (attract arena), no ring or braziers |
| prefight | boss arena bed −6 dB |
| match | 0 dB, plus emitters |
| results, reward | −14 dB |

### 7.5 Final blow

Trigger: `roundEnd` with `reason 'ko'` when decided.
- Same tick as `ko`; `wins` are already applied (`SimDriver.ts:84-85`, `world.ts:405-417`).
- `isFinalBlow(...)` is exported from `director.ts` and shared with bossSounds.

Sequence:
1. `t0`: the `finalBlow` duck. The KO hit (`sfx_ko_hit`, group `focus`) is already playing from combatSounds.
2. `t0 + 0.20 s`: the track stops. bossSounds plays `sfx_boss_death_<fighter>` (fallback `sfx_boss_death`), or
   `sfx_player_ko` for a loss.
3. `t0 + 0.60 s`: `sting_victory` or `sting_defeat`. The `stingPlayed` flag is set.

Tinubu gets +0.4 s of silence before step 2.

Local Versus: any local winner plays `sting_victory`. `winner null` plays `sting_draw`.

### 7.6 Boss tension plan

Every fight: intro sting + dip at matchBegin, theme on "Duel!", riser → hit → intense theme on "Fight!", p3 processing,
final-blow sequence.

| Boss | Intro tag (`sfx_boss_intro_<id>`) | p1 → p2 extra | p2 → p3 exit effect on `burst` (runtime, credit-free) | Pulse (`sfx_pulse_<id>`) |
|---|---|---|---|---|
| sahil | coin jingle + merchant chuckle | `coins` cue already sits on the burst | **Tape stop**: old track `playbackRate` 1 → 0.3 over 400 ms, then stop ("rug pulled") | darbuka hit |
| pumpdump (obama+midget) | cash register + ringtone | Intense enters +0 st; partner KO → `sting_partner_down` (sad trombone, music bus) | **Pitch dive** (same ramp, 600 ms) | sidechain kick |
| broccoli | inhale + donation "ding" | The `inhale` cue drives track LPF → 300 Hz; the burst opens it | LPF slam closed during `start`, open on hit | 808 cowbell |
| agent | radio click + murmur | — | **[REDACTED] stutter**: 4 gain gates of a 1/16 note (`setValueCurveAtTime`) in the 0.5 s before the predicted burst | heartbeat kick |
| tinubu | demonic growl | Track LPF 300 Hz ("drone only") during `start` | Organ/choir is in the intense file; +0.4 s extra final-blow silence | talking-drum bend |

Per-boss values (`p3StartBar`, exit effect, pulse id, intro tag, extra silence) live in `musicConfig.BOSS_TENSION`.

**Double fight.** Stage = `game.furthestStage()` (`Game.ts:456-458`). A cinematic always ducks and plays riser/hit, but
only a **rise** in the furthest stage switches tracks.

### 7.7 Dev log

Every state or modifier change pushes this record to a 200-entry ring:

```ts
{ t: ctxTime, wall: performance.now(), from, to, reason /* event or call */, track: id|null, modifiers: string[] }
```

- The ring is `window.__audioDirectorLog`. It exists in DEV, or when `?audiolog` or
  `localStorage['sproto.audio.debug']==='1'`.
- `console.debug('[music]', …)` only with that flag.
- The browser playtest reads the array: menu → prefight → boss_intro → boss_p1 → transform → boss_p2 → … → victory.
- `__audioDirectorLog` does not trip `check-prod-debug.mjs` (it bans `__duel`, `QAHarness`, …).

---

## 8. Event hooks (client side only)

### 8.1 New and changed bus events

Types are added in phase 0 to `src/core/events.ts`, which is client-only.

| Event | Payload | Emitter (owner) |
|---|---|---|
| `fizzle` | `{wizard: Wizard\|null; pos; spell: 'bolt'}` | `SimDriver.ts:307-309` (keep the FX, add the emit). WP3 |
| `notCharged` | `{wizard}` | `SimDriver.ts:403-405`. WP3 |
| `beam` | `{wizard; from: Vector3; to: Vector3}` | `SimDriver.ts:350-353` at `beamEnd` (from `beamFrom`/`beamCaster`). WP3 |
| `coverBlock` | `{pos}` | `SimDriver.ts:369-371` (`cover`). WP3 |
| `infected` | `{wizard\|null; pos}` | `SimDriver.ts:485-487`. WP3 |
| `castCancel` | `{wizard; spell: SpellId}` | `SimDriver.apply()` (`:132`) stores `prevCast[i] = seat.cast?.spell` before `applyWizard`. `present()` (`:241-243`) collects the wizards with a `cast` event this tick, and after the loop emits `castCancel` for each wizard whose windup vanished without one. WP3 |
| `bossCinematic.beat` + `'preburst'` | union widened | `BossCinematic.ts:750-755` emits it. WP2 |

**Online guests:** `NET_EVENTS` (`src/net/events.ts:17-49`) is append-only wire format; do not change it in this
overhaul. Guests still get charge-stop through the per-frame guard (§9.3), because snapshots carry `w.cast`
(`snapshot.ts:122`), and projectile ends through the pool diff. Guests do not hear `fizzle`, `notCharged` or `beam`.
Online uses even rules, so this is acceptable.

### 8.2 Accessors and polling (no events)

- **Footsteps (WP3):**
  - `Animator.ts`: add `stepCount`, incremented where `phase` wraps or crosses 0.5 (`Animator.ts:649`). Contact phases
    are per-clip constants, default [0, 0.5].
  - `WizardVisual.ts`: add a getter `stepCount` returning `animator ? animator.stepCount : Math.floor(stepPhase/Math.PI)`
    (`:260`, `:286`, `:1347`).
  - combatSounds polls `w.visual.stepCount` per wizard per frame (grounded, speed > 0.5, alive).
- **Projectiles (WP3):** diff `game.spells.pool.active` by `netId` each frame. Pooled objects are reused, so the key is
  never the object. Read `.group.position`, `.vel`, `.kind`, `.skin`, `.owner`, `.caster.staff`.
- **Ult wave (WP3):** `game.sim.world.spells.waves`, or the SpellFx mirror (`SimDriver.ts:170-187`).
- **Boss hazards (WP2):** `game.spells.powers` views (`SimDriver.ts:206-219`), diffed by hazard id.
- **Match point (WP2):** in the `roundIntro` handler, from `game.match.wins` and `game.match.roundsToWin`
  (`Match.ts:168`). Skip `single` and practice.
- **Low health (WP2):** `game.player.health / maxHealth` in `update()`.
- **Fire ring / braziers (WP4):** `arena.fireRadius` (`Arena.ts:293`). New `Arena.brazierPositions(out: Vector3[])`
  from `brazierFlames` (`:305`).
- **Clock tick (WP4):** `game.match.timer` whole-second crossings under 10 s, Quick Duel only.

### 8.3 App/main integration (WP1, `App.ts` and `main.ts` only)

| Site | Change |
|---|---|
| `App.ts:278` | `uiSound: (kind) => this.audio.ui(kind)` |
| `App.ts:523-531` | `firstGesture`: `this.audio.unlock()`; if menu, `this.audio.screen('menu')`. Remove `setAmbient(true)` |
| `App.ts:592` | `this.audio.ui('join')` |
| `App.ts:739-744` | `peer` → `ui(present ? 'peerBack' : 'peerLeft')`; `found` → `ui('matchFound')`; `rematch` → `ui('rematch')`; `cancel` → `ui('peerLeft')` |
| `App.ts:1078` | Also call `this.audio.setMuted(s.mute)` |
| `App.ts:1180` | After `enterMenuState('gauntlet')`, call `this.audio.bossCard(boss)` (loads `gauntlet` + `boss:<id>`; director prefight) |
| `App.ts:1292` | After `applyTheme`, call `this.audio.theme(theme)` |
| `App.ts:1348-1352` | Replace `loadAll`/`playMusic`/`setAmbient` with `this.audio.matchBegin({ mode: this.mode, boss, staffs: g.wizards.map(w => w.staff?.id ?? null) })` |
| `App.ts:1466` (`toMenu`) | Call `this.audio.leaveGauntlet()` (unloads `gauntlet` and `boss:*`) |
| `App.ts:1506` | `this.audio.screen('menu')` |
| `App.ts:1568` | `this.audio.screen('reward', { spell: id })` |
| `App.ts:1583, 1609, 1625, 1637, 1652, 1677` | `this.audio.screen('story')` before each `menus.showStory` |
| `App.ts:1707` | `this.audio.screen('complete')` |
| `App.ts:1824` | `this.audio.screen('results')` |
| `App.ts:1871-1873` | `this.audio.frame(dt, cam)`; drop `tmpRight` |
| `main.ts:55-56` | After `new App`: `app.audio.prefetchBoot()` (fetch only). `main.ts:70` unchanged |

### 8.4 Files that must not change

- `src/sim-core/**`, `src/config.ts` (including `CONFIG.audio`), `src/campaign/levels.ts`, `src/arena/layouts.ts`,
  `src/spells/rewardCatalog.ts`, `src/assets/manifest.ts` (`SOUNDS` stays as the `SoundKey` source; it shares a file with
  `MODELS`), `src/wizard/muzzleSets.ts`.
- `src/net/**` (wire format), `vendor/hub-sdk/**`, `dist/duel-sim.server.js`, `tests/golden/**`.
- Gate: `npm run check:server-sim` must pass unchanged.

---

## 9. Fixes for the four mapping bugs (02 §12.13)

1. **`hurt` on 0-damage hits** (`AudioManager.ts:273-276`). In `combatSounds` `damage`:
   - `amount <= 0` → `sfx_hit_immune` (3D, dull tink), never hurt.
   - Local target → `sfx_player_hurt` (2D; `_heavy` when amount ≥ 16).
   - Otherwise → `sfx_hit_confirm` (3D at `point`).
   - Kinds: `scorch` → `sfx_fire_burn`; `fire` → none; `toxic` → `sfx_toxic_tick` (rate-limited); `ram` → none
     (`carpetRam` covers it); `trail` → `sfx_blink_trail_hit`.
2. **A draw plays `defeat`** (`:375-378`).
   - `winner === null` → `sting_round_draw` (round) or `sting_draw` (match).
   - `isPlayer` is replaced by `isLocal(w) = game.localSeats.some(i => game.wizards[i] === w)`, so Local Versus P2 wins
     are not defeats.
   - Victory and defeat move to the director (§7.5).
3. **Charge keeps playing after a cancelled windup** (`:250-253`).
   - `castStart` stores `charge.set(wizard, handle)`.
   - Stop it with a 60 ms fade on `castCancel`; on `cast` (30 ms, as the release sound starts); on `stunned`, `ko` and
     `roundEnd`.
   - Per-frame guard: `!w.cast` for 2 frames stops it. This also covers online guests and the legacy path.
4. **`noMana` repeats about 3×/s** (`:364-366`). Play only for local wizards, at most once per 700 ms per wizard
   (`combatSounds` map of last time). `notCharged` gets its own `sfx_ult_not_charged` with the same gate.

---

## 10. Tests (AUDIO_SPEC §8)

Tests are vitest files in `src/audio/*.test.ts`, collected by `vite.config.ts:140`. Use `// @vitest-environment happy-dom`
where DOM or `window` is needed. `fakeAudio.ts` gives a manual-clock `FakeAudioContext`: nodes record `connect` and every
AudioParam automation call; `decodeAudioData` returns fake buffers with set durations; there is a constructor counter.

| File (WP) | Asserts |
|---|---|
| `manifest.test.ts` (1) | Reads `sound_manifest.json` with `fs`.<br>• Ids are unique and match `^(mus\|amb\|sfx\|sting\|ui\|vo)_[a-z0-9_]+$`.<br>• Bus and scope are valid.<br>• Every `files[]` path exists under `public/assets/`, each stem has both `.ogg` and `.m4a`, and the stem count equals `variants`.<br>• Music entries have bpm, beatsPerBar and loopBars (or `MUSIC_META`).<br>• `status:'synth'` entries have a `FALLBACKS` row whose placeholder exists |
| `coverage.test.ts` (1) | • Every `SoundKey` in `SOUNDS` has an `ALIASES` target that is a manifest id.<br>• `IDS` exported by director, bossSounds, combatSounds, staffSounds, projectileSounds, uiSounds and ambience (dynamic families enumerated over `STAFF_IDS`, skins, `BOSSES`, power kinds, cues and themes) are all manifest ids.<br>• Smoke test: each binding module is wired to `fakeEngine` and a private `Emitter<GameEvents>`, one synthetic payload is fired per `HANDLED` event, and every requested id must be in the manifest.<br>• `HANDLED ∪ IGNORED` equals `ALL_GAME_EVENTS`. `eventCoverage.ts` also fails **typecheck** if `keyof GameEvents` gains an unlisted event. `callout` and `bossStage` are in `IGNORED` with reasons |
| `engine.test.ts` (1) | • One context across repeated `unlock()`.<br>• Bus graph and limiter settings.<br>• Sliders and mute map to gains.<br>• Deepest-duck-wins and hold extension.<br>• `visibilitychange` suspends and resumes.<br>• Pause: one-shots stopped, loops kept.<br>• Format: Safari `canPlayType` → `.m4a`; `.ogg` decode failure → `.m4a` retry.<br>• Missing file → placeholder → silent with a single dev log |
| `voices.test.ts` (1) | Per-id, group and bus caps; priority steal; dropping a lower-priority newcomer; round-robin with no immediate repeat; jitter bounds; rate limits; −40 dB cull |
| `spatial.test.ts` (1) | Listener vectors from a camera matrix, presets and gains at 10/20/40 m, the HRTF budget, `follow` updates and null-ends, Doppler clamp |
| `legacy.test.ts` (1) | `audio.play('gunshot')` → `sfx_skin_bullet_launch`. Monkey-patching `audio.play` intercepts binding plays (the harness contract) |
| `director.test.ts` (2) | Fake host and clock.<br>• Gauntlet: menu → prefight(sahil) → boss_intro → p1@roundStart (bar 0 at that time) → transform (riser offset for stage 2) → burst hit → p2 intense@resume → p3 (+processing, pulses on bars) → final blow (stop at +0.2, victory at +0.6) → matchEnd plays no second sting → results.<br>• Duel: final-round switch on the next bar at 132 BPM (1.818 s), `sting_match_point`.<br>• Draw → `sting_draw`.<br>• Low health: 0.29 enters, 0.35 holds, 0.41 exits.<br>• Double fight: obama→1 switches, midget→1 restores, obama→2 → p3.<br>• Checkpoint restarts at roundStart.<br>• Headless evolve.<br>• Log entries |
| `bossSounds.test.ts` (2) | A tell stops on the first `fire`; per-fighter id falls back to per-kind; hazard loops follow and end; death is deferred on the final blow |
| `combatSounds.test.ts` (3) | The four bug fixes; own vs opponent spatial preset; footstep crossings; per-staff ids |
| `projectileSounds.test.ts` (3) | Spawn, move, release by `netId`; a reused pool object with a new `netId` swaps the loop; nearest-16 cap; flyby once; ult-wave nearest point |
| `uiSounds.test.ts`, `ambience.test.ts` (4) | Cue map and rate limits. Theme swap loads and unloads scopes. Ring emitter at nearest point. Brazier cull. Screen levels |

Also required:
- `npm run typecheck`, `npm test`, `npm run check:server-sim`, `npm run build`.
- `process-audio.mjs --check` on the delivered files.
- Browser playtest: menu → Quick Duel → gauntlet fight 1 through a transformation. No console errors, and
  `__audioDirectorLog` shows the expected states.
- Update `skins.launch_sounds_and_cues` (`skinScenarios.ts:328-372`, WP3):
  - `skinSound(skin)` must be in the manifest (`hasSound`).
  - The agent bolt plays `skinSound('bullet')` and no `sfx_bolt_cast_*`.
  - The player bolt plays `boltCastId(game.player.staff)`.
  - The pig blast plays `skinSound('pig')`.

---

## 11. Work plan

### 11.1 Phase 0 (WP1, about half a day, merged before the others start)

1. `types.ts` (below).
2. `testing/fakeEngine.ts` and `testing/fakeAudio.ts`.
3. The `events.ts` type additions (§8.1; types only).
4. **Stub files** with the exact exported signatures below, each returning no-ops: `director.ts`, `musicConfig.ts`,
   `bossSounds.ts`, `combatSounds.ts`, `staffSounds.ts`, `projectileSounds.ts`, `uiSounds.ts`, `ambience.ts`.
5. `eventCoverage.ts` with every event in `IGNORED`. Each WP moves its events into `HANDLED`. This is the one shared
   file: changes are one-line list moves, so merges are trivial.

After phase 0, each stub belongs to its WP. Nobody edits another package's files.

### 11.2 Contract (`src/audio/types.ts`)

```ts
import type { Vector3, Camera } from 'three';
import type { GameEvents } from '../core/events';
import type { Wizard } from '../wizard/Wizard';
import type { BossDef } from '../campaign/levels';
import type { StaffId } from '../staff/catalog';
import type { RewardSpellId } from '../spells/rewardCatalog';

export type SoundId = string;
export type BusId = 'master' | 'music' | 'musicTrack' | 'musicSting' | 'ambience' | 'sfx' | 'ui' | 'voice';
export type VoiceGroup = 'player' | 'enemy' | 'boss' | 'world' | 'focus' | 'ambience' | 'ui' | 'sting' | 'voice';
export type SpatialPreset = 'combat' | 'projectile' | 'boss' | 'world' | 'emitter' | 'own' | 'none';
export type BossMusicId = 'sahil' | 'pumpdump' | 'broccoli' | 'agent' | 'tinubu';
export type ScopeId = 'boot' | 'combat' | 'gauntlet' | 'match' | `arena:${string}` | `boss:${BossMusicId}`;
export interface Vec3Like { readonly x: number; readonly y: number; readonly z: number }

export interface PlayOpts {
  pos?: Vec3Like;                         // 3D at this point (preset from group unless `spatial`)
  follow?: () => Vec3Like | null;         // moving emitter; null ends the voice (50 ms fade)
  spatial?: SpatialPreset;
  group?: VoiceGroup;                     // default: manifest group
  bus?: BusId;                            // default: manifest bus (stingers: 'musicSting')
  gainDb?: number;                        // added to manifest gainDb
  rate?: number;                          // multiplies after jitter
  exactPitch?: boolean;
  noGainJitter?: boolean;
  loop?: boolean;
  priority?: number;
  fadeInMs?: number;
  when?: number;                          // ctx time; default now
  offset?: number;                        // seconds into the buffer
  variant?: number;
  hrtf?: boolean;                         // request HRTF (subject to budget unless preset 'boss')
  duck?: 'impact';                        // also trigger the impact duck
}

export interface VoiceHandle {
  readonly id: SoundId;
  readonly alive: boolean;
  readonly endTime: number;               // ctx time; Infinity for loops
  stop(fadeMs?: number, at?: number): void;
  setGainDb(db: number, rampMs?: number, at?: number): void;
  setRate(rate: number, rampMs?: number, at?: number): void;
  setPosition(p: Vec3Like): void;
}

export interface MusicMeta { bpm: number; beatsPerBar: number; loopBars: number; loopSeconds: number }
export interface TrackOpts { when?: number; offset?: number; gainDb?: number; fadeInMs?: number }
export interface TrackHandle extends VoiceHandle {
  readonly meta: MusicMeta | null;
  readonly t0: number;                    // ctx time of bar 0
  nextBoundary(grid: 'bar' | 'beat', after?: number): number;
}

export interface BusControl {
  setGainDb(db: number, rampMs?: number, at?: number): void;
  setLowpass(hz: number | null, rampMs?: number, at?: number): void;   // musicTrack only
  setHighShelf(db: number, rampMs?: number, at?: number): void;        // musicTrack only
}
export interface DuckSpec { bus: BusId | BusId[]; db: number; attackMs: number; holdMs: number; releaseMs: number; lowpassHz?: number }

export interface AudioEngine {
  readonly ready: boolean;
  readonly gameplayMuted: boolean;
  readonly paused: boolean;
  now(): number;
  has(id: SoundId): boolean;
  firstOf(...ids: SoundId[]): SoundId | null;
  isLoaded(id: SoundId): boolean;
  duration(id: SoundId): number | null;
  meta(id: SoundId): MusicMeta | null;
  play(id: SoundId, opts?: PlayOpts): VoiceHandle | null;
  playTrack(id: SoundId, opts?: TrackOpts): TrackHandle | null;
  loadScope(scope: ScopeId, ids: readonly SoundId[]): Promise<void>;
  unloadScope(scope: ScopeId): void;
  bus(id: BusId): BusControl;
  duck(key: string, spec: DuckSpec): void;
  unduck(key: string, releaseMs?: number): void;
  listener(): { pos: Vec3Like; forward: Vec3Like; up: Vec3Like };
  onFrame(fn: (dt: number) => void): () => void;   // runs after the listener update, skipped while paused
}

/** Late-bound facade play, so the QA harness's monkey-patch sees every binding play. */
export interface SfxPort { play(id: SoundId, opts?: PlayOpts): VoiceHandle | null }
/** `events.on` filtered by `gameplayMuted` (bindings) or unfiltered (director); returns an unsubscribe. */
export type BusOn = <K extends keyof GameEvents>(type: K, fn: (e: GameEvents[K]) => void) => () => void;
export type Disposer = () => void;

export type DirectorState = 'silent' | 'menu' | 'story' | 'prefight' | 'duel' | 'duel_final_round' | 'boss_intro'
  | 'boss_p1' | 'boss_p2' | 'boss_p3' | 'transform' | 'victory' | 'defeat' | 'draw' | 'reward' | 'complete';
export type Screen = 'menu' | 'story' | 'prefight' | 'results' | 'reward' | 'complete';
export interface MatchView { wins: readonly [number, number]; roundsToWin: number; single: boolean; practice: boolean; localSide: 0 | 1 }
export interface DirectorHost {
  playerHealth(): number | null;          // fraction, null when no local fighter
  match(): MatchView;
  furthestStage(): number;
  bossesAlive(): number;
  cinematicsLive(): boolean;
  isLocal(w: Wizard | null): boolean;
}
export interface MatchInfo { mode: 'quick' | 'gauntlet' | 'versus' | 'online' | 'practice'; boss: BossDef | null; staffs: readonly (StaffId | null)[] }
export interface MusicDirector {
  readonly state: DirectorState;
  readonly modifiers: ReadonlySet<'low_health' | 'urgency' | 'paused'>;
  screen(s: Screen, ctx?: { boss?: BossDef; spell?: RewardSpellId }): void;
  matchBegin(info: MatchInfo): void;
  setPaused(p: boolean): void;
  stop(fadeMs?: number): void;
  update(dt: number): void;
  dispose(): void;
}

export type UiCue = 'hover' | 'click' | 'back' | 'toggle' | 'slider' | 'tab' | 'error' | 'pause' | 'resume' | 'toast'
  | 'join' | 'matchFound' | 'peerLeft' | 'peerBack' | 'rematch' | 'equip' | 'revealPop' | 'lessonComplete';
export type AmbienceMode = 'off' | 'menu' | 'prefight' | 'match' | 'results';
export type FrameCtx = { dt: number; camera: Camera };
```

**Module entry points** (exact names; the facade imports these):

```ts
// director.ts (WP2)
export function createMusicDirector(engine: AudioEngine, host: DirectorHost, on: BusOn): MusicDirector;
export function isFinalBlow(e: GameEvents['roundEnd'], m: MatchView): 'win' | 'loss' | 'draw' | null;
export const STING_IDS: readonly SoundId[]; export const GAUNTLET_IDS: readonly SoundId[];
export function bossMusicId(boss: BossDef): BossMusicId;
// bossSounds.ts (WP2)
export function bindBossSounds(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn): Disposer;
export function bossScopeIds(boss: BossDef): SoundId[]; export const IDS: readonly SoundId[];
// combatSounds.ts (WP3)
export function bindCombatSounds(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn): Disposer;
export const COMBAT_IDS: readonly SoundId[];
// staffSounds.ts (WP3)
export function skinSound(skin: Exclude<ProjectileSkin, 'orb'>): SoundId;
export function boltCastId(staff: { id: StaffId } | null | undefined): SoundId;
export function matchScopeIds(staffs: readonly (StaffId | null)[]): SoundId[];
export function skinScopeIds(boss: BossDef): SoundId[];
// projectileSounds.ts (WP3)
export class ProjectileVoices { constructor(engine: AudioEngine, sfx: SfxPort, game: Game); frame(dt: number): void; stopAll(): void }
// uiSounds.ts (WP4)
export interface UiSounds { cue(kind: UiCue): void; frame(dt: number): void; dispose(): void }
export function bindUiSounds(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn): UiSounds;
export const UI_IDS: readonly SoundId[];
// ambience.ts (WP4)
export class Ambience {
  constructor(engine: AudioEngine, sfx: SfxPort, game: Game, on: BusOn);
  setTheme(theme: string): void; setMode(m: AmbienceMode): void; setEnabled(on: boolean): void;
  frame(dt: number): void; scopeIds(theme: string): SoundId[]; dispose(): void;
}
```

### 11.3 Packages

Priority order inside each package is top to bottom.

**WP1: core engine, loader, voices, spatial, config, facade, integration, core tests**
- Owns:
  - `src/audio/{types,audioConfig,manifest,legacy,engine,loader,voices,spatial,eventCoverage,AudioManager}.ts`
  - `src/audio/testing/*`
  - `src/audio/{engine,voices,spatial,manifest,coverage,legacy}.test.ts`
  - phase-0 stubs and the `events.ts` type additions (phase 0 only)
  - `src/App.ts`, `src/main.ts`, `package.json` (remove `howler` and `@types/howler`)
  - `vite.config.ts`: optional transform that strips `source`/`triggers` from `sound_manifest.json` in the client bundle
    if it exceeds 60 KB
- Steps:
  1. Phase 0.
  2. Engine graph, limiter, sliders, mute, hidden, pause.
  3. Loader formats, fallback and scopes.
  4. Voices.
  5. Spatial and listener.
  6. Facade and App wiring (§8.3).
  7. Coverage and manifest tests, once WP2–4 export their `IDS`.
- Depends on: the manifest (from the parallel agent) and WP2–4 `IDS` exports, for the final coverage test.

**WP2: director, music, stingers, boss tension**
- Owns: `src/audio/{director,musicConfig,bossSounds}.ts`, `director.test.ts`, `bossSounds.test.ts`,
  `src/campaign/BossCinematic.ts` (the `preburst` emit only, `:750`).
- Steps:
  1. Director grid and track handling with the fake engine.
  2. Gauntlet flow (§7.3) and final blow.
  3. Duel flow, match point, sudden death.
  4. Modifiers and dev log.
  5. Per-boss tension effects (§7.6).
  6. bossSounds: tells (stop on fire), fires, hazard loops, beats and cues (per-style ids with per-cue fallback),
     volleys, deaths, intro tags.
  7. Reward and complete screens.
- Depends on: `AudioEngine`, `TrackHandle`, `DirectorHost`, `BusOn`.

**WP3: combat, spell, projectile, staff and pickup bindings; sim hooks**
- Owns: `src/audio/{combatSounds,staffSounds,projectileSounds}.ts` + tests, `src/core/SimDriver.ts` (§8.1 emits),
  `src/wizard/Animator.ts`, `src/wizard/WizardVisual.ts` (`stepCount`), `src/qa/skinScenarios.ts` (§10 update).
- Steps:
  1. The four bug fixes.
  2. SimDriver emits (fizzle, notCharged, beam, coverBlock, infected, castCancel).
  3. Casts and charges with own-vs-3D routing and per-staff sets.
  4. Projectile travel loops, flyby, Doppler, ult wave.
  5. Impacts, blocks, clash, evade, stun, KO hit (`focus`).
  6. Footsteps with theme surfaces.
  7. Pickups, life packs, reward spells: carpet flight loop on `w.flying`, breath loop on `breathTime`, pump and
     lock-on beds on `pumpTime`/`lockTime` with end tails.
  8. Harness update.
- Depends on: `AudioEngine`, `SfxPort`, `PlayOpts.follow`/`spatial`.

**WP4: UI, menus, settings, reward-screen UI, ambience**
- Owns: `src/audio/{uiSounds,ambience}.ts` + tests, `src/ui/Menus.ts`, `src/arena/Arena.ts` (`brazierPositions`).
- `Menus.ts` changes:
  - `Settings.mute` (default false) through `loadSettings`/`sanitizeSettings` (`:29-134`)
  - mute toggle in the Audio tab (`:1225`) and on the pause sheet (`:1286`)
  - `uiSound(kind: UiCue)` (`:289`) with cues for back, toggle, slider, tab, error and equip (`:1259-1270`, `:982`)
  - `revealPop` at the reveal icon pop (`:1439`)
  - toasts (`:588`)
- Steps:
  1. UI cue map and Settings mute.
  2. Ambience beds, screen levels and theme scopes.
  3. Fire ring nearest-point emitter, closing swell on `suddenDeath`/`fightCap`/`fireRadius`, braziers.
  4. Arena shift layers, vents, springs, pools (`arenaShift`, `ventWarn`, `ventErupt`, `springHeal`; pools from
     `game.shifts` features).
  5. HUD cues: countdown pitch steps 3/2/1, clock tick, pause and resume.
- Depends on: `AudioEngine`, `SfxPort`, `UiCue`, `AmbienceMode`.

**Merge order:** phase 0 → WP2, WP3 and WP4 in any order → WP1 integration and coverage → full verification (§10).

---

## Implementation notes (after integration)

The sound ids in `src/audio/sound_manifest.json` are authoritative. Where this document's earlier tables use other names,
`docs/audio/SOUND_MAP.md` lists the mapping. Scopes are `boot`, `match`, `gauntlet`, `arena:<theme>` and `boss:<id>`.
Music bar counts come from the manifest's `music.bars`. The director retries tracks and stingers that are still decoding:
a late track joins on the bar grid it would have had, and a late stinger plays only within 300 ms of its moment. Boss
intense themes have no placeholder fallback. Until the real files exist, stages 2–3 run the base theme with the runtime
intensity steps in `musicConfig.ts`.
