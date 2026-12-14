# Asset QA: batch 1 (MISSING-MODELS rows 1-8)

**Date:** 2026-12-14
**Branch:** `claude/missing-models-3d-assets-69b439` (not pushed)
**Scope:** rows 1-8 of `docs/MISSING-MODELS.md`. Rows 9-10, the full-detail staff authoring copies,
were left out on purpose.

Renders and screenshots are in `docs/asset-pipeline/sproto-duel/`:

- `concepts/`: the concept art, downsized to 1024 px. The full-size PNGs are kept outside the repo
  in `games/.asset-raw/sproto-duel/concepts/`.
- `refs/`: the style references used for the concept art.
- `qa/`: turntables, Blender clip sheets, stress poses and in-game screenshots.

## Status

| # | Asset | File(s) | Tris | Animations | Status |
|---|---|---|---|---|---|
| 1 | Rival wizard (rigged, 13 clips) | `models/rigged/wizard_rival.glb` (655 KB), static fallback `models/wizard_rival.glb` (347 KB) | 9,951 | 13 clips: idle, run, strafe_l, strafe_r, run_back, jump, cast, cast_big, roll, hit, stun, victory, defeat (lengths below) | PASS |
| 2 | Moonlit pillar | `models/pillar.glb` | 3,869 | none (static cover; the game wobbles and breaks it in code) | PASS |
| 3 | Pillar stump (`pillarBroken`) | `models/pillar_broken.glb` | 1,891 | none (static stump) | PASS |
| 4 | Debris chunk | `models/pillar_debris.glb` | 382 (budget 400) | none (the game's debris physics tumbles it) | PASS |
| 5 | Arena ruins backdrop | `models/arena_ruins.glb` | 7,400 | none (static backdrop) | PASS |
| 6 | Brazier | `models/brazier.glb` | 1,960 | none (the flame sprite flickers in code) | PASS |
| 7 | Bitcoin Obama stage 3 phones | `models/rigged/obama_stage3.glb` (+1,018) | 8,388 total | the boss rig's 13 clips (phones skinned to the hands) | PASS (rigged look; see note) |
| 8 | The Midget stage 3 phones | `models/rigged/midget_stage3.glb` (+1,018) | 8,636 total | the boss rig's 9 clips (phones skinned to the hands) | PASS (rigged look; see note) |

None of the static pieces got Blender animation: each one is static or animated by the game's code. A later batch could key small idle motions, such as a brazier sway or drifting ruins dust, under the newer "Blender animates every model" rule. No asset needed a re-roll, so nothing is parked. `npm run check:assets` passes, and every file is
within its triangle budget.

## Pipeline

1. **Concept art (Higgsfield).** GPT Image 2.6 at 2K, high quality, with the style references
   attached. Every image has a blank background, and the rival is drawn in a T-pose. The rival got
   a front sheet plus left, back and right views.
2. **3D (Tripo P2).** Multiview for the rival, image-to-model for the props and the phone.
3. **Blender, headless.**
   - `tools/blender/process_static.py` (static pieces): one material, decimated to budget, turned
     to face +Z, fitted to height.
   - `tools/blender/build_rival.py` with `tools/blender/rival_plan.json` (the rival).
   - `tools/blender/prep_phone.py` (the phone).
   - `tools/blender/render_ref.py` (QA renders).
4. **Phones in the rigs.** `tools/blender/bake_phones.mjs` uses gltf-transform, so the rigs stay
   meshopt-compressed and quantized. Placements are in `tools/blender/boss_phones.json`.
5. **Compression.** `gltf-transform optimize` with meshopt and WebP (2048 px for wizards, 1024 px
   for props).

## Rival (row 1)

**Rig:**

- Tripo auto-rig (v3.0 biped, mixamo spec), renamed to the game's 24-joint skeleton (plus
  `headfront`).
- 42 finger and toe-end vertex groups merged into the hands and toe bases.
- One skinned mesh and one material, facing +Z, feet at y = 0, 1.85 m tall, `Armature` scale 0.01.
- 0 unweighted vertices.

**Staff:**

