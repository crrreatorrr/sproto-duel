# 01 — Audio code audit (Sproto Duel, before the overhaul)

Snapshot of `main` at `9d1f9e6`, read in worktree `claude/audio-immersive-sound-82ea69`. No source was
changed. Target spec: `audio-overhaul/AUDIO_SPEC.md` (buses, engine, music director, manifest).

## 0. Headline facts

- **One file does all audio**: `src/audio/AudioManager.ts` (380 lines), on **Howler 2.2.4** (WebAudio
  mode, the default `dist/howler.js` build, which includes the spatial plugin but does not use it).
- **All 54 shipped sounds are synthesized placeholders** (`public/assets/audio/placeholder/*.mp3`,
  22.05 kHz mono, 656 KB total). There are **no real audio files**, including music. So spec rule 2.1
  ("keep existing music that is real content") protects nothing here. `musicMenu` (16 s) and
  `musicBattle` (16.25 s) are both synth loops.
- **No size or transfer budget is enforced anywhere for audio.** The only asset gate is the GLB
  triangle budget. See §5.
- Gameplay never calls audio. `AudioManager.bind()` subscribes to the typed `events` bus. **40 of the
  53 event types have bindings; 13 have none** (§1.6).
- Compared with the spec, the system has no buses, no compressor or limiter, no ducking, no music
  director, no preload scopes, no PannerNode/HRTF, no variants, no gain jitter, no tab-hidden
  handling, no mute toggle and no JSON manifest (§7).

---

## 1. `src/audio/AudioManager.ts`

### 1.1 Loading (L111–135)

| Step | Lines | Behaviour |
|---|---|---|
| Constructor | L111–121 | For every key in `SOUNDS`, `resolveAudio(spec.path) ?? resolveAudio('audio/placeholder/${key}.mp3')`. Builds one `Howl({ src: [url], loop, volume: spec.volume, preload })` per key. Sets `Howler.volume(CONFIG.audio.master)`. |
| `MENU_SOUNDS` | L23 | `uiClick`, `uiHover` and `musicMenu` are the only `preload: true` sounds and load with the page. The other 51 are created with `preload: false`. |
| `loadAll()` | L127–129 | Calls `ensureLoaded` on every Howl. Called from `main.ts:70` (`whenIdle`, after 2500 ms in prod and 0 in dev) and from `App.beginMatch` (`App.ts:1350`). |
| `ensureLoaded()` | L132–135 | Calls `howl.load()` if the state is `'unloaded'`. |
| Not loaded yet | L158–161 | `play()` **drops** a sound that is not `'loaded'` and starts its load. Music and ambience instead rely on Howler's play-queue and start late. |

- There is **one `src` per Howl**, so no format fallback list. Howler infers the codec from the URL
  extension. It never offers an `.ogg` + `.m4a` pair.
- Every sound is decoded into an AudioBuffer (`html5: false`), music included. Nothing is streamed.
- There is no unload. All 54 buffers stay resident for the whole session.

### 1.2 Playback core, `play(key, opts)` (L153–190)

- **Volume**: `spec.volume * sfxVolume * opts.volume`. Every non-music sound, UI included, goes
  through the **sfx** slider.
- **Spatial** (L165–173), when `opts.pos` is set:
  - `d = |pos - listener|`. If `d > CONFIG.audio.maxDistance` (65 m) the sound is culled.
  - Rolloff is `1 / (1 + 0.5 * (d/9)^2)`.
  - Pan is `clamp(dot(dir, listenerRight)/d, -1, 1) * 0.7` and is applied with `howl.stereo(pan, id)`.
    That is a **StereoPannerNode**: left/right only, with no front/back, elevation, HRTF or doppler.
  - Position is sampled **once at start** and does not follow moving sources.
- **Silence cull**: volumes under 0.005 are skipped (L174).
- **Voice limit** (L176–181): per key, `spec.maxVoices ?? 4`. Finished ids are pruned. When the key
  is full, the **oldest** voice is stolen. There is no per-bus cap and no priority.
- **Pitch** (L186–187): `rate = (opts.rate ?? 1) * (1 ± U*CONFIG.audio.pitchVariance)` with a
  variance of **±7 %**. `exactPitch` turns it off. Because pitch is `rate`, it also changes duration.
  There is no gain jitter and no variant round-robin.

