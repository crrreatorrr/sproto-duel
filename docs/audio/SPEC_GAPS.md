# Sproto Duel: audio spec gaps

Checks `~/games/audio-overhaul/AUDIO_SPEC.md` (§1–§9), `SESSION_BRIEF.md` and the game's own asks against the code
on branch `claude/audio-immersive-sound-82ea69` (2026-12-14; HEAD `eed22e7` plus the finished §9 alignment work in the working tree). The
architecture is in [SOUND_ARCHITECTURE.md](SOUND_ARCHITECTURE.md).

**Status values**
- **Built:** in the code and wired.
- **Partly built:** some of it is in the code.
- **Not built:** no code for it.
- **Waiting on generation:** the code is done and the sound files are not. 23 of the 449 SFX nodes on flow
  `KajBrTVZhK3MS5fJBaHF` are generated and delivered; the other 423 are queued (daily Flows limit). The 5 intense boss
  themes are waiting on the user's OK. Today 33 ids have real files (7 music, 23 SFX, 3 shared-pack), 194 play a legacy
  placeholder and 98 are silent (93 SFX and stingers plus the 5 intense themes), each listed with a reason in
  `coverage.test.ts` `SILENT_ALLOWED`.

---

## 1. AUDIO_SPEC §1–§8

| Requirement | Status | Where, or why |
|---|---|---|
| §1 Every meaningful action, animation beat and state change has a sound | Waiting on generation | Bindings cover every `GameEvents` key (`eventCoverage.ts`: 55 handled, 4 ignored with reasons). Most ids still play a placeholder or nothing |
| §1 Music and mix react to explore → combat → boss phases → low health → victory/defeat | Built | `director.ts` (states, modifiers, final blow) |
| §1 Each level/arena has its own ambience bed | Partly built | Beds for moonlit, desert, void, city, office, volcano (`ambience.ts` `BED_THEMES`; files waiting on generation). **Needs code + files:** `grove` and `glacier` have no bed id |
| §1 Each level/arena has its own music theme | Partly built | Each gauntlet boss has a theme. **Needs code + files:** Quick Duel, Versus, Online and practice play `mus_duel_moonlit` on every arena theme; there is no per-arena duel track or selection by theme |
| §1 Missing files fall back to the existing sound; audio never throws into gameplay | Built | `loader.ts` fallback chain; `AudioManager` guards every binder, handler and frame |
| §2.1 Keep existing music that is real content | Built | The old music was synth placeholders; the user approved replacing all 54 (REPORT.md) |
| §2.2 Repo rules win; pinned files stay pinned | Built | No changes to `sim-core`, `config.ts`, `net`, golden tests; `check:server-sim` passes |
| §2.3 Audio lazy, off the critical path; budget changes written up | Built | Boot scope fetched before the gesture, decoded after; other scopes stream in. No audio budget existed or was added (REPORT.md) |
| §2.4 Audio is never authoritative | Built | No code outside `src/audio/` reads the audio clock or audio state |
| §2.5 No secrets in repos | Built | Manifest `source` holds flow and generation ids, no signed URLs |
| §3 Buses master, music, ambience, sfx (player/enemy/boss/world), ui, voice | Built | `engine.ts` graph. `voice` has no content |
| §3 Sliders for master, music, sfx (+ voice), persisted; mute | Built | `Menus.ts` Master, Music, Effects, Ambience, Interface + `setMuted`. No voice slider (no voice content) |
| §3 Duck music −6 dB under voice, −4 dB / 250 ms under heavy impacts, 30 ms attack, 300 ms release | Built | `AUDIO_CONFIG.ducks.voice` / `impact` |
| §3 Master limiter −6 dB, ratio 8, fast attack | Built | `AUDIO_CONFIG.limiter` (see §2 below) |
| §4 One AudioContext on the first gesture; iOS `suspended` | Built | `engine.unlock()` from the facade's gesture listeners; resumes whenever not `running` (§2 below) |
| §4 Decode once, scopes `boot` / level / boss, unload level scopes | Built | `boot`, `match`, `gauntlet`, `arena:<theme>`, `boss:<id>`; arena and boss scopes unload. `match` is never unloaded (by design: every mode needs it) |
| §4 Voice management: per-sound cap (4), per-bus cap, priority, steal-oldest | Built | `voices.ts`: per-id, per-group, sfx-bus (28) and global (32) caps |
| §4 Variation: round-robin, pitch ±3 % (±6 % footsteps/impacts), gain ±1.5 dB | Built | `voices.ts`; manifest `pitchJitter` |
| §4 Spatial: PannerNode, HRTF for boss and nearby combat | Built | `spatial.ts`; at most 8 HRTF, 2 reserved for bosses |
| §4 Tab hidden: suspend or duck master | Built | `engine.setHidden`: 50 ms fade, suspend; 150 ms fade-in |
| §4 Fallback: missing file → legacy sound, else silent, logged once in dev | Built | `loader.ts` |
| §5 Director states menu, explore/stage, combat, boss_intro, boss_p1, boss_p2, low_health, victory, defeat | Built | `DirectorState` (duel ≈ combat; boss_p3 added) |
| §5 Transitions quantised to bar/beat, else 1.5 s crossfade | Built | Director `nextBar`, `switchTrack` (see §2 below) |
| §5 Each boss has a base and an intense theme, crossfaded on phase change | Waiting on generation | Code built (`startStageTrack`, `onBossEvolve`). 5 base themes delivered; 5 intense themes await approval. Until then stages 2–3 use the runtime intensity fallback (`PROCESSING`) |
| §5 Boss intro: dip to −18 dB, intro sting, deep impact, theme on the downbeat | Waiting on generation | Code built (`matchBegin`, `onRoundStart`). `sting_boss_<id>_intro` files are silent until generated; the slam plays its placeholder |
| §5 Phase change: riser into a hit, then the intense theme | Waiting on generation | Code built (`transformStart`/`Burst`/`Resume`). The generic riser and burst are delivered (shared pack); per-boss risers and hits play placeholders; intense themes pending |
| §5 Low health: music low-pass and a heartbeat loop on the sfx bus | Built | `pollHealth`, `tuneHeartbeat`: 25 % / 30 %, 1.2 kHz low-pass, shared heartbeat `sfx_wizard_low_health_loop` (delivered, `status: existing`) speeding up to 1.3× |
| §5 Final blow: near-silence, then boss death and victory stinger | Built | `finalBlow` + `bossSounds.onRoundEnd`, §9 values (see §2 below) |
| §5 Stingers: level start, checkpoint, victory, defeat | Waiting on generation | Code built. `sting_round_intro`, boss intro tags and `sting_ko_hit` are silent; checkpoint, victory, defeat play placeholders |
| §5 Stinger: new record | Not built | The game has no record or high-score moment |
| §6 Loudness/peak targets, loop seams, < 5 ms lead-in | Waiting on generation | The 7 music loops pass `process-audio.mjs --check --loop`; the 23 delivered SFX went through `process-audio.mjs`. The rest pending |
| §6 File names `<category>_<event>[_<variant>]`, folder layout | Built | Manifest paths `audio/{music,sfx,ui,ambience}/<id>[_NN].{ogg,m4a}` |
| §7 One manifest entry per id with the listed fields | Built | `sound_manifest.json`, 325 ids. `status` is `existing` for the 3 shared-pack files and `new` for the rest; placeholders are recorded in `fallback`, not as `status: synth` |
| §7 `source` generation record per generated sound | Waiting on generation | 33 of 325 filled (7 music, 23 SFX, 3 shared-pack). `scripts/audio/apply-sources.mjs` fills the rest |
| §8 Coverage: every id has files; every trigger maps to an id | Built (files waiting on generation) | `coverage.test.ts`: every id the director or bindings can play has a file, a placeholder, or a reasoned `SILENT_ALLOWED` entry, and must leave that list once its files land. "Every id has files" holds once generation is done |
| §8 Asset QA (`process-audio.mjs --check`) | Waiting on generation | Music and the 23 delivered SFX done; the rest pending |
| §8 Director test with a fake clock | Built | `director.test.ts` |
| §8 Repo suite, typecheck, budget checks | Built | REPORT.md: all pass at `18ae14c`. Not re-run by this review on the final tree; `check:server-sim` matters because `src/assets/manifest.ts` changed |
| §8 Browser playtest menu → level → boss, director log | Partly built | Menu → Quick Duel → Sahil through stage 3 done. Not exercised in a browser: the gauntlet final blow, victory/defeat, low health |

