# Sproto Duel audio overhaul: report

The first two passes merged as PR #76, the third as PR #77, the fourth as PR #78 and the fifth as PR #79; a one-take retake is on `claude/audio-quip-retake` (not pushed). ElevenLabs flow `KajBrTVZhK3MS5fJBaHF` ("Sproto Duel audio").
Status at 2026-12-15 (fifth pass plus a retake): the engine, director and every binding are built, hardened to AUDIO_SPEC §9 and tested.
All 12 music loops are real, including the 5 intense boss themes (approved by the user). Every one of the 325 manifest ids now has
real files: the fifth pass ran the whole 374-node queue without hitting the daily Flows limit. Its one silent take,
`ui_quip_blip` variant 2, was re-generated with a reworded prompt (1 credit), so every file in the manifest now exists.

## What was added

| Item | Count |
|---|---|
| Sound ids in `src/audio/sound_manifest.json` | 325: 262 SFX, 22 UI, 23 stingers, 12 music loops, 6 ambience |
| Prompt entries in `docs/audio/prompts.json` (variants included) | 449, estimated at 1,626 credits; all 449 nodes are built on the flow. 446 have run and the queue is empty (`sfx_wizard_low_health_loop`, `sfx_boss_transform_riser` and `sfx_boss_transform_burst` are covered by the shared pack and were dropped from the queue) |
| Real music delivered (`public/assets/audio/music/`, Opus + AAC) | 7 loops: `mus_menu`, `mus_duel_moonlit`, and base themes for sahil, pumpdump, broccoli, agent, tinubu. All pass `process-audio.mjs --check --loop` (−16 LUFS, peak ≤ −1.1 dBTP, whole bars) |
| Intense boss themes (`public/assets/audio/music/`) | 5 of 5, one take each with the base theme as a style reference, 2,722 credits. Loops: sahil 36 bars, pumpdump 32, broccoli 36, agent 32, tinubu 28 (shorter than the target where the take fades or ends early; the manifest's `music.bars` matches each file). All pass `process-audio.mjs --check --loop` with a 1-bar crossfade; see `docs/audio/music_picks.json` |
| Generated SFX, UI, stingers and ambience delivered (`public/assets/audio/{sfx,ui,music,ambience}/`) | All 310 generated ids. Fifth pass (374 takes, 373 delivered): the 238 ids still on a placeholder or silent, among them `sting_checkpoint` and `sting_gauntlet_complete` (music model), the 6 `amb_*` beds, every staff, UI, movement, wizard, reward, power, boss, cinematic, cover, hazard and arena sound, and the 31 loops (all processed with `--loop`, no seam warnings); plus the remaining variants of 28 ids delivered earlier. Fourth pass (16): `sfx_bolt_flyby`, the countdown and clock ticks, and the match stingers (round intro, match point, final round, round won and lost, draw, time up, victory, defeat, sudden death, fight cap, KO hit, spell learned); 11 of them are short orchestral cues on the music model. Third pass (33): ult wave loop and hit, ult not charged, spell clash and heavy clash, dodge roll and evade, opponent hurt and KO, hit confirm, immune hit, launch and travel loops for the rugroll, carpet, phone, pig, floret, broccoli, bullet, grenade, hellfire and skull skins, pig impact, and `sting_countdown_go`. Second pass (23): bolt impacts (wizard, cover, fizzle, timeout), blast (windup, cast, travel loop, explode), shield (up, block, heavy, beam, perfect, reflect, expire), stun (windup, beam, hit, beam end, recover), ult (windup, release, ready). |
| Shared generic pack (`status: existing`, 0 credits here) | 3: heartbeat → `sfx_wizard_low_health_loop` (−8 dB), boss riser → `sfx_boss_transform_riser`, phase hit → `sfx_boss_transform_burst` |
| Ids with real files | 325 of 325 (12 music, 310 generated SFX, UI, stingers and ambience, 3 shared pack) |
| Ids that play a legacy placeholder | 0 |
| Ids that are silent | 0 (`coverage.test.ts`'s `SILENT_ALLOWED` is empty) |

## Architecture changes

See `docs/audio/SOUND_ARCHITECTURE.md`. In short:
- **Howler is removed.** One native `AudioContext` (`src/audio/engine.ts`) with buses master → music (track + stinger),
  ambience, sfx (player, enemy, boss, world, plus a `focus` input that skips ducks), ui. A master `DynamicsCompressor`
  limiter, keyed ducks, mute, tab-hidden suspend, pause ducks.
- **Manifest-driven loader** (`loader.ts`, `manifest.ts`): Opus `.ogg` or AAC `.m4a` by `canPlayType`; it only requests
  files that exist (the existing `virtual:asset-index`). The fallback chain is the other format, then the legacy placeholder,
  then silence. Scopes `boot`, `match`, `gauntlet`, `arena:<theme>` and `boss:<id>` are refcounted and unloaded on leave.
  A Vite plugin strips prompts and generation records from the client copy of the manifest (193 KB down to 110 KB).
- **Voices** (`voices.ts`): per-id and per-group caps, priority, steal-oldest, round-robin variants, pitch and gain jitter.
- **Spatial** (`spatial.ts`): listener from the camera each frame; PannerNode presets tuned to the 27.8 m arena (HRTF for
  nearby combat and bosses, equalpower further out); moving sources via `follow`.
- **Music director** (`director.ts`, `musicConfig.ts`): menu, story, prefight, duel, duel_final_round, boss_intro,
  boss_p1–p3, transform, victory, defeat, reward, complete. It adds:
  - modifiers: low_health (enters below 0.30, exits above 0.40), urgency and paused;
  - transitions quantised to the bar or beat;
  - boss intro sting and dip, transformation beats (riser into the burst hit, the new phase on the resume downbeat), and the
    final blow (near-silence, then the death and result sting);
  - the double fight follows the furthest stage reached;
  - **runtime intensity fallback** for stages 2–3 when an intense theme is missing or still loading (gain, high shelf and a pulse layer on
    the bar or beat grid);
  - retries tracks and stingers that are still decoding;
  - a dev log on `window.__audio.directorLog`.
- **Bindings:**
  - `combatSounds.ts`: per-staff casts, wind-ups that stop on cancel, impacts, blocks and perfect blocks, clashes, footsteps,
    pickups and reward spells.
  - `projectileSounds.ts`: 3D travel loops per projectile `netId`, the nearest 8 kept, HRTF for opponents, fly-bys and the
    ult wave.
  - `bossSounds.ts`: per-boss power tells that stop on fire, cinematic cues, volleys and deaths.
  - `uiSounds.ts`: menu cues, countdown and clock, and the reward reveal layers.
  - `ambience.ts`: per-arena beds, the positional fire ring (it swells as it closes), the nearest braziers and arena-shift
    layers.
- **Client-only hooks:**
  - `SimDriver` now re-emits fizzle, notCharged, beam, coverBlock, infected and castCancel.
  - `Animator`/`WizardVisual` expose a read-only `stepCount`.
  - `BossCinematic` emits `preburst`.
  - `Menus` adds a mute toggle in the Audio tab and on the pause sheet, persisted.
  - The server sim bundle is unchanged (`check:server-sim` passes, version 11cc9625d6ceefae).
- **Bug fixes:**
  - A 0-damage hit plays only `sfx_hit_immune`; no hurt or flesh impact.
  - A draw plays `sting_draw`, not defeat.
  - A cancelled wind-up stops its charge sound.
  - `noMana` is rate-limited.
  - Battle music no longer runs under victory or defeat.
  - A boss win no longer plays two stingers.

## Second pass: architecture and code (AUDIO_SPEC §9)

Four parallel agents, each owning separate files, then integration. `docs/audio/SOUND_ARCHITECTURE.md` was rewritten to
match the code, including §12 "Deviations from AUDIO_SPEC §9". `docs/audio/SPEC_GAPS.md` lists every spec requirement with
its status.
- **Mixer.** Limiter −6 dB, knee 0, ratio 8, attack 3 ms, release 250 ms. Ducks are keyed and the deepest one wins per bus
  and per sfx group. The sting duck (−8 dB, 50 ms attack, held, 500 ms release) starts with the stinger. Final blow: music
  and ambience −30 dB, other sfx −12 dB. Voice caps: 32 global (24 on mobile) with an allocation-free `admit()` that stops
  victims only after it accepts the new voice; `minGapMs` 25; 15 ms steal fade; at most 8 HRTF panners. Gain and panner
  nodes are pooled.
- **Robustness.** The iOS silent switch is respected. The context resumes on any gesture, on statechange and on visibility
  whenever it is not `running`, which covers iOS `interrupted`. Gesture listeners are never removed, a gamepad press counts
  as a gesture and gets a quiet hint, and `pageshow` resumes. A missing Web Audio API gives a silent no-op engine. Every
  public method, handler and frame hook is guarded. Loader timeouts never reject, and a variant with no file is skipped, so
  real and placeholder takes are never mixed. Audio stays client-only, and the server sim bundle is unchanged
  (11cc9625d6ceefae).
- **Director.** The bar grid comes from the decoded loop length. Transitions happen on the next bar at least 0.1 s ahead,
  or the next beat when a bar is longer than 2.5 s. Music fades are equal-power. Base → intense carries the offset with a
  0.4 s crossfade. **Runtime intensity** makes boss stages 2–3 escalate on the base theme alone:
  - stage 2 opens the low-pass from 7 kHz, adds a shelf and gain lift, a per-beat pulse layer and a riser ending on the
    downbeat;
  - stage 3 adds more of each, plus an off-beat layer.

  Low health enters below 25 % and exits above 30 %, with a 1.2 kHz low-pass and the heartbeat speeding up as health drops.
  Near-silence comes before the final blow. `?audiolog=1` turns on a `{t, from, to, reason}` log.
- **Settings.** Sliders use a v² curve and are persisted, with new Ambience and Interface sliders. Old saves are migrated,
  and mute is separate from master.
- **Code quality.** No per-frame allocations in the engine, director, facade or bindings. Null-safe handlers. The dead
  `SOUNDS` table and `resolveAudio` are removed. The director's one-shots go through the facade port.
- **New tests:** `engineMixer`, `engineContext`, `engineTracks`, `director.timing`, `AudioManager` and `settings`, plus
  soak and robustness tests for each binding, and a coverage rule that every playable id has a file, a placeholder or a
  reasoned silent entry.

## Budget rules

There was no size or transfer budget for audio before, and none was added:
- `check:assets` covers GLB triangles only;
- Vite's 4500 kB warning applies to JS;
- `measure-boot` reports but has no limit.

Audio stays off the critical path. Before the first gesture only the boot scope's bytes are fetched (about 1 MB with
`mus_menu`); match, arena and boss scopes stream in afterwards. Music adds 5.7 MB Opus + 7.2 MB AAC to `public/`, and a
browser fetches only one of the two.

## Tests

- New vitest suites under `src/audio/` (14 files) cover the engine graph, ducks, mute and hidden handling, the loader's
  format and fallback chain, scopes, voices, spatial, manifest parsing, legacy aliases, coverage (every manifest id resolves
  or is explicitly pending, every module id is in the manifest, every `GameEvents` name is handled or ignored), the director
  (state flow, bar quantising, intense present vs fallback, low-health hysteresis, double fight, final blow, late loads),
  combat, staffs, projectiles, bosses, UI and ambience.
- `npm run typecheck`: clean. `npm test`: 88 files, 785 tests pass (after the fifth pass, as after the second and fourth; 82 files and 671 tests
  after the first). `npm run build` (including the prod debug-globals check), `npm run check:assets` and
  `npm run check:server-sim` pass. The sim version is now e930d606c48508b6: main's asset batch changed it (see
  `docs/ASSET-QA-BATCH-1.md`), and the audio passes do not touch the sim.
