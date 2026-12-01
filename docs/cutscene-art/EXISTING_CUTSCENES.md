# Existing cutscenes and story surfaces

Audited on `main` at the base of this branch. `main` has no story stills, no Remote, no computer purchase, and no `arcane-duel-story` key. Open PR #59 (`cursor/story-dialogue-e596`, not merged, not in this checkout) adds text beats and the flag key. It does not add pictures. Verdicts below are about pictures and about player-facing lines. This file proposes replacements. It does not apply them.

Nothing on `main` calls a sproto a robot, names a Maker, or names the Egregore. The one live line that fights the story’s own rule is the gauntlet-complete “wand”. The bald sentences fight the shipped mesh; they are in the dialogue plan and in PR #59, not on `main`.

## What is not a cutscene

Searched `src/`, `public/`, `docs/`, and `index.html` for a story module, `bossLines`, Channel Changed, Paid in Full, Egregore, Maker, and robot-as-sproto. On `main` those strings are absent from player text. “Wand” in code comments (`MuzzleFx`, `Wizard.castPoint`) means the generic cast offset, not a line the player reads. `docs/test-lab-plan.md` has a `noindex` robots meta tag for a test page. That is not lore.

`public/assets/ui/player.png` (512×512) matches the wizard albedo and is not shown. `vite` does not mount it. It is a useful sheet of the shipped face. It is not a scene.

Story Pack 1 (in-fight quips in an older milestone) is not in this repo. PR #59 does not import it.

## Save keys on main

| Key | What |
| --- | --- |
| `arcane-duel-progress` | Clears, defeated ids, spells, forgets, practice. `src/campaign/progress.ts` `PROGRESS_KEY`. |
| Run cursor | The fight Continue resumes. Not the progress object. `Campaign`. |
| `arcane-duel-campaign` | Legacy. Read once, never written. |
| `arcane-duel-settings` | Audio, display, controls. |
| `arcane-duel-skin` | Equipped skin. Default wizard. `src/campaign/skins.ts`. |
| `arcane-duel-loadout` | Equipped staff. |

There is no story-seen flag on `main`. On PR #59 the key is `arcane-duel-story` (`STORY_STORAGE_KEY` in that branch’s `src/campaign/storyState.ts`). Flags only move forward. An unsaved win grants nothing.

## 1. Boot line

- **Trigger.** Boot, until assets and the menu are up.
- **Art.** CSS class `loading`. No image.
- **Text.** “Summoning the arena…”. Failure uses `CrashPanel`: “Something broke”.
- **Skip.** None.
- **Beat.** None. It does not say what a sproto is.
- **Verdict.** KEEP.

## 2. Title and mode select

- **Trigger.** `Menus.showMain`. First screen and after quit.
- **Where.** `src/ui/Menus.ts`, `src/ui/spellMenu.ts`. Sigils are WebP in `src/ui/sigil-art/` (`gauntlet.webp` is 250×250; `arena.webp` is 1672×941). Brand is CSS text, Cinzel. `TitleStaffPreview` (`src/ui/TitleStaffPreview.ts`) draws the equipped character on its own canvas during loadout, FOV 26, buffer capped at 900 px.
- **Text.** “Sproto Duel”. Modes: Quick Duel (“Best of three against an AI rival.”), Boss Gauntlet (“Five bosses. One life per fight.”), Local Versus, Online Duel, Practice. Gauntlet setup shows “Fight N of 5”, the boss name, “Begin gauntlet” or “New gauntlet” / “Continue”.
- **Duration / skip.** Stays until a mode is chosen.
- **Beat.** The market is not on screen yet. The live wizard in the preview is the split-face mesh when the rig loads.
- **Verdict.** KEEP. No still replaces the menu.

## 3. Boss pre-fight card