### 1.3 Music (L192–210) and ambience (L212–223)

- `playMusic(key, fadeMs = 900)`:
  - Returns early if the key is already playing.
  - Fades the old track to 0 over 900 ms, then stops it.
  - Fades the new one in from 0 to `spec.volume * musicVolume`.
  - Uses a plain crossfade with no beat quantisation. **There are only two tracks**: `musicMenu`
    and `musicBattle`. The same battle loop plays for every mode, arena theme and boss.
- Callers of `playMusic`:
  - first gesture, menu only (`App.ts:525`)
  - `beginMatch` → `musicBattle` (`App.ts:1351`)
  - back to the menu (`App.ts:1506`)
  - results screen → `musicMenu` (`App.ts:1824`)

  **There are no victory or defeat stingers on the music bus.** `victory` and `defeat` are ordinary
  SFX.
- `setAmbient(on)`: one global, non-spatial `fireLoop` (volume 0.18 × the **sfx** slider). It is
  switched on at first gesture (`App.ts:526`) and at every match start (`App.ts:1352`).
  **`setAmbient(false)` is never called**, so the fire crackle also plays under the menus. There
  are no per-arena beds.

### 1.4 Volumes, pause, mute, persistence

- `setVolumes(master, sfx, music)` (L137–145) sets `Howler.volume(master)` and rescales the live
  music and ambient ids. Its only caller is `App.applySettings` (`App.ts:1078`).
- `setPaused(paused)` (L226–242):
  - On pause, every Howl except the current music, `uiHover` and `uiClick` is paused, and music
    drops to 0.4×.
  - On unpause, `fireLoop` resumes and **every other SFX Howl is `stop()`ped** rather than resumed.
    This is deliberate: it stops Howler from leaking paused sounds.
- `gameplayMuted` (L105, wrapper L247–249) skips every event-driven sound. App sets it in attract
  mode and on results (`App.ts:1503`, `1727`) and clears it in `beginMatch` (`App.ts:1319`).
- **Mute toggle**: none exists. Setting master to 0 is the only way to mute.
- **Persistence**: AudioManager persists nothing.
  - Sliders live in `Settings` (`src/ui/Menus.ts:33-35`) and are saved to `localStorage` under the
    key `'arcane-duel-settings'` (L55, L97–134).
  - Each value is clamped to 0..1 with step 0.05 (L61–63).
  - Defaults come from `CONFIG.audio`.
- **UI**: Settings → Audio tab has three sliders: "Master volume", "Music" and "Effects"
  (`Menus.ts:1225`). Menu hover and click sounds go through the `uiSound` hook (`App.ts:278`,
  `Menus.ts:429-440`).
- **Visibility**: AudioManager has no `visibilitychange` handler. Howler's own `autoSuspend`
  (on by default) suspends the context after 30 s of silence, but only then.

### 1.5 Lookup tables

**`SKIN_SOUNDS`** (L29–41). Boss projectile skins play this sound instead of the bolt or blast cast
sound. Exported via `skinSound()` (L89).

| skin | key | rate | vol | | skin | key | rate | vol |
|---|---|---|---|---|---|---|---|---|
| rugRoll | rugWhoosh | 1.15 | .85 | | bullet | gunshot | 1 | 1 |
| carpet | rugWhoosh | 0.8 | 1 | | missile | gunshot | 0.8 | 1 |
| phone | phoneBlip | 1 | 1 | | grenade | grenadeThump | 1 | 1 |
| pig | pigOink | 1 | 1 | | hellfire | fireRoar | 1.2 | .8 |
| floret | veggieCrunch | 1.15 | .85 | | skull | fireRoar | 0.85 | 1 |
| broccoli | veggieCrunch | 0.8 | 1 | | | | | |

The same key is rate-limited by `CONFIG.audio.skinLaunchGap` = 35 ms (L263–266).

**`CINE_CUES`** (L44–62). Sounds for each boss's transformation props. The cue's own `rate`
multiplies in, and pitch is exact.