## 2. AUDIO_SPEC §9 shared values

| Value | Status | Where, or why |
|---|---|---|
| Gameplay never reads the audio clock | Built | Only `src/audio/` reads `ctx.currentTime` |
| AudioContext creation in try/catch, inside the first gesture | Built | `engine.unlock()` catches; a failed context leaves a silent no-op engine |
| Gesture listeners `pointerdown`, `keydown`, `touchend`, `click`, never removed; resume when `state !== 'running'` | Built | `AudioManager.listen` (capture, passive, `UNLOCK_EVENTS`); the engine also resumes on `statechange` and visibility. `pageshow` with `persisted` resumes after bfcache |
| Rebuild a closed AudioContext | Not built | **Needs code (small).** The context is never closed by us; if the browser closes it, audio stays off until reload |
| Gamepad-only unlock poll and quiet hint | Built | `App.padAudioUnlock` → `audio.gamepadGesture()`; a "Sound is off" toast once if still silent after 800 ms |
| Everything through the mixer to the limiter; nothing to `ctx.destination`; no other AudioContext | Built | Only the limiter connects to `destination`; placeholders play through the same voices |
| admit() picks victims first, stops them only once the new sound is accepted | Built | `voices.admit()` returns victims without allocating; `engine.play` evicts after admission |
| Global voice cap (32 desktop), lowest-priority-oldest | Built | `AUDIO_CONFIG.voices.globalCap` 32 (24 on mobile or ≤ 4 cores); sfx bus 28 |
| Master limiter −6 dB, knee 0, ratio 8, attack 3 ms, release 250 ms | Built | `AUDIO_CONFIG.limiter` |
| Ducks keyed, deepest wins | Built | `engine.duck`/`applyDucks`, per bus and per sfx group (`DuckSpec.groups`); 5 ms minimum glide |
| Stinger duck −8 dB, 50 ms, held for the stinger, 500 ms release | Built | `AUDIO_CONFIG.ducks.sting`, applied by the engine to every `musicSting` play from the stinger's `when` |
| Final-blow near-silence: music and ambience −30 dB, non-player sfx −12 dB; 10 / 220 / 300 ms | Built | `ducks.finalBlowMusic` (musicTrack, ambience) and `ducks.finalBlowSfx` (enemy, boss, world groups); director `finalBlow` |
| Pause: music −8 dB + 900 Hz low-pass, ambience −10 dB | Built | `AUDIO_CONFIG.ducks.pause*`, `engine.setPaused` |
| Low health: enter < 25 %, exit > 30 %, 1.2 kHz low-pass, heartbeat at −8 dB | Built | `DIRECTOR.lowHealth`; heartbeat `sfx_wizard_low_health_loop` at −8 dB, 1× → 1.3× |
| Voice-steal fade 15 ms | Built | `AUDIO_CONFIG.voices.stealFadeMs` |
| Repeat gap 25 ms, field `minGapMs` | Built | `AUDIO_CONFIG.voices.minGapMs`, plus `minGapMsById` and `minGapPrefix` |
| Tab hidden: 50 ms fade, suspend; resume and fade in over 150 ms | Built | `hiddenFadeOutMs` 50, `visibleFadeInMs` 150 |
| Volume sliders: v² curve, persisted, mute separate | Built | `sliderGain(v) = v²`; old saves migrate through `Settings.volumeCurve`; mute is a separate gain |
| HRTF: at most 8 at once | Built | `hrtfBudget` 8 (4 on mobile or ≤ 4 cores); 2 kept for bosses, who may use at most 4 |
| iOS silent switch respected (no `audioSession.type = 'playback'`) | Built | No `audioSession` override |
| Transitions: next bar ≥ 0.1 s ahead; beat if the bar is > 2.5 s away; 1.5 s equal-power crossfade with no tempo | Built | `DIRECTOR.quantiseLead` / `barWaitMax` / `crossfadeMs`; music fades are equal-power (sin/cos) |
| Boss p1 → p2: next bar, carry the offset modulo the p2 loop, 0.4 s equal-power crossfade | Built | `switchTrack` (headless evolve, and a late-loading intense file). With cinematics on, the new phase starts at bar 0 on "Fight!" after the riser and hit, as the cinematic defines the downbeat |
| A loop's decoded length is the grid's source of truth | Built | `decodedMeta` (engine) and `loopGrid` (director): within 1.5 % of bpm × bars, bar = decoded length ÷ bars |
| Runtime intensity when the intense theme is missing | Built | `PROCESSING.p2fallback` / `p3fallback`: gain, shelf, low-pass opening, beat pulses, riser into the downbeat, 150 ms lookahead |
| Manifest `music: { bpm, beatsPerBar, bars, loopSeconds }` | Partly built | The JSON has `bpm`, `beatsPerBar`, `bars`; `loopSeconds` is computed at parse time. Runtime `MusicMeta` names it `loopBars` (deviation, see SOUND_ARCHITECTURE.md §12) |
| Manifest `duck: "impact" \| "voice" \| { db, holdMs }` | Not built | No `duck` field in the manifest; ducks are chosen in code (`PlayOpts.duck: 'impact'`, the voice and sting ducks by bus). Deviation |
| Manifest `spatial: false \| "2d" \| "3d"` | Partly built | `"2d"` / `"3d"` only; no `false`. Deviation |
| Manifest `fallback: "synth:<name>" \| "legacy:<name>" \| null` | Partly built | Bare legacy key (`"boltCast"`) or `null`; no prefix, no synth kind. Deviation |
| Manifest `status: existing \| new \| synth` | Partly built | `existing` on the 3 shared-pack files, `new` on the rest; no `synth`. Deviation |
| Manifest camelCase | Built | |
| `?audiolog=1` → `window.__audioLog` as `{ t, from, to, reason }` | Built | `AudioManager` getter on `getDirectorLog()`; `window.__audio.directorLog` stays |
| Shared generic pack: heartbeat loop, boss riser, phase hit, intro impact | Partly built | Delivered (`status: existing`): `sfx_wizard_low_health_loop`, `sfx_boss_transform_riser`, `sfx_boss_transform_burst`. The intro impact `sfx_boss_transform_slam` still plays its placeholder |

