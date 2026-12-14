# Levels, bosses, arenas, menus and story: an audio audit

Read-only audit of the branch `claude/audio-immersive-sound-82ea69`, based on `9d1f9e6`. No source file was changed.
Line numbers refer to this checkout.

Sources read: `src/campaign/levels.ts`, `BossStages.ts`, `BossCinematic.ts`, `Campaign.ts`,
`transformStyles.ts`, `skins.ts`, `story.ts`, `storyDirector.ts`, `storyLines.ts`, `src/spells/BossPowers.ts`,
`src/spells/rewardCatalog.ts`, `src/arena/themes.ts`, `layouts.ts`, `ArenaShifts.ts`, `FireRing.ts`,
`src/audio/AudioManager.ts`, `src/assets/manifest.ts`, `src/config.ts`, `src/App.ts`, `src/ui/Menus.ts`,
`src/ui/HUD.ts`, `src/core/Match.ts`, `README.md` and `docs/cutscene-art/EXISTING_CUTSCENES.md`.

---

## 0. How a boss fight works (this affects every music decision)

- **The gauntlet has five fights, and each fight is one life.** `BOSSES` is at `levels.ts:230-553`. Fight 2 is a **double
  fight** in which Bitcoin Obama and his `partner` The Midget fight at the same time (`levels.ts:339-392`).
- **No phase starts at an HP fraction.** Every boss has **3 stages**, and each stage has its **own health bar**
  (`stageHealth`, `levels.ts:127-132`; `STAGE_COUNT = 3`, `BossStages.ts:15`). When a stage's bar
  reaches 0, `koGuard` (`BossStages.ts:142`) stops the KO and `desiredStage()` (`BossStages.ts:322-325`) →
  `evolveTo()` (`BossStages.ts:217-272`) starts a transformation. Only emptying the third bar is a KO.
  So "phase 2" is when bar 1 empties and "phase 3" is when bar 2 empties.
- **Each stage lasts about five minutes** (`levels.ts:128-130`, `levels.ts:209-229`). With the stock staff a stage can last
  up to about 8 minutes. If a stage runs past 9 minutes, the fire ring closes in (`CONFIG.campaign.fight.stageCap`,
  `config.ts:1247`, which emits `fightCap`). **A whole fight takes 10-25 minutes.** One looping battle track
  will wear the player out. Each phase needs variation or long loops.
- **What a transformation brings:** the boss becomes immune and freezes, a shockwave hits, and the stage's new attacks unlock.
  The boss gets a sharper AI (`stageAI`, `config.ts`) and deals more damage (`stageDamage [1.2, 1.4, 1.5]`, `config.ts:1391`).
  The player receives a **heal potion** worth 33% (`phasePotion`, `BossStages.ts:265-270`, `config.ts:1266`). In a live fight
  this plays as a **cinematic** (`BossCinematic.ts:268-291`).