| cue | key, rate, vol | cue | key, rate, vol |
|---|---|---|---|
| whoosh | carpetWhoosh .9 .9 | inhale | vapePuff .45 .9 |
| coins | pumpCoin .85 1 | exhale | vapePuff .32 1 |
| phone | phoneBlip .9 .8 | crunch | veggieCrunch .9 .8 |
| candle | pumpCoin 1 .55 | beep | lockBeep 1 .5 |
| crash | pillarCrumble .7 .9 | glitch | stunBeam 1.9 .45 |
| oink | pigOink .9 .9 | gunfire | gunshot 1 .6 |
| hop | pillarHit 1.1 .5 | casing | pillarHit 2.6 .4 |
| thud | pillarHit .6 .7 | fire | fireRoar .8 .8 |
| | | roar | breathRoar .72 1 |

**`POWER_CAST`** (L65–75) is the warning at `bossPower` phase `cast`. **`POWER_FIRE`** (L76–86) is
each piece as it fires, with extra rate jitter of ×0.92–1.08.

| power | cast: key rate vol | fire: key rate vol |
|---|---|---|
| strike | lockBeep .8 .8 | blastExplode .9 1 |
| barrage | blastCharge 1.1 .9 | blastExplode 1.25 .6 |
| march | stunCharge .7 .9 | blastExplode 1.45 .55 |
| rings | ultCharge 1.4 .8 | ultWave 1.35 .8 |
| sweep | stunCharge 1.2 .9 | stunBeam .7 1 |
| cone | blastCharge .75 1 | blastCast .7 1 |
| seekers | phoneBlip .7 .9 | fireRoar 1.3 .6 |
| flash | grenadeThump 1 1 | stunHit 1.6 1 |
| cloud | vapePuff .6 .9 | vapePuff .45 1 |

Two more cases:
- `lock` phase: always `lockBeep` at rate 1.5.
- `end` phase: only `seekers` plays a sound (`boltHit` at rate 0.8).

Nearly every boss "voice" re-pitches about 15 generic placeholders: no boss has a sound of its own.

### 1.6 Event → sound bindings (`bind()`, L245–379)

"pos" means a spatial play at that position. "2D" means no position.

| Event | Sound(s) | Notes |
|---|---|---|
| castStart (L250) | blastCharge / stunCharge / ultCharge | pos = caster |
| cast (L254) | bolt→boltCast, blast→blastCast, shield→shieldUp, stun→stunBeam, ultimate→ultWave (2D) | Skipped when the bolt or blast has an object skin. Volume 0.85 for non-player casters. |
| skinLaunch (L261) | SKIN_SOUNDS | 35 ms same-key gap |
| impact (L269) | bolt only: wizard→boltHit, pillar→pillarHit, else fizzle | Blast, stun and ultimate impacts make no sound here. |
| damage (L273) | scorch→fireBurn ×0.5; otherwise `hurt` (×0.7 when not the player, ×0.6 for breath); `fire` makes no sound | |
| explosion (L277) | blastExplode | |
| block (L278) | shieldPerfect (exact pitch) / shieldBlock | |
| clash (L279) | clash | |
| dodge (L280) | dodge | |
| jump (L282) | dodge ×1.45 rate, ×0.45 volume | No dedicated sound |
| land (L283) | pillarHit ×0.75 rate, volume from speed (0.12–0.45) | No footsteps exist at all |
| stunned (L284) | stunHit | |
| burn (L285) | fireBurn | |
| pillarBreak (L286) | pillarCrumble; glass → pillarCrumble ×2.2 + shieldBlock ×1.7 | |
| bossEvolve (L298) | bossRise ×1.4 (2D) + blastExplode ×0.7 | Only when `!game.transformCinematics` |
| bossCinematic (L303) | start→bossRise, burst→bossRoar + blastExplode, slam→bossSlam, count→countdown, resume→roundStart | Rate is lower for stage ≥ 2. `end` makes no sound. |
| bossPower (L314) | POWER_CAST / lockBeep / POWER_FIRE / seekers-end boltHit | |
| bossCinematicCue (L329) | CINE_CUES (2D) | |
| rewardCast (L334) | carpet→carpetWhoosh, pump→pumpCoin, vape→vapePuff, lockon→lockBeep, breath→breathRoar | 2D for the player |
| carpetRam (L337) | pillarHit ×0.7 + carpetWhoosh ×1.3 | |
| rewardEnd (L341) | carpet landing → pillarHit ×0.8 ×0.35 | |
| arenaShift (L345) | ultWave ×0.55 + pillarHit ×0.5 (2D) | |
| ventWarn / ventErupt (L349–350) | stunCharge ×0.6 / fireRoar ×0.9 | |
| springHeal (L351) | lifePackPickup ×1.5 ×0.35 | player only |
| lifePackSpawn / lifePackPickup (L354–355) | lifePackSpawn / lifePackPickup | |
| phasePotion (L356) | lifePackPickup | player only |
| checkpoint (L359) | lifePackSpawn | |
| lifePackExpire (L360) | ticketExpire ×0.8 ×0.6 | |
| ultReady / noMana (L361–366) | ultReady / noMana | player only |
| ticketSpawn / ticketPickup / ticketExpire (L367–369) | same-named keys | Pickup is 2D for the player |
| manaBoostEnd (L370) | ticketExpire ×0.9 | player only |
| countdown / roundStart (L373–374) | countdown / roundStart | |
| roundEnd (L375) | roundWin / roundLose | No sound for a draw |
| matchEnd (L378) | victory / defeat | SFX, not a music stinger |

