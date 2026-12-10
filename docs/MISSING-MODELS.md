# Missing 3D models

**Date:** 2026-12-10
**Checked against:** `main` at `e44a1d686c9b195421a4961463d75de6e34b04da` (`e44a1d6`, "Re-vendor hub-sdk 0.13.0 ...")

**How I searched.** I started from the code, not the docs. I listed every model path the game can
load: `MODELS`, the `rigged` variants, `THEME_ASSETS` and `OBSTACLE_MODELS` in
`src/assets/manifest.ts`, plus `staffModelPath()` in `src/staff/catalog.ts`. A script checked each
path against `public/assets/` (76 references, 8 missing, which is 6 unique files). I grepped `src/`
for `.glb`/`.gltf`/`.fbx`/`.obj`/`.vrm` and for "placeholder", "stand-in", "TODO" and "drawn in
code". I read every fallback the loader and the arena take when a file is absent. I checked every
model row in `ASSETS.md`, the earlier list in `origin/claude/blender-fixes:docs/BLENDER-TASKS.md`
(2026-11-24), the handoff files, `README.md` and `docs/`. I checked git history (`git log --all`) to
see whether any missing file ever existed. None did. I did not run the game or open a browser, so
the descriptions of what is drawn today come from the code.

`npm run check:assets` cannot catch a missing file: it walks the GLBs that exist
(`scripts/check-assets.mjs:24-37`). On this commit it lists 73 GLBs, all within budget, exit 0.

## Summary

| # | Model | Kind | Status | Where it appears |
|---|---|---|---|---|
| 1 | `models/wizard_rival.glb` (`wizardRival`) | rival | file missing | Quick Duel opponent, Local Versus player 2, online opponent, Practice "Training Dummy", menu background duel |
| 2 | `models/pillar.glb` (`pillar`) | environment | file missing | The 14 cover pillars of the `moonlit` arena (Quick Duel, Versus, online, Practice, menu) |
| 3 | `models/pillar_broken.glb` (`pillarBroken`) | environment | file missing | The stump a `moonlit` pillar leaves when it crumbles |
| 4 | `models/pillar_debris.glb` (`pillarDebris`) | other (debris mesh) | file missing | Flying chunks when cover breaks, in every arena that uses chunk debris (all but `desert` and `office`) |
| 5 | `models/arena_ruins.glb` (`arenaRuins`) | environment | file missing | Backdrop outside the `moonlit` wall |
| 6 | `models/brazier.glb` (`brazier`) | prop | file missing | The fire bowls on the arena wall, in **every** arena |
| 7 | Bitcoin Obama stage 3 phones (`bossObama3`) | prop (boss) | partial | Boss Gauntlet fight 2, Obama's third stage |
| 8 | The Midget stage 3 phones (`bossMidget3`) | prop (boss) | partial | Boss Gauntlet fight 2, The Midget's third stage |
| 9 | `models/staffs/staff_fighter.glb` (full detail) | weapon or staff | file missing (authoring copy, never loaded) | Nowhere in game; the game loads `staff_fighter-lod1.glb`, which exists |
| 10 | `models/staffs/staff_shooter.glb` (full detail) | weapon or staff | file missing (authoring copy, never loaded) | Nowhere in game; the game loads `staff_shooter-lod1.glb`, which exists |

Rows 1 to 6 match `BLENDER-TASKS.md` and are still true. Rows 7 to 10 are new. The sections below
also correct a few details in `BLENDER-TASKS.md`: the brazier count, the debris shape, the
placeholder pillar's shape, and the fact that the brazier and debris models are used in every arena,
not only `moonlit`.

How a missing file is handled, for all rows. `virtual:asset-index` lists only files on disk
(`vite.config.ts:58-60`). `resolveAsset` returns null for anything else
(`src/assets/AssetLoader.ts:24-29`), so `fetchModel` returns null without a warning
(`AssetLoader.ts:312-314`). `instantiate(key)` then returns null and the caller builds a code-made
stand-in (`AssetLoader.ts:177-181`). Every non-boss model loads before the arena and the wizards are
built (`src/core/Game.ts:247-257`, `AssetLoader.ts:124-136`), so a dropped-in file is used from the
next page load with no code change. Rows 1, 7 and 8 are exceptions and need code as well (see
their sections).

---

## 1. Quick Duel rival: `models/wizard_rival.glb`