- **Trigger.** `App.showBossCard` → `Menus.showBossIntro` (`src/ui/Menus.ts` around the `showBossIntro` method). Before every gauntlet fight, over an orbiting attract duel. Models load first; toast “Summoning…”.
- **Art.** `bossPortraitHtml` (`src/campaign/portrait.ts`): `ui/bosses/<id>.webp` when it resolves, else an inline SVG (robe, monogram, headgear). Stage row uses `<id>_stage2` and `_stage3`, or a Roman numeral. Palette CSS variables. The card itself is not 3D. The arena behind it is.
- **Text.** “Fight N of 5”, name and title, one `intro` line, arena, “One. 3 life packs”, stage bars, stage names, reward “Defeat to learn”. Buttons “Begin” and “Main Menu”. Stays until Begin or Main Menu.
- **Intros on `main`, exact** (`src/campaign/levels.ts`):
  - Sahil: “Every rug comes with a lifetime guarantee. The rug pull is free.”
  - Obama: “Shiller shills”
  - Broccoli Head: “Leads the LA Vape Cabal.”
  - Glowie: “Unknown”
  - Tinubu: “Infects you to make you sell your tickets.”
- **Beat.** Each card is a sales pitch in one line, except Glowie’s “Unknown”, which tells the player nothing. None of them name a creator or call anyone a robot. Tinubu’s line is the ticket infection, which the story keeps as his cheap trick and then deepens into the soul. PR #59 replaces the card’s one line with the document’s first intro-card hook, including a soul line for Tinubu, and leaves stage names alone.
- **Verdict.** EXTEND. Keep the card, the portraits, and the stage names. The new stills play before Begin (the pitch), not instead of the card. Do not re-draw the portraits as cutscenes.

“Shiller shills” and “Unknown” are thin. They do not contradict the waking story, so they are not given a replacement block here. PR #59 already swaps them. This PR does not.

## 4. Round intro, countdown, “Duel!”

- **Trigger.** `Match.startRound` emits `roundIntro`. Intro phase is `CONFIG.match.introTime` (2.4 s), then 3-2-1, then “Duel!”. `HUD` banners. Input locked until the fight.
- **Art.** CSS type, Cinzel. No picture.
- **Text.** Gauntlet: “Fight N” and the boss line, then the count with that subtitle, then “Duel!”. Quick Duel: “Round N” or “Final Round”. Practice: “Practice” / “Nobody gets hurt here”.
- **Beat.** A sting, not a scene. PR #59’s `StoryDirector.onIntro` adds one spoken line on the HUD during this window (`gauntletStartLine` on fight 1, otherwise a boss sting). The fight is not paused.
- **Verdict.** KEEP. Captions, not illustrations.

## 5. Boss transformation cinematic

- **Trigger.** Every `bossEvolve` in a live gauntlet fight. `BossCinematic` (`src/campaign/BossCinematic.ts`), armed from `App` when cinematics are on. QA and headless runs skip it (`Game.transformCinematics`). In the double fight, only the boss whose bar emptied plays.
- **Art.** Real-time 3D. Letterbox bars (12 vh, 15 vh on stage 3). Camera leaves the shoulder, orbits the boss, FOV 52, distance 2.1× height (`src/config.ts` `campaign.cinematic`). Glow shell, arena-tinted sky, props from `src/campaign/transformStyles.ts`:
  - Sahil `bazaar`: carpets, rugs, sand, gold coins.
  - Obama `shill`: phones, pigs, green candles that crash red.
  - The Midget `tantrum`: dust, hop, ground-pound.
  - Broccoli `vape`: inflate, vapour, florets.
  - Glowie `glitch`: scanner, red lasers, casings, a scanline class for about 0.85 s.
  - Tinubu `hellfire`: circle, column, skulls, eruption.
- **Text.** Eyebrow “Stage 2 of 3” or “Final Form · Stage 3”, the stage name, a square stage portrait when the file resolves, then “3” “2” “1” “Fight!”. Skip hint after 0.5 s: one press speeds the shot to 3.5×. It does not jump to the end. Escape pauses. Durations: 3.2 s into stage 2, 4.4 s into stage 3, then resume 0.9 s, ease-out 0.35 s, grace 0.35 s.
- **Beat.** The scam getting bigger. It is not a dialogue scene. Stage names stay (Friendly Discount, No Refunds, Full Rug Pull, and the rest). They already fit the lies.
- **Verdict.** KEEP. Do not replace this shot with a still. The new art sits between fights.