- **Arena shift:** at stage 2, hazard pools and a healing spring appear. At stage 3, erupting vents appear. The light and fog
  turn toward the boss's colour, and the fire ring pulls in to radius `[27.8, 26.8, 25.5]`
  (`ArenaShifts.ts:140-148`, `config.ts:633-672`; each boss's `shift` is in `levels.ts`).
- **Checkpoint:** if the player is knocked out in stage 2 or 3, that stage restarts once (`config.ts:1255`, event `checkpoint`).
- **Double fight:** each boss changes stage on its own bar. The arena shift follows "the furthest stage either boss
  reaches" (`levels.ts:192`). The music should do the same and key on `max(stage)`.

Approximate share of the **total** HP gone at each phase change (useful for an overall intensity meter):

| Boss | Bars (HP) | Phase 2 after | Phase 3 after |
|---|---|---|---|
| Sahil | 1400 / 1450 / 1500 | 32% | 66% |
| Bitcoin Obama | 540 / 630 / 710 | 29% | 62% |
| The Midget | 640 / 730 / 800 | 29% | 63% |
| Broccoli Head | 1340 / 1370 / 1530 | 32% | 64% |
| Glowie | 1640 / 1670 / 1910 | 31% | 63% |
| Tinubu | 1450 / 1460 / 1060 | 37% | 73% |

### Shared mechanics for powers (applies to every boss)

`PowerDef` is defined at `levels.ts:46-86`. The runtime is in `src/spells/BossPowers.ts:253-357`, and tuning is at `config.ts:574-627`.
Events: `bossPower` has phases `cast` (the warning starts), `lock` (a strike's reticle stops following), `fire` (each
piece lands) and `end` (`events.ts:73`; the emit is at `BossPowers.ts:720`).

| Kind | What it does | How the telegraph runs (BossPowers.ts) | Cast sound / fire sound today (AudioManager.ts:65-86) |
|---|---|---|---|
| `strike` | A reticle follows the player for `track` s, then locks. After `warn` s the strike hits from above. | `track` + `warn`. The object falls from 14 m over the last 0.45 s (`config.ts` `fallTime`). Emits `lock`. | lockBeep 0.8 (lock: lockBeep 1.5) / blastExplode 0.9 |
| `barrage` | `count` circles land around the player over `duration`. Each lands `warn` after it appears. | staggered `i/count*duration` + `warn` | blastCharge 1.1 / blastExplode 1.25 ×count |
| `march` | A line of eruptions runs from the boss toward the player. | first `warn`, then +`step` per eruption | stunCharge 0.7 / blastExplode 1.45 ×count |
| `rings` | `count` shockwaves roll along the floor. Jump or roll through them. | `warn` + `i*interval` | ultCharge 1.4 / ultWave 1.35 |
| `sweep` | A low beam turns `arc`° over `duration` s. | `warn`, then the sweep | stunCharge 1.2 / stunBeam 0.7 |
| `cone` | A cone locks on, then blasts and knocks the player back. | `warn` | blastCharge 0.75 / blastCast 0.7 |
| `seekers` | Slow homing objects (`drain` also takes mana). | no warning; launches 0.18 s apart | phoneBlip 0.7 / fireRoar 1.3; `end` → boltHit |
| `flash` | A grenade that blinds the player if they face it. | `warn` | grenadeThump / stunHit 1.6 |
| `cloud` | A toxic cloud forms on the player's position and lasts `life` s. | `warn` | vapePuff 0.6 / vapePuff 0.45 |

Recharge times are multiplied by `[1, 0.85, 0.72]` per stage. The first use in a stage comes at 0.4× the recharge. Any two
powers are at least 4 s apart (`config.ts:576-582`). **Gap:** cast and fire sounds are keyed by **kind**, not by boss
or power. Sahil's *Carpet Sweep* and Glowie's *Suppressing Fire* both play `stunCharge` at rate 1.2. Every
`strike` plays the same lock beep. Nothing gives a boss a signature telegraph yet. Proposals per boss are below.

---

## 1. The gauntlet, in order

Projectile skins come from `skins: { bolt, blast }`, and each skin's launch sound is in `SKIN_SOUNDS`
(`AudioManager.ts:29-41`). Transformation cues are the `bossCinematicCue` events (`transformStyles.ts:324-327`)
mapped by `CINE_CUES` (`AudioManager.ts:44-62`). Every transformation also plays the shared beats
(`AudioManager.ts:303-312`): `start` → bossRise, `burst` → bossRoar + blastExplode 0.6, `slam` → bossSlam,
`count` → countdown, `resume` → roundStart 1.15. The `end` beat (`BossCinematic.ts:1206`) has no sound.

The shared cinematic timeline (`config.ts:1287-1366`) is **3.2 s into stage 2** and **4.4 s into stage 3**. The burst comes at
46% of that time, the slam at 74% and the camera return at 80%. Then a resume count of 0.9 s and a grace of 0.35 s follow. The skip key plays
the rest at 3.5×. Stage 3 also has a **false burst** at 62% of the time to the burst (`BossCinematic.ts:749-755`) with no
sound mapped. The card shows "Stage 2 of 3" or "Final Form · Stage 3" plus the stage name and the
boss's stage-entry line (`BossCinematic.ts:560-566`), as text only.

### Fight 1: `sahil`, Sahil, "the RugMaster" (`levels.ts:231-282`)

- **Who he is:** a smiling bazaar rug merchant who runs a rug-pull scam ("lifetime guarantee… the lifetime ends when I
  pull it"). He holds a staff with a gem. Palette: burgundy robe, gold trim, orange spell (`levels.ts:257`).
- **Arena:** `desert`, "The Grand Bazaar", a sandstone bazaar at golden dusk (`levels.ts:237`, `themes.ts:254-300`, layout `bazaar`).
- **Skins:** bolt `rugRoll` (rugWhoosh 1.15), blast `carpet` (rugWhoosh 0.8) (`levels.ts:249`).
- **Stages:** 1 *Friendly Discount* (bolts only), 2 *No Refunds* (+Blast, Stun), 3 *Full Rug Pull* (+Ultimate,
  volley **Rug Barrage** with 3 shots in a 22° fan) (`levels.ts:238-248`).
- **Powers** (`levels.ts:252-256`):
  - *Carpet Sweep* (`sweep`, from stage 1): a 200° beam over 1.9 s, **warning 1.1 s**, carpet skin.
  - *Bazaar Rain* (`barrage`, from stage 2): 7 circles over 2.4 s, **each warned 1.15 s**, rugRoll skin.
  - *Magic Carpet Drop* (`strike`, from stage 3): **tracks 1.6 s, locks, then 0.85 s**, carpet skin.
- **Arena shift** (`levels.ts:251`): *Quicksand* (slows the player), *Oasis* spring, *Sand Geysers* vents.
- **Transformation style** `bazaar` (`transformStyles.ts:407-490`): he rides a carpet up through a whirlwind of rugs. Cues:
  `whoosh` ×0.8 at the start (`:438`), `coins` + `whoosh` ×1.2 at the burst (`:470-471`), `thud` at the slam (`:484`).
- **Intro:** boss card line "Welcome to the Grand Bazaar, friend!…" (`levels.ts:236`). The `pitch` story scene
  (`story.ts:162`) plays once after Begin. Fight 1 also gets the Arena Voice line "The Gauntlet begins…"
  (`storyDirector.ts:166-172`).
- **Defeat:** emptying the last bar causes a `ko`. A "K.O. / Sahil falls" banner shows for 3.2 s with 0.22× slow motion for 1.3 s
  (`Match.ts:357-368`, `HUD.ts:430`, `config.ts:1090`). Sounds: `roundWin`, then `victory` at `matchEnd`.
- **Reward:** `carpet`, Magic Carpet.

### Fight 2: `obama` + `midget`, Bitcoin Obama & The Midget, "the Pump & Dump Duo" (`levels.ts:283-393`)

- **Who they are:** a crypto pump-and-dump shill duo. Obama is the tall "glass cannon" with phones who pitches "Pork 2.0". The Midget is a small,
  fast tank (1.5× speed, `levels.ts:390`), hops often and has a tantrum personality ("Fund me. No reason."). Palettes: Obama is black and gold with
  bitcoin orange (`:316`). The Midget is blue (`:368`).
- **Arena:** `void`, "The Blockchain Void", a floating arena in a nebula with candlestick-chart cover and chained and
  sliding blocks (`levels.ts:291`, `themes.ts:302-348`, layout `exchange`).
- **Skins (both bosses):** bolt `phone` (phoneBlip), blast `pig` (pigOink).
- **Obama's stages:** *Pump* (bolts), *Hype Cycle* (+Blast), *Dump* (all, volley **Pump & Dump** with 4 shots in a 30° fan).
- **The Midget's stages:** *Small Cap*, *To the Moon* (+Blast), *Short Squeeze* (+Stun, volley **Moon Shot**,
  a 3-shot burst; **he flies** at 1.7 m, `levels.ts:356`).
- **Obama's powers** (`levels.ts:311-315`): *Green Candles* (`march`, 7 eruptions, **0.95 s + 0.14 s per step**);
  *Shill Calls* (`seekers`, 3 homing phones, no warning); *Liquidation* (`rings` ×3, **0.95 s + 0.75 s**).
- **The Midget's powers** (`levels.ts:363-367`): *Tantrum Stomp* (`rings` ×2, **0.85 s + 0.6 s**); *To the Moon*
  (`strike`, **tracks 1.4 s, then 0.85 s**, phone skin); *Pig Rain* (`barrage`, 9 circles over 2.4 s, **0.95 s each**, pig skin).
- **Arena shift** (`levels.ts:310`): *Liquidation Pits*, *Airdrop* spring, *Gas Fees* vents.
- **Transformations:** Obama `shill` (`transformStyles.ts:498-640`) cues `phone` at the start (`:572`), a `candle` on every
  second candle that opens, rising in pitch from ×0.8 to ×1.5 (`:583`), `crash` + `oink` at the burst (`:622-623`), and `thud` (`:628`).
  The Midget `tantrum` (`:642-760`) cues `phone` ×1.3 (`:666`), a `hop` per hop with pitch rising 0.12 each (`:718`),
  `whoosh` ×1.4 at the burst (`:727`), and `thud` ×0.8 (`:736`).
- **Mid-fight moments:** when one boss falls first, a callout "X is down!" appears (`Match.ts:136-144`) along with a partner-down quip
  (`storyDirector.ts:86-92`). Neither has a sound. At 22 s, Obama's "slip" lines play (`storyDirector.ts:151-154`).
- **Defeat:** the round ends only when **both** are down (`Match.ts:123-126`). The banner reads "… fall".
- **Reward:** `pump`, Pump It.

### Fight 3: `broccoli`, Broccoli Head, "the Floret Lord" (`levels.ts:394-440`)

- **Who he is:** a vaping livestreamer with a broccoli head from the "LA Vape Cabal" ("Yo chat, we're live!"). His vape grows
  with each stage, from a pen to a box mod to a cannon (`levels.ts:402`). Palette: green.
- **Arena:** `city`, "Los Angeles", an intersection at sunset with palms, neon, smog and drifting vape clouds as soft cover
  (`levels.ts:400`, `themes.ts:349-396`, layout `streets`).
- **Skins:** bolt `floret` (veggieCrunch 1.15), blast `broccoli` (veggieCrunch 0.8).
- **Stages:** *Sprout* (bolts), *Overgrown* (+Blast, Stun), *Floret Colossus* (all, volley **Floret Spray** with 5 shots in a 36° fan).
- **Powers** (`levels.ts:415-419`): *Floret Mortar* (`barrage`, 8 circles over 2.4 s, **1.0 s each**); *Hotbox*
  (`cloud`, r 4.2, **0.95 s**, lasts 6 s); *Big Exhale* (`cone`, 60° × 13 m, **1.05 s**, knockback 9).
- **Arena shift** (`levels.ts:414`): *Toxic Runoff*, *Fire Hydrant* spring, *Sewer Steam* vents.
- **Transformation** `vape` (`transformStyles.ts:776-900`): an `inhale` at the start (`:813`), `exhale` + `crunch` ×0.8 at
  the burst (`:863-864`), and `thud` (`:875`).
- **Reward:** `vape`, Vape Cloud.

### Fight 4: `agent`, Glowie, "Government Enforcement" (`levels.ts:441-493`)

- **Who he is:** a deadpan federal agent in a black suit ("[REDACTED]. This conversation is not happening."). His guns
  grow with each stage: a pistol, then an SMG, then a minigun (`levels.ts:449`). Palette: black and white with a red ultimate.
- **Arena:** `office`, "Government Office", indoors under fluorescent panels with cubicles, glass partitions and the
  office on fire (`levels.ts:447`, `themes.ts:397-443`, layout `cubicles`).
- **Skins:** bolt `bullet` (gunshot), blast `grenade` (grenadeThump).
- **Stages:** *Routine Inquiry* (bolts), *Armed Response* (+Blast, volley **Burst Fire** with 3 shots 0.09 s apart),
  *Black Ops* (all, volley **Full Auto** with 7 shots 0.07 s apart).
- **Powers** (`levels.ts:467-471`): *Drone Strike* (`strike`, **tracks 1.8 s, then 0.75 s**, grenade skin, 17 damage);
  *Flashbang* (`flash`, r 7, **1.15 s**, 1.6 s stun if the player faces it); *Suppressing Fire* (`sweep`, 240° over 1.6 s,
  **0.95 s**, bullet skin).
- **Arena shift** (`levels.ts:466`): *Live Wires* (electric), *Water Cooler* spring, *Server Meltdown* vents.
- **Transformation** `glitch` (`transformStyles.ts:912-1185`): `glitch` at the start (`:988`); target-lock `beep`s
  that speed up and rise in pitch from ×0.9 to ×1.5 (`:1051`); one `gunfire` per shot into the sky (`:1081`; 10 or 16 shots);
  `glitch` ×0.7 at the burst (`:1094`); `casing` at the slam (`:1105`).
- **Reward:** `lockon`, Lock-On.

### Fight 5: `tinubu`, Tinubu, "the Unshackled Demon" (`levels.ts:494-552`)

- **Who he is:** the final boss. He is a demon who wants the player's soul, not their money ("Keep your money, little wizard. I want
  something you can't spend."). He wears a cream and gold robe, and by stage 2 has claws and wings. His bolts come from a palm or claw, and his blasts and volleys from his
  mouth. Stage names: *Emi Lokan*, *Unshackled*, *Inferno Incarnate*.
- **Arena:** `volcano`, "Hellfire Caldera", basalt over lava under a red ash sky, with lava pools as hazards (layout `caldera`).
- **Skins:** bolt `hellfire` (fireRoar 1.2), blast `skull` (fireRoar 0.85).
- **Stages:** 1 (+Blast from the start), 2 (+Stun, volley **Hellfire** with 3 shots in a 20° fan), 3 (all, volley **Inferno**
  with 5 shots in a 40° fan). This is the only boss whose third bar is smaller (1060).
- **Powers** (`levels.ts:525-530`): *Hellfire Pillars* (`march`, 8 eruptions, **0.85 s + 0.12 s per step**); *Infection*
  (`seekers`, 4 skulls, **drain**: takes mana and ends a golden-ticket boost); *Inferno Rings* (`rings` ×3,
  **0.85 s + 0.6 s**, stage 3); *Meteor Rain* (`barrage`, 10 circles over 2.6 s, **0.95 s each**, stage 3).
- **Arena shift** (`levels.ts:524`): *Magma Fissures*, *Hot Spring*, *Eruptions*.
- **Transformation** `hellfire` (`transformStyles.ts:1197-1378`): `fire` ×0.7 at the start (`:1263`); `fire` puffs
  between 0.9 and 1.15 each time he breathes fire (`:1319`, about every 0.55 s); `roar` (breathRoar 0.72) at the burst (`:1334`); `fire` ×0.75 at the
  slam (`:1351`).
- **Defeat:** beating him clears the gauntlet. "Claim Victory" leads to the ending story *Paid in Full* the first time
  (`App.ts:1646-1721`), then to the gauntlet-complete screen.
- **Reward:** `breath`, Hellfire Breath.

---

## 2. The "earned spell" reward moment

**Flow in code** (`App.ts`). Each step needs a button press. Nothing advances on a timer.

1. On the final KO, `roundEnd` plays `roundWin`. The K.O. banner shows for 3.2 s (`config.ts:185`) with slow motion. `matchEnd` →
   `victory` (`AudioManager.ts:375-378`). **Battle music is still playing at this point.**
2. `onMatchEnd` (`App.ts:1518-1561`) → `Campaign.recordWin()` (`Campaign.ts:183-205`) sets `lastLearned` **only the
   first time** a reward is learned (`Campaign.ts:189`). God-mode or unsaved wins teach nothing.
3. After `resultsTimer` reaches 2.2 s (`App.ts:1519`, `:1867-1869`), `showResults()` (`App.ts:1723-1825`) shows the Victory card with a
   `learned:` line. **Music switches to `musicMenu` here** (`App.ts:1824`). The primary button is **Continue**
   (`App.ts:1757`).
4. **`showSpellReveal`** (`App.ts:1566-1570` → `Menus.ts:1439-1462`) plays **`spellLearned`** once (`App.ts:1568`,
   the only call site; manifest `manifest.ts:352`, vol 0.8). The screen shows "New spell learned", the icon pops in
   (`reveal-pop` 0.75 s), and the text fades in over about 1.15 s total (`styles.css:1004-1023`). The rays spin in a 12 s loop. **The screen
   stays until the player presses the button.** The placeholder `spellLearned.mp3` is 2.27 s long.
5. The next button → `playPending` (`App.ts:1616-1644`) shows the **CONNECT-N story scene** (`story.ts:267-272`), kicker
   "The Remote". It includes a `reveal` line such as "NEW SPELL LEARNED — MAGIC CARPET. Taken from Sahil, the RugMaster." plus
   Wizard Sproto's reaction. After that comes the next boss card, or Claim Victory.

**How long the moment lasts:** the visual intro takes about 1.2 s and the sting 2.3 s. After that it lasts as long as the player keeps the screen open. Music under it
is the generic `musicMenu`, already playing since the results screen. **Proposal:** a `reward` state that ducks `musicMenu`.
It would play a 3-5 s fanfare built from the beaten **boss's motif resolved into a major key / the player's theme** (one per spell,
five in total), then a soft loop of the player-hero theme until the button press. The spell's own cast
sound (`REWARD_SOUNDS`, `AudioManager.ts:334`) could also play as a tag after the fanfare. A repeat win shows no
reveal, so the fanfare should play only when `lastLearned` is set.

Other reward-like moments: "Character unlocked" toast (`App.ts:1532`, silent), the phase potion
(`phasePotion` → lifePackPickup), and the gauntlet clear (`Menus.showCampaignComplete`, musicMenu).

---

## 3. Arena themes → ambience beds

Today the only ambience is **`fireLoop`** (vol 0.18, a 4 s placeholder). It is turned on at the first gesture and in
`beginMatch` and **never turned off** (`App.ts:526`, `:1352`; `AudioManager.ts:212-223`). It is non-positional, the same for every
theme, and plays in menus too. Themes have a visual `ambient` particle kind (`themes.ts:21`, `:83`) but no audio.

The fire ring (`FireRing.ts`) is at `fireRadius` 27.8 m, 1.8 m wide, in front of the wall (`config.ts:195-196`). It closes during Quick Duel's last
30 s (`suddenDeath`, down to 9 m), at stage changes (`ArenaShifts`), and under the gauntlet caps (`fightCap`). There are 10 **braziers**
on the wall (`config.ts:206`), and their flame colour changes with the theme (`themes.ts` `brazier.flame`).

| Theme id | Shipping use | Visuals (themes.ts / README) | Suggested ambience bed | Fire ring / braziers |
|---|---|---|---|---|
| `moonlit` "Moonlit Ruins" (`:87-121`) | Quick Duel, Local Versus, Online, Practice, every menu, story scenes, ending | Violet night, ruined stone columns, blue accents, no particles | Night wind through ruins, distant crickets, an occasional owl, a faint stone-hall resonance | Orange fire. Warm crackle loop, quieter at rest |
| `grove` "Twilight Grove" (`:122-164`) | **Unused** (`?theme=grove` only) | Twilight forest glade, green spirit fire, fireflies | Frogs, crickets, rustling leaves, soft firefly "twinkle" chimes | Green spirit fire: airy, whispery crackle with a glassy shimmer |
| `volcano` "Ashen/Hellfire Caldera" (`:165-209`) | Tinubu | Basalt over lava, red ash sky, embers, lava pools | Deep lava rumble (sub), popping magma bubbles near pools, ash hiss, distant eruptions | Very hot roaring flames, louder than elsewhere; louder bubbling at stage 2 *Magma Fissures* |
| `glacier` "Aurora Glacier" (`:210-253`) | **Unused** (`?theme=glacier`) | Ice crystals under an aurora, blue-white fire, snow | Howling cold wind, ice creaks, a shimmering aurora pad, snow hush | Blue fire: thin, crystalline crackle |
| `desert` "Sunken Sands / The Grand Bazaar" (`:254-301`) | Sahil | Sandstone bazaar at golden dusk, stalls, rugs, drifting sand | Warm wind, sand hiss, cloth awnings flapping, wind chimes, a distant market murmur, a camel bell (sparingly) | Gold fire; quicksand "sucking" loop at stage 2, geyser hiss at stage 3 |
| `void` "The Void / The Blockchain Void" (`:302-348`) | Obama & Midget | Floating arena in a nebula, monoliths, candlestick bars, chained and sliding blocks, purple and green motes | Cosmic drone, a sparse data-ticker blip bed, chain clinks, a positional **rail hum** for the 4 sliding blocks | Purple fire: synthetic, phasey crackle; liquidation-pit "margin call" alarm tone at stage 2 |
| `city` "Los Angeles" (`:349-396`) | Broccoli Head | Sunset intersection, palms, neon, graffiti freeway columns, smog, vape clouds | Distant traffic and freeway, neon buzz, palm rustle, a far siren, crosswalk chirps, positional hiss for the 3 drifting vape clouds | Hot-pink fire; fire-hydrant spray at stage 2, sewer steam vents at stage 3 |
| `office` "Government Office" (`:397-443`) | Glowie | Indoors, fluorescent panels, cubicles, glass partitions, an eye emblem, the office on fire, dust | 60 Hz fluorescent hum, HVAC, distant ringing phones, copier whirr, keyboard clatter, water-cooler glug. The room tone should be **dry and reflective** (indoor reverb) | Office fire with sprinkler-free crackle and paper ash; electric buzz from *Live Wires* at stage 2, server-fan whine for *Server Meltdown* |

**Recommendations:** make the fire ring positional. Attenuate the bed by the player's distance to `fireRadius`, and raise level and
low-pass cutoff as the ring closes (`suddenDeath`, `fightCap`, arena shifts). Give each brazier a small
positional crackle. Swap the bed on `Arena.applyTheme` (`App.ts:1292`). Add stage layers on `arenaShift` (pools and
spring at stage 2, vents at stage 3). The vent warning and eruption, and the spring heal, already have sounds (`AudioManager.ts:344-353`).

---

## 4. Quick Duel and online

- **Quick Duel** (`App.ts:1115-1126`): best of three rounds, 80 s each (`config.ts:183`). Sudden death in the last 30 s pulls the
  fire ring in to 9 m (`Match.ts:335-341`, banner "Sudden Death"). The arena is **`moonlit`** (`App.ts:1291`) with two rings of
  14 pillars. The **Rival** is the default wizard look with a red and orange palette (`CONFIG.teams[1]`, `config.ts:1590-1598`).
  It uses the chosen AI difficulty (Apprentice, Adept or Archmage; `CONFIG.ai.difficulty`, `App.ts:1111`). It has **no stages, powers,
  transformation, arena shifts, life packs or quips** (`story.ts:154`, quips only in gauntlet). The player keeps learned reward spells.
  Its results subtitle can show one story line (`App.ts:1803-1811`).
- **Online Duel / Local Versus / Practice:** also `moonlit` with the default rival look (online never sends skins,
  README:38). They use even rules with no reward spells (`App.ts:1321-1323`). Practice's opponent is a training dummy. All of these use `musicBattle`.
- **Musically**, the Rival is the game's "sport" opponent. A neutral **duel theme** fits (a heroic and competitive hybrid of
  orchestra and percussion) with no boss motif. It should step up for the **final round** and for **sudden death**, and have
  stingers on `roundEnd` between rounds.

