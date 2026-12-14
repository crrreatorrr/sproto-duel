# Sproto Duel — Sound QA audit (2026-12-14)

Step A of the audio overhaul (`~/games/audio-overhaul/SESSION_BRIEF.md`). The detailed findings are in
four sub-reports. This page summarises them and is the input to `SOUND_ARCHITECTURE.md` and `SOUND_MAP.md`.

| Sub-report | Covers |
|---|---|
| [qa/00-existing-measure.md](qa/00-existing-measure.md) | `process-audio.mjs --check` on all 54 shipped files |
| [qa/01-audio-code.md](qa/01-audio-code.md) | `AudioManager.ts`, the `SOUNDS` manifest, resolution, loading, settings, budgets, tests |
| [qa/02-gameplay-events.md](qa/02-gameplay-events.md) | All 53 `GameEvents`, their emitters (sim vs legacy), spell phases, staffs, projectiles, footsteps, match flow, UI, online |
| [qa/03-levels-bosses.md](qa/03-levels-bosses.md) | The five gauntlet fights, phases, powers, cinematics, reward moment, arenas, menus, story, music state map |

## 1. What exists

- **Engine:** one file, `src/audio/AudioManager.ts` (380 lines, Howler 2.2.4, one `Howl` per key). Gameplay reaches it
  only through the `events` bus (`bind()`, L245–379). It is created in `src/App.ts`.
- **Files:** 54 files in `public/assets/audio/placeholder/` (656 KB, 22.05 kHz mono MP3). **All 54 are synthesized
  placeholders** from `scripts/gen-placeholder-audio.mjs`, the two music tracks included (16 s synth loops).
  There is no real audio content to protect. None of the manifest's real paths (`audio/<snake>.mp3`) exist.
- **Measurements:** 25 of 54 fail the shared QA targets (mostly true peak above −1 dBTP, a few near-silent).
- **Music:** `musicMenu` and `musicBattle`, crossfaded over 900 ms. Every arena and every boss uses the same battle loop.
- **Ambience:** one global non-positional `fireLoop`, never switched off (it plays under menus too).
- **Spatial:** stereo pan ±0.7 with a custom falloff and a 65 m cutoff, captured once at start. No PannerNode, no
  HRTF, no Doppler, no moving emitters.
- **Mixing:** volume = spec volume × slider × option. Sliders: master, music, effects (saved in
  `localStorage['arcane-duel-settings']` by `src/ui/Menus.ts`). No buses, no compressor/limiter, no ducking, no
  mute toggle, no tab-hidden handling.
- **Voices:** a per-key cap (default 4, steals the oldest). No priority, no group caps.
- **Variation:** ±7 % rate (changes length too). No variants, no gain jitter.
- **Loading:** `uiClick`, `uiHover` and `musicMenu` load at boot. Everything else loads 2.5 s after the menu is idle or at
  match start, and is never unloaded. A sound that is not loaded is dropped.

## 2. Events and coverage

- 53 `GameEvents` (src/core/events.ts). `bind()` handles 40; 3 more sound through a paired event; **10 are silent**:
  `ko` (the final blow), `suddenDeath`, `fightCap`, `roundIntro` (no match-point sting), `bossStage`, `volley`, `blink`,
  `dodgeEvade`, `callout`, `rewardHeal`.
- In real play the deterministic sim drives everything: sim-core pushes `SimEvent`s and **only
  `SimDriver.event()` (SimDriver.ts:246–538) re-emits them on the bus**. Hooks placed only in the legacy classes do
  not fire. Some sim events are dropped by SimDriver: `fizzle`, `notCharged`, `beamEnd`, `cover`, `infected`.
- **Phases with no event:** windup cancelled, projectile timeout, shield expiry, stun recovery, Pump/Lock-On end,
  Ultimate not charged, and projectile travel (no spawn/despawn events).
- **Projectile positions for 3D travel loops:** `game.spells.pool.active[i]` → `.group.position` (interpolated, current
  in any `onFrame` hook), `.kind`, `.skin`, `.owner` (flips on reflect) / `.caster`. The objects are pooled: key loops by
  `.netId` and diff `pool.active` each frame. Works for an online guest too.
- **Footsteps:** no animation clip events. Sync from `Animator.phase` (rigged) or `WizardVisual.stepPhase` (procedural);
  both are private and need a small read-only accessor.
- **Match point:** detect in a `roundIntro` handler from `game.match.wins` vs `game.match.roundsToWin` (HUD.ts:418 does
  the same for "Final Round").
- **Bugs in the current mapping:** `hurt` plays on 0-damage IMMUNE hits; a drawn match plays `defeat`; charge sounds keep
  playing after a cancelled windup; holding bolt with no mana repeats `noMana` about 3×/s.

## 3. Spells and staffs