**Events with no binding** (13): `ko`, `suddenDeath`, `fightCap`, `roundIntro`, `volley`, `bossStage`,
`blink`, `dodgeEvade`, `callout`, `rewardHeal`, `pillarHit`, `shieldUp`, `ultWave`.
- `shieldUp` and `ultWave` are covered through `cast`.
- The important gaps are:
  - **`ko`**: the final blow has no treatment.
  - **`suddenDeath` / `fightCap`**: the fire ring closes in silence, with no tension cue.
  - **`roundIntro`** and **`bossStage`**: obvious director hooks.
  - **`volley`**, **`blink`** and **`dodgeEvade`**.

**Played outside `bind()`**:
- `uiHover` / `uiClick` through the menu hook (`App.ts:278`) and on Versus join (`App.ts:592`).
- `spellLearned` (`App.ts:1568`).
- Music and ambience, from App as described in §1.3.

---

## 2. Manifest and file resolution

### 2.1 `SOUNDS` (`src/assets/manifest.ts:297-355`)

`interface SoundAsset { path; volume; loop?; music?; maxVoices? }` (L133–141).
- The `music` flag is declared but **AudioManager never reads it**. It hard-codes the two music
  keys and `fireLoop`.
- There is no bus, priority, variants, scope, gainDb, pitchJitter or trigger field.

