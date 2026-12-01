# Implementation map

Every still is new art. Nothing in this table is wired. `main` has the live functions in the “Today” column. Open PR #59 (`cursor/story-dialogue-e596`, not merged, not in this checkout) has the story functions in the “When the dialogue lands” column. Those paths were read from that branch. They are not in this branch, and this PR must not add them.

Asset masters: `public/assets/cutscenes/<file>.png` (inbox, `.gitkeep` only). Later WebP: `public/assets/ui/cutscenes/<folder>/<file>.webp`. The loader would find a WebP if a manifest stem named the png (`src/assets/AssetLoader.ts`). No stem is added here.

Presentation for all of them, unless a row says otherwise: a 16:9 still behind the story card. On PR #59 the card is `Menus.showStory` (one line, Next, Skip, not timed). On `main` there is no card, so the still has nowhere to go until that panel exists. Faces stay out of the left 480 pixels and the bottom 140 pixels. Once vs replay is the flag in the last column. God-mode and other unsaved wins play none of the connectives or the shop (`StoryState.beginConnect` returns false when the win is not saved).

CS-01 is the only picture with Wizard Sproto in it. It plays before Sahil, the first fight. Every other row is an enemy, a non-player NPC, or an object. The camera may sit where the player would stand. His hand, staff, shadow, silhouette, and reflection are not in those frames. Lead names match [CUTSCENE_INDEX.md](CUTSCENE_INDEX.md). A boss leads more than one still only where the plan ties the pitch, the look-closer, and the connective of the same fight.