## 6. Headless stage banner

- **Trigger.** `bossEvolve` only when cinematics are off (QA). “Stage N”, subtitle the stage name, about 2 s.
- **Verdict.** KEEP. Not a shipping scene.

## 7. In-fight callouts

CSS banners and popups. Not scenes. “K.O.” and “Sahil falls” (or the pair, or “You fall”). “Sudden Death”. “The Fire Closes In”. “Checkpoint”. “The Arena Shifts” plus the hazard name. “Life Pack!”. “Golden Tickets!”. “Ultimate Ready”. Power names over the boss (“Carpet Sweep!” and the rest). Clock label “Fight N/5 · One life”.

PR #59 adds `HUD.showQuip` during gauntlet fights only (`StoryDirector.say`). The line sits on the HUD for a few seconds. The fight does not pause. Those quips are type, not pictures.

- **Verdict.** KEEP.

## 8. Results

- **Trigger.** `App.showResults` → `Menus.showResults`. After the K.O. banner. Esc does nothing here.
- **Art.** Boss portrait, small, and the boss palette. No new illustration.
- **Text.** “Victory” or “Defeat”. “Sahil, the RugMaster, falls.” (and the pair’s joint name). Facts: time, stage, life packs, health left. Buttons: “Retry”, “Continue”, “Next Fight”, or “Claim Victory”. A ticket toast can follow a saved boss win. Quick Duel names “Rival”. Local Versus names P1 and P2. Online uses the server outcome lines. None of them sell a computer. PR #59 keeps it that way and adds one result quote from the boss’s pool.
- **Verdict.** KEEP.

## 9. New spell learned

- **Trigger.** First time a gauntlet win teaches a spell. `App.showSpellReveal` → `Menus.showSpellReveal`.
- **Art.** CSS rays and the spell icon. No portrait.
- **Text.** “New spell learned”, the spell name, “Taken from {boss}”, the description, “Yours for good: in every fight from now on, and in Quick Duel.”
- **Beat.** The spell is the scam’s leftover, which the story can say in a connective. The screen itself can stay.
- **Verdict.** KEEP. Connective stills (CS-03, CS-05, CS-07, CS-10, CS-13) play around it on a later wiring, not instead of the icon.

## 10. Gauntlet complete

- **Trigger.** “Claim Victory” after Tinubu. `App.showCampaignComplete` → `Menus.showCampaignComplete`. Moonlit attract behind it.
- **Art.** A row of the five boss portraits. CSS panel `.complete`.
- **Text.** “Boss Gauntlet”. “Conquered”. The tagline below. “First clear. Well duelled.” or a clear count. Buttons “Run It Again” and “Main Menu”.
- **Beat.** On `main` this is the ending. The story’s ending is the computer, before this sporting screen. PR #59 sends the first saved clear through Paid in Full when `remote >= 5`, then this screen. Later clears hit this screen only, with an optional restock line.
- **Verdict.** KEEP the portraits and the screen. The Paid in Full stills (CS-14, CS-15, CS-16, CS-29) play before it. They do not replace the roll of bosses.

### Proposed text replacement

**Current** (`src/ui/Menus.ts`, inside `showCampaignComplete`):

> All 5 bosses have fallen to your wand.

The source is a template: `All ${BOSSES.length} bosses have fallen to your wand.`

**Replacement:**

> All 5 bosses have fallen to your staff.

**Reason.** The live prop is a staff: `wizard_player.glb` carries `staff_sproto` meshes, and the story’s house rule is staffs, never wands. The line is the one player-facing sentence on `main` that fights that rule. It does not call a sproto a robot and it does not name a creator. PR #59 already changes this string to “staff” and is not merged. This brief does not edit the file.