| key | path (`public/assets/…`) | vol | maxVoices | loop |
|---|---|---|---|---|
| boltCast | audio/bolt_cast.mp3 | .35 | 6 | |
| boltHit | audio/bolt_hit.mp3 | .5 | 6 | |
| fizzle | audio/fizzle.mp3 | .3 | 4 | |
| blastCharge | audio/blast_charge.mp3 | .45 | (4) | |
| blastCast | audio/blast_cast.mp3 | .6 | (4) | |
| blastExplode | audio/blast_explode.mp3 | .85 | 3 | |
| shieldUp | audio/shield_up.mp3 | .55 | (4) | |
| shieldBlock | audio/shield_block.mp3 | .6 | 3 | |
| shieldPerfect | audio/shield_perfect.mp3 | .8 | (4) | |
| stunCharge | audio/stun_charge.mp3 | .5 | (4) | |
| stunBeam | audio/stun_beam.mp3 | .65 | (4) | |
| stunHit | audio/stun_hit.mp3 | .7 | (4) | |
| ultReady | audio/ult_ready.mp3 | .6 | (4) | |
| ultCharge | audio/ult_charge.mp3 | .8 | (4) | |
| ultWave | audio/ult_wave.mp3 | 1.0 | (4) | |
| clash | audio/clash.mp3 | .75 | 3 | |
| dodge | audio/dodge.mp3 | .45 | (4) | |
| hurt | audio/hurt.mp3 | .6 | 3 | |
| noMana | audio/no_mana.mp3 | .35 | (4) | |
| pillarHit | audio/pillar_hit.mp3 | .45 | 4 | |
| pillarCrumble | audio/pillar_crumble.mp3 | .9 | (4) | |
| fireBurn | audio/fire_burn.mp3 | .5 | 2 | |
| fireLoop | audio/fire_loop.mp3 | .18 | (4) | yes |
| countdown | audio/countdown.mp3 | .5 | (4) | |
| roundStart | audio/round_start.mp3 | .8 | (4) | |
| roundWin / roundLose | audio/round_win.mp3 / round_lose.mp3 | .7 | (4) | |
| victory / defeat | audio/victory.mp3 / defeat.mp3 | .8 | (4) | |
| uiHover | audio/ui_hover.mp3 | .25 | (4) | |
| uiClick | audio/ui_click.mp3 | .45 | (4) | |
| gunshot | audio/gunshot.mp3 | .5 | 6 | |
| grenadeThump | audio/grenade_thump.mp3 | .6 | 3 | |
| rugWhoosh | audio/rug_whoosh.mp3 | .5 | 4 | |
| phoneBlip | audio/phone_blip.mp3 | .35 | 4 | |
| pigOink | audio/pig_oink.mp3 | .55 | 3 | |
| veggieCrunch | audio/veggie_crunch.mp3 | .5 | 4 | |
| fireRoar | audio/fire_roar.mp3 | .5 | 4 | |
| ticketSpawn | audio/ticket_spawn.mp3 | .4 | 3 | |
| ticketPickup | audio/ticket_pickup.mp3 | .75 | 3 | |
| ticketExpire | audio/ticket_expire.mp3 | .45 | 3 | |
| bossRise | audio/boss_rise.mp3 | .75 | (4) | |
| bossRoar | audio/boss_roar.mp3 | .9 | (4) | |
| bossSlam | audio/boss_slam.mp3 | .95 | (4) | |
| lifePackSpawn | audio/life_pack_spawn.mp3 | .5 | (4) | |
| lifePackPickup | audio/life_pack_pickup.mp3 | .8 | (4) | |
| carpetWhoosh | audio/carpet_whoosh.mp3 | .6 | 2 | |
| pumpCoin | audio/pump_coin.mp3 | .65 | 2 | |
| vapePuff | audio/vape_puff.mp3 | .6 | 2 | |
| lockBeep | audio/lock_beep.mp3 | .5 | 2 | |
| breathRoar | audio/breath_roar.mp3 | .7 | 2 | |
| spellLearned | audio/spell_learned.mp3 | .8 | (4) | |
| musicMenu | audio/music_menu.mp3 | .6 | (4) | yes, music |
| musicBattle | audio/music_battle.mp3 | .55 | (4) | yes, music |

There are 54 keys. "(4)" means the default from `AudioManager.ts:177`. **None of the
`audio/<snake>.mp3` paths exist on disk.** Prompts and target lengths are in `ASSETS.md` § Sounds
(around L340–388).

### 2.2 `resolveAudio` (`src/assets/AssetLoader.ts:10-31`)

- The `virtual:asset-index` Vite plugin (`vite.config.ts:63-87`) lists every file under
  `public/assets`, except dotfiles, `*.md` and `ARCHIVED_ASSETS`. In dev it reloads the page when
  a file is added or deleted.
- `resolveAsset(path, altExts)` returns `BASE + path` if that exact file exists. Otherwise it tries
  the same stem with each extension in order, `AUDIO_EXTS = ['.mp3', '.ogg', '.wav', '.m4a', '.webm']`,
  and returns the **first** match. If nothing matches it returns null. `BASE` is
  `${import.meta.env.BASE_URL}assets/`, where the base is `./` by default.
- So a file with **any audio extension** at the manifest stem wins over the placeholder. However,
  **only one URL is ever returned**:
  - If both `x.ogg` and `x.m4a` exist, `.ogg` is chosen (or `.mp3` if present) and `.m4a` is never
    offered.
  - Safari and iOS before Opus-in-Ogg support would fail to decode it.
  - The spec's Opus + AAC pair needs a multi-`src` resolver.