---

## 5. Menus, screens and story

| Screen | Code | Music today | Notes |
|---|---|---|---|
| Boot "Summoning the arena…" | `main.ts` | none (audio locked until a gesture) | `musicMenu` starts on the first gesture (`App.ts:524-531`) |
| Title / main menu (sigils: Quick Duel, Boss Gauntlet, Local Versus, Online, Practice) | `Menus.showMain` `:893` | musicMenu | A muted attract duel runs behind it (`gameplayMuted`, `App.ts:1503`) |
| Loadout (staff rack + character skins) | `Menus.showLoadout` `:982`, `TitleStaffPreview.ts` | musicMenu | |
| Settings (Audio: master, music, effects) | `Menus.showSettings` `:1210` | musicMenu | Defaults 0.8 / 0.4 / 1.0 (`config.ts:1214-1218`) |
| How to Play, Controls, Ticket Exchange | `:1169`, `:707`, `:1104` | musicMenu | |
| **Boss card** (there is no gauntlet map: the card is the per-fight screen) | `App.showBossCard` `:1165` → `Menus.showBossIntro` `:1350` | **musicMenu** | The boss's arena and an attract duel are behind it, muted. Shows "Fight N of 5", the intro line, the stages and the reward |
| Story scenes (opening "Channel Changed", boss pitch, CONNECT-N, look closer, ending "Paid in Full") | `Menus.showStory` `:1468`; `App.ts:1572-1690` | musicMenu | Text only, one line per click, with Next and Skip |
| In-fight HUD banners and quips | `HUD.ts`, `StoryDirector` | musicBattle | |
| Transformation cinematic | `BossCinematic.ts` | musicBattle (not ducked) | Sound comes from beats and cues only |
| Pause | `Menus.showPause` `:1286` | music at 0.4× (`AudioManager.ts:238-241`) | Effects stop |
| Results | `Menus.showResults` `:1582` | musicMenu (`App.ts:1824`) | Victory or Defeat with a boss quote |
| Spell reveal | `Menus.showSpellReveal` `:1439` | musicMenu + `spellLearned` | See §2 |
| Gauntlet complete | `Menus.showCampaignComplete` `:1538` | musicMenu | Five portraits, "Conquered" |
| Online lobby, searching, match found, rematch | `:1618-1802` | musicMenu | |