**Expected asset.** Manifest key `wizardRival`:
`{ path: 'models/wizard_rival.glb', fitHeight: 1.85, clips: WIZARD_CLIPS }`
(`src/assets/manifest.ts:268`).
- Spec: at most 10k triangles, fitted to 1.85 m (`ASSETS.md:49`). Textures 2048² for wizards
  (`ASSETS.md:41-42`). Crimson and gold, orange magic, a silhouette clearly unlike the player's
  (`ASSETS.md:39-40`). The prompt is at `ASSETS.md:64-68`. The rival team colours are robe `#7a1d2c`,
  trim `#ffd2a8`, spell `#ff5a36` (`src/config.ts:1590-1593`).
- Clips the code maps: `idle`, `run`, `strafe_l`, `strafe_r`, `run_back`, `jump`, `cast`,
  `cast_big`, `roll`, `hit`, `stun`, `victory`, `defeat` (`manifest.ts:144-158`). Missing clips fall
  back to procedural motion (`ASSETS.md:116-123`).
- There is no rigged variant. The entry has no `rigged` block, and `models/rigged/` has no rival.
  The rig conventions the game relies on are at `ASSETS.md:105-146`: 24-joint humanoid, facing +Z,
  already fitted, `Armature` scaled 0.01. Adding a rigged rival means adding a `rigged` block, and
  `RIG_SOCKETS` if its glows should ride the hand (`manifest.ts:166-187`). That is a code change.
- The entry has no `rotationY`. Static Tripo exports face +X and need `-90`; rigs face +Z
  (`manifest.ts:44`, `ASSETS.md:112`).
- The entry has no `muzzle`. A model with no muzzle data casts from a generic wand point in front of
  the right hand (`ASSETS.md:232-233`). The deterministic sim fixes the rival's muzzle to the
  placeholder's staff orb: `RIVAL_MUZZLES = muzzleSet([[0.44, 1.8, 0.34]], 1)`
  (`src/sim-core/world.ts:108-109`, matching `PLACEHOLDER_MUZZLES.wizard`,
  `src/wizard/muzzles.ts:65`). A rival model with its staff elsewhere would need this measured and
  changed too.

**What is drawn today.** The primitive placeholder in `WizardVisual.buildPlaceholder`
(`src/wizard/WizardVisual.ts:918-967`): a cone robe skirt, capsule torso, torus collar, sphere head
with two glowing sphere eyes, a pointed cone hat with a brim and band (`WizardVisual.ts:1144-1149`),
one capsule right arm, and no legs or left arm. It holds a code-built staff (cylinder shaft, torus
collar, glowing orb, `WizardVisual.ts:1018-1026`) or, online, the opponent's equipped staff GLB,
scaled from 1.894 m to 1.455 m (`WizardVisual.ts:545-559`, `src/App.ts:1324-1328`). It moves only by
the full-strength procedural motion (`STATIC_PROC`, `WizardVisual.ts:170`, `466`).

**How to see it.** The enemy wizard is built with `wizardRival` (`Game.ts:277`). `setupEnemy(null)`
restores it (`Game.ts:416-433`) whenever `App.dressEnemy(null)` runs: Local Versus (`App.ts:644`),
online (`App.ts:910`), Practice, where the HUD calls it "Training Dummy" (`App.ts:1017-1024`), Quick
Duel (`App.ts:1122`), and the menu (`App.ts:1475`), whose background duel pits the player against
`game.enemy` (`App.ts:225`). Main menu, **Quick Duel**: the opponent is the red primitive figure.
README says the online opponent always shows this default look (`README.md:38`).

**Evidence.**
- `ls public/assets/models/wizard_rival.glb public/assets/models/rigged/wizard_rival.glb`: both
  "No such file". `git log --all -- public/assets/models/wizard_rival.glb` is empty.
- Dev console: `__duel.game.assets.instantiate('wizardRival')` returns `null`
  (`AssetLoader.ts:177-181`).
- Still claimed correctly in `docs/test-lab-plan.md:71` and `docs/cutscene-art/STYLE_GUIDE.md:41`.

---

## 2. Moonlit pillar: `models/pillar.glb`

**Expected asset.** Manifest key `pillar`: `{ path: 'models/pillar.glb', fitHeight: 5.5 }`
(`manifest.ts:269`), used as the `moonlit` theme's pillar slot (`manifest.ts:384-389`).
- Spec: at most 4k triangles, 5.5 m tall, about 1.7 m wide, roughly round because the collider is a
  cylinder (`ASSETS.md:50`; prompt `ASSETS.md:70-73`). Textures 1024² (`ASSETS.md:41-42`). The
  collider is `radius: 0.85, height: 5.5` (`src/config.ts:216-217`). The shaft is scaled in x/z to
  the collider (`src/arena/Arena.ts:917-919`).