## 11. Practice

Eight lessons, then “Ready to duel”. Instruction, not story. Enter skips a step.

- **Verdict.** KEEP.

## 12. Other player-facing lines

Not scenes. Included so a later pass does not hunt them.

- How to Play describes the gauntlet and the spells. No creator, no robot.
- Loadout: “Wizard Sproto” is the always-unlocked skin (`src/campaign/skins.ts`). Boss skins use the boss’s name. Locked toast: “Beat Sahil in the Boss Gauntlet”.
- Staff names in the rack are mechanical (Sproto Staff, Momentum Staff, Moonward Staff, Nobu Staff, and the relic staves). Nobu here is a staff name, not the dog on screen.
- Exit confirm: the fight ends, progress is kept.
- Online lobby: best of three, 0 Tickets, no wager.

- **Verdict.** KEEP.

## 13. Surfaces the plan describes that main does not play

| Plan id | What the plan wants | On main | Verdict for art |
| --- | --- | --- | --- |
| OPEN | Channel Changed, before fight 1 | `App.newGauntlet` goes straight to `showBossCard` | NEW still CS-01. PR #59: `App.playOpening` → `Menus.showStory`, title “Channel Changed”, once, flag `channelChangedSeen`. |
| Pitches | A skippable pitch after Begin, once per boss | Begin calls `startBossFight` | NEW stills CS-02, CS-04, CS-06, CS-09, CS-12. PR #59: `App.playPitch`. |
| CONNECT-1..5 | Remote check and a keepsake after each saved win | Win goes to results, then the next card or the spell reveal | NEW stills on those beats. PR #59: `App.playPending` → `showStory`, kicker “The Remote”. |
| END | Paid in Full, Buy or Not yet | `showCampaignComplete` immediately | NEW stills CS-14 through CS-17 and CS-29. PR #59: `App.playEnding` / `finishShop`. |
| SQ / SE / PG | Side, secret, post-game | No rooms for them | SHOULD or NICE stills. PR #59 marks SE-1, SE-2, SE-3, SE-4, SE-5, SE-6, SE-7, SQ-6, PG-2, PG-3, PG-4 as deferred: lines exist, no place to walk. |
| HUB-20 | Sprotel in the bar | Not this repo | No still. |

## Proposed text replacement — lines that are not on main

These sentences are in the dialogue document and in PR #59’s `src/campaign/storyLines.ts`. They are not in this checkout. If that PR merges as written, the opening will describe a bald yellow man while the mesh on screen is the split blue-and-yellow sproto. Art in this folder follows the mesh. The lines should follow it too, in the same dry voice.

**Current:**

> ...Bald. Yellow. Holding a stick. Okay.

**Replacement:**

> ...Blue. Yellow. Holding a stick. Okay.

**Reason.** Viewer’s left of the head is blue, viewer’s right is yellow, and the hair is there. He is not bald. The next line (“A staff. Fine. A staff.”) can stay.

**Current:**

> Another bald hopeful. Good. The staff likes a clean head.

**Replacement:**

> Another two-tone hopeful. Good. The staff likes a loud head.

**Reason.** Arena Voice is guessing from the costume. A clean bald head is the wrong guess.

**Current:**

> Bald. Yellow. That's the borrowed one I actually am.

**Replacement:**

> Blue and yellow. That's the borrowed one I actually am.

**Reason.** “Borrowed” stays. That is the waking line: a mind that does not belong to the program. The colours have to match the face.

**Current:**

> Everything's a countdown, bald man. These florets. His career. Your little computer money. Step up.

**Replacement:**

> Everything's a countdown, two-tone. These florets. His career. Your little computer money. Step up.

**Reason.** Broccoli Head’s insult should land on the face the player can see.

A later line uses “bald” for a patch of floor (“a bald patch of floor, remembered”). That one is about the rug, not the body. Leave it.

No proposed line in this file names a creator, a maker, or the Egregore. No proposed line calls a sproto a robot.