**Voice lines and barks:** **there is no voice-over.** All 947 story lines (`storyLines.ts`, 69 quests) are **text**.
Speakers include Wizard Sproto (332 lines), Arena Voice (91), each boss (53-83 each) and "On screen" (65). In fights,
`StoryDirector` (`storyDirector.ts`) shows HUD quips **only in the gauntlet**:
- a sting at round intro (`:166-172`)
- a **callout line on each power cast, volley and Ultimate wind-up**, matched by power name (`:53-75`, `story.ts:242-252`;
  for example *Carpet Sweep* → "Sweep! That's just me dusting the welcome mat!")
- **hurt lines** on boss hits of 16+ damage, at most one every 7 s (`:76-85`)
- partner-down lines, life-pack and ticket lines, fire-cap lines and perfect-reflect lines
- a rotating "bark" pool every 8.5 s (`:146-164`)
- stage-entry lines, which appear on the cinematic card (`BossCinematic.ts:565`)

These are ready-made **VO bark slots** (callout = attack tell, hurt = pain grunt, stage-entry = transformation taunt).
For a cartoon game, short **non-verbal "gibberish" voice barks** per boss (Sahil: a merchant chuckle; Obama: a rally "hey!";
The Midget: a squeaky "mine!"; Broccoli: "yooo"; Glowie: a radio click and murmur; Tinubu: a demonic growl) would work without
full VO. **Cutscenes:** `public/assets/cutscenes/` contains only a `.gitkeep`. Planned stills are in `docs/cutscene-art/` (CS-01…CS-29,
`EXISTING_CUTSCENES.md`). None are wired in.

