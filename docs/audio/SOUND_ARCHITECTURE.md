# Sproto Duel: sound architecture

Step B of the audio overhaul, rewritten after integration to describe the code as built (branch
`claude/audio-immersive-sound-82ea69`: HEAD `eed22e7` plus the §9 alignment work in the working tree). It builds on [SOUND_QA.md](SOUND_QA.md) and follows
`~/games/audio-overhaul/AUDIO_SPEC.md` (§3 buses, §4 engine, §5 director, §7 manifest, §8 tests). Spec gaps are listed in
[SPEC_GAPS.md](SPEC_GAPS.md).

**Sound ids:** `src/audio/sound_manifest.json` is authoritative; [SOUND_MAP.md](SOUND_MAP.md) maps events to ids. Items
marked **Not built** were planned and are not in the code.

---

## 1. Starting point and problems

What the QA audit found before the overhaul (details in `qa/01-audio-code.md`, `qa/02-gameplay-events.md`,
`qa/03-levels-bosses.md`), and where each is handled now.

| Area | Before | Now |
|---|---|---|
| Engine | Howler 2.2.4, one `Howl` per key; no buses, limiter, ducks, scopes, panner, variants, mute or tab-hidden handling | Native WebAudio engine (§2, §3). Howler removed from `package.json` |
| Content | 54 synth placeholders in `public/assets/audio/placeholder/` | 325 manifest ids. 33 have real files (7 music loops, 23 generated SFX, 3 shared-pack files); 194 play a placeholder and 98 are silent until generated (§2.5) |
| Resolution | One URL per key, first extension | Opus `.ogg` or AAC `.m4a` by `canPlayType`, then placeholder, then silence (§4) |
| Music | `musicMenu` and `musicBattle`, 900 ms crossfade, full level under cinematics, stingers over it | Music director with per-boss themes, bar-quantised transitions and stingers that duck the track (§7) |
| Ambience | One global `fireLoop`, never turned off | Per-theme beds levelled per screen, positional fire ring and emitters (§6.2, §7.4) |
| Spatial | Stereo pan ±0.7 sampled once | PannerNode presets, HRTF budget, moving sources, Doppler (§6) |
| Events | 40 of 53 bound | Every `GameEvents` key is handled or ignored with a reason; the check fails typecheck (§8, §10) |
| Bugs | `hurt` on 0-damage hits, draw plays `defeat`, cancelled windup keeps its charge, `noMana` ~3×/s | Fixed (§9) |
| Constraint | `CONFIG.audio` lives in `src/config.ts`, which is bundled into the server sim | Audio tuning is client-only in `audioConfig.ts` and `musicConfig.ts`. `CONFIG.audio` is left untouched |

---

## 2. Architecture

### 2.1 Decision: native WebAudio, one AudioContext

Howler is gone. Buses and the limiter need node access, the director needs sample-accurate `start(when, offset)` and
bar-aligned `loopEnd`, moving 3D voices need a PannerNode per voice, and the cache holds plain `AudioBuffer`s for format
fallback and refcounted scopes.

