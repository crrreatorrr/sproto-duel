# Sproto Duel audio overhaul: report

Branch `claude/audio-immersive-sound-82ea69` (not pushed). ElevenLabs flow `KajBrTVZhK3MS5fJBaHF` ("Sproto Duel audio").
Status at 2026-12-14: the engine, director and every binding are built and tested. The music base themes are real. SFX and
the intense boss themes are queued on the flow; generation is **paused**, because the account hit ElevenLabs' daily Flows limit
and the intense themes need the user's OK.

## What was added

| Item | Count |
|---|---|
| Sound ids in `src/audio/sound_manifest.json` | 325: 262 SFX, 22 UI, 23 stingers, 12 music loops, 6 ambience |
| Prompt entries in `docs/audio/prompts.json` (variants included) | 449, estimated at 1,626 credits; all 449 nodes are built on the flow, none run yet |
| Real music delivered (`public/assets/audio/music/`, Opus + AAC) | 7 loops: `mus_menu`, `mus_duel_moonlit`, and base themes for sahil, pumpdump, broccoli, agent, tinubu. All pass `process-audio.mjs --check --loop` (−16 LUFS, peak ≤ −1.1 dBTP, whole bars) |
| Intense boss themes | 5 nodes built and wired to their base theme as a style reference; not generated (awaiting the user's OK, about 2,722 credits) |
| Ids that play a legacy placeholder until generated | 214 |
| Ids that are silent until generated | 104 (5 of them the intense themes, which use the runtime fallback) |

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
  - **runtime intensity fallback** for stages 2–3 while the intense themes are missing (gain, high shelf and a pulse layer on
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
- `npm run typecheck`: clean. `npm test`: 82 files, 671 tests pass. `npm run build`, `npm run check:assets` and
  `npm run check:server-sim`: pass.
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

7,874 of 15,799 spent, all on the 14 base music takes (7 themes × 2 takes). Still to spend: the SFX nodes (estimated at
1,626, usually less in practice) and the intense themes (about 2,722 if the user approves).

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

1. **Generate the SFX.**
   - Run the 449 nodes in `docs/audio/sfx_nodes.json` in batches of 20, with a ledger check before each batch.
   - Process each take with `process-audio.mjs` (loops with `--loop`) into `public/assets/audio/{sfx,ui,ambience,music}/`.
   - Run `node scripts/audio/apply-sources.mjs` to fill in the manifest's `source` blocks.
   - Delete `public/assets/audio/placeholder/`. No code changes are needed.
2. **Generate the 5 intense boss themes** once the user approves. Process them with `--loop --bpm`; the director switches to
   them automatically.
3. Not exercised in the browser: the gauntlet final blow and victory, defeat, and the low-health modifier. All three are
   covered by unit tests.
4. Unrelated to audio: in `.claude/agents/qa-tester.md`, step 1's `npm run build -- --outDir .qa-build` passes `--outDir`
   to the wrong command, so the QA snapshot has no debug harness.