- Unlike the other themes' pillars, this entry has no `rotationY: -90` and no `maxTriangles`
  (compare `manifest.ts:379`). So the loader warns only above 10,000 (`AssetLoader.ts:421-423`), and
  `check:assets` also budgets it at 10,000 (`scripts/check-assets.mjs:14-22`), not the 4k in
  `ASSETS.md:50`.

**What is drawn today.** `ThemeKit`'s `column` look (`src/arena/themeKit.ts:255-266`): base, shaft and
capital cylinders merged into one mesh with the procedural stone texture, plus a glowing torus rune
band. It is chosen when the theme has no pillar file (`Arena.ts:817-824`, `893-897`). The theme is
`style: 'column'` (`src/arena/themes.ts:111`). That is not quite the "plain cylinders" in
`BLENDER-TASKS.md`.

**How to see it.** Any Quick Duel, or the main menu background. The 14 pillars are two rings of
6 and 8 (`config.ts:212-215`).

**Evidence.** `ls public/assets/models/pillar.glb`: no such file. `MISSING MODELS.pillar` and
`MISSING THEME_ASSETS.moonlit.pillar` from the manifest cross-check.

---

## 3. Moonlit pillar stump: `models/pillar_broken.glb`

**Expected asset.** Manifest key `pillarBroken`:
`{ path: 'models/pillar_broken.glb', fitHeight: 1.0 }` (`manifest.ts:270`).
- Spec: at most 2k triangles, fitted to 1.0 m, the same footprint as the pillar (`ASSETS.md:51`;
  prompt `ASSETS.md:75-78`). It is budgeted at 10,000 by the loader and `check:assets` (no
  `maxTriangles`), as for row 2.
- Only the `moonlit` theme uses it. `stump()` asks for it only when
  `res.theme.id === 'moonlit' && p.shape.kind === 'pillar'` (`Arena.ts:899-902`). Every other theme's
  stumps stay procedural (see "Checked and fine").

**What is drawn today.** `ThemeKit.makeStump`: one of three jagged, flared cylinder stumps, 0.9 m
tall (`themeKit.ts:160-171`, `409-420`).

**How to see it.** Quick Duel: shoot one pillar until it crumbles. It has 70 hp (`config.ts:218`)
and a bolt does 4 (`config.ts:497`).

**Evidence.** `ls public/assets/models/pillar_broken.glb`: no such file.

---

## 4. Debris chunk: `models/pillar_debris.glb`

**Expected asset.** Manifest key `pillarDebris`:
`{ path: 'models/pillar_debris.glb', fitHeight: 0.5, maxTriangles: 400 }` (`manifest.ts:271`).
- Spec: at most 400 triangles, one stone chunk, instanced up to 160 times (`ASSETS.md:52`; prompt
  `ASSETS.md:80-82`). `check:assets` budgets any path containing "debris" at 400
  (`check-assets.mjs:15`).
- The code uses only the first mesh in the file, bakes its transform, and rescales it to a 0.22 m
  bounding radius (`Arena.ts:1008-1024`). One mesh and one material is what it can use.
- It is built once, with the arena (`Arena.ts:345-346`), and kept as the chunk geometry for every
  theme whose debris is not `panel` (`Arena.ts:826`). That is every theme except `desert`
  (`themes.ts:290`) and `office` (`themes.ts:435`). It is not moonlit-only.

**What is drawn today.** Flat-shaded `DodecahedronGeometry(0.22)` chunks in one InstancedMesh of 160
(`src/arena/Debris.ts:18-23`). They are dodecahedrons, not the "box chunks" in `BLENDER-TASKS.md`.

**How to see it.** As for row 3: crumble a pillar in Quick Duel and watch the chunks fly.

**Evidence.** `ls public/assets/models/pillar_debris.glb`: no such file.

---

## 5. Moonlit backdrop: `models/arena_ruins.glb`

**Expected asset.** Manifest key `arenaRuins`: `{ path: 'models/arena_ruins.glb', fitHeight: 6 }`
(`manifest.ts:272`), used as the `moonlit` theme's prop slot (`manifest.ts:389`).
- Spec: at most 8k triangles, fitted to 6 m, placed 8 times, 8 m outside the wall (`ASSETS.md:53`;
  prompt `ASSETS.md:84-86`). The code matches: `PROP_COPIES = 8` at `wallRadius + 8`
  (`Arena.ts:27`, `928-940`). There is no `rotationY` or `doubleSided`, unlike the other themes'
  props (`manifest.ts:380`). Budgeted at 10,000 by the loader and `check:assets`.