- **Placeholder dir**: the fallback is `audio/placeholder/${key}.mp3`, where the key is camelCase
  (for example `boltCast.mp3`), with the same any-extension rule (`AudioManager.ts:115`). Spec-style
  names such as `sfx_player_bolt_cast` would need a new mapping.

---

## 3. Where AudioManager is created and used

| Site | What |
|---|---|
| `App.ts:119, 206-207` | `readonly audio = new AudioManager(); audio.bind(game)`. This is the only instance. |
| `App.ts:278` | `uiSound` hook: uiHover / uiClick (exact pitch) |
| `App.ts:523-531` | First pointerdown or keydown: menu music if on the menu, plus `setAmbient(true)` |
| `App.ts:592` | Versus pad join or leave: uiClick |
| `App.ts:1071-1078` | `applySettings` → `setVolumes(master, sfx, music)` |
| `App.ts:1319, 1503, 1727` | `gameplayMuted` false at match start, true on attract menu and on results |
| `App.ts:1348-1352` | Match start: `setPaused(false)`, `loadAll()`, `playMusic('musicBattle')`, `setAmbient(true)` |
| `App.ts:1391, 1402, 1431, 1447, 1505` | Pause and resume, feedback hold and release, back to menu |
| `App.ts:1506, 1824` | `playMusic('musicMenu')` on the menu and on results |
| `App.ts:1568` | `spellLearned` on the reward reveal |
| `App.ts:1871-1873` | Every frame: `setListener(camera.position, camera right vector)` |
| `main.ts:70` | `whenIdle(() => app.audio.loadAll(), DEV ? 0 : 2500)` |
| `qa/skinScenarios.ts:328-372` | QA harness: monkey-patches `audio.play` to record keys, and uses `skinSound` |
| `ui/Menus.ts:29-134, 1210-1225` | Settings model, slider ranges, localStorage, Audio tab |

**`CONFIG.audio`** (`src/config.ts:1214-1227`):

| field | value |
|---|---|
| `master` | 0.8 |
| `sfx` | 1.0 |
| `music` | 0.4 |
| `maxDistance` | 65 |
| `pitchVariance` | 0.07 |
| `skinLaunchGap` | 0.035 |

Online replicas re-emit the same events (README §netcode), so audio follows the replica without
any special code.

---

## 4. Placeholders (`scripts/gen-placeholder-audio.mjs`, `npm run gen:audio`)

- The script is a pure-JS DSP kit with these parts:
  - oscillators, noise, envelopes
  - low-pass and high-pass filters, echo, drive
  - `normalize`, at a peak of 0.89 for SFX and 0.7 for music
  - `loopify`
- It renders at 22 050 Hz mono and encodes with `ffmpeg libmp3lame -q:a 4`, or writes WAV when
  ffmpeg is missing (L1–12, L100–115).
- **Verified**:
  - The script defines exactly 54 `S.<key>` generators.
  - The folder has exactly 54 `<key>.mp3` files, and the manifest has exactly 54 keys. The three
    lists are identical, with no extras and none missing.
  - `ffprobe` reports all 54 files as 22 050 Hz mono.
  - The folder is 656 KB. `musicBattle.mp3` is 196 KB and `musicMenu.mp3` is 84 KB.
  - Git history shows only placeholder commits under `public/assets/audio`.
- Conclusion: every audio file in the repo is a synthesized placeholder. None is real content.

---

## 5. Size and transfer budgets, and how audio is served

| Check | Where | Limit | Affects audio? |
|---|---|---|---|
| GLB triangle budget | `scripts/check-assets.mjs` (`budgetFor`: debris 400, theme pillar 5000, theme prop 8000, bosses 9000, obstacles 6000, pickups 3000, else 10000) | triangles only, `.glb` only | **No** |
| Prod debug scan | `scripts/check-prod-debug.mjs` | bans `__duel`, `QAHarness`, `registerSpellScenarios`, `campaignSoak` in dist js/css/html/map | No |
| JS chunk warning | `vite.config.ts:125` `chunkSizeWarningLimit: 4500` (kB) | a warning on JS chunks, not a failure | No (audio is not bundled) |
| Cold-boot measurement | `scripts/measure-boot.mjs` | **reports** boot and idle bytes by kind, with `audio` matched on the `/audio/` path. It has **no threshold** and is not in CI. | Report only |
| Cloud save | hub-sdk `SAVE_MAX_BYTES` 16 384 | progress saves only | No |
| CI (`.github/workflows/ci.yml`) | typecheck, test, check:assets, build. Nightly runs the browser harness. | none on bytes | No |