---

## 6. Music

### What plays where today

There are only **two** tracks (`manifest.ts:353-354`), both 16 s synthesized placeholders:

- `musicMenu` (0.6, loop) plays on the first gesture (`App.ts:525`), on every menu, boss card, story, results, reveal and completion screen
  (`enterMenuState` `App.ts:1506`, `showResults` `App.ts:1824`).
- `musicBattle` (0.55, loop) plays in **every** match, whatever the mode or boss, from `beginMatch` (`App.ts:1351`) to the results.
- `playMusic` crossfades over 900 ms (`AudioManager.ts:192-210`). Pause ducks to 0.4×. Music has no other dynamics. Nothing
  responds to `bossStage`, `bossEvolve`, `bossCinematic`, health, `suddenDeath`, `fightCap`, `checkpoint` or KO.

**Problems found:**
1. The `victory` and `defeat` stingers (`matchEnd`) play **over** `musicBattle`, which keeps going for another 2.2 s until `showResults`.
   In the gauntlet's single round, `roundWin`/`roundLose` (at KO) and `victory`/`defeat` (3.2 s later) both play, which makes two stingers.
2. The cinematic runs over full battle music. The bossRise, roar and slam beats compete with it.
3. The boss card plays the generic menu track, so nothing builds anticipation for each boss.
4. Each fight lasts 10-25 minutes on one 16 s loop, with no phase change.
5. The spell reveal sits on menu music (see §2).
6. The `fireLoop` ambience plays in menus and in every theme, including indoors.