**What is drawn today.** The `stones` props: 38 instanced, flat-shaded box slabs 3 to 9 m tall, in
rings 5 to 9.8 m outside the wall (`themeKit.ts:728-744`; theme `props: { style: 'stones' }`,
`themes.ts:112`). A prop file replaces them (`Arena.ts:795-798`).

**How to see it.** Quick Duel or the menu: look past the wall.

**Evidence.** `ls public/assets/models/arena_ruins.glb`: no such file. `MISSING MODELS.arenaRuins`
and `MISSING THEME_ASSETS.moonlit.prop` from the manifest cross-check.

---

## 6. Wall brazier: `models/brazier.glb`

**Expected asset.** Manifest key `brazier`: `{ path: 'models/brazier.glb', fitHeight: 1.6 }`
(`manifest.ts:273`).
- Spec: at most 2k triangles, fitted to 1.6 m, an empty bowl because the flame is added in code
  (`ASSETS.md:54`; prompt `ASSETS.md:88-90`). Budgeted at 10,000 by the loader and `check:assets`.
- **Count:** `ASSETS.md:54` says "placed 8 times". The code places `CONFIG.arena.braziers`, which is
  **10** (`config.ts:206`, `Arena.ts:1026-1028`).
- The braziers are built once in the `Arena` constructor (`Arena.ts:338`), not per theme. A theme
  change only re-tints the bowl material and the flame (`Arena.ts:829-830`). So the model would
  appear in **every** arena, boss arenas included. A loaded GLB keeps its own materials: the
  per-theme bowl tint applies only to the placeholder (`Arena.ts:1034-1043`).

**What is drawn today.** An open `CylinderGeometry(0.42, 0.22, 0.35)` bowl on a short cylinder stem,
with an additive glow sprite as the flame (`Arena.ts:1034-1053`), on the wall at y = 1.4
(`Arena.ts:1031-1033`).

**How to see it.** Any match. Look at the top of the ring wall.

**Evidence.** `ls public/assets/models/brazier.glb`: no such file.

---

## 7. Bitcoin Obama stage 3 phones (`bossObama3`)

**Expected asset.** No separate path. The stage model `models/bosses/obama/stage3.glb` and its rig
`models/rigged/obama_stage3.glb` both exist, but the hands are empty fists.
- `ASSETS.md:220` records it: "fists (phones drawn in code)". So does `src/campaign/levels.ts:293`.
- The stage's muzzles are `twoPhones(..., true)` (`levels.ts:304`). The third argument is `prop`:
  "The model's hand is empty here: draw a small code-built prop (a phone in a fist)"
  (`src/wizard/muzzleSets.ts:26-27`, `50-51`).
- No manifest key or spec exists for a phone model. Removing the code-built phone means either
  phones baked into the stage 3 mesh and rig (re-measure the muzzles, `ASSETS.md:196-199`) or a
  new prop slot, plus `prop: false`. Both need code.

**What is drawn today.** A code-built phone in each fist: a black `BoxGeometry(0.5, 1, 0.09)` body
and a glowing `PlaneGeometry` screen, scaled per look (`WizardVisual.ts:113`, `146-147`, `712-723`),
shown when the muzzle has `prop` (`WizardVisual.ts:691`).

**How to see it.** Boss Gauntlet, fight 2, bring Obama to his third stage (1/3 health).

**Evidence.** QA scenario `muzzles.` expects it: "stage 3: no phones drawn in the fists"
(`src/qa/muzzleScenarios.ts:327`). Run `await __duel.qa.runAll('muzzles.')` in the dev build.

---

## 8. The Midget stage 3 phones (`bossMidget3`)

Same as row 7, for `models/bosses/midget/stage3.glb` and `models/rigged/midget_stage3.glb`.
`ASSETS.md:223` and `levels.ts:344` record "fists (phones drawn in code)". The muzzle is
`twoPhones(..., true)` (`levels.ts:357`). What is drawn and the evidence are as for row 7. See it
in Boss Gauntlet fight 2: bring The Midget to his flying third stage.

---

## 9 and 10. Full-detail Fighter and Shooter staffs

**Expected asset.** `models/staffs/staff_fighter.glb` and `models/staffs/staff_shooter.glb`.
- `src/staff/catalog.ts:10-12` says: "The full `staff_<name>.glb` files sit beside it for a later
  close-up." That holds for the other six staffs but not these two. Only their `-lod1.glb` files were
  ever committed (`git show --stat fd680a2`, "Add relic-unlocked Fighter and Shooter staves (#40)").