- Spells: Bolt, Blast (windup), Shield, Stun (windup, instant beam), Ultimate (windup, ground wave), boss volleys, five reward
  spells (`carpet`, `pump`, `vape`, `lockon`, `breath`) and nine boss power kinds (`strike`, `barrage`, `march`, `rings`,
  `sweep`, `cone`, `seekers`, `flash`, `cloud`).
- Eight staffs differ mainly in the bolt: `sproto` (starter), `momentum` (Blink Dash), `moonward` (big COOM orb),
  `nobu` (Bark Bolt, heavy knockback), `fighters_might` (Fist, slow and heavy), `alien_ray` (big ray), `shooter`
  (missile skin), `fighter` (free bolts). All share bolt speed 52 m/s and one `boltCast` sound today. `cast.wizard.staff.id`
  identifies the staff.
- Boss projectiles have object skins (rug, carpet, phone, pig, floret, broccoli, bullet, missile, grenade, hellfire, skull)
  that re-pitch about 15 generic placeholders through `SKIN_SOUNDS`, `POWER_CAST`, `POWER_FIRE` and `CINE_CUES`.

## 4. Gauntlet bosses

| # | Id | Boss | Arena theme | Reward |
|---|---|---|---|---|
| 1 | `sahil` | Sahil, the RugMaster (bazaar rug scammer) | `desert` Grand Bazaar | `carpet` Magic Carpet |
| 2 | `obama` + `midget` | Pump & Dump Duo (crypto shills; a double fight) | `void` Blockchain Void | `pump` Pump It |
| 3 | `broccoli` | Broccoli Head, the Floret Lord (vaping streamer) | `city` Los Angeles | `vape` Vape Cloud |
| 4 | `agent` | Glowie, Government Enforcement (federal agent) | `office` Government Office | `lockon` Lock-On |
| 5 | `tinubu` | Tinubu, the Unshackled Demon (final boss) | `volcano` Hellfire Caldera | `breath` Hellfire Breath |

- **Phases are not HP fractions.** Each boss has three stage bars. When a bar empties the boss transforms
  (`bossEvolve` → `bossCinematic` beats `start/burst/slam/count/resume/end`, 3.2 s into stage 2, 4.4 s into stage 3);
  only the third bar is a real KO. `bossStage` carries the stage per boss wizard; in the double fight, music should follow
  the furthest stage reached.
- Fights are long (about 5 min per stage, 10–25 min per fight), so 16 s loops wear thin fast.
- Power warnings are per *kind*, not per boss: no boss has a signature tell yet.
- Battle music runs at full level under the transformation cinematic; the stage-3 false burst and the `end` beat are silent.
- Victory/defeat stingers play over battle music that keeps going; a boss win plays both the round-end and match-end
  stingers 3.2 s apart.

## 5. Reward moment

Results → "Continue" → `App.showSpellReveal` (App.ts:1566) → `Menus.showSpellReveal` (Menus.ts:1439). Today it plays
`spellLearned` once (a 2.3 s placeholder) over the menu music. The reveal animates for about 1.2 s and then waits for the
player. It shows only the first time a spell is learned. The "Between fights" story scene follows.

## 6. Arenas, menus and story

- Arena themes in use: `moonlit` (Quick Duel, Online, Local Versus, Practice, menus, story), `desert`, `void`, `city`,
  `office`, `volcano`. `grove` and `glacier` are unused.
- The fire ring sits at 27.8 m and closes in under `suddenDeath`, `fightCap` and arena shifts; 10 braziers on the wall.
- Story: 947 text lines, no voice-over. No cutscene media. No gauntlet map (the per-fight boss card plays that role).
- Low-health vignette below 0.30 HP (HUD.ts:644).

## 7. Constraints and budgets

- **Keep audio out of the sim and its bundle:** `src/sim-core/**` and the shared modules it bundles: `src/config.ts`,
  `campaign/levels.ts`, `arena/layouts.ts`, `spells/rewardCatalog.ts`, the `MODELS` part of `assets/manifest.ts`,
  `wizard/muzzleSets.ts`. Editing `CONFIG` changes `dist/duel-sim.server.js` and its `DUEL_SIM_VERSION`, so
  `check:server-sim` fails. **New audio tuning goes in a client-only module.**
- **No byte budget applies to audio.** `check:assets` checks GLB triangles only, `check-prod-debug` bans debug words,
  Vite's 4500 kB warning is JS only, `measure-boot.mjs` reports but has no limit. `public/` is copied unhashed with no cache headers.
- The nightly browser QA (`src/qa/skinScenarios.ts:328–372`) swaps `audio.play(key)`, so that signature must keep working
  for the skin keys, and distinct cinematic cue sets per boss style are asserted.
- No vitest test covers audio today.

## 8. Verdict

Everything audible is a placeholder, so the overhaul replaces the content and rebuilds the engine around it:
WebAudio buses with a limiter, a music director with per-boss base and intense themes, 3D panners for opponent casts and
moving projectiles, per-staff spell sets with variants, positional arena beds, and stingers for the round and match flow.