`grep -ri budget scripts docs src/config.ts` finds only the triangle budget and the Higgsfield
credit budget.

**Result: no current limit blocks adding about 5–10 MB of Opus/AAC.** The real constraints are
these:
- **Boot path.** Spec rule 3 and README "Performance notes" say only `MENU_SOUNDS` load before the
  menu. Today about 100 KB of audio loads at boot, of which `musicMenu` is 84 KB. A real menu theme
  becomes the largest boot audio file and should stream, or load after first paint.
- **Memory.** Everything is decoded to PCM and never unloaded. 10 MB of compressed audio could
  decode to several hundred MB at 48 kHz stereo, so scopes and unloading become necessary.
- **Deploy size.** `public/assets` is 32 MB today. Shipping both `.ogg` and `.m4a` doubles the
  deployed audio, although each client downloads only one format.

**Serving**:
- Vite copies `public/` into `dist/` verbatim, so files land at `dist/assets/audio/...`.
- Names are not hashed, `.md` files are pruned (`vite.config.ts:33-56`) and the base is relative
  (`./`).
- The repo has **no cache headers** (no `_headers`, `vercel.json` or server config). Caching
  depends on the hub's static host, so a changed file only refreshes through the host's
  ETag/heuristics. A content-hash or version query would help.
- Howler fetches each file with XHR and decodes it with `decodeAudioData`.

---

## 6. Existing tests that touch audio

- **Unit tests (vitest, 67 `*.test.ts` files): none test audio.**
  - No test imports `AudioManager`, `SOUNDS`, `skinSound` or `resolveAudio`.
  - `Menus.test.ts:23`, `menuOptions.test.ts:22` and `story.test.ts:144` only stub the `uiSound`
    hook with a no-op.
  - Howler is never loaded under vitest.
- **Browser QA harness** (`npm run qa:headless`, nightly only):
  - `skins.launch_sounds_and_cues` (`src/qa/skinScenarios.ts:328-372`) checks that every object
    skin's `skinSound` is a `SOUNDS` key. It also checks that agent bolts play `gunshot` instead of
    `boltCast`, the player bolt plays `boltCast`, and the pig blast plays `pigOink`.
  - `src/qa/cinematicScenarios.ts:466-525` asserts that each of the 6 transformation styles emits
    at least 3 `bossCinematicCue`s and that its cue set differs from every other style's. It checks
    events, not playback.
- **Missing compared with spec §8**: manifest coverage (does every id resolve to a file, does every
  emitted event map to an id), asset loudness QA, director tests.

---

## 7. Weaknesses compared with AUDIO_SPEC