- The game never loads full-detail staffs. `staffModelPath()` returns the `-lod1` file
  (`catalog.ts:114-116`), and `ARCHIVED_ASSETS` keeps full-detail staffs out of the asset index and
  `dist/` (`vite.config.ts:11-18`; `CLAUDE_HANDOFF_STATUS.md:25`). They are authoring copies, written
  by `tools/blender/finish-staff.mjs` (`vite.config.ts:14-15`).
- Spec: none beyond the general 10k budget (`check-assets.mjs:21`). The existing full staffs run
  7.5k to 10k triangles at 1.86 to 1.89 m (`npm run check:assets`).

**What is drawn today.** Nothing is missing in play. Both staffs render from their LOD1 files.

**How to see it.** Not visible in game. `ls public/assets/models/staffs/`.

**Evidence.** `ls public/assets/models/staffs/staff_fighter.glb public/assets/models/staffs/staff_shooter.glb`:
no such file. `git log --all` for either path is empty.

---

## Checked and fine

Each of these looks placeholder-like but is deliberate, with the source given.

- **Spell effects** (bolts, orbs, shield, stun beam, ultimate wave, fire ring, sparks, smoke, muzzle
  effects): "particle systems and shaders written in code, as requested" (`ASSETS.md:404-409`).
- **Boss projectiles** (rugs, carpets, phones, pigs, broccoli, bullets, grenades, hellfire, skulls):
  "low-poly meshes built in code too" (`ASSETS.md:410-412`; `levels.ts` `skins`, `ASSETS.md:239`).
- **Brazier flame:** "A flame glow is added in code" (`ASSETS.md:54`).
- **Obstacle stumps** after a crumble: "Stumps stay procedural" (`ASSETS.md:248`). **Office**
  cabinets, copiers, water coolers and desk stumps stay procedural (`ASSETS.md:270`). The themes'
  pillar stumps have no slot either: the five theme slots are floor, sky, stone, pillar and prop
  (`ASSETS.md:261-271`), and only `moonlit` asks for `pillarBroken` (`Arena.ts:899-902`).
- **Golden ticket:** a flat card by design. Its face texture exists
  (`public/assets/textures/golden_ticket.webp`); the card is a `PlaneGeometry`
  (`src/arena/GoldenTickets.ts:160-171`).
- **Boss placeholders:** every boss stage has a static GLB and a rigged GLB (36 files, all within
  budget). The primitive boss look in `WizardVisual` is only a fallback.
- **Life pack, the six obstacle models and the 14 theme pillars and props:** all on disk and within
  budget (`npm run check:assets`).
- **Every rigged GLB** named by the manifest exists (19 files). `midget_stage3` has 9 clips, not 13,
  on purpose (`ASSETS.md:128-130`).
- **Player static mesh `wizard_player.glb`:** exists. It is a runtime fallback when the rigged file
  fails to load (`CLAUDE_HANDOFF_STATUS.md:26`).

**Code-built, no model slot (not counted).** These obstacle kinds are drawn only from code
(`src/arena/obstacleKit.ts`) and have no entry in `OBSTACLE_MODELS` (`manifest.ts:409-417`) or
`ASSETS.md`: `cart` and `pots` (desert), `candle` and `block` (void), `shelter` and `planter` (city),
`ruin` (volcano) and `glass` (office). Nothing in the repo calls them placeholders or plans models
for them, so I did not list them as missing. Whether they should get models is the owner's call.

## Not checked

- **How the placeholders look on screen.** I did not run the game or a browser. The descriptions
  come from the code.
- **Whether the shipped player mesh matches `ASSETS.md`.** `docs/cutscene-art/STYLE_GUIDE.md:37`
  says the `wizard_player` prompt at `ASSETS.md:58-62` is stale. The mesh is a split blue-and-yellow
  sproto, not a cobalt pointed-hat mage. I did not inspect the mesh's textures.
- **The quality of the existing boss, theme and obstacle models,** skinning and foot sliding
  included. `BLENDER-TASKS.md` lists this under "Not checked" too.
- **Non-model assets** listed in `ASSETS.md`. In passing: `public/assets/textures/` has no
  `arena_floor`, `arena_floor_normal`, `pillar_stone` or `sky_night` (so the `moonlit` floor, sky
  and stone are procedural), `public/assets/ui/` has no `icon_*` spell icons, and `public/assets/audio/`
  holds only `placeholder/` sounds. These are outside this audit.
