# Audio QA 02: gameplay, animation and UI events

What in Sproto Duel should make a sound, which of those already do, and what hooks are missing.
Read-only audit of the source at `9d1f9e6` (main). No source was changed. Line numbers are from
that commit.

## 1. How events reach audio

```
src/sim-core (deterministic, fixed point)          SimEvents.push(type, w, s, n, o, x, y, z, f)
        │  world.events.take() every fixed tick
        ▼
src/core/SimDriver.ts  event()  (lines 246-538)    translates SimEvent -> GameEvents, plays FX inline
        │  events.emit(name, payload)
        ▼
src/core/events.ts  `events` (Emitter<GameEvents>)  ◄── also: ProjectileSkins, BossStages,
        │                                               BossCinematic, transformStyles (client-only)
        ├─► src/audio/AudioManager.ts bind()  (lines 245-379)   the only sound mapping
        ├─► HUD, Game popups, FX, Gamepad rumble, StoryDirector, Tutorial, AI ...
        └─► online host: recorded (src/net/events.ts NET_EVENTS whitelist) and re-emitted on the guest
```

- **Which path is live.** `Game.useSim = true` (src/core/Game.ts:190). Quick Duel, Boss Gauntlet,
  Local Versus, Practice and the online host all run on `src/sim-core` through `SimDriver`.
  While `game.sim` is set, `SpellSystem.update`, `Wizard.updateMovement`, `Match.update` and the
  legacy arena code do **not** run (SimDriver.ts:1-10, Match.ts:296-305). So the emitters that
  actually fire in play are `SimDriver.ts` plus a few client-only presenters. The legacy emitters in
  `SpellSystem.ts`, `Wizard.ts`, `Match.ts`, `Pillar.ts`, `FireRing.ts`, `GoldenTickets.ts`,
  `LifePacks.ts`, `ArenaShifts.ts`, `RewardSpells.ts`, `BossPowers.ts` only run in QA sandboxes and
  legacy tools (`useSim = false`). Both are listed below; audio work should key off the bus, which
  both feed identically.
- **Online guest (replica).** Runs no gameplay. The host records the 32 whitelisted events in
  `NET_EVENTS` (src/net/events.ts:17-49), ships them with each snapshot (every 2 ticks,
  `CONFIG.net.snapEveryTicks`), and `EventPlayer.play` re-emits them on the guest's bus
  (OnlineController.ts:130, :194). Anything not in the whitelist (blink, volley, all boss, reward,
  life-pack and arena-shift events, fightCap) never reaches a guest; that is fine today because
  online uses even rules (no bosses, no reward spells, staff gameplay stripped).
- **Muting.** `AudioManager.gameplayMuted` drops every bus sound (set for the menu's attract duel,
  App.ts:1503, and results, App.ts:1727). `setPaused(true)` pauses/stops all effects
  (App.ts:1391, :1431).
- **"Player".** `isPlayer(w) = w === game.player`. In Local Versus split screen P2 is not
  `game.player`, so P2's noMana / ultReady / pickups are silent and a P2 win plays `defeat`.

## 2. Every bus event (src/core/events.ts:15-122)

Legend: **Sim source** = where sim-core pushes it; **Live emitter** = the `events.emit` that fires
in a real match; **Legacy** = the non-sim emitter (QA / `useSim=false`); **Net** = replicated to an
online guest; **Sound** = what `AudioManager.bind` plays today (`AudioManager.ts:<line>`).