### Low-health thresholds in code

- **`HUD.ts:644`**: hard-coded `health / maxHealth < 0.3` turns on the pulsing red vignette. This is the visible "low health" cue.
- `CONFIG.lifePacks.lowHealth = 0.4` (`config.ts:1022`): below 40%, the stage's life pack appears early.
- `CONFIG.ai.retreatHealth = 0.3` (`config.ts:1105`), `arenaShifts.aiSeekHealth = 0.6` (AI only).
- **Proposal:** enter `low_health` at < 0.30, matching the vignette, and exit at > 0.40, matching the life-pack threshold.
  The gap between them keeps the state from flapping. Health comes from the `damage`, `lifePackPickup`, `phasePotion`, `springHeal` and `rewardHeal` events, or by polling `game.player`.
  Ideally move 0.3 into `CONFIG` so HUD and audio share it.

### Proposed music director state map for Sproto Duel

States form a stack: one base state, plus overlays and one-shots.

| State | Enter on | Exit on | Content |
|---|---|---|---|
| `menu` | first gesture; `enterMenuState`; `toMenu` | a mode starts | Main theme (the player's heroic wizard motif) |
| `story` | `Menus.showStory` | done or skip | Sparse bed under dialogue (main theme on harp and celesta). The ending uses a tender variant |
| `prefight` (`explore`) | `showBossCard(boss)` | Begin | **The boss's theme, base layer stripped down** (rhythm off, motif on one instrument) over the arena bed |
| `boss_intro` | Match `roundIntro` in a gauntlet (2.4 s intro + 3 s count) | `roundStart` | A 4-6 s boss sting ending on a downbeat that hands off to `boss_p1` exactly on "Duel!" |
| `boss_p1` | `roundStart` with stage 0 | `bossCinematic:start` | The boss's **base** theme. It needs 3+ minutes of variation (A/B/C sections and a stem shuffle) |
| `transform` | `bossCinematic:start` (or `bossEvolve` when headless) | `bossCinematic:resume` | Duck the music to about 15% or stop it on a tail. A riser sits under bossRise, a hit on `burst` (also a pre-hit on the stage-3 false burst) and a boom on `slam`. The next phase enters on `resume` |
| `boss_p2` | `resume` after the change to stage 1 | next transform | The boss theme with the **intense** stems (more percussion, a counter-melody) |
| `boss_p3` (final form) | `resume` after the change to stage 2 | KO | **Intense** theme with the full arrangement, plus a key change up or a new B section. Tinubu's stage 3 is the game's climax |
| `combat` | `roundStart` in Quick Duel, Versus, Online or Practice | round end | The neutral duel theme. Use the `combat_final` variant on the final round or match point |
| `low_health` (overlay) | player HP < 0.30 | > 0.40, KO, or round end | Low-pass and duck the music by about 6 dB and add a heartbeat and a low string tremolo. Do not change tracks |
| `urgency` (overlay) | `suddenDeath`, `fightCap`, the 9-min `stageCap` | round end | Add the tempo or percussion layer and a ticking clock |
| `checkpoint` (one-shot) | `checkpoint` | — | A short "try again" sting, then re-enter the current `boss_pN` from the top |
| `victory` | `matchEnd` where the player wins (stop battle music **at the KO**, `roundEnd`) | results button | A 3-4 s fanfare ending in the boss motif defeated (gauntlet) or the main theme (duel), then a results loop |
| `defeat` | `matchEnd` where the player loses | Retry or menu | A short minor sting (the boss motif, gloating), then a soft loop |
| `reward` | `showSpellReveal` | button | See §2: a spell fanfare and the player's theme in a triumphant voicing |
| `complete` | `showCampaignComplete` | — | The full triumphant main theme |
| pause | `pause()` | `resume()` | Keep it: duck to 0.4× and low-pass |

**Rules:** use `max(stage)` across `game.enemies` for the double fight. In Fight 2, mute The Midget's layer when he is down
(`ko` with a partner), and Obama's lead when he is down. Phase changes should land on a bar line: queue the next phase for
`resume`, because the cinematic already freezes the world for 4-6 s.
A director needs only `App` state calls (as `playMusic` uses today) plus the events listed above. It needs no gameplay changes.

---

## 7. Per-boss musical identity (stylized cartoon fantasy)

| Boss | Base theme (p1 / prefight) | Intense theme (p2 → p3) | Signature spell tells (replace the per-kind `POWER_CAST`) | Phase-change moment |
|---|---|---|---|---|
| **Sahil** (rug merchant, bazaar) | A playful "market haggling" 6/8 swing at about 105 BPM: oud, darbuka/riq, pizzicato strings, a ney flute melody and a sly clarinet. Upbeat and a little shifty | Faster, about 128 BPM: full frame-drum ensemble, brass stabs, a whirling string ostinato and zurna. Stage 3 *Full Rug Pull* puts the melody in a "too good to be true" major and has it collapse | *Carpet Sweep*: a rising ney swoop + fabric flap over the 1.1 s warning. *Bazaar Rain*: a cash-register "ka-ching" and a darbuka roll accelerating into the landings. *Magic Carpet Drop*: a merchant bell on lock and a descending whistle over 0.85 s | Burst: coins (existing) + a till drawer slam. Into stage 3 the music does a **tape stop**: the rug is pulled from under the track, and the intense theme drops in on the slam |
| **Bitcoin Obama & The Midget** (crypto pump and dump) | Bouncy synth-funk "rally" at about 112 BPM: slap bass, a pseudo-patriotic snare march, campaign brass and stock-ticker arpeggios. The Midget's own layer is a hyperactive toy-piano and kazoo-synth hop motif | EDM build "To the Moon": risers, a supersaw and a sidechained pump at 128 BPM. Stage 3 *Dump*: same melody, **minor, detuned, pitch drooping** like red candles | *Green Candles*: ascending blips, one per eruption step (0.14 s). *Shill Calls*: a cartoon ringtone motif. *Liquidation*: a descending "wah-wah" synth trombone per ring. *Tantrum Stomp*: a toy kick drum. *To the Moon*: a rocket riser over the 1.4 s track. *Pig Rain*: oinks pitched to the barrage | Stage 2: a **key change up a semitone** (the pump). Stage 3: the candles crash and the music crashes too (a pitch dive into a minor reprise). When one falls, his layer drops out with a "sad trombone" tag |
| **Broccoli Head** (vaping streamer, LA) | Lo-fi hip-hop / vaporwave at about 85 BPM: vinyl crackle, warm Rhodes, a mellow 808, pitched vocal chops ("chat!") and a sunset-synth pad | **Hyperpop / phonk**: distorted 808 cowbell, glitter arps, at 140-150 BPM (half-time feel). The stage 3 *Colossus* adds a big detuned lead | *Floret Mortar*: a "thoonk" mortar launch + a crunchy veggie rattle. *Hotbox*: a long bubbling inhale with the music low-passed ("smoked out") during the 0.95 s warning. *Big Exhale*: a sub-drop whoosh with the cone. Donation-alert "ding" on each volley | The inhale is a filter sweep closing the music. The exhale blasts back with the drop. A "new subscriber!" chime on the burst |
| **Glowie** (federal agent, office) | Spy-thriller cool at about 96 BPM: upright bass walk, a surf/twang guitar, brushed snare, muted trumpet, vibraphone, under a fluorescent-hum drone | Industrial breakbeat + glitch at 140 BPM: bitcrushed stutters ("[REDACTED]" gaps where the music drops out for a beat), a big-band brass hit, siren synth. Stage 3 *Black Ops*: dark, a heartbeat kick, night-vision synth | *Drone Strike*: a quadcopter whine following the 1.8 s track, then lock-on beeps speeding up into a 0.75 s plunge whistle. *Flashbang*: a pin-pull "tink" + a rising whine over 1.15 s, then a tinnitus ring on pop (if stunned). *Suppressing Fire*: a slide-rack "chk-chk" + a brass hit | Glitch: the music **stutters and bitcrushes**, then cuts to silence on the burst. Lock beeps (existing) tick in tempo. The gunfire into the sky is the drum fill into the next phase |
| **Tinubu** (soul-hungry demon, caldera; final boss) | Ominous at about 90 BPM: a **talking-drum and dundun ostinato** with shekere, a low male choir drone, bowed bass and distant brass. Treat the West African influence with respect, not as caricature | Epic final boss: full orchestra and choir chant, pipe organ, taiko-style hits and distorted low guitar. Stage 3 *Inferno Incarnate* is the climax with the whole palette, choir in the upper register and a fast drum line | *Hellfire Pillars*: a pitched talking-drum bend per eruption (0.12 s steps). *Infection*: a sickly detuned bell + a whisper swirl (drain). *Inferno Rings*: a gong swell per ring. *Meteor Rain*: a descending choir glissando + whistling falls | The summoning circle: the music drops to a single drone with choir breath under the column. On the burst comes a **roar + a full orchestral tutti hit**. Stage 3 opens with organ |

**Generic power-tell guidance:** keep each tell inside its `warn` window and end it on the `fire` frame. The rule for
learning is that **the same power always makes the same sound.** Keep the per-kind fallbacks for new bosses, and add per-power overrides keyed by
`power.name` or `boss.id + kind`.

---

## Summary (15 lines)

1. `sahil` Sahil, the RugMaster: bazaar rug scammer. Desert "Grand Bazaar". Sweep → Barrage → Strike. 3 bars (1400/1450/1500).
2. `obama` Bitcoin Obama + partner `midget` The Midget, Pump & Dump Duo, a double fight in the "Blockchain Void". Separate bars and stages; the round ends when both are down.
3. `broccoli` Broccoli Head, the Floret Lord: vaping LA streamer. City "Los Angeles". Barrage → Cloud → Cone.
4. `agent` Glowie, Government Enforcement: federal agent. "Government Office". Drone Strike → Flashbang → Sweep.
5. `tinubu` Tinubu, the Unshackled Demon: final boss after souls. Volcano "Hellfire Caldera". March → Seekers (drain) → Rings + Meteor Barrage.
6. Phases are not HP fractions. Every boss has 3 stages, each with its own HP bar. An empty bar triggers `evolveTo` (BossStages.ts:217) and a cinematic of 3.2 s or 4.4 s.
7. Each stage lasts about 5 minutes and a fight 10-25 minutes. Each stage adds attacks, damage ×1.2/1.4/1.5, an arena shift (pools and spring at stage 2, vents at stage 3) and a 33% heal potion.
8. Transformation sound = shared beats (bossRise, roar, slam) + per-boss CineCues (transformStyles.ts). The stage-3 false burst and the `end` beat have no sound.
9. Power tells are per kind, not per boss (AudioManager.ts:65-86). No boss has a signature telegraph yet.
10. Reward moment: results "Continue" → `App.showSpellReveal` (App.ts:1566) → `spellLearned` sting (2.3 s placeholder), on a screen that waits for the player. It plays only on the first learn and sits over musicMenu.
11. Then the CONNECT-N story scene (`playPending`, App.ts:1616) shows a text "NEW SPELL LEARNED" line. No voice-over anywhere: 947 text lines, with gauntlet-only HUD quips.
12. Arenas: moonlit (Quick Duel, Online, Versus, Practice, menus), desert, void, city, office, volcano. grove and glacier are unused.
13. Ambience: only one global `fireLoop`, never stopped, not positional. Proposed: a bed per theme, plus a positional fire ring and 10 braziers, plus layers per arena shift.
14. Music: only musicMenu and musicBattle. No phase, health or cinematic response. The victory and defeat stingers play over battle music.
15. Low health is `<0.3` (HUD.ts:644 vignette) and life packs use `0.4` (config.ts:1022). Proposed states: menu, story, prefight, boss_intro, boss_p1/p2/p3, transform, combat, low_health, urgency, victory, defeat, reward.