## 3. SESSION_BRIEF requirements

| Requirement | Status | Where, or why |
|---|---|---|
| Own branch and worktree; no push or merge | Built | `claude/audio-immersive-sound-82ea69` (the repo's `<agent>/<slug>` rule wins over `audio/immersive-sound`) |
| Ledger check before each paid batch; log actual costs | Built | `ledger.jsonl`: 37 sproto-duel entries, 7,907 of 15,799 credits |
| One ElevenLabs flow per game | Built | `KajBrTVZhK3MS5fJBaHF` ("Sproto Duel audio") |
| A. Sound QA audit → `SOUND_QA.md` | Built | `docs/audio/SOUND_QA.md`, `qa/` |
| B. Architecture → `SOUND_ARCHITECTURE.md` | Built | Rewritten to match the code |
| C. Sound map + manifest covering movement, attacks, hits, deaths, abilities, pickups, UI, animation-synced, ambience, boss sounds, music, stingers | Built | `SOUND_MAP.md`, `sound_manifest.json` (325 ids) |
| D. Prompts → `prompts.json` | Built | 449 SFX prompts + music prompts |
| E. Generate and process | Waiting on generation | Music base themes done; 23 SFX delivered, 423 queued; intense themes await approval |
| F. Implement | Built | See SOUND_ARCHITECTURE.md |
| G. Test | Partly built | See §8 rows above |
| Report | Built | `docs/audio/REPORT.md` |
| Animation-synced sounds | Built | Footsteps from `stepCount`, jump/land, windups, cinematic beats and style cues |
| Voice bus content (barks, announcer) | Not built | Bus and duck exist; no lines were planned or generated |

## 4. Game-specific asks

| Requirement | Status | Where, or why |
|---|---|---|
| Bolt cast per staff | Waiting on generation | `boltCastId()`: 8 staff ids; object skins use `sfx_skin_<skin>_launch`. All play the `boltCast` placeholder (rate-tweaked for alien_ray, fighters_might) |
| Cast wind-up for blast, stun, ultimate | Waiting on generation | `combatSounds` `castStart` → `sfx_blast_windup` / `sfx_stun_windup` / `sfx_ult_windup`; stops on cancel. Placeholders play |
| Cast wind-up for bolt and shield | Not built | These spells have no wind-up in the sim (`beginCast` covers blast, stun, ultimate only). Adding one is a gameplay change, not an audio one |
| Wind-ups per staff | Not built | Staffs change only the bolt (`EquippedStaff`); blast, stun, shield and ultimate are the same for every staff, so one set is correct |
| Projectile travel loop per staff and skin, plus blast and ult wave | Waiting on generation | `projectileSounds.ts`: staff loops (8), skin loops (10 + missile), `sfx_blast_travel_loop`, `sfx_ult_wave_loop`. All have `fallback: null`, so **projectiles are silent in flight** until generated. Stun is a beam (`sfx_stun_beam` + `sfx_stun_beam_end`), no travel loop |
| Bolt impact per staff | Partly built | Own impacts for moonward, nobu, fighters_might, alien_ray, shooter (missile); sproto, momentum and fighter share `sfx_bolt_impact_wizard`. Object skins other than pig (blast burst) and missile share it too. **Needs manifest ids + files** if those staffs should differ (code: one entry in `OWN_IMPACT`) |
| Impacts for blast, stun, ultimate | Waiting on generation | `sfx_blast_explode`, `sfx_stun_hit`, `sfx_ult_wave_hit`, plus cover and fizzle variants |
| Block variants | Waiting on generation | `sfx_shield_block`, `_heavy` (blast, ultimate, boss powers), `_beam` (stun), `_perfect`, `sfx_shield_expire`. By incoming spell, not by staff (shields are the same for every staff) |
| Counter variants | Waiting on generation | The game's counters are the perfect-block reflect (`sfx_shield_reflect`, silent until generated) and spell clashes (`sfx_spell_clash` / `_heavy`). No separate counter mechanic exists |
| Stinger: round start | Waiting on generation | `sting_round_intro` (director, `roundIntro`; silent) and `sting_countdown_go` on "Duel!" (uiSounds; placeholder) |
| Stinger: round won | Waiting on generation | `sting_round_won` (placeholder) |
| Stinger: match point | Waiting on generation | `sting_match_point` / `sting_final_round` (director `handleRoundIntro`; silent) |
| Stinger: defeat | Waiting on generation | `sting_defeat` via final blow or `matchEnd` (placeholder) |
| Each gauntlet boss: base theme | Built | 5 `mus_boss_<id>_base` delivered (sahil, pumpdump, broccoli, agent, tinubu) |
| Each gauntlet boss: intense theme | Waiting on generation | Awaiting the user's approval (~2,722 credits). Runtime intensity fallback runs meanwhile |
| Each gauntlet boss: signature-spell tell | Waiting on generation | `POWER_IDS` per fighter (tell, lock, fire, end, loop); a strike's tell follows its reticle and every tell stops on `fire`. Generic `sfx_power_<kind>_*` placeholders play meanwhile |
| Each gauntlet boss: phase change | Waiting on generation | Per-boss riser/burst/slam, style cues, per-boss exit effects (`BOSS_TENSION`). Placeholders play |
| Big earned-spell reward moment | Waiting on generation | Director `reward` screen (music dip and filter, `sting_spell_learned`, the spell's own tag) + uiSounds reveal (whoosh, impact on the icon pop, shimmer loop). The spell-learned sting plays its placeholder; the three reveal layers are silent |
| 3D positional audio for opponent casts | Built | `combatSounds.actorOpts`: `combat` preset with HRTF requested; files play placeholders |
| 3D positional audio for projectiles | Waiting on generation | Code built (per-`netId` loops, Doppler, air absorption, flybys); the loop and flyby files do not exist yet |

## 5. Summary

**Needs code**
1. Per-arena music for non-gauntlet modes (selection by `arena.theme`; also needs tracks).
2. Ambience beds for `grove` and `glacier` (manifest ids; also needs files).
3. Split-screen seat pan for `own` voices (`AUDIO_CONFIG.seatPan` is unused).
4. Rebuilding a closed AudioContext.
5. Manifest-shape deviations from §9 (`duck`, `spatial: false`, `fallback` prefixes, `loopSeconds`, `status`), only if we
   choose to align rather than keep them documented (SOUND_ARCHITECTURE.md §12).
6. Own bolt impacts for sproto, momentum and fighter (manifest ids and `OWN_IMPACT`), if wanted.

**Needs generated files**
1. The 423 SFX nodes still paused (every remaining SFX, UI, stinger and ambience id), then `apply-sources.mjs` and asset
   QA. Each id that lands must leave `SILENT_ALLOWED`.
2. The 5 intense boss themes (user approval).
3. The intro impact (`sfx_boss_transform_slam`), from the shared pack or our own queue.