| # | Event | Payload | Sim source | Live emitter | Legacy emitter | Net | Sound today | Gap |
|---|---|---|---|---|---|---|---|---|
| 1 | `cast` | `{wizard, spell: SpellId, pos}` | spells.ts:466 bolt/volley, :552 blast, :568 shield, :583 stun, :688 ult | SimDriver.ts:272 | SpellSystem.ts:350, 446, 463, 479, 593 | yes | :254 `boltCast` / `blastCast` / `shieldUp` / `stunBeam` / `ultWave` (ult non-positional); skipped when bolt/blast is an object skin | Same `boltCast` for all 8 staffs; enemy ult not positional; no distinct "volley shot" |
| 2 | `skinLaunch` | `{wizard, kind: 'bolt'\|'blast', skin, pos}` | (client) | ProjectileSkins.ts:488 (from `Projectile.refreshLook` on first look, so it fires under the sim and on a replica too) | same | yes | :261 per-skin table `SKIN_SOUNDS` (:29-41), de-duplicated within `CONFIG.audio.skinLaunchGap` 35 ms | Covered |
| 3 | `castStart` | `{wizard, spell, pos}` | spells.ts:386 | SimDriver.ts:276 | SpellSystem.ts:290 | yes | :250 `blastCharge` / `stunCharge` / `ultCharge` (positional) | One-shot, never stopped: keeps playing if the windup is cancelled (see §8) |
| 4 | `damage` | `{target, source, amount, point, kind: DamageKind}` | spells.ts:1055 (immune, amount 0), :1066 | SimDriver.ts:279 | SpellSystem.ts:990, 1002 | yes | :273 `scorch` -> `fireBurn`; `fire` -> none (burn covers it); everything else -> `hurt` (player 1.0, others 0.7, breath ×0.6) | `hurt` also plays for **amount 0** (IMMUNE / evolving boss); no "hit confirm" vs "I got hurt" split; same sound for toxic, pool, vent, power, ram, trail, splash |
| 5 | `impact` | `{pos, spell, surface: 'wizard'\|'pillar'\|'floor'\|'wall'}` | spells.ts:652 stun, :855 blast, :862/:865/:867 bolt | SimDriver.ts:305 | SpellSystem.ts:742, 755, 760, 763 | yes | :269 bolt only: wizard `boltHit`, pillar `pillarHit`, floor/wall `fizzle` | Blast impact relies on `explosion`; stun impact silent (only `stunned` sounds, so a stun that lands on a stun-immune target is silent); no surface/material variation per arena theme |
| 6 | `explosion` | `{pos, radius, owner}` | spells.ts:921 | SimDriver.ts:316 | SpellSystem.ts:810 | yes | :277 `blastExplode` | Same for a direct hit, a shield-eaten blast and a timed-out blast (`e.s === 'hit'` is not passed on) |
| 7 | `shieldUp` | `{wizard}` | spells.ts:567 | SimDriver.ts:320 | SpellSystem.ts:462 | yes | none bound (the paired `cast` shield plays `shieldUp`) | Covered via `cast`; no shield-down / expiry event |
| 8 | `block` | `{wizard, pos, perfect, spell}` | spells.ts:634 stun, :781 projectile, :901 blast splash, :1021 ult; powers.ts:716, :779 (`spell` = `'power'`) | SimDriver.ts:326 | SpellSystem.ts:528, 669, 790, 946; BossPowers.ts:661 | yes | :278 `shieldPerfect` (exact pitch) or `shieldBlock` | No distinction reflect vs deflect vs absorb; sim's separate `perfect` event (spells.ts:836) is FX only |
| 9 | `clash` | `{pos, winner: SpellId\|null}` | spells.ts:968, :999 (ult wave vs projectile) | SimDriver.ts:342 | SpellSystem.ts:864 | yes | :279 `clash` | `winner` unused (could vary) |
| 10 | `dodge` | `{wizard}` | wizard.ts:699 (blink), :729 (roll) | SimDriver.ts:355 | Wizard.ts:603, 648 | yes | :280 `dodge` | Covered; no roll-end / skid |
| 11 | `blink` | `{wizard, color, width, dps, life}` | wizard.ts:700 | SimDriver.ts:358 | Wizard.ts:604 | **no** | none (the paired `dodge` plays) | Momentum Staff Blink Dash sounds like a plain roll; trail has no sizzle |
| 12 | `dodgeEvade` | `{wizard, pos}` | spells.ts:847, :897; `evaded` spells.ts:1010, powers.ts:775, :834; `lookedAway` powers.ts:597 | SimDriver.ts:363, 368, 481 | SpellSystem.ts:516, 732, 784, 931; BossPowers.ts:506, 655, 716 | yes | none | Missing "whiff / near-miss" sound (DODGE, EVADED, LOOKED AWAY callouts are silent) |
| 13 | `jump` | `{wizard, pos}` (feet) | wizard.ts:741 (leap off carpet), :749 | SimDriver.ts:374 | Wizard.ts:660, 669 | yes | :282 `dodge` at rate 1.45, vol 0.45 (stand-in) | No dedicated jump / grunt |
| 14 | `land` | `{wizard, pos, speed}` | wizard.ts:963 | SimDriver.ts:377 | Wizard.ts:844 | yes | :283 `pillarHit` at rate 0.75, vol by speed (stand-in) | No dedicated land; no surface variation |
| 15 | `stunned` | `{wizard}` | spells.ts:653, powers.ts:604 (flashbang) | SimDriver.ts:381 | SpellSystem.ts:552; BossPowers.ts:513 | yes | :284 `stunHit` | No stun loop while frozen / no "thaw" on recovery |
| 16 | `burn` | `{wizard}` | world.ts:565 (fire ring / lava tick) | SimDriver.ts:386 | FireRing.ts:231 | yes | :285 `fireBurn` | Fires every burn tick: fine |
| 17 | `pillarHit` | `{pos}` | spells.ts:876 | SimDriver.ts:391 (also spawns debris) | Pillar.ts:355, 362 | yes | **none bound** | Only bolt-on-pillar sounds (via `impact`); blast / ult-wave / power damage to cover is silent apart from the explosion |
| 18 | `pillarBreak` | `{pos, glass?}` | spells.ts:878 | SimDriver.ts:394 | Pillar.ts:425 | yes | :286 `pillarCrumble` (+ `shieldBlock` for glass) | No settling-debris tail |
| 19 | `ultReady` | `{wizard}` | wizard.ts:587 | SimDriver.ts:397 | Wizard.ts:484 | yes | :361 `ultReady` (player only) | Covered |
| 20 | `noMana` | `{wizard}` | spells.ts:368 (via :381, :412, :530, :558, :574; rewards.ts:144) | SimDriver.ts:402 | SpellSystem.ts:272 | yes | :364 `noMana` (player only) | Held bolt with no mana repeats it every 2 × bolt interval (~0.34 s stock) |
| 21 | `ultWave` | `{wizard, pos}` | spells.ts:689 | SimDriver.ts:408 | SpellSystem.ts:594 | yes | none bound (the paired `cast` ultimate plays `ultWave`) | No travelling wave sound (see §5) |
| 22 | `ko` | `{loser, winner}` | spells.ts:1068 | SimDriver.ts:411 | SpellSystem.ts:1004 | yes | **none** | No KO / death sound (roundEnd follows in the same tick in duels; a duo boss partner falling mid-fight is silent) |
| 23 | `roundIntro` | `{round}` | world.ts:315 | SimDriver.ts:415 | Match.ts:291 | yes | **none** | No "Round N" / "Final Round" / match-point sting |
| 24 | `countdown` | `{value: 3\|2\|1}` | world.ts:582 | SimDriver.ts:418 | Match.ts:315 | yes | :373 `countdown` | Same pitch for 3, 2, 1 |
| 25 | `roundStart` | `{round}` | world.ts:587 | SimDriver.ts:421 | Match.ts:320 | yes | :374 `roundStart` | Covered |
| 26 | `roundEnd` | `{winner, reason: 'ko'\|'time'}` | world.ts:417 | SimDriver.ts:430 | Match.ts:368 | yes | :375 `roundWin` / `roundLose` | Draw silent; `reason: 'time'` ("Time!") has no buzzer |
| 27 | `matchEnd` | `{winner}` | world.ts:432; :468 (forfeit) | SimDriver.ts:434 | Match.ts:379 | yes | :378 `victory` / `defeat` | A **draw** plays `defeat` (`isPlayer(null)` is false); forfeit not distinguished |
| 28 | `suddenDeath` | `{}` | world.ts:607 | SimDriver.ts:437 | Match.ts:338 | yes | **none** | No alarm as the fire ring starts closing (30 s left of 80) |
| 29 | `fightCap` | `{}` | world.ts:598 | SimDriver.ts:440 | Match.ts:330 | no | **none** | Gauntlet "The Fire Closes In" silent |
| 30 | `bossStage` | `{wizard, boss, stage}` | stages.ts:146 (**dropped** by SimDriver: falls to `presentSimEvent`, which is never set) | BossStages.ts:405 (client, `announce()` on evolve / reset) | same | no | none | Fine (bossEvolve/bossCinematic carry the sound) |
| 31 | `bossEvolve` | `{wizard, boss, stage, from, pos}` | stages.ts:125 | BossStages.ts:264 (SimDriver.ts:457 calls `evolveTo`) | same | no | :298 `bossRise` + `blastExplode` only when cinematics are off | Covered |
| 32 | `carpetRam` | `{wizard, target, pos}` | rewards.ts:258 | SimDriver.ts:502 | RewardSpells.ts:186 | no | :337 `pillarHit` + `carpetWhoosh` | Covered |
| 33 | `bossPower` | `{wizard, power, phase: cast\|lock\|fire\|end, pos, hazard}` | powers.ts:845 | SimDriver.ts:471 | BossPowers.ts:720 | no | :314 `POWER_CAST` / `lockBeep` / `POWER_FIRE` / seeker end `boltHit` | No loop for lingering hazards (cloud, sweep, march); `powerHit` (powers.ts:829) is FX only |
| 34 | `volley` | `{wizard, name, count, pos}` | spells.ts:478 | SimDriver.ts:455 | SpellSystem.ts:366 | no | none (each shot's `cast`/`skinLaunch` sounds) | Could have a wind-up / "signature" sting |
| 35 | `callout` | `{pos, text, style}` | rewards.ts:140, 190, 257, 284 (+ SimDriver builds many) | SimDriver.ts:252 helper (BLOCK, PERFECT!, DODGE, EVADED, COVER, STUNNED, NO MANA, NOT CHARGED, LOOKED AWAY, BLINDED, INFECTED, spell names, RAMMED!) | SpellSystem.ts:191; RewardSpells.ts:90, 141, 185, 212; Match.ts:143 ("X is down!") | yes | none | `NOT CHARGED`, `COVER`, `BLINDED`, `INFECTED`, `X is down!` have no sound of their own |
| 36 | `rewardCast` | `{wizard, spell: RewardSpellId, pos}` | rewards.ts:191 | SimDriver.ts:493 | RewardSpells.ts:142 | no | :335 carpet `carpetWhoosh`, pump `pumpCoin`, vape `vapePuff`, lockon `lockBeep`, breath `breathRoar` | One-shots only: no carpet-flight loop, no 2 s breath loop, no Pump/Lock-On active bed |
| 37 | `rewardEnd` | `{wizard, spell}` | rewards.ts:205 vape, :225 breath; wizard.ts:565 carpet | SimDriver.ts:496 | Wizard.ts:582; Arena.ts:464; RewardSpells.ts:154 | no | :341 carpet landing `pillarHit` only | Pump and Lock-On have **no end event** at all |
| 38 | `rewardHeal` | `{wizard, amount}` | rewards.ts:358 | SimDriver.ts:499 | RewardSpells.ts:279 | no | none | Vape-cloud heal tick silent (springHeal has a chime) |
| 39 | `ticketSpawn` | `{id, pos}` | tickets.ts:116 (Tutorial.ts:182 pushes one) | SimDriver.ts:443 | GoldenTickets.ts:363 | yes | :367 `ticketSpawn` | No hover loop on the ticket |
| 40 | `ticketPickup` | `{id, pos, wizard, refreshed}` | tickets.ts:89 | SimDriver.ts:446 | GoldenTickets.ts:287 | yes | :368 `ticketPickup` | `refreshed` unused |
| 41 | `ticketExpire` | `{id, pos, reason}` | tickets.ts:89 | SimDriver.ts:449 | GoldenTickets.ts:295 | yes | :369 `ticketExpire` | `reason` unused (fire could sizzle) |
| 42 | `manaBoostEnd` | `{wizard}` | wizard.ts:637 | SimDriver.ts:452 | Wizard.ts:550 | yes | :370 `ticketExpire` (player only) | Covered |
| 43 | `lifePackSpawn` | `{id, pos, first, left}` | lifepacks.ts:210 | SimDriver.ts:519 | LifePacks.ts:375 | no | :354 `lifePackSpawn` | Covered |
| 44 | `lifePackPickup` | `{id, pos, wizard, healed}` | lifepacks.ts:152 | SimDriver.ts:522 | LifePacks.ts:309 | no | :355 `lifePackPickup` | Covered |
| 45 | `lifePackExpire` | `{id, pos}` | lifepacks.ts:159 | SimDriver.ts:528 | LifePacks.ts:319 | no | :360 `ticketExpire` ×0.8 | Covered |
| 46 | `checkpoint` | `{stage, packs}` | world.ts:269 | SimDriver.ts:533 | none | no | :359 `lifePackSpawn` | Stand-in; deserves its own "second chance" sting |
| 47 | `phasePotion` | `{wizard, healed}` | stages.ts:130 | SimDriver.ts:525 | BossStages.ts:269 | no | :356 `lifePackPickup` (player) | Covered |
| 48 | `arenaShift` | `{stage, shift}` | shifts.ts:105 | SimDriver.ts:506 | ArenaShifts.ts:244 | no | :345 `ultWave` ×0.55 + `pillarHit` ×0.5 | No ambient for pools / spring once they exist |
| 49 | `ventWarn` | `{pos, color}` | shifts.ts:237 | SimDriver.ts:512 | ArenaShifts.ts:343 | no | :349 `stunCharge` ×0.6 | Covered |
| 50 | `ventErupt` | `{pos, color}` | shifts.ts:258 | SimDriver.ts:512 | ArenaShifts.ts:377 | no | :350 `fireRoar` ×0.9 | Covered |
| 51 | `springHeal` | `{wizard, amount, pos}` | shifts.ts:152 | SimDriver.ts:516 | ArenaShifts.ts:223 | no | :351 `lifePackPickup` ×1.5 (player) | Covered |
| 52 | `bossCinematic` | `{wizard, boss, stage, beat}` | (client) | BossCinematic.ts:592 start, :644 count, :652 resume, :846 burst, :881 slam, :1206 end | same | no | :303 `bossRise`, `bossRoar`+`blastExplode`, `bossSlam`, `countdown`, `roundStart` | `end` silent (fine) |
| 53 | `bossCinematicCue` | `{wizard, style, cue: CineCue, rate}` | (client) | transformStyles.ts:326 | same | no | :329 `CINE_CUES` table (:44-62), 17 cues | Covered (all stand-ins reuse other keys) |

Tally: 40 of 53 events have their own handler in `bind()`; 3 more are covered by a paired
event (`shieldUp` and `ultWave` by `cast`, `blink` by `dodge`); 10 have **no sound at all**:
`ko`, `roundIntro`, `suddenDeath`, `fightCap`, `dodgeEvade`, `pillarHit` (only bolt-on-cover
sounds, through `impact`), `volley`, `callout`, `rewardHeal`, `bossStage`.

### Sim events SimDriver drops (never reach the bus)

| Sim event | Pushed at | What SimDriver does | Sound gap |
|---|---|---|---|
| `fizzle` (bolt ran out of life) | spells.ts:703 | small FX only (SimDriver.ts:308) | **Projectile timeout is silent** |
| `perfect` | spells.ts:836 | flash, slow-mo, "PERFECT!" callout (:328) | covered by `block.perfect` |
| `beam` / `beamEnd` (stun beam span) | spells.ts:629-630 | draws the beam (:345-353) | beam end-point (miss on a wall) silent |
| `cover` | powers.ts:815 | "COVER" callout (:370) | silent |
| `notCharged` (Ult pressed early) | spells.ts:374 | "NOT CHARGED" callout (:404) | **silent** (no-mana has a sound, this does not) |
| `powerHit` | powers.ts:829 | hit-stop and shake (:474) | the `damage` hurt covers it |
| `blinded` | powers.ts:605 | callout (:483) | `stunned` covers it |
| `infected` | powers.ts:791 | callout (:486) | silent (no "infection" sting) |
| `bossStage` | stages.ts:146 | default -> `presentSimEvent` (never assigned) | client BossStages re-emits it |

## 3. Spells

### Spell list

| Spell | Id | Type | Windup (`castStart`) | Numbers (CONFIG.spells) |
|---|---|---|---|---|
| Bolt | `bolt` | projectile, held fire | none | speed 52 m/s, life 1.4 s, interval 0.17 s × staff, 5 mana × staff |
| Blast | `blast` | projectile, explodes | 0.16 s | speed 28 m/s, life 2.4 s, cd 3 s, 24 mana; explodes on hit, timeout, or a shield |
| Shield | `shield` | bubble 0.8 s | none | cd 5 s, 12 mana; first 0.2 s = perfect window (reflects, homes back) |
| Stun | `stun` | instant beam (hitscan) | 0.2 s | range 34 m, 1 s stun, cd 8 s, 14 mana |
| Ultimate | `ultimate` | expanding ground wave | 0.3 s | wave 30 m/s to 40 m; needs full ult charge |
| Boss volley | (`cast` spell `bolt`, sim `s='volley'`) | burst of bolts | none | VolleyDef per boss (levels.ts) |
| Reward spells (gauntlet) | `carpet`, `pump`, `vape`, `lockon`, `breath` | buffs / zones / channel | none | rewardCatalog.ts: carpet ride, 6 s +50 % dmg, 6 s smoke cloud with heal, 6 s homing bolts, 2 s fire cone |
| Boss powers | `strike`, `barrage`, `march`, `rings`, `sweep`, `cone`, `seekers`, `flash`, `cloud` | telegraphed hazards | `bossPower` phase `cast` | levels.ts `PowerDef` |
| Blink Dash (Momentum Staff) | not a spell | dash + damaging trail | none | 6 m, 4 s cd, 10 dps trail for 1.5 s |

### Phase matrix (event -> sound)

| Phase | Bolt | Blast | Shield | Stun | Ultimate |
|---|---|---|---|---|---|
| Wind-up / charge | n/a | `castStart` -> `blastCharge` | n/a | `castStart` -> `stunCharge` | `castStart` -> `ultCharge` |
| Windup cancelled (stunned, dodge, shield, round end) | n/a | **no event** (sim sets `cast = null`: spells.ts:394, wizard.ts:540/602/622/696/726, spells.ts:678, world.ts:416); charge sound keeps playing | n/a | same | same |
| Release | `cast` -> `boltCast` (or `skinLaunch`) | `cast` -> `blastCast` (or `skinLaunch`) | `cast` -> `shieldUp` | `cast` -> `stunBeam` | `cast` -> `ultWave` (2D) |
| Travel | **nothing** | **nothing** | bubble hum: **nothing** | instant | wave travel: **nothing** |
| Hit wizard | `impact`(wizard) -> `boltHit`; `damage` -> `hurt` | `explosion` -> `blastExplode`; `damage` -> `hurt` | n/a | `stunned` -> `stunHit` (silent if target cannot be stunned) | `damage` -> `hurt` |
| Hit cover | `impact`(pillar) -> `pillarHit` | `explosion` (+ `pillarHit` unbound) | n/a | beam stops: silent | `pillarHit` unbound: silent |
| Hit floor / wall | `impact` -> `fizzle` | `explosion` | n/a | silent | n/a |
| Timeout | sim `fizzle`: **silent** | `explosion` | expiry: **no event** | n/a | wave ends: no event |
| Blocked (deflect) | `block` -> `shieldBlock` | shield eats it: `block` + `explosion` | n/a | `block` -> `shieldBlock` | `block` -> `shieldBlock` |
| Perfect shield (reflect) | `block.perfect` -> `shieldPerfect` | same | (the shielder's side) | reflected beam: same | n/a (ult is blocked, not reflected) |
| Clash mid-air | `clash` -> `clash` | `clash` | n/a | n/a | `clash` (wave vs projectile) |
| Dodged (i-frames) | `dodgeEvade`: **silent** | same | n/a | `dodgeEvade` silent | `evaded` -> `dodgeEvade` silent |
| No mana | `noMana` (player) | `noMana` | `noMana` | `noMana` | `notCharged`: **silent** |
| On cooldown press | silent (no event; `beginCast` returns false) | same | same | same | same |

### Staffs (src/staff/catalog.ts, CONFIG.staffs at src/config.ts:777-889, sim stats src/sim-core/staffs.ts)

All staffs share the stock bolt **speed (52 m/s), lifetime and hitbox**; only damage, interval,
mana, knockback, look and (Shooter) object skin change. Ranked/online strips gameplay but keeps
colours and the Shooter's missile skin (`equipStaff`, catalog.ts:162-197).

| Id | Name | Bolt label | Gameplay | Look | Bolt sound today |
|---|---|---|---|---|---|
| `duel_staff_sproto` | Sproto Staff (starter) | Bolt | stock | blue `0x46c8ff` | `boltCast` |
| `duel_staff_momentum` | Momentum Staff | Bolt | stock bolt + Blink Dash (Sprint + Dodge) with a damaging trail | cyan `0x3fe6ff` | `boltCast`; blink = roll `dodge` |
| `duel_staff_moonward` | Moonward Staff | COOM Bolt | ×1.5 damage | pale moon `0xcfe3ff` | `boltCast` |
| `duel_staff_nobu` | Nobu Staff | Bark Bolt | knockback 6 (stock 2.4) | cream `0xfff1a8` | `boltCast` (a bark would fit) |
| `duel_staff_fighters_might` | Fighter's Might | Fist Bolt | ×2 damage, ×1.85 interval (sim only) | yellow `0xffd21f` | `boltCast` (a punch would fit) |
| `duel_staff_alien_ray` | Alien Ray Staff | Alien Ray | ×3 damage; bolt drawn ×2.1 and stretched ×2 | green `0x57ff2e` | `boltCast` (a ray zap would fit) |
| `duel_staff_shooter` | Shooter Staff | Missile | ×5.25 damage, ×2 mana; `boltSkin: 'missile'` | orange `0xff942b` | `skinLaunch` missile -> `gunshot` at rate 0.8 |
| `duel_staff_fighter` | Fighter Staff | Bolt | ×2.1 damage, free bolts | cyan `0x56eaff` | `boltCast` |

Per-staff audio needs no new event: `cast.wizard.staff.id` (or `.slug`, `.boltLabel`) is on the
payload, and so is `Projectile.caster.staff` for travel loops.

### Boss object skins (levels.ts, `SKIN_SOUNDS` AudioManager.ts:29-41)

| Boss (id) | Theme | Bolt skin | Blast skin | Reward spell |
|---|---|---|---|---|
| Sahil (`sahil`) | desert | `rugRoll` | `carpet` | Magic Carpet |
| Bitcoin Obama (`obama`) | void | `phone` | `pig` | Pump It |
| Broccoli Head (`broccoli`) | city | `floret` | `broccoli` | Vape Cloud |
| Glowie (`agent`) | office | `bullet` | `grenade` | Lock-On |
| Tinubu (`tinubu`) | volcano | `hellfire` | `skull` | Hellfire Breath |

Launch sounds are all mapped; none has a travel sound and only the pig has an "ended" hook
(`ProjectileSkins.ended`, ProjectileSkins.ts:492, visual puff only).

## 4. Projectiles: simulation, rendering, position access

- **Simulation.** sim-core owns them (`SimSpells.active`, fixed-point). Every tick
  `SimDriver.apply()` (SimDriver.ts:132-159) mirrors them into the client pool
  `game.spells.pool` (`ProjectilePool`, src/spells/Projectile.ts:287) keyed by `netId`
  (= sim projectile id): spawns new ones, releases gone ones, copies `pos`, `prevPos`, `vel`,
  `owner`, `radius`, `reflected`. On an online guest `applyProjectiles`
  (src/net/snapshot.ts:138-178) does the same each frame from extrapolated snapshots
  (OnlineController.ts:249).
- **Rendering.** `SpellSystem.sync` -> `ProjectilePool.sync` -> `Projectile.sync(alpha)` sets
  `p.group.position` = lerp(`prevPos`, `pos`, alpha) (Projectile.ts:270-271). Object skins pose in
  `ProjectileSkins.sync`. Game calls `spells.sync` (Game.ts:758) **before** frame hooks
  (Game.ts:803), so an `onFrame` hook sees this frame's interpolated position.
- **Per-frame access path for a 3D travel loop:**
  `game.spells.pool.active: Projectile[]` -> for each `p`: `p.netId` (stable id; the objects are
  pooled and reused, so key voices by `netId`, never by object), `p.group.position`
  (interpolated world position) or `p.pos` (tick position), `p.vel` (m/s, for Doppler / pitch),
  `p.kind` (`'bolt' | 'blast'`), `p.skin` (`ProjectileSkin`, `'orb'` = plain spell),
  `p.radius` (shrinks after clashes), `p.reflected`.
- **Owner.** `p.owner` is the current owner (changes on a perfect reflect or deflect),
  `p.caster` the original caster (on a replica both start as the snapshot owner).
  Player's projectile: `p.owner === game.player`; opponent's: `p.owner.side !== game.player.side`.
  Staff: `p.caster.staff?.id`.
- **Lifecycle.** No spawn/despawn events exist. A travel-loop system must diff `pool.active` by
  `netId` each frame: new id = start loop, missing id = stop loop (the matching
  `impact` / `explosion` / `clash` / `block` event in the same tick tells why; a timeout has none,
  see `fizzle` above). `pool.releaseAll()` (round reset, `SpellSystem.clear`) drops everything at
  once.
- **Ultimate wave.** Not a projectile: `game.sim.world.spells.waves` (sim, fixed point: `x`, `z`,
  `radius`, `owner.index`) mirrored into `SpellFx` waves by SimDriver.apply (SimDriver.ts:170-187).
- **Stun beam.** Instant; its ends are only in the dropped `beam` / `beamEnd` sim events.
- **Boss hazards.** `game.spells.powers` gets `SimHazardView[]` each tick (`applySim`,
  SimDriver.ts:206-219): `kind`, `x/y/z`, `radius`, `warn`, `life`, `fired`, `vx/vy/vz` (seekers).

## 5. Player and wizard

| Moment | Event / state | Sound today | Notes |
|---|---|---|---|
| Walking / running | `wizard.vel`, `wizard.sprinting`, `wizard.grounded` (applied each tick, SimDriver.ts:266-319) | **none** | No footsteps at all |
| Sprint start / stop | `wizard.sprinting` flips | none | No event |
| Roll | `dodge` | `dodge` | |
| Blink Dash | `blink` (+ `dodge`) | `dodge` | Trail damage `damage.kind = 'trail'` -> `hurt` |
| Jump / leap off carpet | `jump` | `dodge` pitched up | stand-in |
| Landing | `land` (`speed`) | `pillarHit` pitched down | stand-in |
| Hurt | `damage` (target) | `hurt` | also for amount 0 |
| Death / KO | `ko` | **none** | Animator plays `defeat` |
| Low health | none; HUD uses `health / maxHealth < 0.3` (HUD.ts:644, :681) | **none** | No heartbeat / warning |
| Mana empty | `noMana` on a failed cast | `noMana` | No "mana refilled" or boost-start cue beyond ticket pickup |
| Stunned | `stunned`; duration `wizard.stunTime` | `stunHit` | no thaw |
| Burning (fire ring, lava, pools) | `burn` each tick; `wizard.burning` | `fireBurn` | |
| Carpet ride | `rewardCast` carpet, `wizard.flying` / `riding`, `rewardEnd` carpet | whoosh in, thump out | no flight loop |
| Victory pose | `wizard.visual.celebrate` | none | |

**AI (src/enemy/AIController.ts).** Emits nothing; it only listens (`explosion`, `stunned`,
`dodge`, `ultWave`, `dodgeEvade`, `bossStage`, `damage`, `volley`) and drives intents. The sim AI
(src/sim-core/ai.ts) listens to sim events. AI actions therefore sound exactly like the player's.

**Animation (src/wizard/Animator.ts, src/assets/rig.ts).** Rigged looks use a two-layer clip
state machine (`ANIM_SOURCES`: idle, loco, jump, cast, castBig, dodge, hit, stunned, victory,
defeat; clips `WizardClip` in src/assets/manifest.ts:21-23). There are **no clip events or
markers**: the Animator sets every clip time itself (Animator.ts:25-27) and three.js clips carry
no events. Footsteps can still be synced:
- Rigged looks: `Animator.phase` (private, Animator.ts:210) is the normalized 0..1 locomotion
  cycle of the `run` clip, advanced at Animator.ts:649. Foot contacts sit at two fixed phase
  values per cycle (to be measured once per clip). Needs a small hook: a callback or counter
  when `phase` crosses a contact.
- Procedural (non-rigged) looks: `WizardVisual.stepPhase` (private, WizardVisual.ts:286) advances
  one step per π while `moving` (WizardVisual.ts:1346-1348: speed > 0.5, grounded, not dodging,
  not flying). A crossing of each multiple of π is a footstep.
- Either hook is client-only presentation and fires on an online guest too (wizard velocity comes
  from snapshots / prediction).

## 6. Arena

| Thing | Event / state | Sound today | Gap |
|---|---|---|---|
| Cover hit | `pillarHit` (any source) | none bound; bolt hits sound via `impact` | blast/ult/power chip damage silent |
| Cover crumbles | `pillarBreak` (`glass` for see-through) | `pillarCrumble` (+ glass ring) | |
| Debris | `Arena.debris.spawn` on `pillarHit` (SimDriver.ts:390) | none | pebbles could tick |
| Sliding cover (movers) | `Pillar.moveTo` from `sw.arena.obstacles[i].mover` (SimDriver.ts:165) | none | no rail/grind loop; no event |
| Fire ring | `game.arena.fireRadius` each tick; `burn` | global `fireLoop` ambient at 0.18, **not positional**, started on first gesture even in menus (App.ts:526) | no distance to the ring, no swell as it closes |
| Ring closing | `suddenDeath`, `fightCap`, `game.arena.ringCap` | none | alarm missing |
| Golden tickets | `ticketSpawn` / `ticketPickup` / `ticketExpire` / `manaBoostEnd` | all mapped | no hover loop |
| Life packs | `lifePackSpawn` / `Pickup` / `Expire`, `checkpoint`, `phasePotion` | all mapped | |
| Arena shifts | `arenaShift`, `ventWarn`, `ventErupt`, `springHeal`, damage `pool` / `vent` | mapped | no pool bubbling / spring ambience (`game.shifts.applySim` features carry `kind`, `x`, `z`, `r`) |
| Themes | `Arena.applyTheme(id)` (Arena.ts:363); ids `moonlit grove volcano glacier desert void city office` | none | no per-theme ambience bed; one global `musicBattle` |

## 7. Match flow (src/core/Match.ts, src/core/rules.ts, sim src/sim-core/world.ts)

| Beat | Event | Where (sim / legacy) | Sound |
|---|---|---|---|
| Round intro (2.4 s) | `roundIntro` | world.ts:315 / Match.ts:291 | **none** |
| Countdown 3, 2, 1 | `countdown` | world.ts:582 / Match.ts:315 | `countdown` (same each beat) |
| Fight | `roundStart` ("Duel!") | world.ts:587 / Match.ts:320 | `roundStart` |
| Round clock (80 s, Quick / Versus / Online) | `game.match.timer` (mirrored, SimDriver.ts:196) | HUD turns it red under 30 s (HUD.ts:569) | **none** (no last-10-seconds tick) |
| Sudden death (30 s left) | `suddenDeath` | world.ts:607 / Match.ts:338 | **none** |
| Gauntlet safety cap | `fightCap` | world.ts:598 / Match.ts:330 | **none** |
| KO | `ko` | spells.ts:1068 | **none** |
| Round won / lost / draw | `roundEnd` (`winner`, `reason`) | world.ts:417 / Match.ts:368 | win / lose; draw and "Time!" silent |
| Match won / lost | `matchEnd` | world.ts:432, :468 forfeit / Match.ts:379 | victory / defeat (draw -> defeat) |
| Results screen | App.showResults (App.ts:1723) | | `musicMenu` |
| Spell earned | App.showSpellReveal (App.ts:1566) | | `spellLearned` |

Rules: Quick / Versus / Online best of 3 (`CONFIG.match.roundsToWin = 2`, config.ts:182), 80 s
rounds; Gauntlet is one round, one life, a counting-up fight clock and checkpoints.

**Where "match point" can be detected.** Nothing computes it yet; the HUD only computes "Final
Round" (both sides on match point) at HUD.ts:418:
`match.wins.some(w => w === CONFIG.match.roundsToWin - 1) && match.wins[0] === match.wins[1]`.
Best place for audio: an `AudioManager.bind` handler on **`roundIntro`** reading
`game.match.wins` and `game.match.roundsToWin` (Match.ts:80, :168), skipping
`game.match.single` (gauntlet) and `game.practice`:
- match point for the player: `wins[game.player.side] === roundsToWin - 1`;
- for the opponent: the other side; both -> "final round".
`wins` is already current when `roundIntro` fires: SimDriver.tick runs `apply()` (copies sim wins,
SimDriver.ts:194-195) before `present()` (SimDriver.ts:84-85), and on an online guest
`applySnapshot` sets `match.wins` (snapshot.ts:197) before `EventPlayer.play`
(OnlineController.ts:193-194). An earlier cue ("match point reached") can be read on
`roundEnd`: winner's `wins === roundsToWin - 1` and `!match.decided` (Match.ts:188).

## 8. UI (src/ui, src/tutorial)

| UI moment | Hook | Sound today |
|---|---|---|
| Button hover / focus (mouse and gamepad nav) | `MenuNav` callback and `mouseover` (Menus.ts:429, :437) -> `uiSound('hover')` | `uiHover` |
| Button click | `click` on any `button` (Menus.ts:440) -> `uiSound('click')` | `uiClick` |
| Versus join / leave | App.joinFrame (App.ts:592) | `uiClick` |
| Sliders, toggles, key rebinding in Settings (Menus.showSettings, :1210) | input events on non-buttons | **none** |
| Staff select / equip (Menus.showLoadout, :982) | generic button click | `uiClick` only; no equip "clank" per staff |
| Mode select sigils (spellMenu.ts) | buttons | `uiClick` |
| Pause / resume | App.pause (App.ts:1391), resume (:1402) | effects paused, music ducked to 40 %; no pause blip |
| Toasts (opponent left, story, God mode) | `menus.toast` (Menus.ts:588) | none |
| HUD banners (Round N, Duel!, Sudden Death, Golden Tickets!, Life Pack!, Checkpoint, Arena Shifts, Ultimate Ready, Stage N) | event handlers in HUD.ts:408-505 | only those whose event has its own sound |
| Low-health vignette | HUD.ts:644 | none |
| Cooldown ready (slot sweep ends) | `wizard.cd[...]` reaching 0; HUD sweep | **none** (no event) |
| Story quips in a gauntlet fight | StoryDirector (src/campaign/storyDirector.ts) -> HUD quip line | none (no blip / voice) |
| Story screens, boss intro card | Menus.showStory (:1468), showBossIntro (:1350) | button clicks only |
| Spell reveal | Menus.showSpellReveal (:1439) via App.ts:1568 | `spellLearned` |
| Results | Menus.showResults (:1582) | `musicMenu` (victory/defeat already played) |
| Tutorial lesson complete | `Tutorial.changed()` (Tutorial.ts:157), last lesson `run.done` | **none** (no event; a flash only) |
| Online: searching, match found, rematch | Menus.showSearching / showMatchFound (:1690) / showRematch (:1737) | none ("match found" deserves a sting) |

## 9. Online (src/net)

Session events on `OnlineSession`'s own emitter (OnlineSession.ts:57-70), handled in App.ts:737-744:
`state` (searching, connecting, playing...), `start` (match begins), `peer`
(`present` false = opponent disconnected, true = back; toast at App.ts:739), `outcome`,
`cancel` (ended / opponent left), `found` (match found, accept/decline), `acceptEnd`, `rematch`,
`rejoin` (OnlineController.ts:146). None plays a sound. Worth one: `found`, `peer` (left / back),
`cancel` (opponent left), `rematch` (request arrived). Gameplay sounds on a guest arrive with
snapshots (≈ 33 ms batches), so they can lag the host by the snapshot interval plus latency.

## 10. Determinism: where audio must not go

- **`src/sim-core/**`** is the deterministic sim and the source of `dist/duel-sim.server.js`
  (built by scripts/build-server-sim.mjs from `src/sim-core/server.ts`, checked by
  scripts/check-server-bundle.mjs: ES5 only, no DOM, `window`, `performance`, timers, `Map`/`Set`,
  `Math.random`, `Date`, typed arrays...). No audio, Howler, three, or `src/core/events.ts` import
  may enter sim-core. New sim events are allowed (presentation-only; "not part of the state hash",
  sim-core/events.ts:1-5) but they change the bundle and its `DUEL_SIM_VERSION`, so they need
  `npm run build:server-sim` and a committed bundle, and the goldens must still replay.
- **Modules pulled into the server bundle from outside sim-core:** `src/config.ts` (whole `CONFIG`
  object, **including `CONFIG.audio`**: `maxDistance`, `pitchVariance`, `skinLaunchGap` are in
  dist/duel-sim.server.js:1611-1618), `src/campaign/levels.ts`, `src/arena/layouts.ts`,
  `src/spells/rewardCatalog.ts`, `src/assets/manifest.ts` (only `MODELS`; `SOUNDS` is
  tree-shaken), `src/wizard/muzzleSets.ts`. Consequence: **any edit to `CONFIG.audio` (or any
  CONFIG field) changes the server bundle bytes and its version**; `npm run check:server-sim`
  fails until the bundle is rebuilt and committed. Keep new audio tuning in a separate client-only
  module (for example `src/audio/audioConfig.ts`) to avoid that, and never import Howler, the
  DOM or `AudioManager` from any of those shared files.
- **Client presentation layer is the right home for hooks:** `SimDriver.event()` (translate more
  sim events), `SimDriver.apply()`, `Game` frame hooks, `WizardVisual` / `Animator`,
  `ProjectileSkins`, HUD, App. `src/core/events.ts` is client-only (not in the bundle).
- The legacy gameplay files (SpellSystem, Wizard, Match, arena classes) are not deterministic and
  not in the bundle, but they do not run during real matches; hooks placed only there will not
  fire in play.

## 11. Missing events and hooks

Ordered by impact. "Client" means no sim change; "Sim" means a new sim event (bundle rebuild).

1. **Projectile travel loops** (Client). No events needed if audio diffs
   `game.spells.pool.active` by `netId` each frame (§4). Optional cleaner hook: `projectileSpawn`
   / `projectileEnd {netId, kind, owner, reason}` emitted from `SimDriver.apply()` and
   `applyProjectiles()` where they already spawn and release.
2. **Projectile timeout** (Client). Translate the sim `fizzle` (already pushed, spells.ts:703) into
   a bus event in SimDriver.ts:308 (for example `impact` with surface `'air'`, or a new `fizzle`).
3. **Cast cancelled** (Client). Compare `wizard.cast` before and after `applyWizard`
   (SimDriver.ts:295) and emit `castCancel {wizard, spell}` when a windup vanishes without a
   `cast`; audio stops the charge voice it started on `castStart`.
4. **Footsteps** (Client). Expose a step counter or callback from `Animator` (phase crossings) and
   `WizardVisual` (`stepPhase` crossings of π); emit `footstep {wizard, pos, sprinting}`.
5. **KO / death** (bound only). `ko` exists: needs a sound (body fall, final-hit sting).
6. **Round intro, match point, final round** (bound only). `roundIntro` exists; compute match
   point from `game.match.wins` there (§7).
7. **Sudden death / fight cap alarm and fire-ring proximity** (bound + Client). Events exist;
   proximity needs `game.arena.fireRadius` vs listener/player radius each frame.
8. **Last-seconds clock tick** (Client). Derive from `game.match.timer` each frame (whole-second
   crossings below 10).
9. **Low health** (Client). Threshold crossing of `game.player.health / maxHealth < 0.3` on
   `damage` / heal events or per frame; same 0.3 the HUD uses.
10. **Immune hits** (bound only). Skip or swap `hurt` when `damage.amount === 0`.
11. **Dodge evade / near miss** (bound only). `dodgeEvade` exists.
12. **Not charged** (Client). Translate sim `notCharged` (SimDriver.ts:404) to a bus event.
13. **Shield expiry, stun recovery, Pump / Lock-On end** (Client). Edge-detect `shieldTime`,
    `stunTime`, `pumpTime`, `lockTime` reaching 0 in `applyWizard`, or add sim events.
14. **Cover damage from blasts / waves / powers** (bound only). Bind `pillarHit`.
15. **Cooldown ready** (Client). Edge-detect `wizard.cd[spell]` hitting 0 for the player.
16. **Reward-spell loops** (Client). Carpet flight (`wizard.flying`), breath channel
    (`breathTime`), vape cloud (`game.arena` smokes), Pump / Lock-On active.
17. **Ultimate wave travel** (Client). Read `game.sim.world.spells.waves` or the SpellFx wave.
18. **Stun beam end-point** (Client). Translate sim `beamEnd` (SimDriver.ts:351) into a bus event
    with the end position.
19. **Draw handling** (bound only). `roundEnd` / `matchEnd` with `winner: null` should not play
    `defeat`.
20. **UI**: slider / toggle feedback, pause / resume blips, toasts, tutorial lesson complete
    (`Tutorial.changed`), story quip blip, online `found` / `peer` / `cancel` / `rematch` stings.
21. **Ambience**: per-theme beds from `Arena.applyTheme`, positional fire ring, arena-shift
    pools and spring, ticket hover hum.
22. **Split screen**: decide what `isPlayer` means for Local Versus P2 (game.localSeats).

## 12. Summary

1. Event bus: src/core/events.ts declares 53 `GameEvents`; `AudioManager.bind` handles 40, 3 more sound through a paired event, 10 are silent.
2. In real matches the sim drives everything: sim-core pushes `SimEvent`s, `SimDriver.event()` (SimDriver.ts:246-538) re-emits them; legacy emitters (SpellSystem, Wizard, Match, arena) only run in QA.
3. Spells: Bolt, Blast, Shield, Stun (instant beam), Ultimate (ground wave), boss volleys, 5 reward spells (carpet, pump, vape, lockon, breath), 9 boss power kinds.
4. Phases with events: windup (`castStart`), release (`cast` / `skinLaunch`), impact, explosion, block / perfect, clash, evade, stun, no mana.
5. Phases with no event: windup cancelled, projectile timeout (sim `fizzle` dropped), shield expiry, stun recovery, Pump / Lock-On end, Ult "not charged" (dropped), projectile travel.
6. Staffs: sproto, momentum (Blink Dash), moonward (COOM ×1.5), nobu (Bark knockback 6), fighters_might (Fist ×2, slower), alien_ray (×3, big ray), shooter (missile skin ×5.25), fighter (×2.1, free bolts).
7. All staffs share bolt speed 52 m/s and the same `boltCast` sound, except Shooter's missile (`gunshot` via `skinLaunch`); `cast.wizard.staff.id` identifies the staff.
8. Projectile position path: `game.spells.pool.active[i]` -> `.group.position` (interpolated, after Game.ts:758) or `.pos`, `.vel`, `.kind`, `.skin`, keyed by `.netId` (objects are pooled).
9. Owner: `p.owner` (current, flips on reflect), `p.caster` (original); player's when `p.owner === game.player`; works on an online guest too.
10. No projectile spawn/despawn events: travel loops must diff `pool.active` by `netId` each frame.
11. Footsteps: no clip events; sync from `Animator.phase` (rigged) or `WizardVisual.stepPhase` (procedural), both private and need a small hook.
12. Silent today: footsteps, KO, roundIntro / match point, suddenDeath, fightCap, last-seconds tick, low health, dodge evade, non-bolt cover hits, travel loops, UI sliders, online stings.
13. Bugs: `hurt` plays on 0-damage IMMUNE hits; a drawn match plays `defeat`; charge sounds keep playing after a cancelled windup; held bolt with no mana repeats `noMana` about 3 times a second.
14. Match point: detect in a `roundIntro` handler from `game.match.wins` vs `game.match.roundsToWin` (wins are already updated; HUD.ts:418 does the same for "Final Round").
15. Keep audio out of src/sim-core and the shared modules it bundles; `CONFIG.audio` lives in src/config.ts, which is inside dist/duel-sim.server.js, so editing it changes the sim version.