- Second-pass browser check on the dev server:
  - no console errors and no 404s;
  - audio starts on the first click and the menu music plays;
  - all 23 new SFX, 3 shared-pack files and 2 music loops load;
  - a Quick Duel starts with its round-intro stinger, ambience and fire-ring loop;
  - the engine reports 0 errors and 0 dropped voices.
  
  Live combat could not run there: the app's browser pane was hidden, so the game loop never ticked. Live combat audio is
  covered by the unit, soak and QA-scenario tests, not by ear.
- Asset QA: all 7 music loops pass `process-audio.mjs --check --loop`.
- Browser playtest (the repo's QA agent, plus a recheck after fixes):
  - menu → Quick Duel → Sahil boss through stage 3;
  - no console errors and no 404s;
  - director sequences as designed;
  - mute persists, and pause and tab-hidden work;
  - audio costs about 0.07 ms per frame;
  - the nightly scenario `skins.launch_sounds_and_cues` passes.
- The playtest's Major finding (an impact sound on immune bolt hits) and its Minor findings (director log gaps, repeated
  requests for loops with no file, a wasted placeholder download) are fixed in `18ae14c`.

## Credits (from the ledger)

11,960 of 15,799 spent: 7,874 on the 14 base music takes (7 themes × 2 takes), 2,722 on the 5 intense themes (525–555 each;
the flow's `estimate_only` had quoted 4,991, so measure one take before trusting an estimate), 421 on the first 72 SFX and stingers (the 11 music-model stingers cost 22–45 each, as estimated; sound-effect nodes cost about 2) and 942 on the fifth pass's 374 takes:
67 on 2 music-model stingers (`sting_checkpoint`, `sting_gauntlet_complete`), 240 on 6 ambience beds (40 each) and 635 on 366 sound-effect takes
(1–6 each, about half their estimate). The shared pack's 28 credits are logged under `phase0`. The `ui_quip_blip` retake cost 1 more. The queue is empty; 3,839 credits are left.

## Replaced placeholder files

The user approved replacing all 54 placeholders in `public/assets/audio/placeholder/`. Every legacy key now maps to a new
manifest id (see the alias table in `docs/audio/SOUND_MAP.md` and `src/audio/legacy.ts`). The files stay on disk **only as
the loader's fallback** until the SFX generate; delete the folder once `coverage.test.ts` reports no ids on a placeholder.
The two placeholder music tracks are already superseded by real files: `musicMenu.mp3` by `mus_menu` and `musicBattle.mp3`
by `mus_duel_moonlit` and the boss themes.

The 54 placeholders: blastCast, blastCharge, blastExplode, boltCast, boltHit, bossRise, bossRoar, bossSlam, breathRoar,
carpetWhoosh, clash, countdown, defeat, dodge, fireBurn, fireLoop, fireRoar, fizzle, grenadeThump, gunshot, hurt,
lifePackPickup, lifePackSpawn, lockBeep, musicBattle, musicMenu, noMana, phoneBlip, pigOink, pillarCrumble, pillarHit,
pumpCoin, roundLose, roundStart, roundWin, rugWhoosh, shieldBlock, shieldPerfect, shieldUp, spellLearned, stunBeam,
stunCharge, stunHit, ticketExpire, ticketPickup, ticketSpawn, uiClick, uiHover, ultCharge, ultReady, ultWave, vapePuff,
veggieCrunch, victory (all `.mp3`).

## Left undone

1. **Finish the SFX.**
   - Every queued node has run. The fifth pass's `ui_quip_blip` variant 2 take (`Avky5oOdKucbnuVlIKqb`) peaked at −53.9 dB
     ("muted marimba tick"); it was re-generated as "bright clear marimba note pluck" (`gRmRWsEGwe5yql2Kl36W`, 1 credit,
     peak −4.8 dBFS like variant 1). `apply-sources.mjs --check` reports no missing files.
   - `coverage.test.ts` now reports no id on a placeholder, so `public/assets/audio/placeholder/` (54 files) can be deleted.
     No code changes are needed; it is left for a separate change.
   - Listen to the fifth pass's 31 loops and 6 ambience beds in game; they pass the processing checks but were not heard.
2. Listen to the 5 intense boss themes in a boss fight. Their seams pass the check; the ones with a 7 dB jump (sahil,
   pumpdump, tinubu) match the raw take's own jump at that downbeat.
3. Not exercised live in the browser: combat audio after the second pass, the gauntlet final blow and victory, defeat,
   and the low-health modifier. All are covered by unit tests.
4. Not built (see `SPEC_GAPS.md`):
   - rebuilding a *closed* AudioContext (a suspended or interrupted one resumes);
   - per-arena duel music;
   - ambience beds for grove and glacier;
   - split-screen seat panning;
   - the `sting_boss_<id>_intro` stingers, which wait on generation; the shared pack's `sfx_boss_intro_impact` could stand
     in.
5. Unrelated to audio: in `.claude/agents/qa-tester.md`, step 1's `npm run build -- --outDir .qa-build` passes `--outDir`
   to the wrong command, so the QA snapshot has no debug harness.