- `socket_staff` under RightHand puts the staff orb exactly at the sim muzzle in the idle: (-0.340,
  1.800, 0.440) in glTF, which is 0.44 m forward, 1.8 m up and 0.34 m right. The sim constant
  (`RIVAL_MUZZLES` in `src/sim-core/world.ts`) is unchanged.
- The manifest muzzle is `[0.2378, 0.973, 0.1838]` × 1.85, the same point.
- In the browser, `anim.sockets_follow_bones` puts the spawn point 0.04 m from the staff at release.
- The Quick Duel rival has no staff equipped, so `WizardVisual.attachStaff` now mounts a plain
  procedural staff in the team's spell colour on any staff-holding model with a `socket_staff`.
  Before this, a rival GLB would have shown an empty hand.

**Clips.** Lengths are in seconds. The "Seam" column is the largest bone rotation difference
between the first and last frame. Foot slide is the planted foot's travel within 3 cm of its lowest
point.

| Clip | Length | Source (Tripo preset) and Blender work | Seam | Root drift | Foot slide |
|---|---|---|---|---|---|
| idle | 2.042 | idle 23-72, crossfade loop | 0.04° | 0 | 1.6 cm |
| run | 1.208 | run 11-26 at 0.525× speed (about 2.1 m/s per rate unit), loop | 0.04° | 0 | in-place cycle* |
| strafe_l | 1.208 | the run, hips turned 70° and the spine twisted back | 0.04° | 0 | * |
| strafe_r | 1.208 | the run, hips turned -70° | 0.04° | 0 | * |
| run_back | 1.208 | the run reversed, spine leaned back | 0.03° | 0 | * |
| jump | 0.667 | jump 11-27 (one hop) | one-shot | 0 | n/a |
| cast | 0.958 | cast_a_spell 46-80 at 1.5×; staff aimed at the target from 10% | one-shot | 0 | n/a |
| cast_big | 1.708 | cast_a_spell 34-96 at 1.5×; staff aimed from 30% | one-shot | 0 | n/a |
| roll | 1.000 | dive 19-58 at 1.6× | one-shot | 0 | n/a |
| hit | 0.875 | hit_to_body_01 1-32 at 1.5× | one-shot | 0 | n/a |
| stun | 2.083 | frightened 11-61, loop, keyed head sway | 0.12° | 0 | n/a |
| victory | 5.500 | victory_celebration 2-134, loop | 0.03° | 0 | 8.4 cm |
| defeat | 3.000 | fall 1-73, keeps its travel (stagger back, fall) | one-shot | 1.39 m (intended) | n/a |

\* The locomotion clips are in place: root motion is pinned and the game moves the body. Their
foot "slide" figure (about 48 cm) is the stride itself, not slipping. In the game,
`anim.root_motion_pinned` passes: hips stay within 0.12 m and feet within 0.14 m.

**Release times:** `castPeak` 0.5 s and `castBigPeak` 0.8 s. At those times the orb is about 1.7 m
in front at chest height.

**Feet:** a 3.5 cm hips lift keeps the idle's soles at the floor (lowest point -0.4 cm).

**Browser QA:**

- `anim.*` 10/10, including `anim.staff_clear_of_body` (for the player) and the rival in
  `rigged_preferred_when_present` and `root_motion_pinned`.
- `muzzles.*` 9/9.

**Renders:**

- `qa/rival_clips_blender.jpg`: 13 clip strips with a staff stand-in.
- `qa/rival_stress_*.jpg`: crouch-and-reach and twist-overhead stress poses. No tearing.
- `qa/ingame_rival_clips.jpg`: every clip in the moonlit arena, with the mounted staff.

## Static pieces (rows 2-6)

All of these face +Z, so they need no `rotationY`.

- **Pillar.** Fitted to 5.5 m.
- **Stump.** Fitted to 1.0 m. The core ring is about the 1.96 m stump collider, and a rubble skirt
  reaches 2.5 m.
- **Debris.** One mesh, one material, 382 tris. In the game it tumbles and settles with shadows
  (`qa/ingame_debris.jpg`).