| ID | Today (main) | When the dialogue lands | Quest next to it | Flag | New |
| --- | --- | --- | --- | --- | --- |
| CS-01 | `App.newGauntlet` → `showBossCard` (`src/App.ts`) | `App.playOpening` → `Menus.showStory`, title “Channel Changed”. Skip still sets the flag and toasts the Remote line, then Sahil’s card. | OPEN, then Sahil’s card | `channelChangedSeen` via `StoryState.markChannel` | NEW |
| CS-02 | `App.startBossFight` on Sahil | `App.playPitch` when `shouldPitch` and boss id `sahil` | `sahil` pre, then the card’s fight | `seenPitch` includes `sahil` | NEW |
| CS-03 | Results, then `showSpellReveal` if the carpet is new | `App.playPending` after the results button, kicker “The Remote”. Extra “Look closer” calls `StoryState.inspect('sq-1')` and a second `showStory`. | CONNECT-1, SQ-1, spell Magic Carpet | `seenConnect` includes `sahil`; `items.floydRug`; `floydRugUnravel` | NEW |
| CS-04 | `startBossFight` on the duo | `App.playPitch`, boss id `obama` | `obama` pre | `seenPitch` includes `obama` | NEW |
| CS-05 | Results for the duo | `App.playPending` for `obama` | CONNECT-2, spell Pump It | `seenConnect` includes `obama` | NEW |
| CS-06 | `startBossFight` on Broccoli | `App.playPitch`, boss id `broccoli` | `broccoli` pre | `seenPitch` includes `broccoli` | NEW |
| CS-07 | Results, then Vape Cloud reveal if new | `playPending` extra, `inspect('sq-3')` | CONNECT-3, SQ-3 | `items.bundlerChatLog` | NEW |
| CS-08 | Same connective, no picture | `playPending` for `broccoli`, before or after the look-closer | CONNECT-3 | `remote` steps to `TRENCH_FLICKER`; `voiceTrenchRecognized` | NEW |
| CS-09 | `startBossFight` on Glowie | `App.playPitch`, boss id `agent` | `agent` pre | `seenPitch` includes `agent` | NEW |
| CS-10 | Results, then Lock-On reveal if new | `playPending` extra, `inspect('sq-4')` | CONNECT-4, SQ-4 | `items.redactedBrief` | NEW |
| CS-11 | Same connective | `playPending` for `agent` | CONNECT-4 | `remote` steps to `TRY_A_TERMINAL` | NEW |
| CS-12 | `startBossFight` on Tinubu | `App.playPitch`, boss id `tinubu` | `tinubu` pre | `seenPitch` includes `tinubu` | NEW |
| CS-13 | Results, then Hellfire Breath reveal if new, then “Claim Victory” | `playPending` for `tinubu` | CONNECT-5, PG-5 later is a toast only | `items.timeSpiritPotion`; `remote` steps to `BUY_TO_CONNECT` | NEW |
| CS-14 | `App.showCampaignComplete` → `Menus.showCampaignComplete` | `App.showCampaignComplete` redirects to `playEnding(false)` when `remote >= 5`, not paid, not already ended, win was saved | END approach | `endingSeen` is set when the player buys or defers | NEW |
| CS-15 | The complete screen, no pull | `finishShop(true)` → second `showStory` with `endingPurchase` + `endingPull` | END buy | `paidInFull`, `items.computer`, `remote` = `SIGNAL_LOCKED` via `StoryState.buy` | NEW |
| CS-16 | Same | Same story card, later lines of that pull | END aftermath | same buy | NEW |
| CS-29 | Same | Same card. The ripple is a panel, not a speaker with a body. `SPEAKER_NAME.voice` is “The Voice” in type only. | END, the unnamed alarm | same buy; `voiceTrenchRecognized` set again in `buy` | NEW |
| CS-17 | No shop on the menu | `finishShop(false)` → `deferShop`, toast, then the sporting clear. A later visit uses `playEnding(true)` because `shopWaiting` is set. | END “Not yet” | `shopWaiting`, `endingSeen` | NEW |
| CS-18 | Quick Duel results, subtitle about the Rival | PR #59: one wizard line on the first Quick Duel win after the gauntlet story is active (`StoryState.noteQuick`, `quickCadenceLine`). Not a `showStory`. The still would be a new card on that results screen only. | SQ-5, SIDE-QD | `quickCadenceSeen` | NEW |
| CS-19 | No second look at the rug | `inspect` path is only wired for sq-1, sq-3, sq-4. SQ-2’s lines exist as `sideScript('sq-2')` and are not given a button. The still is for that button if it is added beside CONNECT-2. | SQ-2, CONNECT-2 | `seenSide` includes `sq-2` | NEW |
| CS-20 | Oasis heals in Sahil’s arena (`levels.ts` spring). No story. | `StoryDirector.onSpring` calls `story.sipOasis()`. The third sip returns true and `say(oasisGrantLine())` puts one quip on the HUD. The fight does not pause. A full-screen still would hide the duel, so this picture is a quip plate, not a `showStory`. | SE-8, `sahil-s2` / `sahil-s3` Oasis | `items.oasisSips` reaches 3; `oasisName` | NEW |
| CS-21 | No roam on moonlit, no shutter prop | Listed in `DEFERRED_QUESTS` as `se-6`. `endingApproach(seenWall)` adds a line only if `sideSeen('se-6')`. No walkable hook yet. | SE-6, then CS-14 must still be the first time a computer is for sale | `seenSide` includes `se-6` | NEW |
| CS-22 | Theme `grove` has a name and no boss | `DEFERRED_QUESTS` includes `se-1`. No match starts there. | SE-1. Not Farmer Broccoli. Not a sixth gauntlet fight. | `seenSide` includes `se-1` | NEW |
| CS-23 | Theme `glacier` has a name and no boss | `DEFERRED_QUESTS` includes `se-2`. | SE-2. The drone is a machine. | `seenSide` includes `se-2` | NEW |
| CS-24 | No trophy room | No function gathers the props. A later optional card after `items` holds more than one keepsake. | After CONNECT items exist. Not HUB-20. | none required; do not grant new items | NEW |
| CS-25 | Oasis is a heal volume, not a door | `DEFERRED_QUESTS` includes `se-3`. | SE-3, during Sahil stage 2 or 3 | `seenSide` includes `se-3` | NEW |
| CS-26 | Water Cooler is a named spring in the office layout | `DEFERRED_QUESTS` includes `se-4`. | SE-4, during Glowie | `seenSide` includes `se-4` | NEW |
| CS-27 | No Remote prop in the arena | `DEFERRED_QUESTS` includes `se-7`. | SE-7, after CS-08 | `seenSide` includes `se-7` | NEW |

Neighbouring systems that stay put: `BossCinematic` (stage 2 and 3 of each fight), `Menus.showBossIntro`, `Menus.showResults`, `Menus.showSpellReveal`, `Menus.showCampaignComplete`. The wand tagline on that last screen is a text proposal in the audit, not an art swap.

`REMOTE_LADDER` on PR #59, in order: `NO_SIGNAL`, `NOT_A_RUG`, `VOID_DEAD_END`, `TRENCH_FLICKER`, `TRY_A_TERMINAL`, `BUY_TO_CONNECT`, `SIGNAL_LOCKED`. Index 0 is the opening. The purchase is the lock, not a sixth boss.
