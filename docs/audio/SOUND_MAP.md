# Sproto Duel: sound map

Step B of the audio overhaul. This maps every game event to the sound ids that play on it. Inputs:
[SOUND_QA.md](SOUND_QA.md) and [qa/02-gameplay-events.md](qa/02-gameplay-events.md) and
[qa/03-levels-bosses.md](qa/03-levels-bosses.md). Shared rules: `~/games/audio-overhaul/AUDIO_SPEC.md`.

Companion files, generated from one source so they always agree:

- `src/audio/sound_manifest.json`: one entry per id (AUDIO_SPEC §7, plus `spatial`, `fallback` and `music`).
- `docs/audio/prompts.json`: one ElevenLabs prompt per variant of every generated id, with credit estimates.

Totals: **325 ids** (313 with prompts, 12 music loops that are generated separately). Prompts: **449 entries**, about **1626 credits** estimated.

## Conventions

- **Ids** are `<category>_<event>[_<qualifier>]`: `sfx_`, `ui_`, `amb_`, `mus_`, `sting_`.
- **Files** sit under `public/assets/` at `audio/{sfx,ui,ambience,music}/<id>.ogg` + `.m4a`. An id with
  variants > 1 ships `<id>_01.ogg`, `<id>_01.m4a`, `<id>_02...`. Stingers (`sting_*`) go in `audio/music/`.
- **Buses:** `music`, `ambience`, `sfx` (groups `player`, `enemy`, `boss`, `world`) and `ui`. There is no voice bus
  in this pass. `sting_*` ids play on the music bus and duck the current track (AUDIO_SPEC §5).
- **Spatial:** `3d` plays through a PannerNode at the event position (HRTF for boss and nearby combat). A `3d` id
  triggered by the local player plays at the listener, so it sounds centred. `2d` is HUD and UI feedback, stingers,
  music and beds.
- **Priority** (voice stealing): music 100, match stingers 95, KO 95, boss 80 to 90, player 70 to 80,
  enemy and skins 60 to 65, world 45 to 55, ui 40, ambience 30.
- **Scopes:** `boot` (UI, menu music), `match` (all spells, staffs, skins, wizard, arena), `arena:<theme>`
  (beds, surface footsteps, theme layers), `boss:<id>` (preload with the boss card). Fight 2 is a double fight
  whose bosses are `obama` and his partner `midget`; its sounds use the key **`boss:pumpdump`**, which the loader
  maps from the lead boss id `obama`. Triggers keep the real wizard ids (`bossPower.cast.midget.rings`).
- **Status:** every entry is `new` and `source` is `null` until generation fills it. None of the 54 shipped files is
  real content (all are synthesized placeholders), so nothing is `existing`.
- **Fallback:** the legacy camelCase `SoundKey` (src/assets/manifest.ts `SOUNDS`) that plays when the new file is
  missing, often with a rate or volume tweak as `AudioManager.ts` does today. `null` means silent until generated.
- **Variation:** variants round-robin without repeats; `pitchJitter` is the ± rate range (0 = exact pitch, used for
  musical and UI cues). Gain jitter ±1.5 dB as AUDIO_SPEC §4.
- **Model limit:** the SFX model's minimum length is 0.5 s, so UI sounds are generated at 0.5 s and trimmed in
  processing (`process-audio.mjs` trims leading silence and the tail).

## Layering recipes

Layers are separate ids played together in code, never one prompt.

| Moment | Layers (in order) |
|---|---|
| Bolt hits a wizard | staff impact (or `sfx_bolt_impact_wizard`) + `sfx_wizard_hurt` / `sfx_opponent_hurt`; the attacker also hears `sfx_hit_confirm` (2D) |
| Immune hit (amount 0) | `sfx_hit_immune` only (fixes the IMMUNE `hurt` bug) |
| Blast | `sfx_blast_windup` (stopped on a cancelled windup) → `sfx_blast_cast` → `sfx_blast_travel_loop` → `sfx_blast_explode` (+ `sfx_cover_hit` + `sfx_cover_debris` when `pillarHit` fires) |
| Perfect block | `sfx_shield_perfect` (exact pitch) + `sfx_shield_reflect` on the returning projectile |
| Ultimate | `sfx_ult_windup` → `sfx_ult_release` (3D at the caster) → `sfx_ult_wave_loop` following the wave radius → `sfx_ult_wave_hit` |
| Final blow (KO that ends the match) | 150 to 300 ms near-silence (duck all but the hit) → `sting_ko_hit` + `sfx_opponent_ko` / `sfx_wizard_ko` (boss: `sfx_boss_<id>_death`) → stop battle music at the KO → `sting_victory` / `sting_defeat` at `matchEnd`. Skip `sting_round_won` / `sting_round_lost` in a single-round gauntlet fight so only one stinger plays |
| Boss transformation | `start`: duck music to about 15 %, `sfx_boss_<id>_transform_riser`; per-boss `sfx_cine_*` cues; stage-3 false burst: `sfx_boss_<id>_transform_burst` at −8 dB; `burst`: `sfx_boss_<id>_transform_burst`; `slam`: `sfx_boss_<id>_transform_slam`; `count`: `sting_countdown_tick`; `resume`: `sting_countdown_go` and the intense theme on the bar |
| Boss intro | `roundIntro` in a gauntlet: music dips to −18 dB, `sting_boss_<id>_intro` + `sfx_boss_transform_slam` at −6 dB, theme enters on `roundStart` |
| Spell learned | duck `mus_menu`, `sfx_reward_reveal_whoosh` → `sfx_reward_reveal_impact` as the icon pops (≈0.75 s) + `sting_spell_learned`, then `sfx_reward_shimmer_loop` until the button; tag with the spell's own cast sound |
| Boss power | `sfx_boss_<id>_<power>_tell` on `cast` (fits inside `warn`), `_lock` on `lock`, `_fire` / `_impact` per piece on `fire`; unknown powers fall back to `sfx_power_<kind>_*` |
| Heavy landing | `sfx_wizard_land_heavy` + `sfx_cover_debris` when `land.speed` > 10 m/s |

## Runtime notes for the engine

- **Travel loops** (`*_travel_loop`, 3D): diff `game.spells.pool.active` by `netId` each frame; start the loop for a new id
  (by staff for plain bolts via `p.caster.staff.id`, by `p.skin` for objects, `sfx_blast_travel_loop` for blasts), move the
  panner to `p.group.position`, stop with a 30 ms fade when the id leaves. Cap: `maxInstances` per id, nearest first.
- **Countdown:** one `sting_countdown_tick`, played at exact rates 1.0 / 1.12 / 1.26 for 3 / 2 / 1.
- **Clock:** `sting_clock_tick` on each whole second of `game.match.timer` from 10 to 1 (Quick Duel, Versus, Online).
- **Match point:** on `roundIntro` read `game.match.wins` vs `roundsToWin` (skip gauntlet and practice): one side on
  match point → `sting_match_point`; both → `sting_final_round`; otherwise `sting_round_intro`.
- **Draw:** `roundEnd` / `matchEnd` with `winner: null` → `sting_draw` (fixes the draw-plays-defeat bug).
- **Low health:** `sfx_wizard_low_health_loop` on below 0.30 HP, off above 0.40, on KO or round end.
- **No mana:** rate-limit `sfx_wizard_no_mana` to once per 0.6 s (held bolt spams it today).
- **Cancelled windup:** stop the `*_windup` voice with a 40 ms fade when the windup vanishes without a `cast`.
- **Footsteps:** surface by arena theme: `moonlit`, `city`, `volcano` → stone; `desert` → sand; `office` → tile;
  `void` → metal. Sprinting plays the same ids at +2 dB.
- **Local Versus:** treat both local seats as "player" for 2D feedback (noMana, ultReady, hit confirm).
- **Pitch shifts reused from today:** shared cine cues keep the `rate` the cue event carries.

## UI and menus

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `ui.hover`<br>`ui.focus` | `ui_hover` | ui | 3 | no | 2d | 40 | `boot` | new | Mouse hover and gamepad focus (MenuNav). Fallback `uiHover`. |
| `ui.click`<br>`ui.confirm`<br>`versus.join` | `ui_click` | ui | 2 | no | 2d | 40 | `boot` | new | Any button; Versus join. Fallback `uiClick`. |
| `ui.back`<br>`versus.leave` | `ui_back` | ui | 1 | no | 2d | 40 | `boot` | new | Back, Esc, Versus leave. Fallback `uiClick`. |
| `ui.toggle.on` | `ui_toggle_on` | ui | 1 | no | 2d | 40 | `boot` | new | Settings toggles. Fallback `uiClick`. |
| `ui.toggle.off` | `ui_toggle_off` | ui | 1 | no | 2d | 40 | `boot` | new | Fallback `uiClick`. |
| `ui.slider.step` | `ui_slider_tick` | ui | 2 | no | 2d | 40 | `boot` | new | Once per 5 % step; the volume sliders preview on their own bus. Fallback `uiHover`. |
| `loadout.staff.scroll` | `ui_staff_rack_scroll` | ui | 2 | no | 2d | 40 | `boot` | new | Loadout staff rack, one per slot. Fallback `uiHover`. |
| `loadout.staff.equip` | `ui_staff_equip` | ui | 1 | no | 2d | 40 | `boot` | new | Then tag the staff's own cast variant 1 (`sfx_staff_<id>_cast`) 120 ms later, so each staff sounds like itself. Fallback `uiClick`. |
| `menu.mode.start`<br>`bossCard.begin` | `ui_start_match` | ui | 1 | no | 2d | 40 | `boot` | new | Mode sigils and the boss card's Begin. Fallback `uiClick`. |
| `app.pause` | `ui_pause` | ui | 1 | no | 2d | 40 | `boot` | new | Music ducks to 0.4× with a low-pass. |
| `app.resume` | `ui_unpause` | ui | 1 | no | 2d | 40 | `boot` | new |  |
| `ui.error`<br>`ui.locked` | `ui_error` | ui | 1 | no | 2d | 40 | `boot` | new | Locked staff or mode, invalid action. Fallback `uiClick`. |
| `menu.open` | `ui_menu_open` | ui | 1 | no | 2d | 40 | `boot` | new | Settings, How to Play, Controls, Ticket Exchange panels. |
| `menu.close` | `ui_menu_close` | ui | 1 | no | 2d | 40 | `boot` | new |  |
| `bossCard.show` | `ui_boss_card_reveal` | ui | 1 | no | 2d | 45 | `boot` | new | `App.showBossCard`; 1.0 s, longer than other UI on purpose. |
| `story.next`<br>`story.skip` | `ui_story_advance` | ui | 2 | no | 2d | 40 | `boot` | new | Story scenes, one per line. Fallback `uiClick`. |
| `menus.toast`<br>`online.peer`<br>`online.cancel`<br>`online.rematch` | `ui_toast` | ui | 1 | no | 2d | 40 | `boot` | new | Toasts and online session notices (opponent left or back, rematch request). |
| `online.found` | `ui_match_found` | ui | 1 | no | 2d | 45 | `boot` | new |  |
| `hud.cooldownReady.player` | `ui_cooldown_ready` | ui | 1 | no | 2d | 40 | `boot` | new | Player only, Blast / Stun / Shield slot sweep ends; edge-detect `wizard.cd`. |
| `storyDirector.quip` | `ui_quip_blip` | ui | 2 | no | 2d | 40 | `boot` | new | Gauntlet HUD quip line appears (no voice-over this pass). |
| `toast.characterUnlocked` | `ui_unlock` | ui | 1 | no | 2d | 40 | `boot` | new | "Character unlocked" toast. |
| `tutorial.lessonComplete` | `ui_lesson_complete` | ui | 1 | no | 2d | 40 | `boot` | new | `Tutorial.changed()` lesson done. |