- **Ruins.** Fitted to 6 m, an arch and broken columns.
- **Brazier.** Fitted to 1.6 m (rim at about 0.9 m). The code puts its flame sprite at 0.75 m with
  a 1.4 m tall glow, so the fire shows in the bowl and above the rim (`qa/ingame_brazier.jpg`). No
  conflict, and nothing changed.

`qa/ingame_arena_pieces.jpg` shows the arena overview, a pillar, a just-broken stump and the ruins.
`qa/*_turntable.jpg` has turntables.

## Phones (rows 7-8)

**What changed:**

- The Tripo phone was prepared by `prep_phone.py`: 509 tris, one material, screen toward +Z,
  1 unit tall.
- It is baked into the rigged stage 3 looks of both bosses, one phone in each hand, skinned only
  to RightHand or LeftHand, so it follows every clip.
- Placement comes from the code-built phone at the idle's first frame. It is then raised 0.25 of
  its height along its own axis and made 15% bigger, so it clears the fist.
- In the idle, the phones' centres were within 0.4 cm of the code-built phones before that lift.
- `levels.ts` no longer sets `prop` on those two muzzles, so no code-built phone is drawn on top.
- `muzzles.partner_fires_from_phones` now checks that the code-built phones are off and the rig's
  `boss_phones` are present.

**Screenshot:** `qa/ingame_stage3_phones.jpg`. The Midget holds a phone in each hand. Obama's
phones are dark against his dark coat in the idle and easier to see in the raised cast.

**Note:** the static fallbacks (`models/bosses/{obama,midget}/stage3.glb`) are not changed. They
are loaded only when the rigged file is missing, and they would now show empty fists.

## Checks

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run check:assets` | pass (exit 0) |
| `npm run build` (prod-debug check, server-sim build) | pass |
| `npm run check:server-sim` | pass |
| `npm test` | pass: 67 files, 501 tests. An earlier run under heavy load (load average 150-330) had 3-5 timeouts, a different set each run. The re-run at a load average of about 50 is fully green. |
| Lint | the repo has no lint script |
| Browser QA (dev server, `__duel.qa.runAll`) | muzzles 9/9, anim 10/10, visual 1/1, pillar 2/2, arena 10/10, feel 1/1, stages 15/15, duo 13/13, skins 10/10, wizard 2/2, stun 3/3. Campaign 15/16: `campaign.ladder_escalates` (a Broccoli Head DPS sample) failed once and passed when re-run, so it is flaky and not touched by this batch. |

## Credits

| Pool | Spent by this batch | Balance |
|---|---|---|
| Higgsfield (concept art, GPT Image 2.6 2K high) | 36 credits (18 images) | 2,664 after this batch. The nobu session spends from the same pool, and the ledger shows 2,918 after this batch's last image. |
| Higgsfield 3D | 0 | n/a |
| Tripo | 22 jobs: 1 multiview model, 6 image-to-model, 1 rig, 12 retargets, 2 exports | Not readable: the Tripo MCP has no balance tool. Check it in Tripo Studio. |

Every job is in `games/.asset-ledger.csv`.

## For the owner to decide

1. **Sim bundle version.** `src/sim-core/bosses.ts` imports the whole `MODELS` object, although it
   reads only `fitHeight`, so manifest and `levels.ts` edits change `dist/duel-sim.server.js`.
   - The version goes from `11cc9625d6ceefae` to `e930d606c48508b6`.
   - Sim behaviour does not change, and the bundle and golden replay tests pass.
   - The hub would need to re-vendor the bundle for logs from new clients to verify.
   - Separate follow-up: give the sim its own table of boss fit heights, so visual-only asset
     edits stop changing the version.
2. **Tool routing.** Mid-batch, the owner said to use Tripo only for complex characters, bosses and
   animals, and Higgsfield 3D for everything else. The five props and the phone had already been
   generated with Tripo before that rule. I kept them rather than spend credits regenerating them.
3. **Static stage 3 fallbacks.** These are the phone-less static GLBs for Obama and The Midget (see
   above). They are fine while the rigged files ship.