| Spec item | Today | Gap |
|---|---|---|
| §3 Buses master / music / ambience / sfx (player, enemy, boss, world) / ui / voice | `Howler.volume` = master. Music and sfx are only per-play multipliers. Ambience and UI ride the sfx slider. | **No bus graph or GainNodes.** Need gain nodes on Howler's shared `ctx`, either between `Howler.masterGain` and the destination or by routing each sound's node, or a small WebAudio engine of our own. |
| §3 Sliders persisted, mute toggle | 3 sliders persisted in `arcane-duel-settings` | **No mute toggle.** There is no voice slider, but the game has no voice content yet. |
| §3 Ducking (−6 dB under voice, −4 dB for 250 ms on big impacts) | none. Only pause sets music to 0.4×. | **No ducking.** |
| §3 Master DynamicsCompressor (−6 dB, ratio 8) | none | **No limiter.** Stacked `blastExplode`, `ultWave` and boss sounds can clip. |
| §4 One AudioContext, resumed on gesture, iOS `suspended` | Howler's single ctx and its autoUnlock | OK in principle. Not handled explicitly. |
| §4 Decode once, preload scopes `boot` / `level:` / `boss:`, unload | a boot set (3 keys) plus `loadAll` for everything, never unloaded | **No scopes or unloading.** There are no per-arena (8 themes) or per-boss (6 bosses) sets. |
| §4 Voice management: per-sound cap, per-bus cap, priority, steal-oldest | per-key `maxVoices` with steal-oldest | **No per-bus cap and no priority.** |
| §4 Variants round-robin, ±3 % pitch (±6 % impacts), ±1.5 dB gain | one file per key, ±7 % rate on everything not `exactPitch` | **No variants and no gain jitter.** The pitch range is wider than the spec, and it is applied as `rate`, which also stretches duration. |
| §4 Spatial: PannerNode with HRTF near / boss, distance rolloff | `stereo()` pan of ±0.7 plus a custom rolloff and a 65 m cull, sampled once | **No PannerNode or HRTF.** There is no front/back or elevation, and moving sources are not tracked. Howler's spatial plugin (`pos`, `pannerAttr` with `panningModel: 'HRTF'`, `Howler.pos` / `orientation`) is already in the bundle and could be used. The listener update at `App.ts:1873` already has camera position and right vector, and would need forward and up added. |
| §4 Tab hidden: suspend or duck | nothing | **Missing.** |
| §4 Fallback: missing id → legacy or synth sound, logged once | missing real file → placeholder; missing both → key skipped silently | Mostly met. There is no dev log. |
| §5 Music director (menu, explore/combat, boss_intro, boss_p1, boss_p2, low_health, victory, defeat), quantised transitions, stingers | `playMusic` with 2 tracks and a 900 ms crossfade | **No director.** None of these exist: boss themes, intense phase themes, beat quantisation, music low-pass under 25 % HP, heartbeat, final-blow near-silence (`ko` is unbound), music-bus stingers (victory and defeat are SFX). Hooks are already on the bus: `bossStage`, `bossEvolve`, `bossCinematic` beats, `roundIntro`, `suddenDeath`, `fightCap`, `ko`, `matchEnd`. |
| Identity: an ambience bed per arena | one global `fireLoop`, always on, even in menus | **No per-arena beds**, and the fire loop leaks into menus. |
| §6 Opus 96k `.ogg` + AAC `.m4a`, loudness targets | 22 kHz mono MP3 placeholders | Needs a multi-`src` resolver (see §2.2) and real assets. |
| §6 Snake-case names in `public/audio/{music,ambience,sfx,ui,voice}` | `public/assets/audio/<snake>.mp3`, with placeholders named by camelCase key | Per spec, use the existing folder (`public/assets/audio/`). The camelCase-key → file mapping has to be bridged. |
| §7 `sound_manifest.json` | TS `SOUNDS` with `{path, volume, loop, music, maxVoices}` | **No JSON manifest** and none of these fields: bus, group, variants, priority, scope, triggers, status, source. |
| §8 Tests: coverage, asset QA, director | none in vitest. Two QA-harness checks. | **All missing.** |
| Event coverage | 40 of 53 events bound | `ko`, `suddenDeath`, `fightCap`, `roundIntro`, `volley`, `bossStage`, `blink`, `dodgeEvade` and `callout` are silent. There are no footsteps. Blast, stun and ultimate impacts have no impact sound beyond `explosion`. Bosses share about 15 re-pitched generic sounds and have no voice of their own. |

### Integration notes for the overhaul

- **Keep the `events` → `bind()` architecture.** Gameplay and the sim (`src/sim-core`, which is
  goja-safe and bundled for the server) never import audio, so spec rule 4 already holds. A new
  engine can replace `AudioManager` behind the same public surface: `play`, `playMusic`,
  `setAmbient`, `setVolumes`, `setListener`, `setPaused`, `gameplayMuted`, `loadAll`, `bind`. The
  QA harness monkey-patches `play(key)`, so keep that signature or update `skinScenarios.ts`.
- **Settings** has a fixed key set with sanitisation (`Menus.ts:75-95`). Adding a `voice` or `mute`
  field means extending `Settings`, `SLIDERS`, `loadSettings` defaults and the Audio tab.
- **Do not touch** `vendor/hub-sdk` or `src/sim-core` for audio. A change to the server bundle
  needs a `DUEL_SIM_VERSION` bump (CI enforces this).