## Match flow stingers

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `countdown.3`<br>`countdown.2`<br>`countdown.1`<br>`bossCinematic.count` | `sting_countdown_tick` | music | 1 | no | 2d | 95 | `match` | new | SFX model (too short for the music model). Exact rates 1.0 / 1.12 / 1.26 for 3 / 2 / 1. Fallback `countdown`. |
| `roundStart`<br>`bossCinematic.resume` | `sting_countdown_go` | music | 1 | no | 2d | 95 | `match` | new | SFX model (too short for the music model). "Duel!" Battle music enters on this downbeat. Fallback `roundStart`. |
| `roundIntro` | `sting_round_intro` | music | 1 | no | 2d | 95 | `match` | new | Music model (stinger). "Round N" banner, when it is not match point or final round. |
| `roundIntro.matchPoint` | `sting_match_point` | music | 1 | no | 2d | 95 | `match` | new | Music model (stinger). One side on match point (either side; the HUD names who). |
| `roundIntro.finalRound` | `sting_final_round` | music | 1 | no | 2d | 95 | `match` | new | Music model (stinger). Both on match point (HUD.ts:418 rule). Duel music switches to its final-round energy. |
| `roundEnd.win` | `sting_round_won` | music | 1 | no | 2d | 95 | `match` | new | Music model (stinger). Not in a single-round gauntlet fight (matchEnd's sting plays instead). Fallback `roundWin`. |
| `roundEnd.lose` | `sting_round_lost` | music | 1 | no | 2d | 95 | `match` | new | Music model (stinger). Not in a single-round gauntlet fight. Fallback `roundLose`. |
| `roundEnd.draw`<br>`matchEnd.draw` | `sting_draw` | music | 1 | no | 2d | 95 | `match` | new | Music model (stinger). Fixes a drawn match playing `defeat`. |
| `roundEnd.time` | `sting_time_up` | music | 1 | no | 2d | 95 | `match` | new | SFX model (too short for the music model). "Time!" Plays before the round-won / lost / draw sting. |
| `matchEnd.win` | `sting_victory` | music | 1 | no | 2d | 95 | `match` | new | Music model (stinger). Battle music already stopped at the KO. Fallback `victory`. |
| `matchEnd.lose` | `sting_defeat` | music | 1 | no | 2d | 95 | `match` | new | Music model (stinger). Fallback `defeat`. |
| `suddenDeath` | `sting_sudden_death` | music | 1 | no | 2d | 95 | `match` | new | Music model (stinger). Quick Duel last 30 s; with `sfx_fire_ring_close`. Music enters the `urgency` overlay. |
| `fightCap` | `sting_fight_cap` | music | 1 | no | 2d | 95 | `match` | new | Music model (stinger). Gauntlet "The Fire Closes In"; with `sfx_fire_ring_close`. |
| `clock.lastSeconds` | `sting_clock_tick` | music | 2 | no | 2d | 95 | `match` | new | SFX model (too short for the music model). Each whole second from 10 to 1 of `game.match.timer` (variants alternate tick / tock). |
| `ko.final` | `sting_ko_hit` | music | 1 | no | 2d | 95 | `match` | new | SFX model (too short for the music model). The KO that ends the round. Everything else ducked 150 to 300 ms before it. |
| `checkpoint` | `sting_checkpoint` | music | 1 | no | 2d | 95 | `match` | new | Music model (stinger). Then the current boss theme restarts from the top. Fallback `lifePackSpawn`. |

## Reward moment and gauntlet complete

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `reward.reveal` | `sting_spell_learned` | music | 1 | no | 2d | 95 | `boot` | new | Music model (stinger). `App.showSpellReveal` (first learn only). `mus_menu` ducked under it. Fallback `spellLearned`. |
| `reward.reveal` | `sfx_reward_reveal_whoosh` | ui | 1 | no | 2d | 45 | `boot` | new | Starts with the screen; lands on the icon pop. |
| `reward.reveal.pop` | `sfx_reward_reveal_impact` | ui | 1 | no | 2d | 45 | `boot` | new | On the `reveal-pop` keyframe, about 0.75 s in. |
| `reward.reveal.hold` | `sfx_reward_shimmer_loop` | ui | 1 | yes | 2d | 40 | `boot` | new | Under the reveal until the button; 1 s fade-out. |
| `campaign.complete` | `sting_gauntlet_complete` | music | 1 | no | 2d | 95 | `boot` | new | Music model (stinger). `Menus.showCampaignComplete`, before the main theme returns. |

## Spells: Bolt impacts, Blast, Shield, Stun, Ultimate, clash, dodge

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `impact.bolt.wizard` | `sfx_bolt_impact_wizard` | sfx / player | 4 | no | 3d | 75 | `match` | new | Staffs without their own impact (sproto, momentum, fighter) and boss skins. Fallback `boltHit`. |
| `impact.bolt.pillar` | `sfx_bolt_impact_cover` | sfx / world | 3 | no | 3d | 55 | `match` | new | + `sfx_cover_debris` at −6 dB. Fallback `pillarHit`. |
| `impact.bolt.floor`<br>`impact.bolt.wall` | `sfx_bolt_fizzle` | sfx / world | 3 | no | 3d | 50 | `match` | new | Fallback `fizzle`. |
| `projectile.timeout` | `sfx_bolt_timeout` | sfx / world | 2 | no | 3d | 45 | `match` | new | Needs the sim `fizzle` translated in SimDriver.ts:308 (today it is dropped). Fallback `fizzle`. |
| `castStart.blast` | `sfx_blast_windup` | sfx / player | 1 | no | 3d | 75 | `match` | new | 0.16 s windup; stop on a cancelled windup. Fallback `blastCharge`. |
| `cast.blast` | `sfx_blast_cast` | sfx / player | 2 | no | 3d | 75 | `match` | new | Object-skinned blasts play their skin launch instead. Fallback `blastCast`. |
| `projectile.travel.blast` | `sfx_blast_travel_loop` | sfx / player | 1 | yes | 3d | 70 | `match` | new | Per live blast, keyed by `netId`; plain orb blasts only. |
| `explosion` | `sfx_blast_explode` | sfx / player | 3 | no | 3d | 80 | `match` | new | Direct hit, shield-eaten and timed-out blasts. Ducks music −4 dB for 250 ms. Fallback `blastExplode`. |
| `cast.shield`<br>`shieldUp` | `sfx_shield_up` | sfx / player | 2 | no | 3d | 75 | `match` | new | Bubble lasts 0.8 s, so no hold loop. Fallback `shieldUp`. |
| `block.bolt` | `sfx_shield_block` | sfx / player | 4 | no | 3d | 75 | `match` | new | Fallback `shieldBlock`. |
| `block.blast`<br>`block.ultimate`<br>`block.power` | `sfx_shield_block_heavy` | sfx / player | 2 | no | 3d | 75 | `match` | new | Blast splash, ult wave and boss powers (`spell` = 'power'). Also the "break" feel for a heavy hit. Fallback `shieldBlock`. |
| `block.stun` | `sfx_shield_block_beam` | sfx / player | 1 | no | 3d | 75 | `match` | new | Fallback `shieldBlock`. |
| `block.perfect` | `sfx_shield_perfect` | sfx / player | 2 | no | 3d | 85 | `match` | new | Exact pitch; slow-mo and PERFECT! callout. Fallback `shieldPerfect`. |
| `block.perfect.reflect` | `sfx_shield_reflect` | sfx / player | 1 | no | 3d | 75 | `match` | new | Layer on the reflected projectile; its travel loop continues with the new owner. |
| `shield.expire` | `sfx_shield_expire` | sfx / player | 1 | no | 3d | 75 | `match` | new | Edge-detect `shieldTime` reaching 0 (no event today). |
| `castStart.stun` | `sfx_stun_windup` | sfx / player | 1 | no | 3d | 75 | `match` | new | 0.2 s windup; stop on cancel. Fallback `stunCharge`. |
| `cast.stun` | `sfx_stun_beam` | sfx / player | 2 | no | 3d | 75 | `match` | new | Fallback `stunBeam`. |
| `stunned`<br>`impact.stun.wizard` | `sfx_stun_hit` | sfx / player | 2 | no | 3d | 80 | `match` | new | Also on `impact` stun-on-wizard so a stun-immune target is not silent. + `sfx_wizard_stunned`. Fallback `stunHit`. |
| `beamEnd.miss` | `sfx_stun_beam_end` | sfx / world | 1 | no | 3d | 50 | `match` | new | Needs the sim `beamEnd` translated (SimDriver.ts:351). |
| `stun.recover` | `sfx_stun_recover` | sfx / player | 1 | no | 3d | 75 | `match` | new | Edge-detect `stunTime` reaching 0. |
| `castStart.ultimate` | `sfx_ult_windup` | sfx / player | 1 | no | 3d | 85 | `match` | new | 0.3 s windup; the release overlaps its tail. Stop on cancel. Fallback `ultCharge`. |
| `cast.ultimate`<br>`ultWave` | `sfx_ult_release` | sfx / player | 1 | no | 3d | 90 | `match` | new | Now 3D at the caster (enemy ult was 2D). Ducks music −4 dB. Fallback `ultWave`. |
| `ultWave.travel` | `sfx_ult_wave_loop` | sfx / player | 1 | yes | 3d | 80 | `match` | new | Panner at the wave front nearest the listener (`sim.world.spells.waves`); stop at 40 m. |
| `damage.ultimate` | `sfx_ult_wave_hit` | sfx / player | 2 | no | 3d | 85 | `match` | new |  |
| `ultReady.player` | `sfx_ult_ready` | sfx / player | 1 | no | 2d | 75 | `match` | new | Local player(s) only. Fallback `ultReady`. |
| `notCharged.player` | `sfx_ult_not_charged` | sfx / player | 1 | no | 2d | 75 | `match` | new | Needs the sim `notCharged` translated (SimDriver.ts:404). Fallback `noMana`. |
| `clash` | `sfx_spell_clash` | sfx / world | 3 | no | 3d | 70 | `match` | new | Fallback `clash`. |
| `clash.blast`<br>`clash.ultimate` | `sfx_spell_clash_heavy` | sfx / world | 1 | no | 3d | 75 | `match` | new | When either side is a blast or the ult wave. Fallback `clash`. |
| `dodge` | `sfx_dodge_roll` | sfx / player | 3 | no | 3d | 75 | `match` | new | Momentum Staff blinks play `sfx_staff_momentum_blink` instead. Fallback `dodge`. |
| `dodgeEvade` | `sfx_dodge_evade` | sfx / player | 2 | no | 3d | 75 | `match` | new | DODGE, EVADED and LOOKED AWAY callouts. Fallback `dodge`. |

## Staffs: bolt cast, travel loop and impact

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `cast.bolt.sproto` | `sfx_staff_sproto_cast` | sfx / player | 3 | no | 3d | 72 | `match` | new | Starter staff (arcane cyan). Round-robin per shot. Fallback `boltCast`. |
| `projectile.travel.bolt.sproto` | `sfx_staff_sproto_travel_loop` | sfx / player | 1 | yes | 3d | 62 | `match` | new | Per live bolt (`p.caster.staff.id`), nearest 8; bolts live 1.4 s at 52 m/s. |
| `cast.bolt.momentum` | `sfx_staff_momentum_cast` | sfx / player | 3 | no | 3d | 72 | `match` | new | Momentum Staff (whooshy). Round-robin per shot. Fallback `boltCast`. |
| `projectile.travel.bolt.momentum` | `sfx_staff_momentum_travel_loop` | sfx / player | 1 | yes | 3d | 62 | `match` | new | Per live bolt (`p.caster.staff.id`), nearest 8; bolts live 1.4 s at 52 m/s. |
| `blink` | `sfx_staff_momentum_blink` | sfx / player | 2 | no | 3d | 78 | `match` | new | Replaces `sfx_dodge_roll` for the Blink Dash (the paired `dodge`). Fallback `dodge`. |
| `blink.trail` | `sfx_staff_momentum_trail_loop` | sfx / player | 1 | yes | 3d | 60 | `match` | new | Midpoint of `blinkFrom` → `pos`, 1.5 s then 300 ms fade. |
| `cast.bolt.moonward` | `sfx_staff_moonward_cast` | sfx / player | 3 | no | 3d | 72 | `match` | new | Moonward Staff, COOM Bolt (big moon orb, ×1.5 damage). Round-robin per shot. Fallback `boltCast`. |
| `projectile.travel.bolt.moonward` | `sfx_staff_moonward_travel_loop` | sfx / player | 1 | yes | 3d | 62 | `match` | new | Per live bolt (`p.caster.staff.id`), nearest 8; bolts live 1.4 s at 52 m/s. |
| `impact.bolt.moonward.wizard` | `sfx_staff_moonward_impact` | sfx / player | 2 | no | 3d | 75 | `match` | new | On a wizard; cover and floor use the generic sets. Fallback `boltHit`. |
| `cast.bolt.nobu` | `sfx_staff_nobu_cast` | sfx / player | 3 | no | 3d | 72 | `match` | new | Nobu Staff, Bark Bolt (knockback 6). Round-robin per shot. Fallback `boltCast`. |
| `projectile.travel.bolt.nobu` | `sfx_staff_nobu_travel_loop` | sfx / player | 1 | yes | 3d | 62 | `match` | new | Per live bolt (`p.caster.staff.id`), nearest 8; bolts live 1.4 s at 52 m/s. |
| `impact.bolt.nobu.wizard` | `sfx_staff_nobu_impact` | sfx / player | 2 | no | 3d | 75 | `match` | new | On a wizard; cover and floor use the generic sets. Fallback `boltHit`. |
| `cast.bolt.fighters_might` | `sfx_staff_fighters_might_cast` | sfx / player | 3 | no | 3d | 72 | `match` | new | Fighter's Might, Fist Bolt (×2 damage, slow). Round-robin per shot. Fallback `boltCast`. |
| `projectile.travel.bolt.fighters_might` | `sfx_staff_fighters_might_travel_loop` | sfx / player | 1 | yes | 3d | 62 | `match` | new | Per live bolt (`p.caster.staff.id`), nearest 8; bolts live 1.4 s at 52 m/s. |
| `impact.bolt.fighters_might.wizard` | `sfx_staff_fighters_might_impact` | sfx / player | 3 | no | 3d | 75 | `match` | new | On a wizard; cover and floor use the generic sets. Fallback `boltHit`. |
| `cast.bolt.alien_ray` | `sfx_staff_alien_ray_cast` | sfx / player | 3 | no | 3d | 72 | `match` | new | Alien Ray Staff (×3 damage, big ray). Round-robin per shot. Fallback `boltCast`. |
| `projectile.travel.bolt.alien_ray` | `sfx_staff_alien_ray_travel_loop` | sfx / player | 1 | yes | 3d | 62 | `match` | new | Per live bolt (`p.caster.staff.id`), nearest 8; bolts live 1.4 s at 52 m/s. |
| `impact.bolt.alien_ray.wizard` | `sfx_staff_alien_ray_impact` | sfx / player | 2 | no | 3d | 75 | `match` | new | On a wizard; cover and floor use the generic sets. Fallback `boltHit`. |
| `cast.bolt.shooter` | `sfx_staff_shooter_cast` | sfx / player | 3 | no | 3d | 72 | `match` | new | Shooter Staff (missile skin, ×5.25 damage). Round-robin per shot. Also the `missile` object skin: `skinLaunch` missile plays this id, its travel and impact too. Fallback `gunshot`. |
| `projectile.travel.bolt.shooter` | `sfx_staff_shooter_travel_loop` | sfx / player | 1 | yes | 3d | 62 | `match` | new | Per live bolt (`p.caster.staff.id`), nearest 8; bolts live 1.4 s at 52 m/s. |
| `impact.bolt.shooter.wizard` | `sfx_staff_shooter_impact` | sfx / player | 2 | no | 3d | 75 | `match` | new | On a wizard; cover and floor use the generic sets. Fallback `boltHit`. |
| `cast.bolt.fighter` | `sfx_staff_fighter_cast` | sfx / player | 3 | no | 3d | 72 | `match` | new | Fighter Staff (free fast bolts). Round-robin per shot. Fallback `boltCast`. |
| `projectile.travel.bolt.fighter` | `sfx_staff_fighter_travel_loop` | sfx / player | 1 | yes | 3d | 62 | `match` | new | Per live bolt (`p.caster.staff.id`), nearest 8; bolts live 1.4 s at 52 m/s. |

## Opponent and hit feedback

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `damage.opponent` | `sfx_opponent_hurt` | sfx / enemy | 3 | no | 3d | 65 | `match` | new | Non-vocal (no VO this pass). Skipped for amount 0; skipped for burn and fire (they have their own). Fallback `hurt`. |
| `ko.opponent`<br>`ko.partner` | `sfx_opponent_ko` | sfx / enemy | 1 | no | 3d | 90 | `match` | new | Rival or boss partner down (duo: first to fall). Bosses' final KO uses `sfx_boss_<id>_death`. |
| `damage.byPlayer` | `sfx_hit_confirm` | sfx / player | 3 | no | 2d | 60 | `match` | new | 2D to the attacker so hits read at range. Pitch up 4 % per hit in a 1 s combo. |
| `damage.immune` | `sfx_hit_immune` | sfx / enemy | 1 | no | 3d | 60 | `match` | new | `damage.amount === 0` (IMMUNE, evolving boss). Fallback `shieldBlock`. |
| `projectile.flyby` | `sfx_bolt_flyby` | sfx / enemy | 3 | no | 3d | 62 | `match` | new | An enemy projectile's closest pass within 2.5 m of the listener that does not hit (HRTF). Once per projectile. |

## Boss projectile skins: launch and travel

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `skinLaunch.rugRoll` | `sfx_skin_rugroll_launch` | sfx / enemy | 2 | no | 3d | 64 | `match` | new | `skinLaunch` skin `rugRoll` (de-duplicated within 35 ms). Sahil bolt; Bazaar Rain. Fallback `rugWhoosh`. |
| `projectile.travel.skin.rugRoll` | `sfx_skin_rugroll_travel_loop` | sfx / enemy | 1 | yes | 3d | 58 | `match` | new | Per live projectile by `p.skin`. |
| `skinLaunch.carpet` | `sfx_skin_carpet_launch` | sfx / enemy | 1 | no | 3d | 64 | `match` | new | `skinLaunch` skin `carpet` (de-duplicated within 35 ms). Sahil blast; Carpet Sweep and Magic Carpet Drop. Fallback `rugWhoosh`. |
| `projectile.travel.skin.carpet` | `sfx_skin_carpet_travel_loop` | sfx / enemy | 1 | yes | 3d | 58 | `match` | new | Per live projectile by `p.skin`. |
| `skinLaunch.phone` | `sfx_skin_phone_launch` | sfx / enemy | 2 | no | 3d | 64 | `match` | new | `skinLaunch` skin `phone` (de-duplicated within 35 ms). Pump & Dump bolt; Shill Calls seekers; To the Moon. Fallback `phoneBlip`. |
| `projectile.travel.skin.phone` | `sfx_skin_phone_travel_loop` | sfx / enemy | 1 | yes | 3d | 58 | `match` | new | Per live projectile by `p.skin`. |
| `skinLaunch.pig` | `sfx_skin_pig_launch` | sfx / enemy | 2 | no | 3d | 64 | `match` | new | `skinLaunch` skin `pig` (de-duplicated within 35 ms). Pump & Dump blast; Pig Rain. Fallback `pigOink`. |
| `projectile.travel.skin.pig` | `sfx_skin_pig_travel_loop` | sfx / enemy | 1 | yes | 3d | 58 | `match` | new | Per live projectile by `p.skin`. |
| `skin.pig.ended` | `sfx_skin_pig_impact` | sfx / enemy | 2 | no | 3d | 64 | `match` | new | `ProjectileSkins.ended` (the pig's puff), layered on the explosion. Fallback `pigOink`. |
| `skinLaunch.floret` | `sfx_skin_floret_launch` | sfx / enemy | 2 | no | 3d | 64 | `match` | new | `skinLaunch` skin `floret` (de-duplicated within 35 ms). Broccoli Head bolt; Floret Mortar. Fallback `veggieCrunch`. |
| `projectile.travel.skin.floret` | `sfx_skin_floret_travel_loop` | sfx / enemy | 1 | yes | 3d | 58 | `match` | new | Per live projectile by `p.skin`. |
| `skinLaunch.broccoli` | `sfx_skin_broccoli_launch` | sfx / enemy | 1 | no | 3d | 64 | `match` | new | `skinLaunch` skin `broccoli` (de-duplicated within 35 ms). Broccoli Head blast. Fallback `veggieCrunch`. |
| `projectile.travel.skin.broccoli` | `sfx_skin_broccoli_travel_loop` | sfx / enemy | 1 | yes | 3d | 58 | `match` | new | Per live projectile by `p.skin`. |
| `skinLaunch.bullet` | `sfx_skin_bullet_launch` | sfx / enemy | 3 | no | 3d | 64 | `match` | new | `skinLaunch` skin `bullet` (de-duplicated within 35 ms). Glowie bolt; Burst Fire / Full Auto shots; Suppressing Fire. Fallback `gunshot`. |
| `projectile.travel.skin.bullet` | `sfx_skin_bullet_travel_loop` | sfx / enemy | 1 | yes | 3d | 58 | `match` | new | Per live projectile by `p.skin`. |
| `skinLaunch.grenade` | `sfx_skin_grenade_launch` | sfx / enemy | 2 | no | 3d | 64 | `match` | new | `skinLaunch` skin `grenade` (de-duplicated within 35 ms). Glowie blast; Drone Strike; Flashbang. Fallback `grenadeThump`. |
| `projectile.travel.skin.grenade` | `sfx_skin_grenade_travel_loop` | sfx / enemy | 1 | yes | 3d | 58 | `match` | new | Per live projectile by `p.skin`. |
| `skinLaunch.hellfire` | `sfx_skin_hellfire_launch` | sfx / enemy | 2 | no | 3d | 64 | `match` | new | `skinLaunch` skin `hellfire` (de-duplicated within 35 ms). Tinubu bolt; Meteor Rain. Fallback `fireRoar`. |
| `projectile.travel.skin.hellfire` | `sfx_skin_hellfire_travel_loop` | sfx / enemy | 1 | yes | 3d | 58 | `match` | new | Per live projectile by `p.skin`. |
| `skinLaunch.skull` | `sfx_skin_skull_launch` | sfx / enemy | 1 | no | 3d | 64 | `match` | new | `skinLaunch` skin `skull` (de-duplicated within 35 ms). Tinubu blast; Infection seekers. Fallback `fireRoar`. |
| `projectile.travel.skin.skull` | `sfx_skin_skull_travel_loop` | sfx / enemy | 1 | yes | 3d | 58 | `match` | new | Per live projectile by `p.skin`. |

## Wizard movement and state

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `footstep.stone` | `sfx_wizard_footstep_stone` | sfx / player | 6 | no | 3d | 45 | `match` | new | Needs a step hook (`Animator.phase` / `WizardVisual.stepPhase` crossings). Themes moonlit, city, volcano. |
| `footstep.sand` | `sfx_wizard_footstep_sand` | sfx / player | 4 | no | 3d | 45 | `arena:desert` | new | Desert (Grand Bazaar). |
| `footstep.tile` | `sfx_wizard_footstep_tile` | sfx / player | 4 | no | 3d | 45 | `arena:office` | new | Office. |
| `footstep.metal` | `sfx_wizard_footstep_metal` | sfx / player | 4 | no | 3d | 45 | `arena:void` | new | Blockchain Void floating platform. |
| `jump` | `sfx_wizard_jump` | sfx / player | 3 | no | 3d | 70 | `match` | new | Also leaping off the carpet. Fallback `dodge`. |
| `land.light` | `sfx_wizard_land_light` | sfx / player | 3 | no | 3d | 70 | `match` | new | `land.speed` ≤ 10 m/s; gain scales with speed. Fallback `pillarHit`. |
| `land.heavy` | `sfx_wizard_land_heavy` | sfx / player | 2 | no | 3d | 70 | `match` | new | `land.speed` > 10 m/s, + `sfx_cover_debris`. Fallback `pillarHit`. |
| `damage.player` | `sfx_wizard_hurt` | sfx / player | 3 | no | 2d | 78 | `match` | new | Local player, 2D. Non-vocal. Skipped for amount 0 (→ `sfx_hit_immune`), fire and scorch (→ burn). Fallback `hurt`. |
| `damage.player.toxic`<br>`damage.player.pool`<br>`damage.player.vent`<br>`damage.player.trail` | `sfx_wizard_hurt_dot` | sfx / player | 2 | no | 2d | 70 | `match` | new | Hazard ticks instead of the full hurt thump. Fallback `fireBurn`. |
| `ko.player` | `sfx_wizard_ko` | sfx / player | 1 | no | 2d | 95 | `match` | new | Local player KO; + `sting_ko_hit` when it ends the round. |
| `player.lowHealth.enter` | `sfx_wizard_low_health_loop` | sfx / player | 1 | yes | 2d | 70 | `match` | new | On below 0.30 HP, off above 0.40 / KO / round end; music low-passes to 1.2 kHz with it. |
| `stunned`<br>`blinded` | `sfx_wizard_stunned` | sfx / player | 1 | no | 3d | 70 | `match` | new | Layer under `sfx_stun_hit`; the flashbang blind too. Fallback `stunHit`. |
| `burn`<br>`damage.scorch` | `sfx_wizard_burn` | sfx / player | 3 | no | 3d | 70 | `match` | new | Fire ring, lava; Hellfire Breath scorch at −6 dB. Fallback `fireBurn`. |
| `noMana.player` | `sfx_wizard_no_mana` | sfx / player | 1 | no | 2d | 70 | `match` | new | Rate-limited to once per 0.6 s. Fallback `noMana`. |

## Reward spells (gauntlet)

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `rewardCast.carpet` | `sfx_reward_carpet_summon` | sfx / player | 1 | no | 3d | 78 | `match` | new | Fallback `carpetWhoosh`. |
| `carpet.flying` | `sfx_reward_carpet_ride_loop` | sfx / player | 1 | yes | 3d | 78 | `match` | new | While `wizard.flying`; pitch follows speed. |
| `carpetRam` | `sfx_reward_carpet_ram` | sfx / player | 2 | no | 3d | 82 | `match` | new | Fallback `pillarHit`. |
| `rewardEnd.carpet` | `sfx_reward_carpet_land` | sfx / player | 1 | no | 3d | 78 | `match` | new | Fallback `pillarHit`. |
| `rewardCast.pump` | `sfx_reward_pump_start` | sfx / player | 1 | no | 3d | 78 | `match` | new | Fallback `pumpCoin`. |
| `pump.end` | `sfx_reward_pump_end` | sfx / player | 1 | no | 3d | 78 | `match` | new | Edge-detect `pumpTime` reaching 0 (no event today). |
| `rewardCast.vape` | `sfx_reward_vape_drop` | sfx / player | 1 | no | 3d | 78 | `match` | new | Fallback `vapePuff`. |
| `vape.cloud` | `sfx_reward_vape_cloud_loop` | sfx / world | 1 | yes | 3d | 50 | `match` | new | At the cloud's centre for its 6 s; ends on `rewardEnd.vape`. |
| `rewardHeal` | `sfx_reward_vape_heal_tick` | sfx / player | 2 | no | 2d | 78 | `match` | new | Was silent. |
| `rewardCast.lockon` | `sfx_reward_lockon_on` | sfx / player | 1 | no | 2d | 78 | `match` | new | Fallback `lockBeep`. |
| `cast.bolt.lockon` | `sfx_reward_lockon_beep` | sfx / player | 2 | no | 3d | 78 | `match` | new | Layered on each homing bolt while Lock-On is active. Fallback `lockBeep`. |
| `lockon.end` | `sfx_reward_lockon_end` | sfx / player | 1 | no | 2d | 78 | `match` | new | Edge-detect `lockTime` reaching 0. |
| `rewardCast.breath` | `sfx_reward_breath_start` | sfx / player | 1 | no | 3d | 78 | `match` | new | Fallback `breathRoar`. |
| `breath.channel` | `sfx_reward_breath_loop` | sfx / player | 1 | yes | 3d | 78 | `match` | new | For the 2 s channel (`breathTime`). |
| `rewardEnd.breath` | `sfx_reward_breath_end` | sfx / player | 1 | no | 3d | 78 | `match` | new |  |

## Arena: cover, fire ring, pickups, shifts

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `pillarHit` | `sfx_cover_hit` | sfx / world | 4 | no | 3d | 50 | `match` | new | Any source: blast, wave, power (was bolt only). Fallback `pillarHit`. |
| `pillarBreak` | `sfx_cover_crumble` | sfx / world | 2 | no | 3d | 60 | `match` | new | Fallback `pillarCrumble`. |
| `pillarBreak.glass` | `sfx_cover_glass_shatter` | sfx / world | 2 | no | 3d | 60 | `match` | new | Office partitions and see-through cover. Fallback `pillarCrumble`. |
| `pillarHit.debris`<br>`pillarBreak.tail` | `sfx_cover_debris` | sfx / world | 3 | no | 3d | 40 | `match` | new | 200 ms after the hit or crumble. |
| `match.start`<br>`fireRing.radius` | `sfx_fire_ring_loop` | sfx / world | 1 | yes | 3d | 35 | `match` | new | Positional: 2 voices at the ring points nearest the listener; louder and brighter as `fireRadius` shrinks. Off in menus. Fallback `fireLoop`. |
| `suddenDeath`<br>`fightCap`<br>`arenaShift.ring` | `sfx_fire_ring_close` | sfx / world | 1 | no | 2d | 70 | `match` | new | With the sudden-death / fight-cap stinger. |
| `arena.brazier` | `sfx_brazier_loop` | sfx / world | 1 | yes | 3d | 30 | `match` | new | The 4 braziers nearest the listener of the 10; random start offset each. |
| `lifePackSpawn` | `sfx_lifepack_spawn` | sfx / world | 1 | no | 3d | 60 | `match` | new | Fallback `lifePackSpawn`. |
| `lifePackPickup` | `sfx_lifepack_pickup` | sfx / world | 1 | no | 2d | 75 | `match` | new | Fallback `lifePackPickup`. |
| `lifePackExpire` | `sfx_lifepack_expire` | sfx / world | 1 | no | 3d | 50 | `match` | new | Fallback `ticketExpire`. |
| `ticketSpawn` | `sfx_ticket_spawn` | sfx / world | 1 | no | 3d | 55 | `match` | new | Fallback `ticketSpawn`. |
| `ticket.alive` | `sfx_ticket_hover_loop` | sfx / world | 1 | yes | 3d | 30 | `match` | new | Per live ticket, keyed by ticket `id`. |
| `ticketPickup` | `sfx_ticket_pickup` | sfx / world | 1 | no | 3d | 70 | `match` | new | 2D for the local player, 3D for the opponent. Fallback `ticketPickup`. |
| `ticketExpire` | `sfx_ticket_expire` | sfx / world | 1 | no | 3d | 50 | `match` | new | `reason: 'fire'` adds `sfx_wizard_burn` at −8 dB. Fallback `ticketExpire`. |
| `manaBoostEnd.player` | `sfx_mana_boost_end` | sfx / world | 1 | no | 2d | 55 | `match` | new | Fallback `ticketExpire`. |
| `phasePotion.player` | `sfx_phase_potion` | sfx / world | 1 | no | 2d | 70 | `match` | new | After the transformation's resume. Fallback `lifePackPickup`. |
| `arenaShift` | `sfx_arena_shift_rumble` | sfx / world | 1 | no | 2d | 70 | `match` | new | + the boss's pool / vent layer starting. Fallback `ultWave`. |
| `ventWarn` | `sfx_vent_warn` | sfx / world | 2 | no | 3d | 65 | `match` | new | Generic; bosses override the eruption flavour. Fallback `stunCharge`. |
| `ventErupt` | `sfx_vent_erupt` | sfx / world | 2 | no | 3d | 65 | `match` | new | Fallback for a boss without its own vent erupt. Fallback `fireRoar`. |
| `springHeal.player` | `sfx_spring_heal` | sfx / world | 2 | no | 2d | 50 | `match` | new | Fallback `lifePackPickup`. |
| `arenaShift.spring` | `sfx_spring_loop` | sfx / world | 1 | yes | 3d | 30 | `match` | new | At the spring from stage 2 (Oasis, Airdrop, Fire Hydrant, Water Cooler, Hot Spring). |
| `arenaShift.pool` | `sfx_hazard_pool_loop` | sfx / world | 1 | yes | 3d | 30 | `match` | new | Fallback for a boss without its own pool loop; nearest 3 pools. |

## Ambience beds

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `arena.theme.moonlit` | `amb_moonlit` | ambience | 1 | yes | 2d | 30 | `arena:moonlit` | new | Quick Duel, Online, Versus, Practice and the menus' attract duel (−6 dB in menus). Fallback `fireLoop`. |
| `arena.theme.desert` | `amb_desert` | ambience | 1 | yes | 2d | 30 | `arena:desert` | new | Sahil, Grand Bazaar. Fallback `fireLoop`. |
| `arena.theme.void` | `amb_void` | ambience | 1 | yes | 2d | 30 | `arena:void` | new | Pump & Dump, Blockchain Void. Fallback `fireLoop`. |
| `arena.theme.city` | `amb_city` | ambience | 1 | yes | 2d | 30 | `arena:city` | new | Broccoli Head, Los Angeles. Fallback `fireLoop`. |
| `arena.theme.office` | `amb_office` | ambience | 1 | yes | 2d | 30 | `arena:office` | new | Glowie, Government Office. Fallback `fireLoop`. |
| `arena.theme.volcano` | `amb_volcano` | ambience | 1 | yes | 2d | 30 | `arena:volcano` | new | Tinubu, Hellfire Caldera. Fallback `fireLoop`. |

## Music loops (generated separately)

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `director.menu`<br>`director.story`<br>`director.results` | `mus_menu` | music | 1 | yes | 2d | 100 | `boot` | new | 96 BPM, 28 bars of 4/4. Title, menus, story, results, reveal (ducked). Fallback `musicMenu`. |
| `director.combat` | `mus_duel_moonlit` | music | 1 | yes | 2d | 100 | `match` | new | 132 BPM, 48 bars of 4/4. Quick Duel, Online, Versus, Practice. Final round / sudden death add the urgency overlay. Fallback `musicBattle`. |
| `director.prefight`<br>`director.boss_p1` | `mus_boss_sahil_base` | music | 1 | yes | 2d | 100 | `boss:sahil` | new | 120 BPM, 36 bars of 4/4. Sahil: boss card (stripped) and stage 1. Fallback `musicBattle`. |
| `director.boss_p2`<br>`director.boss_p3` | `mus_boss_sahil_intense` | music | 1 | yes | 2d | 100 | `boss:sahil` | new | 120 BPM, 36 bars of 4/4. Sahil: stages 2 and 3, crossfaded on the cinematic's `resume` beat at the bar line. Fallback `musicBattle`. |
| `director.prefight`<br>`director.boss_p1` | `mus_boss_pumpdump_base` | music | 1 | yes | 2d | 100 | `boss:pumpdump` | new | 128 BPM, 36 bars of 4/4. Pump & Dump Duo: boss card (stripped) and stage 1. Fallback `musicBattle`. |
| `director.boss_p2`<br>`director.boss_p3` | `mus_boss_pumpdump_intense` | music | 1 | yes | 2d | 100 | `boss:pumpdump` | new | 128 BPM, 36 bars of 4/4. Pump & Dump Duo: stages 2 and 3, crossfaded on the cinematic's `resume` beat at the bar line. Fallback `musicBattle`. |
| `director.prefight`<br>`director.boss_p1` | `mus_boss_broccoli_base` | music | 1 | yes | 2d | 100 | `boss:broccoli` | new | 140 BPM, 40 bars of 4/4. Broccoli Head: boss card (stripped) and stage 1. Fallback `musicBattle`. |
| `director.boss_p2`<br>`director.boss_p3` | `mus_boss_broccoli_intense` | music | 1 | yes | 2d | 100 | `boss:broccoli` | new | 140 BPM, 40 bars of 4/4. Broccoli Head: stages 2 and 3, crossfaded on the cinematic's `resume` beat at the bar line. Fallback `musicBattle`. |
| `director.prefight`<br>`director.boss_p1` | `mus_boss_agent_base` | music | 1 | yes | 2d | 100 | `boss:agent` | new | 120 BPM, 36 bars of 4/4. Glowie: boss card (stripped) and stage 1. Fallback `musicBattle`. |
| `director.boss_p2`<br>`director.boss_p3` | `mus_boss_agent_intense` | music | 1 | yes | 2d | 100 | `boss:agent` | new | 120 BPM, 36 bars of 4/4. Glowie: stages 2 and 3, crossfaded on the cinematic's `resume` beat at the bar line. Fallback `musicBattle`. |
| `director.prefight`<br>`director.boss_p1` | `mus_boss_tinubu_base` | music | 1 | yes | 2d | 100 | `boss:tinubu` | new | 100 BPM, 30 bars of 4/4. Tinubu: boss card (stripped) and stage 1. Fallback `musicBattle`. |
| `director.boss_p2`<br>`director.boss_p3` | `mus_boss_tinubu_intense` | music | 1 | yes | 2d | 100 | `boss:tinubu` | new | 100 BPM, 30 bars of 4/4. Tinubu: stages 2 and 3, crossfaded on the cinematic's `resume` beat at the bar line. Fallback `musicBattle`. |

## Boss: Sahil, the RugMaster

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `roundIntro.boss.sahil` | `sting_boss_sahil_intro` | music | 1 | no | 2d | 95 | `boss:sahil` | new | SFX model (too short for the music model). SFX model, 3 s. Music dips to −18 dB; theme enters on `roundStart`. |
| `bossCinematic.start.sahil` | `sfx_boss_sahil_transform_riser` | sfx / boss | 1 | no | 2d | 90 | `boss:sahil` | new | Music ducks to about 15 % under it. Headless `bossEvolve`: riser + burst. Fallback `bossRise`. |
| `bossCinematic.burst.sahil`<br>`bossCinematic.falseBurst.sahil` | `sfx_boss_sahil_transform_burst` | sfx / boss | 1 | no | 2d | 90 | `boss:sahil` | new | Stage-3 false burst plays it at −8 dB, rate 1.1. Fallback `bossRoar`. |
| `bossCinematic.slam.sahil` | `sfx_boss_sahil_transform_slam` | sfx / boss | 1 | no | 2d | 90 | `boss:sahil` | new | Fallback `bossSlam`. |
| `ko.boss.sahil` | `sfx_boss_sahil_death` | sfx / boss | 1 | no | 3d | 95 | `boss:sahil` | new | The final KO, after `sting_ko_hit`; battle music stops at the KO. Fallback `bossSlam`. |
| `bossPower.cast.sahil.sweep` | `sfx_boss_sahil_carpet_sweep_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:sahil` | new | Carpet Sweep, fits the 1.1 s warning. Fallback `stunCharge`. |
| `bossPower.fire.sahil.sweep` | `sfx_boss_sahil_carpet_sweep_fire` | sfx / boss | 1 | no | 3d | 85 | `boss:sahil` | new | Carpet Sweep, 200° over 1.9 s; panner follows the beam tip. Fallback `stunBeam`. |
| `bossPower.cast.sahil.barrage` | `sfx_boss_sahil_bazaar_rain_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:sahil` | new | Bazaar Rain, 1.15 s warning per circle. Fallback `blastCharge`. |
| `bossPower.fire.sahil.barrage` | `sfx_boss_sahil_bazaar_rain_impact` | sfx / boss | 3 | no | 3d | 85 | `boss:sahil` | new | Bazaar Rain, ×7 landings. Fallback `blastExplode`. |
| `bossPower.cast.sahil.strike` | `sfx_boss_sahil_carpet_drop_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:sahil` | new | Magic Carpet Drop, during the 1.6 s track. Fallback `lockBeep`. |
| `bossPower.lock.sahil.strike` | `sfx_boss_sahil_carpet_drop_lock` | sfx / boss | 1 | no | 3d | 85 | `boss:sahil` | new | Reticle locks; 0.85 s to impact. Fallback `lockBeep`. |
| `bossPower.fire.sahil.strike` | `sfx_boss_sahil_carpet_drop_impact` | sfx / boss | 1 | no | 3d | 85 | `boss:sahil` | new | Fallback `blastExplode`. |
| `volley.sahil` | `sfx_boss_sahil_volley` | sfx / boss | 1 | no | 3d | 85 | `boss:sahil` | new | Rug Barrage (stage 3); each shot also plays its skin launch. |
| `bossCinematicCue.coins` | `sfx_cine_coins` | sfx / boss | 2 | no | 2d | 88 | `boss:sahil` | new | Cinematic cue; the event's `rate` scales pitch. Bazaar burst. Fallback `pumpCoin`. |
| `arenaShift.pool.sahil` | `sfx_boss_sahil_quicksand_loop` | sfx / world | 1 | yes | 3d | 30 | `boss:sahil` | new | Quicksand pools (stage 2). |
| `ventErupt.sahil` | `sfx_boss_sahil_geyser_erupt` | sfx / world | 1 | no | 3d | 65 | `boss:sahil` | new | Sand Geysers (stage 3), after `sfx_vent_warn`. Fallback `fireRoar`. |
| `director.boss_p3.bar` | `sfx_pulse_sahil` | music | 1 | no | 2d | 60 | `boss:sahil` | new | Music-grid pulse in stage 3: one hit on every bar downbeat at −12 dB (SOUND_ARCHITECTURE §7.3). Music bus so it follows the music's ducking and filters. |

## Boss: Pump & Dump Duo (obama + midget)

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `roundIntro.boss.obama` | `sting_boss_pumpdump_intro` | music | 1 | no | 2d | 95 | `boss:pumpdump` | new | SFX model (too short for the music model). SFX model, 3 s. Music dips to −18 dB; theme enters on `roundStart`. |
| `bossCinematic.start.obama`<br>`bossCinematic.start.midget` | `sfx_boss_pumpdump_transform_riser` | sfx / boss | 1 | no | 2d | 90 | `boss:pumpdump` | new | Music ducks to about 15 % under it. Headless `bossEvolve`: riser + burst. Fallback `bossRise`. |
| `bossCinematic.burst.obama`<br>`bossCinematic.burst.midget`<br>`bossCinematic.falseBurst.obama`<br>`bossCinematic.falseBurst.midget` | `sfx_boss_pumpdump_transform_burst` | sfx / boss | 1 | no | 2d | 90 | `boss:pumpdump` | new | Stage-3 false burst plays it at −8 dB, rate 1.1. Fallback `bossRoar`. |
| `bossCinematic.slam.obama`<br>`bossCinematic.slam.midget` | `sfx_boss_pumpdump_transform_slam` | sfx / boss | 1 | no | 2d | 90 | `boss:pumpdump` | new | Fallback `bossSlam`. |
| `ko.boss.obama`<br>`ko.boss.midget` | `sfx_boss_pumpdump_death` | sfx / boss | 1 | no | 3d | 95 | `boss:pumpdump` | new | The final KO, after `sting_ko_hit`; battle music stops at the KO. Fallback `bossSlam`. |
| `bossPower.cast.obama.march` | `sfx_boss_pumpdump_green_candles_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | Green Candles (Obama), 0.95 s warning. Fallback `stunCharge`. |
| `bossPower.fire.obama.march` | `sfx_boss_pumpdump_green_candles_fire` | sfx / boss | 3 | no | 3d | 85 | `boss:pumpdump` | new | ×7 steps 0.14 s apart; pitch rises a semitone per step. Fallback `blastExplode`. |
| `bossPower.cast.obama.seekers` | `sfx_boss_pumpdump_shill_calls_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | Shill Calls (no warning; plays as the phones launch). Fallback `phoneBlip`. |
| `bossPower.end.obama.seekers` | `sfx_boss_pumpdump_shill_calls_end` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | A seeker phone is gone. Fallback `boltHit`. |
| `bossPower.cast.obama.rings` | `sfx_boss_pumpdump_liquidation_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | Liquidation (Obama), 0.95 s warning. Fallback `ultCharge`. |
| `bossPower.fire.obama.rings` | `sfx_boss_pumpdump_liquidation_fire` | sfx / boss | 2 | no | 3d | 85 | `boss:pumpdump` | new | ×3 rings, 0.75 s apart. Fallback `ultWave`. |
| `bossPower.cast.midget.rings` | `sfx_boss_pumpdump_tantrum_stomp_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | Tantrum Stomp (Midget), 0.85 s warning. Fallback `ultCharge`. |
| `bossPower.fire.midget.rings` | `sfx_boss_pumpdump_tantrum_stomp_fire` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | ×2 rings. Fallback `ultWave`. |
| `bossPower.cast.midget.strike` | `sfx_boss_pumpdump_to_the_moon_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | To the Moon (Midget), over the 1.4 s track. Fallback `lockBeep`. |
| `bossPower.lock.midget.strike` | `sfx_boss_pumpdump_to_the_moon_lock` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | Fallback `lockBeep`. |
| `bossPower.fire.midget.strike` | `sfx_boss_pumpdump_to_the_moon_impact` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | Fallback `blastExplode`. |
| `bossPower.cast.midget.barrage` | `sfx_boss_pumpdump_pig_rain_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | Pig Rain (Midget), 0.95 s warning per circle. Fallback `blastCharge`. |
| `bossPower.fire.midget.barrage` | `sfx_boss_pumpdump_pig_rain_impact` | sfx / boss | 3 | no | 3d | 85 | `boss:pumpdump` | new | ×9 landings. Fallback `pigOink`. |
| `volley.obama` | `sfx_boss_pumpdump_volley_pump` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | Pump & Dump volley (Obama, stage 3). |
| `volley.midget` | `sfx_boss_pumpdump_volley_moon` | sfx / boss | 1 | no | 3d | 85 | `boss:pumpdump` | new | Moon Shot volley (Midget, stage 3). |
| `ko.partner` | `sfx_boss_pumpdump_partner_down` | sfx / boss | 1 | no | 2d | 85 | `boss:pumpdump` | new | First of the duo falls ("X is down!"); his music layer drops out. + `sfx_opponent_ko`. |
| `bossCinematicCue.phone` | `sfx_cine_phone` | sfx / boss | 1 | no | 2d | 88 | `boss:pumpdump` | new | Cinematic cue; the event's `rate` scales pitch. Shill and tantrum starts. Fallback `phoneBlip`. |
| `bossCinematicCue.candle` | `sfx_cine_candle` | sfx / boss | 2 | no | 2d | 88 | `boss:pumpdump` | new | Cinematic cue; the event's `rate` scales pitch. Every second candle, rate rising 0.8 → 1.5. Fallback `pumpCoin`. |
| `bossCinematicCue.crash` | `sfx_cine_crash` | sfx / boss | 1 | no | 2d | 88 | `boss:pumpdump` | new | Cinematic cue; the event's `rate` scales pitch. Shill burst. Fallback `pillarCrumble`. |
| `bossCinematicCue.oink` | `sfx_cine_oink` | sfx / boss | 2 | no | 2d | 88 | `boss:pumpdump` | new | Cinematic cue; the event's `rate` scales pitch. Shill burst. Fallback `pigOink`. |
| `bossCinematicCue.hop` | `sfx_cine_hop` | sfx / boss | 2 | no | 2d | 88 | `boss:pumpdump` | new | Cinematic cue; the event's `rate` scales pitch. Tantrum hops, rate rising 0.12 each. Fallback `pillarHit`. |
| `arenaShift.pool.pumpdump` | `sfx_boss_pumpdump_liquidation_pit_loop` | sfx / world | 1 | yes | 3d | 30 | `boss:pumpdump` | new | Liquidation Pits (stage 2). |
| `ventErupt.pumpdump` | `sfx_boss_pumpdump_gas_vent_erupt` | sfx / world | 1 | no | 3d | 65 | `boss:pumpdump` | new | Gas Fees vents (stage 3). Fallback `fireRoar`. |
| `arena.mover.moving` | `sfx_boss_pumpdump_block_slide_loop` | sfx / world | 1 | yes | 3d | 30 | `arena:void` | new | The 4 sliding blocks of the `exchange` layout, while `Pillar.moveTo` moves them. |
| `director.boss_p3.bar` | `sfx_pulse_pumpdump` | music | 1 | no | 2d | 60 | `boss:pumpdump` | new | Music-grid pulse in stage 3: one hit on every bar downbeat at −12 dB (SOUND_ARCHITECTURE §7.3). Music bus so it follows the music's ducking and filters. |

## Boss: Broccoli Head

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `roundIntro.boss.broccoli` | `sting_boss_broccoli_intro` | music | 1 | no | 2d | 95 | `boss:broccoli` | new | SFX model (too short for the music model). SFX model, 3 s. Music dips to −18 dB; theme enters on `roundStart`. |
| `bossCinematic.start.broccoli` | `sfx_boss_broccoli_transform_riser` | sfx / boss | 1 | no | 2d | 90 | `boss:broccoli` | new | Music ducks to about 15 % under it. Headless `bossEvolve`: riser + burst. Fallback `bossRise`. |
| `bossCinematic.burst.broccoli`<br>`bossCinematic.falseBurst.broccoli` | `sfx_boss_broccoli_transform_burst` | sfx / boss | 1 | no | 2d | 90 | `boss:broccoli` | new | Stage-3 false burst plays it at −8 dB, rate 1.1. Fallback `bossRoar`. |
| `bossCinematic.slam.broccoli` | `sfx_boss_broccoli_transform_slam` | sfx / boss | 1 | no | 2d | 90 | `boss:broccoli` | new | Fallback `bossSlam`. |
| `ko.boss.broccoli` | `sfx_boss_broccoli_death` | sfx / boss | 1 | no | 3d | 95 | `boss:broccoli` | new | The final KO, after `sting_ko_hit`; battle music stops at the KO. Fallback `bossSlam`. |
| `bossPower.cast.broccoli.barrage` | `sfx_boss_broccoli_floret_mortar_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:broccoli` | new | Floret Mortar, 1.0 s warning per circle. Fallback `blastCharge`. |
| `bossPower.fire.broccoli.barrage` | `sfx_boss_broccoli_floret_mortar_impact` | sfx / boss | 3 | no | 3d | 85 | `boss:broccoli` | new | ×8 landings. Fallback `veggieCrunch`. |
| `bossPower.cast.broccoli.cloud` | `sfx_boss_broccoli_hotbox_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:broccoli` | new | Hotbox, 0.95 s warning; music low-passes ("smoked out"). Fallback `vapePuff`. |
| `bossPower.fire.broccoli.cloud` | `sfx_boss_broccoli_hotbox_fire` | sfx / boss | 1 | no | 3d | 85 | `boss:broccoli` | new | Fallback `vapePuff`. |
| `bossPower.hazard.broccoli.cloud` | `sfx_boss_broccoli_hotbox_loop` | sfx / boss | 1 | yes | 3d | 60 | `boss:broccoli` | new | For the cloud's 6 s life. |
| `bossPower.cast.broccoli.cone` | `sfx_boss_broccoli_big_exhale_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:broccoli` | new | Big Exhale, 1.05 s warning. Fallback `blastCharge`. |
| `bossPower.fire.broccoli.cone` | `sfx_boss_broccoli_big_exhale_fire` | sfx / boss | 1 | no | 3d | 85 | `boss:broccoli` | new | Knockback 9; ducks music −4 dB. Fallback `blastCast`. |
| `volley.broccoli` | `sfx_boss_broccoli_volley` | sfx / boss | 1 | no | 3d | 85 | `boss:broccoli` | new | Floret Spray (stage 3). |
| `bossCinematicCue.inhale` | `sfx_cine_inhale` | sfx / boss | 1 | no | 2d | 88 | `boss:broccoli` | new | Cinematic cue; the event's `rate` scales pitch. Vape start. Fallback `vapePuff`. |
| `bossCinematicCue.exhale` | `sfx_cine_exhale` | sfx / boss | 1 | no | 2d | 88 | `boss:broccoli` | new | Cinematic cue; the event's `rate` scales pitch. Vape burst. Fallback `vapePuff`. |
| `bossCinematicCue.crunch` | `sfx_cine_crunch` | sfx / boss | 2 | no | 2d | 88 | `boss:broccoli` | new | Cinematic cue; the event's `rate` scales pitch. Vape burst. Fallback `veggieCrunch`. |
| `arenaShift.pool.broccoli` | `sfx_boss_broccoli_toxic_runoff_loop` | sfx / world | 1 | yes | 3d | 30 | `boss:broccoli` | new | Toxic Runoff (stage 2). |
| `ventErupt.broccoli` | `sfx_boss_broccoli_sewer_steam_erupt` | sfx / world | 1 | no | 3d | 65 | `boss:broccoli` | new | Sewer Steam (stage 3). Fallback `fireRoar`. |
| `director.boss_p3.bar` | `sfx_pulse_broccoli` | music | 1 | no | 2d | 60 | `boss:broccoli` | new | Music-grid pulse in stage 3: one hit on every bar downbeat at −12 dB (SOUND_ARCHITECTURE §7.3). Music bus so it follows the music's ducking and filters. |

## Boss: Glowie

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `roundIntro.boss.agent` | `sting_boss_agent_intro` | music | 1 | no | 2d | 95 | `boss:agent` | new | SFX model (too short for the music model). SFX model, 3 s. Music dips to −18 dB; theme enters on `roundStart`. |
| `bossCinematic.start.agent` | `sfx_boss_agent_transform_riser` | sfx / boss | 1 | no | 2d | 90 | `boss:agent` | new | Music ducks to about 15 % under it. Headless `bossEvolve`: riser + burst. Fallback `bossRise`. |
| `bossCinematic.burst.agent`<br>`bossCinematic.falseBurst.agent` | `sfx_boss_agent_transform_burst` | sfx / boss | 1 | no | 2d | 90 | `boss:agent` | new | Stage-3 false burst plays it at −8 dB, rate 1.1. Fallback `bossRoar`. |
| `bossCinematic.slam.agent` | `sfx_boss_agent_transform_slam` | sfx / boss | 1 | no | 2d | 90 | `boss:agent` | new | Fallback `bossSlam`. |
| `ko.boss.agent` | `sfx_boss_agent_death` | sfx / boss | 1 | no | 3d | 95 | `boss:agent` | new | The final KO, after `sting_ko_hit`; battle music stops at the KO. Fallback `bossSlam`. |
| `bossPower.cast.agent.strike` | `sfx_boss_agent_drone_strike_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:agent` | new | Drone Strike; panner follows the reticle for the 1.8 s track. Fallback `lockBeep`. |
| `bossPower.lock.agent.strike` | `sfx_boss_agent_drone_strike_lock` | sfx / boss | 1 | no | 3d | 85 | `boss:agent` | new | 0.75 s to impact. Fallback `lockBeep`. |
| `bossPower.fire.agent.strike` | `sfx_boss_agent_drone_strike_impact` | sfx / boss | 1 | no | 3d | 85 | `boss:agent` | new | Fallback `blastExplode`. |
| `bossPower.cast.agent.flash` | `sfx_boss_agent_flashbang_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:agent` | new | Flashbang, 1.15 s warning; look away. Fallback `grenadeThump`. |
| `bossPower.fire.agent.flash` | `sfx_boss_agent_flashbang_fire` | sfx / boss | 1 | no | 3d | 85 | `boss:agent` | new | If the player is blinded, low-pass everything to 800 Hz for the 1.6 s stun. Fallback `stunHit`. |
| `bossPower.cast.agent.sweep` | `sfx_boss_agent_suppressing_fire_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:agent` | new | Suppressing Fire, 0.95 s warning. Fallback `stunCharge`. |
| `bossPower.fire.agent.sweep` | `sfx_boss_agent_suppressing_fire_fire` | sfx / boss | 1 | no | 3d | 85 | `boss:agent` | new | 240° over 1.6 s; panner follows the sweep. Fallback `gunshot`. |
| `volley.agent` | `sfx_boss_agent_volley` | sfx / boss | 1 | no | 3d | 85 | `boss:agent` | new | Burst Fire (stage 2) and Full Auto (stage 3); the shots are bullet skin launches. |
| `bossCinematicCue.glitch` | `sfx_cine_glitch` | sfx / boss | 2 | no | 2d | 88 | `boss:agent` | new | Cinematic cue; the event's `rate` scales pitch. Glitch start and burst. Fallback `stunBeam`. |
| `bossCinematicCue.beep` | `sfx_cine_beep` | sfx / boss | 1 | no | 2d | 88 | `boss:agent` | new | Cinematic cue; the event's `rate` scales pitch. Target-lock beeps rising 0.9 → 1.5. Fallback `lockBeep`. |
| `bossCinematicCue.gunfire` | `sfx_cine_gunfire` | sfx / boss | 3 | no | 2d | 88 | `boss:agent` | new | Cinematic cue; the event's `rate` scales pitch. 10 or 16 shots. Fallback `gunshot`. |
| `bossCinematicCue.casing` | `sfx_cine_casing` | sfx / boss | 2 | no | 2d | 88 | `boss:agent` | new | Cinematic cue; the event's `rate` scales pitch. Glitch slam. Fallback `pillarHit`. |
| `arenaShift.pool.agent` | `sfx_boss_agent_live_wires_loop` | sfx / world | 1 | yes | 3d | 30 | `boss:agent` | new | Live Wires (stage 2). |
| `ventErupt.agent` | `sfx_boss_agent_server_meltdown_erupt` | sfx / world | 1 | no | 3d | 65 | `boss:agent` | new | Server Meltdown (stage 3). Fallback `fireRoar`. |
| `director.boss_p3.bar` | `sfx_pulse_agent` | music | 1 | no | 2d | 60 | `boss:agent` | new | Music-grid pulse in stage 3: one hit on every bar downbeat at −12 dB (SOUND_ARCHITECTURE §7.3). Music bus so it follows the music's ducking and filters. |

## Boss: Tinubu

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `roundIntro.boss.tinubu` | `sting_boss_tinubu_intro` | music | 1 | no | 2d | 95 | `boss:tinubu` | new | SFX model (too short for the music model). SFX model, 3 s. Music dips to −18 dB; theme enters on `roundStart`. |
| `bossCinematic.start.tinubu` | `sfx_boss_tinubu_transform_riser` | sfx / boss | 1 | no | 2d | 90 | `boss:tinubu` | new | Music ducks to about 15 % under it. Headless `bossEvolve`: riser + burst. Fallback `bossRise`. |
| `bossCinematic.burst.tinubu`<br>`bossCinematic.falseBurst.tinubu` | `sfx_boss_tinubu_transform_burst` | sfx / boss | 1 | no | 2d | 90 | `boss:tinubu` | new | Stage-3 false burst plays it at −8 dB, rate 1.1. Fallback `bossRoar`. |
| `bossCinematic.slam.tinubu` | `sfx_boss_tinubu_transform_slam` | sfx / boss | 1 | no | 2d | 90 | `boss:tinubu` | new | Fallback `bossSlam`. |
| `ko.boss.tinubu` | `sfx_boss_tinubu_death` | sfx / boss | 1 | no | 3d | 95 | `boss:tinubu` | new | The final KO, after `sting_ko_hit`; battle music stops at the KO. Fallback `bossSlam`. |
| `bossPower.cast.tinubu.march` | `sfx_boss_tinubu_hellfire_pillars_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:tinubu` | new | Hellfire Pillars, 0.85 s warning. Fallback `stunCharge`. |
| `bossPower.fire.tinubu.march` | `sfx_boss_tinubu_hellfire_pillars_fire` | sfx / boss | 3 | no | 3d | 85 | `boss:tinubu` | new | ×8 steps 0.12 s apart. Fallback `blastExplode`. |
| `bossPower.cast.tinubu.seekers` | `sfx_boss_tinubu_infection_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:tinubu` | new | Infection (4 skull seekers that drain mana). Fallback `phoneBlip`. |
| `infected.player` | `sfx_boss_tinubu_infection_drain` | sfx / boss | 1 | no | 2d | 85 | `boss:tinubu` | new | Needs the sim `infected` translated; also ends a golden-ticket boost. |
| `bossPower.end.tinubu.seekers` | `sfx_boss_tinubu_infection_end` | sfx / boss | 1 | no | 3d | 85 | `boss:tinubu` | new | Fallback `boltHit`. |
| `bossPower.cast.tinubu.rings` | `sfx_boss_tinubu_inferno_rings_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:tinubu` | new | Inferno Rings, 0.85 s warning. Fallback `ultCharge`. |
| `bossPower.fire.tinubu.rings` | `sfx_boss_tinubu_inferno_rings_fire` | sfx / boss | 2 | no | 3d | 85 | `boss:tinubu` | new | ×3 rings, 0.6 s apart. Fallback `ultWave`. |
| `bossPower.cast.tinubu.barrage` | `sfx_boss_tinubu_meteor_rain_tell` | sfx / boss | 1 | no | 3d | 85 | `boss:tinubu` | new | Meteor Rain, 0.95 s warning per circle. Fallback `blastCharge`. |
| `bossPower.fire.tinubu.barrage` | `sfx_boss_tinubu_meteor_rain_impact` | sfx / boss | 3 | no | 3d | 85 | `boss:tinubu` | new | ×10 landings. Fallback `blastExplode`. |
| `volley.tinubu` | `sfx_boss_tinubu_volley` | sfx / boss | 1 | no | 3d | 85 | `boss:tinubu` | new | Hellfire (stage 2) and Inferno (stage 3) volleys from the mouth. |
| `bossCinematicCue.fire` | `sfx_cine_fire` | sfx / boss | 2 | no | 2d | 88 | `boss:tinubu` | new | Cinematic cue; the event's `rate` scales pitch. Hellfire start, breaths (~0.55 s apart), slam. Fallback `fireRoar`. |
| `bossCinematicCue.roar` | `sfx_cine_roar` | sfx / boss | 1 | no | 2d | 88 | `boss:tinubu` | new | Cinematic cue; the event's `rate` scales pitch. Hellfire burst. Fallback `breathRoar`. |
| `arenaShift.pool.tinubu` | `sfx_boss_tinubu_magma_loop` | sfx / world | 1 | yes | 3d | 30 | `boss:tinubu` | new | Magma Fissures (stage 2). |
| `ventErupt.tinubu` | `sfx_boss_tinubu_eruption_erupt` | sfx / world | 1 | no | 3d | 65 | `boss:tinubu` | new | Eruptions (stage 3). Fallback `fireRoar`. |
| `director.boss_p3.bar` | `sfx_pulse_tinubu` | music | 1 | no | 2d | 60 | `boss:tinubu` | new | Music-grid pulse in stage 3: one hit on every bar downbeat at −12 dB (SOUND_ARCHITECTURE §7.3). Music bus so it follows the music's ducking and filters. |

## Boss generic: per-kind power fallbacks, shared beats and cues

| Trigger(s) | Sound id | Bus / group | Var | Loop | 3D/2D | Prio | Scope | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `bossPower.cast.*.strike` | `sfx_power_strike_tell` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback tell for any `strike` power without its own. Fallback `lockBeep`. |
| `bossPower.fire.*.strike` | `sfx_power_strike_fire` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback per piece for `strike`. Fallback `blastExplode`. |
| `bossPower.lock.*.strike` | `sfx_power_strike_lock` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback lock. Fallback `lockBeep`. |
| `bossPower.cast.*.barrage` | `sfx_power_barrage_tell` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback tell for any `barrage` power without its own. Fallback `blastCharge`. |
| `bossPower.fire.*.barrage` | `sfx_power_barrage_fire` | sfx / boss | 2 | no | 3d | 82 | `match` | new | Fallback per piece for `barrage`. Fallback `blastExplode`. |
| `bossPower.cast.*.march` | `sfx_power_march_tell` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback tell for any `march` power without its own. Fallback `stunCharge`. |
| `bossPower.fire.*.march` | `sfx_power_march_fire` | sfx / boss | 2 | no | 3d | 82 | `match` | new | Fallback per piece for `march`. Fallback `blastExplode`. |
| `bossPower.cast.*.rings` | `sfx_power_rings_tell` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback tell for any `rings` power without its own. Fallback `ultCharge`. |
| `bossPower.fire.*.rings` | `sfx_power_rings_fire` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback per piece for `rings`. Fallback `ultWave`. |
| `bossPower.cast.*.sweep` | `sfx_power_sweep_tell` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback tell for any `sweep` power without its own. Fallback `stunCharge`. |
| `bossPower.fire.*.sweep` | `sfx_power_sweep_fire` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback per piece for `sweep`. Fallback `stunBeam`. |
| `bossPower.cast.*.cone` | `sfx_power_cone_tell` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback tell for any `cone` power without its own. Fallback `blastCharge`. |
| `bossPower.fire.*.cone` | `sfx_power_cone_fire` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback per piece for `cone`. Fallback `blastCast`. |
| `bossPower.cast.*.seekers` | `sfx_power_seekers_tell` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback tell for any `seekers` power without its own. Fire = a seeker launching (its skin launch plays too). Fallback `phoneBlip`. |
| `bossPower.fire.*.seekers` | `sfx_power_seekers_fire` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback per piece for `seekers`. Fallback `boltHit`. |
| `bossPower.end.*.seekers` | `sfx_power_seekers_end` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback end of a seeker. Fallback `boltHit`. |
| `bossPower.cast.*.flash` | `sfx_power_flash_tell` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback tell for any `flash` power without its own. Fallback `grenadeThump`. |
| `bossPower.fire.*.flash` | `sfx_power_flash_fire` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback per piece for `flash`. Fallback `stunHit`. |
| `bossPower.cast.*.cloud` | `sfx_power_cloud_tell` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback tell for any `cloud` power without its own. Fallback `vapePuff`. |
| `bossPower.fire.*.cloud` | `sfx_power_cloud_fire` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback per piece for `cloud`. Fallback `vapePuff`. |
| `bossCinematic.start`<br>`bossEvolve` | `sfx_boss_transform_riser` | sfx / boss | 1 | no | 2d | 90 | `match` | new | Fallback for a boss without its own riser; also headless `bossEvolve`. Fallback `bossRise`. |
| `bossCinematic.burst`<br>`bossEvolve` | `sfx_boss_transform_burst` | sfx / boss | 1 | no | 2d | 90 | `match` | new | Fallback burst. Fallback `bossRoar`. |
| `bossCinematic.slam`<br>`roundIntro.boss` | `sfx_boss_transform_slam` | sfx / boss | 1 | no | 2d | 90 | `match` | new | Fallback slam; also the deep impact under a boss intro sting. Fallback `bossSlam`. |
| `ko.boss` | `sfx_boss_death` | sfx / boss | 1 | no | 3d | 95 | `match` | new | Fallback boss death. Fallback `bossSlam`. |
| `volley.*` | `sfx_boss_volley_tell` | sfx / boss | 1 | no | 3d | 82 | `match` | new | Fallback for a volley without its own sound. |
| `bossCinematicCue.whoosh` | `sfx_cine_whoosh` | sfx / boss | 2 | no | 2d | 88 | `match` | new | Shared cue: bazaar start and burst, tantrum burst. Scope `match` because two bosses use it. Fallback `carpetWhoosh`. |
| `bossCinematicCue.thud` | `sfx_cine_thud` | sfx / boss | 2 | no | 2d | 88 | `match` | new | Shared cue: every style's slam. Fallback `pillarHit`. |
| `director.boss_p3.bar` | `sfx_pulse_hit` | music | 1 | no | 2d | 60 | `match` | new | Fallback pulse for a boss without its own. Music-grid pulse in stage 3: one hit on every bar downbeat at −12 dB (SOUND_ARCHITECTURE §7.3). |

## Legacy keys: removed and merged

All 54 legacy `SoundKey`s (src/assets/manifest.ts) and the new id each one becomes. This is the alias table:
`audio.play('<legacyKey>')` keeps working (the nightly QA in `src/qa/skinScenarios.ts` calls it) and resolves to
the first id listed. The legacy file stays the fallback until the new one exists.

| Legacy key | New id(s) | Note |
|---|---|---|
| `countdown` | `sting_countdown_tick` |  |
| `roundStart` | `sting_countdown_go` |  |
| `roundWin` | `sting_round_won` |  |
| `roundLose` | `sting_round_lost` |  |
| `victory` | `sting_victory` |  |
| `defeat` | `sting_defeat` |  |
| `uiHover` | `ui_hover` |  |
| `uiClick` | `ui_click` | also `ui_back`, `ui_toggle_on`, `ui_toggle_off` |
| `spellLearned` | `sting_spell_learned` | also `sfx_reward_reveal_whoosh`, `sfx_reward_reveal_impact` |
| `boltCast` | `sfx_staff_sproto_cast` | also `sfx_staff_momentum_cast`, `sfx_staff_moonward_cast`, `sfx_staff_nobu_cast`, `sfx_staff_fighters_might_cast`, `sfx_staff_alien_ray_cast`, `sfx_staff_fighter_cast` |
| `boltHit` | `sfx_bolt_impact_wizard` |  |
| `fizzle` | `sfx_bolt_fizzle` | also `sfx_bolt_timeout` |
| `blastCharge` | `sfx_blast_windup` |  |
| `blastCast` | `sfx_blast_cast` |  |
| `blastExplode` | `sfx_blast_explode` |  |
| `shieldUp` | `sfx_shield_up` |  |
| `shieldBlock` | `sfx_shield_block` | also `sfx_shield_block_heavy`, `sfx_shield_block_beam` |
| `shieldPerfect` | `sfx_shield_perfect` |  |
| `stunCharge` | `sfx_stun_windup` |  |
| `stunBeam` | `sfx_stun_beam` |  |
| `stunHit` | `sfx_stun_hit` |  |
| `ultReady` | `sfx_ult_ready` |  |
| `ultCharge` | `sfx_ult_windup` |  |
| `ultWave` | `sfx_ult_release` |  |
| `clash` | `sfx_spell_clash` | also `sfx_spell_clash_heavy` |
| `dodge` | `sfx_dodge_roll` |  |
| `gunshot` | `sfx_skin_bullet_launch` | also `sfx_staff_shooter_cast` |
| `grenadeThump` | `sfx_skin_grenade_launch` |  |
| `rugWhoosh` | `sfx_skin_rugroll_launch` | also `sfx_skin_carpet_launch` |
| `phoneBlip` | `sfx_skin_phone_launch` |  |
| `pigOink` | `sfx_skin_pig_launch` |  |
| `veggieCrunch` | `sfx_skin_floret_launch` | also `sfx_skin_broccoli_launch` |
| `fireRoar` | `sfx_skin_hellfire_launch` | also `sfx_skin_skull_launch` |
| `hurt` | `sfx_wizard_hurt` | also `sfx_opponent_hurt` |
| `noMana` | `sfx_wizard_no_mana` |  |
| `pillarHit` | `sfx_cover_hit` | also `sfx_bolt_impact_cover`, `sfx_wizard_land_light` |
| `pillarCrumble` | `sfx_cover_crumble` | also `sfx_cover_glass_shatter` |
| `fireBurn` | `sfx_wizard_burn` |  |
| `fireLoop` | `sfx_fire_ring_loop` | also `amb_moonlit`, `amb_desert`, `amb_void`, `amb_city`, `amb_office`, `amb_volcano` |
| `ticketSpawn` | `sfx_ticket_spawn` |  |
| `ticketPickup` | `sfx_ticket_pickup` |  |
| `ticketExpire` | `sfx_ticket_expire` | also `sfx_lifepack_expire`, `sfx_mana_boost_end` |
| `lifePackSpawn` | `sfx_lifepack_spawn` |  |
| `lifePackPickup` | `sfx_lifepack_pickup` | also `sfx_phase_potion`, `sfx_spring_heal` |
| `carpetWhoosh` | `sfx_reward_carpet_summon` |  |
| `pumpCoin` | `sfx_reward_pump_start` |  |
| `vapePuff` | `sfx_reward_vape_drop` |  |
| `lockBeep` | `sfx_reward_lockon_on` | also `sfx_reward_lockon_beep` |
| `breathRoar` | `sfx_reward_breath_start` |  |
| `musicMenu` | `mus_menu` |  |
| `musicBattle` | `mus_duel_moonlit` | also `mus_boss_*_base`, `mus_boss_*_intense` |
| `bossRise` | `sfx_boss_transform_riser` | also `sfx_boss_<id>_transform_riser` |
| `bossRoar` | `sfx_boss_transform_burst` | also `sfx_boss_<id>_transform_burst` |
| `bossSlam` | `sfx_boss_transform_slam` | also `sfx_boss_<id>_transform_slam` |

## Left silent on purpose

| Event / moment | Why |
|---|---|
| `bossStage` | Carries no moment of its own; `bossEvolve` / `bossCinematic` beats sound the change. |
| `callout` (BLOCK, PERFECT!, DODGE, COVER, STUNNED...) | Each callout's source event already sounds; a second sound would double it. COVER uses `sfx_cover_hit` from the power hitting cover. |
| `bossCinematic` `end` beat | The camera has already returned and `resume` played `sting_countdown_go`. |
| Sprint start / stop | No event; footsteps get +2 dB while sprinting instead. |
| Shield hold loop | The bubble lasts 0.8 s; `sfx_shield_up`'s hum tail covers it. |
| Pressing a spell on cooldown | No event, and a sound per press would spam; the HUD sweep shows it. |
| Victory pose / celebrate | `sting_victory` plays at the same time. |
| Online `state`, `start`, `acceptEnd`, `rejoin` | Plain state changes; `found`, `peer`, `cancel` and `rematch` sound through `ui_match_found` / `ui_toast`. |
| Boss and wizard voice barks, hurt grunts, story lines | No voice bus this pass; quips get `ui_quip_blip`. The HUD quip slots are ready for VO later. |
| `grove` and `glacier` themes | Unused in shipping modes (URL flag only); no beds generated. |
| Sliding cover outside the void arena | Only the `exchange` layout has movers; `sfx_boss_pumpdump_block_slide_loop` covers it. |
| Ticket expiry by fire, distinct sound | `sfx_ticket_expire` + `sfx_wizard_burn` at −8 dB instead of a new id. |