**One AudioContext** (`engine.ts`, module singleton `sharedCtx`, never closed), created in a try/catch by
`engine.unlock()` on the first gesture (the facade's listeners, §2.4), with `latencyHint: 'interactive'`. Bytes may be
fetched before the gesture; decoding waits for `loader.attach(ctx)`. The context is resumed whenever its state is not
`running`; the iOS silent switch is respected (no `audioSession` override).

### 2.2 Module layout (`src/audio/`)

| File | Role |
|---|---|
| `types.ts` | The contract: ids, buses, `PlayOpts`, `VoiceHandle`, `TrackHandle`, `AudioEngine`, `MusicDirector`, `UiCue`, ports (§11) |
| `audioConfig.ts` | Client-only tuning: bus trims, ducks, voice caps, spatial presets, HRTF budget, formats, `audioDebug()` |
| `musicConfig.ts` | `MUSIC_META` fallback grid, `DIRECTOR` timings, `PROCESSING` intensity steps, `BOSS_TENSION`, boss power/volley/cue id tables |
| `manifest.ts` | Parses `sound_manifest.json` (`{sounds}`, `{entries}` or an array). Groups `files` by stem into variants. Music grid from `music: {bpm, beatsPerBar, bars}`, else `MUSIC_META` |
| `legacy.ts` | `LEGACY_VOLUME` (the 54 legacy `SoundKey`s and placeholder volumes), `ALIASES` (keys → ids), `FALLBACK_TWEAKS` (placeholder rate/volume per id), `fallbackLevel()` |
| `loader.ts` | Format choice, fetch (4 at a time), decode, refcounted scopes, fallback chain, lazy loads |
| `voices.ts` | `VoicePool`: per-id, per-group, sfx-bus and global caps, priority steal, repeat gaps, shuffle-bag variants, pitch and gain jitter |
| `spatial.ts` | Listener from the camera matrix, panner presets, HRTF budget, cull, air absorption, Doppler |
| `engine.ts` | `WebAudioEngine`: context, bus graph, limiter, keyed bus and group ducks, sliders, node pools, mute, pause, tab hidden, `play`/`playTrack`, frame loop |
| `AudioManager.ts` | Legacy facade and composition root: `bind(game)`, app entry points, `window.__audio` debug view. Re-exports `skinSound` |
| `director.ts` | Music state machine, stingers, modifiers, final blow, dev log, `isFinalBlow`, `bossMusicId` |
| `bossSounds.ts` | Power tells/locks/fires/ends, hazard loops, cinematic beats and cues, volleys, boss deaths, partner-down |
| `combatSounds.ts` | Casts, charges, impacts, blocks, clashes, hurt, KO, movement, footsteps, cover, pickups, reward spells |
| `staffSounds.ts` | Per-staff and per-skin id functions, `matchScopeIds`, `skinScopeIds` |
| `projectileSounds.ts` | `ProjectileVoices`: travel loops keyed by `netId`, flybys, ult wave emitter |
| `uiSounds.ts` | Menu and HUD cues, countdown, clock tick, cooldown-ready, reward reveal layers |
| `ambience.ts` | Theme beds, fire ring, braziers, pools, springs, void movers, vents, shift rumble |
| `eventCoverage.ts` | `ALL_GAME_EVENTS`, `HANDLED`, `IGNORED`, compile-time exhaustiveness over `keyof GameEvents` |
| `testing/` | `fakeAudio.ts` (manual-clock fake `AudioContext`), `fakeEngine.ts` (recording `AudioEngine`), `engineHarness.ts` |

Nothing under `src/audio/` is imported by `src/sim-core/**`, `src/config.ts` or the other shared sim files. Audio imports
types (and `ONE` from `sim-core/fixed`, `CONFIG` read-only in `ambience.ts`) one way only.

### 2.3 Graph

Every bus is `in` (the `BusControl` gain) → `duck` (engine ducks) → `out` (trim × slider).

```
voice: BufferSource → voiceGain → [air LPF → Panner(HRTF|equalpower) | StereoPanner] → group or bus input
  sfx groups player / enemy / boss / world: group trim (world −2 dB) → group duck → sfx.in → sfx.duck ┐
  sfx group focus: group trim → group duck → sfx.focusIn (skips sfx.duck) ─────────────┴→ sfx.out (Effects) ┐
  ambience: in → duck → out (−4 dB × Effects × Ambience) ──────────────────────────────────────────────────┤
  ui:       in → duck → out (−2 dB × Effects × Interface, never ducked) ───────────────────────────────────┤
  voice:    in → duck → out (0 dB × master only; no slider, no content yet) ────────────────────────────────┤
  musicTrack: in → duck → duckLPF → LPF → highShelf (5 kHz) → out ┐                                         │
  musicSting: in → duck → out ────────────────────────────────────┴→ music (Music slider) ─────────────────┤
                         master (Master slider) → muteGain → hiddenGain → DynamicsCompressor → destination
```

Manifest bus `music` splits by id: `mus_*` plays on `musicTrack`, everything else (stingers, pulses) on `musicSting`
unless the caller passes `bus`. The director plays pulses on `musicTrack`.

Limiter: a `DynamicsCompressorNode` from `AUDIO_CONFIG.limiter`: threshold −6 dB, knee 0, ratio 8, attack 3 ms, release
250 ms. It is the only node connected to `ctx.destination`.

**Robustness.** No Web Audio, or a context that cannot be created: the engine stays a silent no-op and the loader stops
fetching. No public engine method throws; errors are logged at most once per call site per 10 s, and each `onFrame`
listener is isolated. The context is never closed, and a closed one is not rebuilt (**Not built**). Per-voice gain,
panner, stereo-panner and lowpass nodes are pooled (`nodePoolMax` 48 per type), so a steady frame allocates nothing.

**Fades.** Music track fades (fade-in, stop, crossfade) are equal-power (sin/cos curves via `setValueCurveAtTime`); sfx
fades stay linear.

### 2.4 Facade (`AudioManager.ts`)

| Member | Behaviour |
|---|---|
| `constructor(deps?)` | Builds manifest, loader (browser deps: `virtual:asset-index`, fetch, `canPlayType`) and engine. No context yet. Installs the lifecycle listeners (below). Defines `window.__audio`, and `window.__audioLog` with `?audiolog=1` |
| `bind(game)` | Creates the director, combat, boss, projectile, UI and ambience modules, each guarded. Bindings get `on` filtered by `gameplayMuted`; the director and ambience get every event. Projectile and ambience frames run via `engine.onFrame` (skipped while paused) |
| `play(key, opts)` | Legacy key → `ALIASES`; a legacy `pos` becomes `spatial: 'combat'`; `volume` → `gainDb`. Returns `VoiceHandle \| null`, never throws. Every binding plays through the late-bound `sfx` port, so the QA harness's monkey-patch of `audio.play` sees every play |
| `playMusic(key)` | `'musicMenu'` → `screen('menu')`; `null` → `director.stop()`; anything else logs and does nothing |
| `setAmbient(on)` | `ambience.setEnabled(on)` |
| `prefetchBoot()` | Fetches the `boot` scope and calls `theme('moonlit')`. Called from `main.ts` right after `new App` |
| `loadAll(staffs?)` | Loads the `match` scope (§4) with the saved staff (`peekSavedStaff()`). Called idle from `main.ts` (0 ms dev, 2.5 s prod) and again by `matchBegin` |
| `unlock()` | `engine.unlock()`: creates the context the first time, resumes it whenever it is not `running`. On the first unlock it applies the bus volumes and, once `boot` has decoded, re-enters `screen('menu')` so `mus_menu` fades in |
| `gamepadGesture()` | App polls the pad and calls it on a button press: `unlock()`, then true if sound is still off. App then shows a "Sound is off" toast once (800 ms later, not in QA) |
| `applySettings(s)` | Master, Effects, Music, Ambience and Interface sliders and mute. App calls it at construction and on every Settings change |
| `setVolumes(m,s,mu)`, `setMuted(b)` | Slider positions 0..1 → gain via `sliderGain(v) = v²` (0.5 → −12 dB). Ambience and Interface go through `engine.setBusVolume` and multiply with Effects. Mute is a separate `muteGain` (30 ms ramp), so slider values are kept |
| `setListener(pos,right)` | Legacy; `frame()` supersedes it |
| `setPaused(b)` | Engine pause (§3) and director `paused` modifier |
| `gameplayMuted` | Accessor onto `engine.gameplayMuted` (menu attract duel) |
| `screen(s, ctx)` | Director screen plus ambience level (§7.4) |
| `matchBegin(info)` | Unpauses, loads `match` (and the boss scopes), director `matchBegin`, ambience `match` and enabled |
| `theme(id)` | `ambience.setTheme(id)` (loads `arena:<id>`) |
| `bossCard(boss)` | Loads `boss:<id>` and `gauntlet`, then `screen('prefight', {boss})` |
| `leaveGauntlet()` | Unloads the boss scope and `gauntlet` |
| `ui(cue)` | `uiSounds.cue(cue)`; takes `MenuCue` (the contract's `UiCue` plus menu-only cues) |
| `frame(dt, camera)` | Listener from `camera.matrixWorld` (split screen: position `feel.listener`), engine frame, director update, UI frame |
| `dispose()` | Unbinds every module (tests) |

**Lifecycle listeners** (installed once, never removed):
- `pointerdown`, `keydown`, `touchend` and `click` (capture, passive) call `unlock()` on every gesture. The engine adds
  its own gesture, `visibilitychange` and context `statechange` listeners, and resumes whenever the state is not
  `running` (iOS `interrupted`) while the tab is visible.
- `visibilitychange` → `engine.setHidden` (§3).
- `pageshow` with `persisted` (bfcache, back from the hub) re-syncs hidden and resumes the context.
- The iOS silent switch is respected: no `navigator.audioSession.type` override.

**Never throws.** Every public method, every event handler the bindings subscribe through and each module's frame update
is wrapped. A failure is logged once per call site, at most a burst of warnings per window. Settings migrate old linear
volumes through `Settings.volumeCurve` (√v keeps each save as loud as it was).

`CONFIG.audio.maxDistance`, `pitchVariance` and `skinLaunchGap` are unused but stay in `config.ts` (removing them would
change the server bundle).

### 2.5 Legacy keys and placeholders (`legacy.ts`)

`ALIASES` maps each of the 54 `SoundKey`s (`LEGACY_VOLUME` in `legacy.ts`, which also holds each placeholder's volume;
the old `SOUNDS` table and `resolveAudio` are gone from `src/assets/manifest.ts`) to a manifest id, so
`audio.play('gunshot')` still works:

| Legacy key → id | Legacy key → id |
|---|---|
| countdown → `sting_countdown_tick` | roundStart → `sting_countdown_go` |
| roundWin / roundLose → `sting_round_won` / `sting_round_lost` | victory / defeat → `sting_victory` / `sting_defeat` |
| uiHover / uiClick → `ui_hover` / `ui_click` | spellLearned → `sting_spell_learned` |
| boltCast → `sfx_staff_sproto_cast` | boltHit → `sfx_bolt_impact_wizard` |
| fizzle → `sfx_bolt_fizzle` | blastCharge / Cast / Explode → `sfx_blast_windup` / `_cast` / `_explode` |
| shieldUp / Block / Perfect → `sfx_shield_up` / `_block` / `_perfect` | stunCharge / Beam / Hit → `sfx_stun_windup` / `_beam` / `_hit` |
| ultReady / Charge / Wave → `sfx_ult_ready` / `_windup` / `_release` | clash → `sfx_spell_clash` |
| dodge → `sfx_dodge_roll` | hurt → `sfx_wizard_hurt` |
| noMana → `sfx_wizard_no_mana` | fireBurn → `sfx_wizard_burn` |
| pillarHit / pillarCrumble → `sfx_cover_hit` / `sfx_cover_crumble` | fireLoop → `sfx_fire_ring_loop` |
| gunshot, grenadeThump, rugWhoosh, phoneBlip, pigOink, veggieCrunch, fireRoar → `sfx_skin_{bullet,grenade,rugroll,phone,pig,floret,hellfire}_launch` | ticketSpawn / Pickup / Expire → `sfx_ticket_spawn` / `_pickup` / `_expire` |
| lifePackSpawn / Pickup → `sfx_lifepack_spawn` / `_pickup` | carpetWhoosh → `sfx_reward_carpet_summon` |
| pumpCoin → `sfx_reward_pump_start` | vapePuff → `sfx_reward_vape_drop` |
| lockBeep → `sfx_reward_lockon_on` | breathRoar → `sfx_reward_breath_start` |
| musicMenu → `mus_menu` | musicBattle → `mus_duel_moonlit` |
| bossRise / Roar / Slam → `sfx_boss_transform_riser` / `_burst` / `_slam` | |

**Placeholders run the other way.** Each manifest entry's `fallback` field names the legacy key whose
`audio/placeholder/<key>.mp3` plays until the real file exists (221 entries name one; 104 have `null`). An id with at
least one real variant plays only its real variants: a variant with no file is skipped, never mixed with the
placeholder. Today 33 ids have real files (7 music loops, 23 generated SFX, 3 shared-pack files), 194 play a
placeholder and 98 are silent (93 SFX and stingers plus the 5 intense themes).
`FALLBACK_TWEAKS` gives the rate and volume the old `AudioManager` used for each reuse (skins, cinematic cues, power tells
and fires, movement, arena). Music tracks on a placeholder report no tempo and are not counted by `engine.has()`, so a
placeholder never passes for a boss theme.

---

## 3. Buses, gains and ducking

| Bus | Trim (`AUDIO_CONFIG.buses`) | Slider | Ducked by (keys) |
|---|---|---|---|
| master | 0 dB | Master + `muteGain` | tab hidden (`hiddenGain` → 0) |
| music | 0 dB | Music | — |
| musicTrack | 0 dB | (via music) | `voice`, `impact`, `sting`, `roundEnd`, `transform`, `finalBlow`, `lowHealth`, `pause:track` |
| musicSting | 0 dB | (via music) | never |
| ambience | −4 dB | Effects × Ambience | `transformAmb`, `finalBlow`, `pause:amb` |
| sfx | 0 dB (group `world` −2 dB) | Effects | `pause:sfx` (bus); `finalBlowSfx` (groups enemy, boss, world) |
| ui | −2 dB | Effects × Interface | never |
| voice | 0 dB | none (master only) | — |

Ducks are keyed (`engine.duck(key, spec)`). Per bus, and per sfx group for specs with `groups`, the **deepest active duck
wins**; they never add up. Re-triggering a key extends its hold, counted from the start of the attack. Ramps use
`setTargetAtTime` with τ = ms/3, and no glide is shorter than 5 ms (`minDuckRampMs`). A duck with a `lowpassHz` also
closes the musicTrack `duckLPF`. The group ducks sit between each sfx group's trim and the sfx bus, so the `focus` group
(which skips the sfx bus duck) can still be left out of a group duck.

| Key (owner) | Bus | Depth | Attack / hold / release | Trigger |
|---|---|---|---|---|
| `voice` (engine) | musicTrack | −6 dB | 30 / line length / 300 ms | any play on the `voice` bus (no content yet) |
| `impact` (engine) | musicTrack | −4 dB | 30 / 250 / 300 ms | `PlayOpts.duck: 'impact'`: blast within 8 m of the listener or reaching a local wizard; ult release; power `fire` of strike, cone and flash; cinematic slam; transform burst hit; `carpetRam` on a local target |
| `sting` (engine) | musicTrack | −8 dB | 50 / the stinger's length / 500 ms | every play on `musicSting` (director stingers, countdown ticks during cinematics, the KO hit). The attack starts at the stinger's own `when`, not at the call. The director adds no duck of its own |
| `roundEnd` (director) | musicTrack | −9 dB | 80 / until next `roundStart` / 300 ms | an undecided `roundEnd` |
| `transform` (director) | musicTrack | −22 dB + LPF 1.2 kHz (300 Hz for broccoli, tinubu) | 250 / until resume / 80 ms (new phase) or 400 ms (catch-up) | `bossCinematic:start` |
| `transformAmb` (director) | ambience | −6 dB | 250 / until resume / 400 ms | `bossCinematic:start` |
| `finalBlow` (director; spec `ducks.finalBlowMusic`) | musicTrack and ambience | −30 dB | 10 / 220 ms (+ boss extra silence) / 300 ms | final blow (§7.5) |
| `finalBlowSfx` (director; spec `ducks.finalBlowSfx`) | sfx groups enemy, boss, world | −12 dB | 10 / 220 ms (+ boss extra silence) / 300 ms | final blow; the local player's sounds and `focus` are exempt |
| `lowHealth` (director) | musicTrack | −3 dB + LPF 1.2 kHz | 200 / while / 500 ms | low-health modifier |
| `pause:track` (engine) | musicTrack | −8 dB + LPF 900 Hz | 80 / while / 120 ms | `setPaused(true)` |
| `pause:sfx` (engine) | sfx | −∞ | 80 / while / 120 ms | `setPaused(true)` |
| `pause:amb` (engine) | ambience | −10 dB | 80 / while / 120 ms | `setPaused(true)` |

Planned and **Not built**: the `impact` duck on `pillarBreak` within 10 m.

**Pause** (`engine.setPaused`; the director only sets its `paused` modifier): the sfx bus fades out, every one-shot sfx
voice stops (80 ms), and new one-shot sfx are refused. Loops keep running silently. `onFrame` callbacks (projectile and
ambience updates) are skipped. UI is never paused. Resume fades in over 120 ms.

**Tab hidden** (`visibilitychange`): `hiddenGain` → 0 over 50 ms, then `ctx.suspend()`; when visible, `ctx.resume()` then a
150 ms fade-in. The director clock is `ctx.currentTime`, so it freezes with the context.

**Mute:** `Settings.mute` (default false), toggled in Settings → Audio and on the pause sheet (`Menus.setMute`), applied by
`App.applySettings`. It drives `muteGain` only.

---

## 4. Loading scopes

**Format.** `canPlayType('audio/ogg; codecs="opus"')` non-empty → `.ogg`, else `.m4a`. If an `.ogg` fails to decode, the
loader sets `oggBroken`, retries the `.m4a` and uses `.m4a` from then on. Other delivered formats are a last resort.

**Existence.** A file counts only if it is in `virtual:asset-index`, so missing files are never requested. A generated file
dropped at its manifest path is picked up with no code change.

**Fallback chain per variant:** preferred format → other format → the entry's `fallback` placeholder → silent
(`console.debug` once per id when audio debug is on). The placeholder is used only when no real variant decodes.

**Failures never escape.** A 404, network or CORS error, a fetch past 20 s or a decode past 15 s, corrupt bytes or a
rejecting `decodeAudioData` all count as "this file did not load", and the chain moves on. Every loader promise resolves.

**Cache.** Decoded buffers are keyed by URL and referenced by scope. `loadScope(scope, ids)` replaces the scope's set and
releases what only the old set used; `unloadScope` drops buffers no scope holds. Playing voices keep their own buffer.
Fetches run 4 at a time. A `play` of an id no scope has loaded starts a load into the `lazy` scope (never unloaded) and
skips that play.

**Music memory.** Music is decoded whole (the director needs loop points and scheduled starts): about 27 MB of PCM per
70 s stereo 48 kHz track. `mus_menu` (boot) and `mus_duel_moonlit` (match) stay resident; a boss scope adds its base theme
(and the intense one once it exists).

| Scope | Ids | Load | Unload |
|---|---|---|---|
| `boot` | manifest `boot` ids (28: UI, `mus_menu`, `sting_spell_learned`, `sting_gauntlet_complete`, reveal layers) ∪ `UI_IDS` | `prefetchBoot()` fetches bytes; decoded at `unlock()` | never |
| `match` | manifest `match` ids (172: stingers, shared spells, every staff's set, skins, movement, pickups, reward spells, arena shared, generic powers, `mus_duel_moonlit`) ∪ `COMBAT_IDS` ∪ `STING_IDS` ∪ `matchScopeIds(staffs)` | `loadAll()` at idle, again in `matchBegin` with the real staffs | never |
| `gauntlet` | `GAUNTLET_IDS` (checkpoint, spell-learned, complete, fight-cap, countdown, generic transform beats, death, volley, pulse, reward tags, generic power ids, `sfx_cine_whoosh`/`thud`) | with every boss scope load | `leaveGauntlet()` (`App.toMenu`) |
| `arena:<theme>` | `amb_<theme>` (moonlit, desert, void, city, office, volcano), ring, close, brazier, shift rumble, vent, spring, pool, the theme's own pool and erupt, its footstep surface, void's sliding blocks | `Ambience.setTheme` (from `App.dressEnemy` via `theme()`, or when `arena.theme` changes); `moonlit` at `prefetchBoot` | the previous theme when another loads; `moonlit` is never unloaded |
| `boss:<id>` | manifest `boss:<id>` ids ∪ `bossScopeIds(boss)` (themes, intro tag, pulse, transform beats, death, shift sounds, signature powers and volley per fighter, style cues, partner-down/infection) ∪ `skinScopeIds(boss)` | `bossCard(boss)` and `matchBegin` with a boss. The fight does not wait: one-shots not yet decoded are skipped, tracks start late on the grid (§7.1) | another boss scope loading, `leaveGauntlet()` |
| `lazy` | ids played before any scope loaded them | on demand | never |

Every staff's set is already in the manifest's `match` scope, so `matchScopeIds` adds nothing today. Planned and **Not
built**: a separate `combat` scope (the `ScopeId` type still lists it), an LRU of the last 3 staff sets, and unloading
`mus_duel_moonlit` when a boss scope loads.

Boss music family: `sahil`, `obama`/`midget` → `pumpdump`, `broccoli`, `agent`, `tinubu` (`fighterMusicId`). `grove` and
`glacier` have no bed; ambience is silent there.

A Vite plugin (`vite.config.ts`) strips `triggers`, `source` and `prompt` from the client copy of the manifest.

---

## 5. Voices: limits and priorities (`voices.ts`, `AUDIO_CONFIG.voices`)

| Group | Priority | Group cap | Notes |
|---|---|---|---|
| boss | 90 (power tells and locks 95, final death 99) | 10 | |
| player (local seats) | 80 (own footsteps 40) | 12 | own casts, hurt, noMana, pickups |
| enemy | 70 (opponent footsteps 45) | 14 | opponent casts and hurts |
| world | 50 | 10 | cover, spawns, unattributed impacts |
| focus | 100 | 3 | final KO hit |
| ambience | 40 | 13 | beds and emitters |
| ui | 30 | 6 | |
| sting | 95 | 4 | music-bus one-shots |
| voice | 85 | 4 | no content |

Per-entry `priority` in the manifest overrides the group default unless the caller passes one. Music tracks
(`playTrack`) are not pooled and never stolen.

- **Caps:** per id = manifest `maxInstances` (1–8; default 4); per group as above; the whole sfx bus 28 (`sfxCap`); every
  pooled voice on every bus 32 (`globalCap`; 24 on mobile or `hardwareConcurrency ≤ 4`).
- **Stealing:** lowest priority first; among equal loops the farthest; then the oldest. A newcomer below every candidate is
  dropped. `admit()` picks its victims without changing anything or allocating; the engine stops them only once the new
  voice is accepted. Stolen voices fade over 15 ms (`stealFadeMs`).
- **Repeat gap** (`minGapMs`, default 25 ms): the same id restarted sooner is dropped. `minGapMsById`:
  `sfx_wizard_no_mana` 700, `ui_slider_tick` 50, `sfx_wizard_hurt_dot` 300; `minGapPrefix`: `sfx_skin_*_launch` 35.
  Bindings add their own gates (§9, `uiSounds` per-cue gaps).
- **Variation:** a shuffle bag per id, no immediate repeat. Pitch jitter is the manifest `pitchJitter` (0 for music,
  stingers and cues; 0.06 for footsteps and bolt impacts; 0.02–0.05 elsewhere; 0.03 default). Gain jitter ±1.5 dB, off
  when `pitchJitter` is 0 or `noGainJitter`. `exactPitch` turns pitch jitter off.
- **Cull:** a 3D voice past its preset's cull distance, or below −40 dB at start, is never started.

---

## 6. Spatial model (`spatial.ts`)

### 6.1 Listener

Set every frame in `AudioManager.frame()` from `App.frame`. Position is the camera translation; forward the −Z column and up
the Y column of `camera.matrixWorld`. Split screen: position is `feel.listener` (between the local players), orientation
from the camera. AudioParams glide with τ 15 ms; `setPosition`/`setOrientation` where `positionX` is missing.
`AUDIO_CONFIG.listenerPull` exists (0) but is unused.

### 6.2 3D vs 2D

| 3D (PannerNode) | 2D |
|---|---|
| Opponent casts, charges, skin launches, jumps, lands, dodges, reward casts: `combat` preset, HRTF requested | The local player's own casts, charges, jumps, lands, dodges, reward casts: `spatial: 'own'`, a StereoPanner with pan = listener-local x / d × 0.25, no distance attenuation |
| Every projectile in flight: travel loop per `netId` (own projectiles included at −6 dB with a 120 ms fade-in); flybys (§6.4) | Own hurt, DoT, stunned, KO, noMana, notCharged, ultReady, hit-confirm, pickup confirms, own footsteps (−8 dB) |
| Impacts, explosions, clashes, blocks, stun hits, beam ends, evades, opponent hurt and KO | UI, countdown, stingers, music, KO hit |
| Boss power tells (a strike's tell follows its reticle), locks, fires (sweeps follow the beam tip, seekers the hazard), the toxic cloud loop | Cinematic beats (preburst, slam, count, resume) and style cues, partner-down, infection drain, shift rumble, spring heal |
| Cover hits, crumbles, debris, ticket and life-pack spawns and expiries, ticket hover loops, vape cloud | Ambience beds |
| Fire ring: one loop at the ring point nearest the listener (`world` preset), louder and brighter as the ring closes; the nearest 4 braziers (`emitter`); arena pools (3) and springs (1) (`world`); void sliding blocks (4, `world`); vents | — |
| Ult wave: a loop at the ring point nearest the listener (`combat`) | — |

Planned and **Not built**: split-screen seat pan for `own` voices (`AUDIO_CONFIG.seatPan` exists but is unused).

### 6.3 Panner presets (arena radius 27.8 m)

All presets use `distanceModel 'inverse'`: gain = ref / (ref + rolloff·(d − ref)). The cull distance is enforced by
`spatial.ts`, because WebAudio ignores `maxDistance` for the inverse model.

| Preset | ref | rolloff | cull | Gain at 10 / 20 / 40 m | Panning | Air LPF | Doppler |
|---|---|---|---|---|---|---|---|
| `combat` | 6 | 0.75 | 60 m | −3.5 / −8.8 / −14.4 dB | HRTF within 25 m (or when requested) if the budget allows, else equalpower | yes | no |
| `projectile` | 3 | 1.2 | 45 m | −11.6 / −17 / −23 dB | as `combat` | yes | yes |
| `boss` | 8 | 0.6 | 80 m | −1.2 / −6 / −11 dB | HRTF always while the budget allows (2 slots reserved, at most 4) | yes | no |
| `world` | 4 | 1.0 | 50 m | −8.8 / −15 / −21 dB | equalpower | no | no |
| `emitter` | 2 | 1.6 | 20 m | −17 / −23 dB / culled | equalpower | no | no |

- **HRTF budget:** at most 8 HRTF panners at once, all presets together (4 on mobile or `hardwareConcurrency ≤ 4`). Boss
  voices may hold up to 4 of them, and 2 slots are kept free of non-boss voices so a boss always gets one. The rest are
  equalpower. The model is chosen at voice start and never switched.
- **Air absorption:** one lowpass per 3D voice with `air`: 18 kHz up to 10 m, falling exponentially to 5 kHz at 50 m,
  updated per frame for moving voices.
- **Doppler:** `rate × (1 + clamp(−v_radial/343 × 0.5, ±0.06))`, smoothed with τ 30 ms.
- **`follow`:** `PlayOpts.follow` returns a position each frame, or `null` to end the voice with a 50 ms fade.

### 6.4 Projectiles (`projectileSounds.ts`)

Each frame `game.spells.pool.active` is diffed by `netId`. Loop id: the skin's travel loop, else
`sfx_blast_travel_loop` for blasts, else the caster's staff loop (`sfx_staff_<slug>_travel_loop`). The **nearest 8** are
voiced (re-ranked on change or every 6 frames; dropped ones fade over 80 ms, ended ones over 40 ms); the nearest 6
opponent-owned ask for HRTF. A **flyby** (`sfx_bolt_flyby`, HRTF) plays once when an opponent projectile's distance starts
rising after a minimum under 2.5 m. Ult waves are read from `game.sim.world.spells.waves`.

---

## 7. Music director (`director.ts`, `musicConfig.ts`)

### 7.1 Tracks and grid

| Id | BPM | Bars | Bar (s) | Loop (s) | File |
|---|---|---|---|---|---|
| `mus_menu` | 96 | 28 | 2.500 | 70.0 | delivered |
| `mus_duel_moonlit` | 132 | 40 | 1.818 | 72.7 | delivered |
| `mus_boss_sahil_base` / `_intense` | 120 | 36 / 36 | 2.000 | 72.0 / 72.0 | base delivered |
| `mus_boss_pumpdump_base` / `_intense` | 128 | 36 / 36 | 1.875 | 67.5 / 67.5 | base delivered |
| `mus_boss_broccoli_base` / `_intense` | 140 | 36 / 40 | 1.714 | 61.7 / 68.6 | base delivered |
| `mus_boss_agent_base` / `_intense` | 120 | 28 / 36 | 2.000 | 56.0 / 72.0 | base delivered |
| `mus_boss_tinubu_base` / `_intense` | 100 | 24 / 30 | 2.400 | 57.6 / 72.0 | base delivered |

The grid comes from the manifest's `music.bars`; `MUSIC_META` holds the same values as a fallback. Intense themes are
waiting on the user's approval and have no placeholder.

- **The decoded length is the source of truth.** If the decoded buffer is within 1.5 % of bpm × bars, the loop is the
  whole buffer and the grid stretches to fit (`decodedMeta` in the engine, `loopGrid` in the director: bar = decoded
  length ÷ bars), so the grid never drifts across loop wraps. A longer buffer (a tail past the last bar) keeps the nominal
  grid and loops at the last bar line (`loopStart 0`, `loopEnd` = bpm × bars); a shorter one loops on its own end.
- `TrackHandle.t0` is the ctx time of bar 0. A change lands on the playing track's next bar at least 0.1 s ahead
  (`quantiseLead`), or on the next beat when a bar is longer than 2.5 s (`barWaitMax`).
- A track on its placeholder has no grid; transitions crossfade over 1.5 s. Track fades are equal-power (§2.3).
- A start that follows a game beat ("Duel!", "Fight!") defines the downbeat: bar 0 at the event, 30 ms fade-in.
- **Late loads:** a track that is not decoded yet is retried every 150 ms and joins on the next bar of the grid it would
  have had (150 ms fade). A stinger is retried every 50 ms and dropped 300 ms after its moment.

### 7.2 States and modifiers

States: `silent, menu, story, prefight, duel, duel_final_round, boss_intro, boss_p1, boss_p2, boss_p3, transform,
victory, defeat, draw, reward, complete`. `screen('results')` changes the music but logs the current state.

Modifiers:
- `low_health`: the local player alive with hp below 25 %, not during `transform`; exits above 30 %, on KO, `roundEnd`,
  `matchEnd`, `checkpoint`, a screen change or leaving battle states. Applies the `lowHealth` duck (−3 dB, 1.2 kHz
  low-pass, 200 ms attack, 500 ms release) and plays the shared heartbeat `sfx_wizard_low_health_loop` (−8 dB in the
  manifest, 300 ms fade-in and fade-out). The heartbeat speeds up from 1× at 25 % to 1.3× at 0 hp, in 0.05 steps (retuned
  only when the step changes).
- `urgency`: `suddenDeath` or `fightCap` until `roundEnd`; forces at least `p3` processing.
- `paused`.

Inputs: facade calls `screen()`, `matchBegin()`, `setPaused()`, `stop()`; bus events `roundIntro, roundStart, roundEnd,
matchEnd, ko, suddenDeath, fightCap, checkpoint, bossEvolve, bossCinematic`; `update()` polls health through
`DirectorHost`. Match events count only between `matchBegin` and the next screen change, and not while `gameplayMuted`.

**Processing** (`PROCESSING`): track gain, the musicTrack high shelf (5 kHz), a low-pass that opens from a set frequency,
tempo-locked pulse layers and a riser ending on the phase's first downbeat. Changes are applied on the next bar.

| Step | Gain | Shelf | LPF opens from | Pulse layers | Riser | Used for |
|---|---|---|---|---|---|---|
| `none` | 0 | 0 | — | — | — | boss_p1, boss_p2 on the intense theme, duel |
| `p3` | +1.5 dB | +2.5 dB | — | boss pulse every bar, −12 dB | — | boss_p3 on the intense theme; `duel_final_round`; urgency |
| `p2fallback` | +1.5 dB | +2.5 dB | 7 kHz over 2 bars | boss pulse every beat, −16 dB (downbeats −14 dB) | −6 dB, at most 1 bar | boss_p2 on the base theme (intense missing) |
| `p3fallback` | +2.5 dB | +4 dB | 5 kHz over 1 bar | boss pulse every beat, −14 dB (downbeats −9 dB); generic pulse on off-beats, −19 dB | −4 dB, at most 1 bar | boss_p3 on the base theme |

The boss pulse is `sfx_pulse_<boss>` (falling back to `sfx_pulse_hit`); the off-beat layer is `sfx_pulse_hit`. Pulses play
on `musicTrack`, scheduled from `update()` 150 ms ahead (`lookahead`), at most 4 per layer per update; a missed line is
skipped, never played late. All pulse files are silent until generated. The director's one-shots (stingers, pulses,
risers, hits, the heartbeat) go through the facade's `SfxPort`, so the QA harness sees them; tracks go through
`engine.playTrack`.

### 7.3 Transitions

| From → to | Trigger | Rule |
|---|---|---|
| silent → menu | `unlock()` + `screen('menu')` | `mus_menu` fades in over 1.5 s (re-entered once `boot` decodes) |
| menu ↔ story | `screen('story')` | Same track (starts `mus_menu` if none): −6 dB and LPF 2.5 kHz over 1.0 s, undone on `menu` |
| → prefight | `bossCard(boss)` | `mus_boss_<id>_base` at −10 dB with LPF 700 Hz over 2.0 s, not quantised |
| prefight → boss_intro | `matchBegin({boss})` | Track dips to −18 dB over 0.5 s (LPF stays). At +0.1 s: `sting_boss_<id>_intro` (if present) and `sfx_boss_transform_slam` at −6 dB |
| boss_intro → boss_p1 | `roundStart` | Base theme restarts at bar 0 on "Duel!", LPF opened, no processing |
| boss_pN → transform | `bossCinematic:start` | `transform` and `transformAmb` ducks. Riser (`sfx_boss_<id>_transform_riser`, else generic) timed to peak on the predicted burst: burstAt = 0.46 × 3.2 s (stage 2) or × 4.4 s (stage 3). Agent into stage 3: 4 gain gates (1/16 note) in the 0.5 s before the burst |
| transform | `preburst` (stage 3) | Riser dips −3 dB for 150 ms; bossSounds plays the burst at −8 dB, rate 1.1 |
| transform | `burst` | Riser stops (40 ms); burst hit (per boss, else generic) with the impact duck. If the stage rose: the old track stops (150 ms), or into stage 3 sahil tape-stops (rate → 0.3 over 400 ms) and pumpdump pitch-dives (600 ms) |
| transform → boss_p2/p3 | `resume` (or `end`) | Stage rose: the new phase track at bar 0 on "Fight!" (intense if decoded and at least 90 % of its loop length, else base with `p2fallback`/`p3fallback`). Otherwise (double fight, the other boss catching up): restore over 400 ms |
| headless boss_pN → N+1 | `bossEvolve` with cinematics off | Burst hit now. Intense present: it joins on the next bar at the base theme's play offset modulo its own loop, 0.4 s equal-power crossfade, plus the riser tail (last 0.4 s, −6 dB). Intense missing: stay on base; the fallback processing starts on the next bar with a riser ending on it (or the tail if under 0.3 s is left) |
| boss_p2/p3 on base | the intense file finishes loading | Checked every 0.25 s (not during a cinematic or pause): it replaces the runtime intensity on the next bar, same offset carry and 0.4 s crossfade |
| menu → duel | `matchBegin` (no boss) | `mus_menu` fades out over 1.5 s |
| duel | `roundIntro` | `sting_round_intro`, `sting_match_point` (one side on `roundsToWin − 1`) or `sting_final_round` (both; arms `duel_final_round`). Skipped for single-round and practice. Boss fights skip it (their intro tag played at matchBegin) |
| → duel / duel_final_round | `roundStart` | First round: `mus_duel_moonlit` at bar 0 (uiSounds plays `sting_countdown_go` on the same beat). Later rounds: the track keeps playing and the `roundEnd` duck releases. Final round: `p3` from the next bar |
| duel*, boss_p* | `suddenDeath` / `fightCap` | `sting_sudden_death` / `sting_fight_cap`; `urgency` from the next bar |
| any match | `roundEnd`, not decided | `sting_time_up` first if reason `time`; then `sting_round_won` / `_lost` / `sting_draw`; `roundEnd` duck until the next roundStart |
| any match | `roundEnd` decided on time | Track stops (150 ms); `matchEnd` plays the result sting |
| any match | `roundEnd` decided on a KO | Final blow (§7.5) |
| any | `matchEnd` | `sting_victory` / `_defeat` / `sting_draw` only if the final blow did not already play one |
| → results | `screen('results')` | `mus_menu` at −6 dB, fading in over 2.5 s from the end of the last stinger |
| → reward | `screen('reward', {spell})` | `mus_menu` −14 dB with LPF 2 kHz (0.3 s); `sting_spell_learned` (no duck); at +1.2 s the spell's own sound as a 2D tag on the ui bus; after the sting + 0.2 s, −4 dB unfiltered |
| → complete | `screen('complete')` | `sting_gauntlet_complete`; `mus_menu` at 0 dB starts at 0.6 × the sting's length |
| boss_pN | `checkpoint` | `sting_checkpoint`; the track fades over 400 ms; at the next `roundStart` the phase track restarts at bar 0 |
| any | screen changes | The newest wins; pending scheduled actions are cancelled. `menu` while already playing the menu theme is a no-op |

### 7.4 Ambience levels per screen

`AudioManager.screen()` sets the ambience mode; `matchBegin` sets `match`.

| Screen | Mode | Bed level | Emitters |
|---|---|---|---|
| story | off | none | none |
| menu | menu | −10 dB | none |
| prefight | prefight | −6 dB | none |
| match | match | 0 dB | ring, braziers, pools, springs, movers |
| results, reward, complete | results | −14 dB | none |

### 7.5 Final blow

Trigger: `roundEnd` with reason `ko` that decides the match (`isFinalBlow`, shared with bossSounds).

1. `t0`: the `finalBlow` (music and ambience −30 dB) and `finalBlowSfx` (enemy, boss, world −12 dB) ducks, 10 ms attack,
   220 ms hold, 300 ms release; the runtime intensity and any riser stop. combatSounds plays `sting_ko_hit` (group
   `focus`, on the music-sting bus, so neither duck touches it).
2. `t0 + 0.20 s`: the track stops (60 ms fade). bossSounds plays `sfx_boss_<id>_death` (else `sfx_boss_death`) at the
   boss's position, priority 99. A local loser hears `sfx_wizard_ko` on the KO itself.
3. `t0 + 0.60 s`: `sting_victory`, `sting_defeat` or `sting_draw`; the result state.

Tinubu adds 0.4 s of silence: to both holds and before steps 2 and 3. Local Versus: any local winner is a victory.

### 7.6 Boss tension plan (`BOSS_TENSION`)

Every fight: intro tag and dip at matchBegin, theme on "Duel!", riser → hit → next phase on "Fight!", stage-3 processing,
final blow.

| Boss | Intro tag | Transform LPF | Into stage 3 (on `burst`) | Extra final-blow silence | Pulse |
|---|---|---|---|---|---|
| sahil | `sting_boss_sahil_intro` | 1.2 kHz | tape stop, 400 ms | 0 | `sfx_pulse_sahil` |
| pumpdump | `sting_boss_pumpdump_intro` | 1.2 kHz | pitch dive, 600 ms | 0 | `sfx_pulse_pumpdump` |
| broccoli | `sting_boss_broccoli_intro` | 300 Hz | quick stop | 0 | `sfx_pulse_broccoli` |
| agent | `sting_boss_agent_intro` | 1.2 kHz | 4 gain gates before the burst, then stop | 0 | `sfx_pulse_agent` |
| tinubu | `sting_boss_tinubu_intro` | 300 Hz | quick stop | 400 ms | `sfx_pulse_tinubu` |

`p3StartBar` is 0 for every boss. Pumpdump's first KO in the double fight plays that boss's death plus
`sfx_boss_pumpdump_partner_down`. **Double fight:** the music follows `game.furthestStage()`; every cinematic ducks and
plays riser and hit, but only a rise in the furthest stage switches tracks.

### 7.7 Dev log

Every state, modifier, processing and track change pushes `{ t, from, to, reason }` to a 200-entry ring (`t` is the
AudioContext time; the reason names the track or modifier).
- `window.__audioLog` with `?audiolog=1` (a getter on `getDirectorLog()`).
- `window.__audio.directorLog` (always defined; `window.__audio` also exposes engine state, scopes, voices, the director
  state and `play`).
- `console.debug('[music]', …)` in DEV, with `?audiolog`, or with `localStorage['sproto.audio.debug']==='1'`.

---

## 8. Event hooks (client side only)

### 8.1 New and changed bus events (`src/core/events.ts`)

| Event | Payload | Emitter |
|---|---|---|
| `fizzle` | `{wizard, pos, spell: 'bolt'}` | `SimDriver` (bolt timeout) |
| `notCharged` | `{wizard}` | `SimDriver` |
| `beam` | `{wizard, from, to}` | `SimDriver` at `beamEnd` |
| `coverBlock` | `{pos}` | `SimDriver` (`cover`) |
| `infected` | `{wizard \| null, pos}` | `SimDriver` |
| `castCancel` | `{wizard, spell}` | `SimDriver`: a windup that vanished without a `cast` this tick |
| `bossCinematic.beat` `'preburst'` | union widened | `BossCinematic` (stage-3 pre-hit) |
| `bossCinematicCue` | `{wizard, style, cue, rate}` | `transformStyles.ts` |

**Online guests:** `NET_EVENTS` (wire format) is unchanged. Guests get charge-stop through the per-frame guard (snapshots
carry `w.cast`) and projectile ends through the pool diff, but do not hear `fizzle`, `notCharged` or `beam`.

`eventCoverage.ts` lists every `GameEvents` key as handled, or ignored with a reason: `shieldUp` (the paired `cast` plays
it), `ultWave` (the cast plays the release; the wave is polled), `bossStage` (state, not a moment) and `callout` (text only).

### 8.2 Polling (no events)

- **Footsteps:** `Animator.stepCount` and `WizardVisual.stepCount` (read-only); combatSounds plays one step per increment
  while grounded, moving faster than 0.5 m/s, not dodging, flying or riding. Surface by theme: stone (moonlit, city,
  volcano, grove, glacier), sand (desert), tile (office), metal (void).
- **State edges** in combatSounds: shield expiry, stun recovery, Pump and Lock-On ending, the carpet ride loop (pitch follows
  speed), the breath loop guard.
- **Projectiles and ult waves:** §6.4.
- **Boss hazards:** `game.spells.powers.hazards`, for follow positions.
- **Match point, low health:** the director via `DirectorHost`.
- **Fire ring, braziers, pools, springs, movers:** `arena.fireRadius`, `Arena.brazierPositions(out)`, `game.shifts.features`,
  `arena.movingCover`.
- **Clock tick:** `match.timer` whole seconds from 10 down (not single-round, practice or the attract duel); **cooldown
  ready:** the player's blast, shield and stun cooldowns of 1 s or more coming back.

### 8.3 App integration (`App.ts`, `main.ts`)

| Site | Call |
|---|---|
| constructor | `audio.applySettings(settings)`, `audio.bind(game)`; HUD `cueSound` and Menus `uiSound` → `audio.ui()`; Menus `setMuted` → `audio.setMuted()` |
| gestures | none: the facade's own listeners unlock (§2.4) |
| pad poll (`padAudioUnlock`) | `audio.gamepadGesture()` on a button press; "Sound is off" toast once if still silent |
| `joinFrame`, `startOnline` | `ui('join' \| 'peerBack' \| 'peerLeft' \| 'matchFound' \| 'rematch')` |
| `applySettings` | `audio.applySettings(s)` |
| `showBossCard` | `bossCard(boss)` |
| `dressEnemy` | `theme(theme)` |
| `beginMatch` | `gameplayMuted = false`, `setPaused(false)`, `matchBegin({mode, boss, staffs})` |
| `pause`, `resume`, `holdForFeedback`, `releaseFeedback` | `setPaused` |
| `toMenu` | `leaveGauntlet()` |
| `enterMenuState` | `gameplayMuted = true`, `setPaused(false)`, `screen('menu')` |
| `showSpellReveal` | `screen('reward', {spell})` |
| `playOpening`, `playPitch`, `playPending`, `playEnding`, `finishShop` | `screen('story')` |
| `showSportingComplete` | `screen('complete')` |
| `showResults` | `gameplayMuted = true`, `screen('results')` |
| `frame` | `audio.frame(dt, camera)` |
| `main.ts` | `prefetchBoot()` after `new App`; `loadAll()` at idle |

Menus sends `revealStart`/`revealEnd`, `bossCard`, `scroll`, `pause`, `toast`/`unlock`, `slider`, `toggle`/`toggleOff`,
`hover` and per-button cues.

### 8.4 Files that must not change

`src/sim-core/**`, `src/config.ts` (including `CONFIG.audio`), `src/campaign/levels.ts`, `src/arena/layouts.ts`,
`src/spells/rewardCatalog.ts`, `src/wizard/muzzleSets.ts`, `src/net/**`, `vendor/hub-sdk/**`,
`dist/duel-sim.server.js`, `tests/golden/**`. `npm run check:server-sim` passes unchanged.

`src/assets/manifest.ts` was on this list at `eed22e7`. The cleanup has since removed its `SoundAsset` type, `SOUNDS` table
and `resolveAudio` (the keys moved to `legacy.ts`). `src/sim-core/bosses.ts` imports `MODELS` from that file, so
`check:server-sim` has to be re-run on the final tree.

---

## 9. Fixes for the four mapping bugs (02 §12.13)

1. **`hurt` on 0-damage hits.** In combatSounds `damage`:
   - `amount <= 0` → `sfx_hit_immune` (3D at the point), and the bolt `impact` that follows within 20 ms and 1.5 m is silent.
   - Local target → `sfx_wizard_hurt` (2D, +2 dB at 16 HP or more). Otherwise `sfx_opponent_hurt` (3D, HRTF).
   - A local source hitting someone else → `sfx_hit_confirm`, pitch +4 % per hit within 1 s (up to 6).
   - Kinds: `fire`, `ram` → none (`burn`, `carpetRam` sound); `scorch` → `sfx_wizard_burn` −6 dB; `toxic`, `pool`, `vent`,
     `trail` → `sfx_wizard_hurt_dot` (local) or `sfx_opponent_hurt` −8 dB, once per 0.3 s per target; `breath` → hurt at
     −4 dB once per 0.15 s; `ultimate` → also `sfx_ult_wave_hit`.
2. **A draw plays `defeat`.** Round draws play `sting_draw` (there is no separate round-draw id); a drawn match plays
   `sting_draw`. "Local" is `game.localSeats`, so Local Versus P2 wins are not defeats. Combat never plays a match stinger.
3. **Charge keeps playing after a cancelled windup.** `castStart` keeps the charge voice per wizard; it stops on
   `castCancel` (60 ms), the matching `cast` (30 ms), `stunned`, `ko` and `roundEnd`, and when `w.cast` is gone for 2 frames.
4. **`noMana` repeats.** Local seats only, at most once per 700 ms per wizard (plus the engine's per-id 700 ms).
   `notCharged` plays `sfx_ult_not_charged` with the same gate.

---

## 10. Tests (AUDIO_SPEC §8)

Vitest files in `src/audio/*.test.ts`. `testing/fakeAudio.ts` is a manual-clock `FakeAudioContext` that records connections
and AudioParam automation.

| File | Asserts |
|---|---|
| `manifest.test.ts` | Parses with no problems; ids unique and well formed; valid buses, groups, scopes; `.ogg` + `.m4a` pairs per variant; music has a grid; every `fallback` is a `SoundKey` whose placeholder exists |
| `coverage.test.ts` | `HANDLED ∪ IGNORED` = every `GameEvents` key; every module's id list is in the manifest; every id the director or bindings can play has a file on disk, a legacy placeholder, or a reasoned entry in `SILENT_ALLOWED` (intense themes, pending loops, boss signatures, stingers, menu cues, footsteps, other one-shots); an id leaves that list when its files land |
| `legacy.test.ts` | All 54 keys alias to manifest ids; tweak rows name manifest ids; monkey-patching `audio.play` intercepts binding plays (the harness contract) |
| `loader.test.ts` | Format choice; `.ogg` failure → `.m4a`; placeholder and silent fallbacks; real files win once present; decode after attach; shared buffers and scope replacement; 4 fetches at a time; lazy loads |
| `engine.test.ts`, `engineContext`, `engineMixer`, `engineTracks` | One context; graph and limiter; no Web Audio and failed creation; unlock and context state; tab hidden; pause; never throws; `onFrame` isolation; user volumes; ducks (deepest wins, group ducks, minimum glide); voice limits; variants and jitter; node pooling; `decodedMeta`; equal-power curve; tracks; stinger duck; routing; cull |
| `AudioManager.test.ts`, `settings.test.ts` | First-gesture unlock, tab hidden, bfcache and pause, no Web Audio, never throws into gameplay, volumes and mute; settings at boot |
| `voices.test.ts`, `spatial.test.ts` | Caps, stealing, rate limits, variants, jitter; listener vectors, preset gains, HRTF budget, cull, own pan, air, Doppler, follow |
| `director.test.ts`, `director.timing.test.ts` | Gauntlet and duel flows with a fake clock, bar quantising, intense present vs fallback, low-health hysteresis, double fight, checkpoint, headless evolve, final blow, late loads, log; `loopGrid` and the grid across loop wraps; runtime-intensity scheduling and phase changes; the §9 final-blow ducks; robustness |
| `bossSounds`, `combatSounds`, `staffSounds`, `projectileSounds`, `uiSounds`, `ambience` tests | Per-module behaviour and the bug fixes; per-frame soak tests (no allocations, no leaks, null-safe handlers) |
| `testing/fakes.test.ts` | The fakes themselves |

Also: `npm run typecheck`, `npm test`, `npm run build`, `npm run check:assets`, `npm run check:server-sim`;
`process-audio.mjs --check` on delivered files (the 7 music loops pass); a browser playtest (menu → Quick Duel → Sahil
through stage 3, see REPORT.md). `skins.launch_sounds_and_cues` (`src/qa/skinScenarios.ts`) checks `skinSound()` ids are
in the manifest and the right cast ids play.

---

## 11. Contract and ownership

### 11.1 Contract (`src/audio/types.ts`; additive since phase 0: `DuckSpec.groups`, `UserVolumeBus`, `AudioEngine.setBusVolume?`)

```ts
export type SoundId = string;
export type BusId = 'master' | 'music' | 'musicTrack' | 'musicSting' | 'ambience' | 'sfx' | 'ui' | 'voice';
export type VoiceGroup = 'player' | 'enemy' | 'boss' | 'world' | 'focus' | 'ambience' | 'ui' | 'sting' | 'voice';
export type SpatialPreset = 'combat' | 'projectile' | 'boss' | 'world' | 'emitter' | 'own' | 'none';
export type BossMusicId = 'sahil' | 'pumpdump' | 'broccoli' | 'agent' | 'tinubu';
export type ScopeId = 'boot' | 'combat' | 'gauntlet' | 'match' | `arena:${string}` | `boss:${BossMusicId}`;

export interface PlayOpts {
  pos?: Vec3Like; follow?: () => Vec3Like | null; spatial?: SpatialPreset; group?: VoiceGroup; bus?: BusId;
  gainDb?: number; rate?: number; exactPitch?: boolean; noGainJitter?: boolean; loop?: boolean; priority?: number;
  fadeInMs?: number; when?: number; offset?: number; variant?: number; hrtf?: boolean; duck?: 'impact';
}
export interface VoiceHandle {
  readonly id: SoundId; readonly alive: boolean; readonly endTime: number;
  stop(fadeMs?: number, at?: number): void; setGainDb(db: number, rampMs?: number, at?: number): void;
  setRate(rate: number, rampMs?: number, at?: number): void; setPosition(p: Vec3Like): void;
}
export interface MusicMeta { bpm: number; beatsPerBar: number; loopBars: number; loopSeconds: number }
export interface TrackOpts { when?: number; offset?: number; gainDb?: number; fadeInMs?: number }
export interface TrackHandle extends VoiceHandle {
  readonly meta: MusicMeta | null; readonly t0: number; nextBoundary(grid: 'bar' | 'beat', after?: number): number;
}
export interface BusControl { setGainDb(db, rampMs?, at?): void; setLowpass(hz | null, rampMs?, at?): void; setHighShelf(db, rampMs?, at?): void }
export interface DuckSpec { bus: BusId | BusId[]; groups?: readonly VoiceGroup[]; db: number; attackMs: number; holdMs: number; releaseMs: number; lowpassHz?: number }
export type UserVolumeBus = 'master' | 'music' | 'sfx' | 'ambience' | 'ui' | 'voice';

export interface AudioEngine {
  readonly ready: boolean; readonly gameplayMuted: boolean; readonly paused: boolean;
  now(): number; has(id): boolean; firstOf(...ids): SoundId | null; isLoaded(id): boolean;
  duration(id): number | null; meta(id): MusicMeta | null;
  play(id, opts?): VoiceHandle | null; playTrack(id, opts?): TrackHandle | null;
  loadScope(scope, ids): Promise<void>; unloadScope(scope): void;
  bus(id): BusControl; duck(key, spec): void; unduck(key, releaseMs?): void;
  listener(): { pos; forward; up }; onFrame(fn: (dt: number) => void): () => void;
  setBusVolume?(bus: UserVolumeBus, linear: number): void;
}
export interface SfxPort { play(id: SoundId, opts?: PlayOpts): VoiceHandle | null }
export type BusOn = <K extends keyof GameEvents>(type: K, fn: (e: GameEvents[K]) => void) => () => void;

export type DirectorState = 'silent' | 'menu' | 'story' | 'prefight' | 'duel' | 'duel_final_round' | 'boss_intro'
  | 'boss_p1' | 'boss_p2' | 'boss_p3' | 'transform' | 'victory' | 'defeat' | 'draw' | 'reward' | 'complete';
export type Screen = 'menu' | 'story' | 'prefight' | 'results' | 'reward' | 'complete';
export interface MatchView { wins: readonly [number, number]; roundsToWin: number; single: boolean; practice: boolean; localSide: 0 | 1 }
export interface DirectorHost {
  playerHealth(): number | null; match(): MatchView; furthestStage(): number; bossesAlive(): number;
  cinematicsLive(): boolean; isLocal(w: Wizard | null): boolean;
}
export interface MatchInfo { mode: 'quick' | 'gauntlet' | 'versus' | 'online' | 'practice'; boss: BossDef | null; staffs: readonly (StaffId | null)[] }
export interface MusicDirector {
  readonly state: DirectorState; readonly modifiers: ReadonlySet<'low_health' | 'urgency' | 'paused'>;
  screen(s, ctx?: { boss?; spell? }): void; matchBegin(info): void; setPaused(p): void; stop(fadeMs?): void;
  update(dt): void; dispose(): void;
}
export type UiCue = 'hover' | 'click' | 'back' | 'toggle' | 'slider' | 'tab' | 'error' | 'pause' | 'resume' | 'toast'
  | 'join' | 'matchFound' | 'peerLeft' | 'peerBack' | 'rematch' | 'equip' | 'revealPop' | 'lessonComplete';
export type AmbienceMode = 'off' | 'menu' | 'prefight' | 'match' | 'results';
```

(Abbreviated; the file has the full parameter types.)

**Module entry points** the facade imports:

```ts
// director.ts
createMusicDirector(engine, host, on, sfx?): MusicDirectorDev   // + log, trackId, processing, musicStage, intenseFallback
isFinalBlow(e: GameEvents['roundEnd'], m: MatchView): 'win' | 'loss' | 'draw' | null
bossMusicId(boss: BossDef): BossMusicId;  getDirectorLog();  STING_IDS;  GAUNTLET_IDS;  IDS
// bossSounds.ts
bindBossSounds(engine, sfx, game, on): Disposer;  bossScopeIds(boss): SoundId[];  IDS
// combatSounds.ts
bindCombatSounds(engine, sfx, game, on): Disposer;  COMBAT_IDS;  IDS;  footstepId(theme)
// staffSounds.ts
skinSound(skin);  boltCastId(staff);  boltTravelId(staff);  boltImpactId(staff);  skinTravelId(skin);
skinImpactId(skin);  skinBurstId(skin);  matchScopeIds(staffs);  skinScopeIds(boss);  IDS
// projectileSounds.ts
class ProjectileVoices { constructor(engine, sfx, game); frame(dt): void; stopAll(): void }   // + IDS, PROJECTILE_SHARED_IDS
// uiSounds.ts
bindUiSounds(engine, sfx, game, on): MenuUiSounds   // cue(kind: MenuCue), frame(dt), dispose(); + UI_IDS, IDS, CUES
// ambience.ts
class Ambience { constructor(engine, sfx, game, on); setTheme(t); setMode(m); setEnabled(on); frame(dt); scopeIds(t); dispose() }
```

Each module exports `IDS`, the ids it can request; `coverage.test.ts` checks them against the manifest.

### 11.2 Ownership (as built)

| Package | Files |
|---|---|
| WP1 core | `types`, `audioConfig`, `manifest`, `legacy`, `engine`, `loader`, `voices`, `spatial`, `eventCoverage`, `AudioManager`, `testing/*`, their tests; `App.ts`, `main.ts`, `package.json`, `vite.config.ts` (manifest strip) |
| WP2 director and bosses | `director`, `musicConfig`, `bossSounds` and tests; `BossCinematic.ts` (`preburst` emit) |
| WP3 combat | `combatSounds`, `staffSounds`, `projectileSounds` and tests; `SimDriver.ts` emits; `Animator.ts`, `WizardVisual.ts` (`stepCount`); `qa/skinScenarios.ts` |
| WP4 UI and ambience | `uiSounds`, `ambience` and tests; `Menus.ts` (mute, cues), `HUD.ts` (quip cue), `Arena.ts` (`brazierPositions`) |

`eventCoverage.ts` is the one shared file (one-line moves between `IGNORED` and `HANDLED`).

---

## 12. Deviations from AUDIO_SPEC §9

§9 was added after this engine was built. The engine, director and facade now follow its shared values (limiter, ducks,
voice and HRTF caps, repeat gap, steal fade, tab-hidden fades, iOS switch, gestures, gamepad unlock, v² sliders,
transitions, the p1 → p2 offset carry, the decoded-length grid, low-health thresholds and `?audiolog=1`). What remains
different, on purpose:

| §9 says | We do | Why |
|---|---|---|
| Manifest `music: { bpm, beatsPerBar, bars, loopSeconds }` | The JSON stores `bpm`, `beatsPerBar`, `bars` (the parser also accepts `loopBars`). `loopSeconds` is not stored: `manifest.ts` computes it. The runtime type `MusicMeta` calls the bar count `loopBars` | One stored number per fact, so bars and seconds cannot disagree; the decoded length overrides both at play time anyway. `MusicMeta` is the phase-0 contract (`types.ts`) every module and test uses; renaming it buys nothing |
| Manifest `duck: "impact" \| "voice" \| { db, holdMs }` per entry | No `duck` field. The caller passes `PlayOpts.duck: 'impact'`; the `sting` and `voice` ducks follow the bus | Whether a sound ducks depends on the moment, not the id: a blast ducks the music only within 8 m of the listener or when it reaches a local wizard; a carpet ram only when it hits a local wizard. Sting and voice holds come from the decoded length |
| Manifest `spatial: false \| "2d" \| "3d"` | `"2d"` or `"3d"` only | `"2d"` already means "never positional". The preset (`own`, `combat`, `projectile`, `boss`, `world`, `emitter`) is chosen per play, because the same id is 2D for the local player and 3D for an opponent |
| Manifest `fallback: "synth:<name>" \| "legacy:<name>" \| null` | A bare legacy key (`"boltCast"`) or `null` | Every fallback here is a legacy placeholder file; the game has no synth fallbacks, so a prefix would carry no information |
| Manifest `status: existing \| new \| synth` | `existing` for the 3 shared-pack files (heartbeat, generic riser, generic burst); `new` for the other 322 ids, delivered or not | No old file was kept (the user approved replacing all 54 placeholders); stand-ins are recorded in `fallback`, and delivery shows as files on disk plus a filled `source` |
| Voice bus slider when present | No voice slider (the engine accepts `setBusVolume('voice', …)`) | No voice content yet |
| Global voice cap 32 | 32 on desktop, 24 on mobile or ≤ 4 cores; plus an sfx-bus cap of 28 | Low-end devices get a smaller pool (`globalCapLow`); the sfx cap keeps room for music, ambience and UI |
| HRTF at most 8 | At most 8 (4 on mobile or ≤ 4 cores), 2 kept for boss voices | HRTF costs more CPU per voice on low-end devices; the reserve stops combat voices from taking every slot before a boss sound |
| Boss p1 → p2 on the next bar, carrying the play offset, 0.4 s crossfade | Done for the headless evolve and for a late-loading intense file. With cinematics on, the new phase track starts at bar 0 on "Fight!" | The cinematic stops the fight and ducks the music to near-silence; "Fight!" is the downbeat the player hears, so the theme starts there rather than mid-phrase |
| Repeat gap 25 ms | 25 ms default, plus per-id gaps (`minGapMsById`) and a prefix rule for skin launches | `noMana`, slider ticks, DoT hurts and rapid skin launches need longer gaps than 25 ms |
