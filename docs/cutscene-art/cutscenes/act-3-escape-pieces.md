# Act 3 — Escape pieces

The way out of this layer is a computer that has to be paid for. These stills are the pieces: a bar of light on a blank Remote, a bottle that will not open, the shop, the choice to leave it, a spring, a shelf. None of them show the player. The creator is not a piece.

Shared presentation: 16:9 still, story card on the left and along the bottom, Next and Skip, not timed. Left 480 pixels and bottom 140 pixels stay dark. No labels on the props. No hands unless they belong to the enemy in that still.

---

## CS-11 — Try a Terminal

**Act 3. Must. New. Player in frame: no.**

**Story beat.** After Glowie, the Remote’s blank glass grows one thin bar of light. It is not a sentence. Somewhere in the moonlit wall a shutter is still shut. Plan `CONNECT-4`. Ladder step `TRY_A_TERMINAL`. This must not show a computer for sale. CS-14 is the first time a machine is sitting in a window.

**Decision.** The blue hand and the small wizard were the player. Glowie leads, plan-tied to CS-09 and CS-10. He is leaving, seen from behind at a green-lit doorway. His blank badge and the Remote lie on the moonlit stone. The shutter is shut. No one stands on the near side of the court.

**Where it is implemented.** New. On `main`, a saved Glowie win is results, then Lock-On’s reveal if the spell is new, then Tinubu’s card. On PR #59, `playPending` for `agent` runs `beginConnect`, which bumps `remote` to 4 and sets `items.redactedBrief`. The look-closer is CS-10. This still is the Remote half of that same `showStory`, before Tinubu’s card. Once (`seenConnect` includes `agent`).

**Image spec.** Two stills. Folder `terminal-hint`. Attach Glowie’s stage-1 sheet only.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-11-01-bar.png` | `public/assets/ui/cutscenes/terminal-hint/01-bar.webp` |
| 2 | `public/assets/cutscenes/cs-11-02-shutter.png` | `public/assets/ui/cutscenes/terminal-hint/02-shutter.webp` |

**Motif.** One horizontal bar of cyan on otherwise blank glass, the handheld lying on stone. A closed wooden shutter. Glowie’s back, black suit, walking toward a green doorway, not toward the camera.

**Shot 1.** The Remote on moonlit stone, one thin cyan bar, nothing else on the glass. Glowie’s blank white badge beside it. His back is small and far, at a green-lit door.

**Shot 2.** Wide ruins. The shutter is down. No window display. Glowie is a small black suit at the far green door. The near court is empty. The fire ring repeats.

### Prompts

**CS-11 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, not photoreal. A small dark handheld lies on moonlit stone. The glass is blank except for one thin horizontal cyan bar #46c8ff. No letters, no icon. Beside it, a blank white badge on a black lanyard. Far away, Glowie from behind: short brown hair, black suit, walking toward a dim green doorway, not looking back. The near court is empty. 16:9, 1280×720. Bottom band is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The bar is a light, not a character. No player character, no hero, no protagonist figure in frame.

**CS-11 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit ruins #07060f, fog #140c22, repeated fire ring. A wooden shutter in the stone wall is closed, no sign, no light through the slats, no computer. Far off, Glowie's back in a black suit at a green-lit door. The near half of the court is empty. 16:9, 1280×720. Left side is empty court.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no for-sale board. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-21 is that shutter from closer, with nobody at all. CS-14 opens it after Tinubu, still with no customer in the picture.

---

## CS-13 — The Bottle

**Act 3. Must. New. Player in frame: no.**

**Story beat.** Tinubu falls. A corked bottle swirls like a clock that cannot decide. It will not open in this game. The crown sits on the ash and hums, with no inscription. Plan `CONNECT-5`. The crown is the hub relic a Tinubu win already grants in type. The bottle is not in code on `main`. PG-5 later is the same bottle refusing again, a toast, not a second picture.

**Decision.** The blue hand and the standing wizard were the player. The bottle and the crown sit on the ash. Tinubu leads, plan-tied to CS-12, down in the heat, wings slack, not a second portrait posed for the camera. No one stands over the crown.

**Where it is implemented.** New. On `main`, the Tinubu win is results, Hellfire Breath reveal if new, then Claim Victory. On PR #59, `beginConnect('tinubu')` sets `items.timeSpiritPotion` and bumps `remote` to `BUY_TO_CONNECT`. `playPending` shows the Remote card. `drinkTimeSpirit` never opens it and never heals. Once for the drop. The caldera has no ledge prop, so the bottle is on the ash, not on a secret ledge.

**Image spec.** Two stills. Folder `bottle`. Attach Tinubu’s stage-3 portrait as reference for the fallen form, not as a new sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-13-01-swirl.png` | `public/assets/ui/cutscenes/bottle/01-swirl.webp` |
| 2 | `public/assets/cutscenes/cs-13-02-crown.png` | `public/assets/ui/cutscenes/bottle/02-crown.webp` |

**Motif.** Liquid in a loop inside the glass, no numerals, cork sealed, sitting in ash. A heavy crown with no writing. Tinubu down, out of focus, the same face, fire wings slack.

**Shot 1.** The bottle on the ash, cork tight, amber and cyan spiral. Caldera glow. No hand.

**Shot 2.** The crown in the ash, gold and black, plain surfaces, a faint heat shimmer. Tinubu is a fallen shape behind it. Nobody reaches for the crown.

### Prompts

**CS-13 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, hellfire caldera, ash and dull lava #ff5a1a far behind. A small corked glass bottle sits in the ash. The cork is sealed. Inside, amber and cyan liquid spirals and does not settle. No label, no clock numerals. No hand. Far and out of focus, Tinubu down, fire wings slack. 16:9, 1280×720. Bottom band is dark ash.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The bottle has no writing. No player character, no hero, no protagonist figure in frame.

**CS-13 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A heavy gold-and-black crown sits in grey ash, surfaces plain, no engraving, a faint heat shimmer. No one stands over it. Far behind, Tinubu is down and out of focus, white-and-fire robe, slack fire wings, the same face, not a second posed portrait. 16:9, 1280×720. Left side is empty ash.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no inscription on the crown. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-14 is the shop, and the bottle is not in anyone’s pocket in the picture. CS-24 can show it on the shelf later, still closed.

---

## CS-14 — The Shop

**Act 3. Must. New. Player in frame: no.**

**Story beat.** The moonlit wall opens. One computer in the window. The board where a sign would be is blank. Plan `END` approach. First saved clear only, once the Remote can buy.

**Decision.** The figure in the doorway and the blue-and-yellow reflection were the player. The shutter, the dark computer, and the blank plank are the picture. The doorway is empty. Lead is the computer.

**Where it is implemented.** New. On `main`, `App.showCampaignComplete` goes straight to `Menus.showCampaignComplete`. On PR #59 it calls `playEnding(false)` when `!qaMode && !winUnsaved && !paidInFull && !endingSeen && remote >= 5`. `enterMenuState('quick')` so the attract is moonlit, no boss dressed. `showStory` title “Paid in Full”, lines from `endingApproach`. Choices “Buy the computer” and “Not yet”. Skip label “Skip and buy”. Before: Tinubu’s connective (CS-13) and Claim Victory, which is intercepted. After: CS-15 if the buy is chosen, CS-17 if not. The sermon does not replay. A later visit while `shopWaiting` uses `playEnding(true)` and should reuse panel 2.

**Image spec.** Three stills. Folder `shop`. No character sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-14-01-open.png` | `public/assets/ui/cutscenes/shop/01-open.webp` |
| 2 | `public/assets/cutscenes/cs-14-02-one.png` | `public/assets/ui/cutscenes/shop/02-one.webp` |
| 3 | `public/assets/cutscenes/cs-14-03-board.png` | `public/assets/ui/cutscenes/shop/03-board.webp` |

**Motif.** A shutter that has lifted onto an empty court. One bulky monitor, screen dark. A blank board. The fire ring still circles, so the shop is inside the loop.

**Shot 1.** The moonlit wall, shutter rising. Warm dark inside. The court in front of it is empty.

**Shot 2.** One computer on a plain counter, screen off. Keys, if they show, are blank blocks. The doorway is empty.

**Shot 3.** The board above the window is a blank plank. The dark glass reflects the fire ring and the stone, not a face.

### Prompts

**CS-14 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit ruins #07060f, fog #140c22, fire ring. A wooden shutter in the stone wall is rising. The gap is warm and dark, not a street. The court in front of the shutter is empty. No customer. 16:9, 1280×720. Left side is wall and night.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no shop name. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-14 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A battered stall cut into a ruin: one bulky old computer on a plain counter, screen dark, keyboard a block of blank keys with no letters. The doorway is empty. Moonlight and a far fire ring. No one inside. 16:9, 1280×720. Bottom band is dark floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no price. No robots. No creator. The computer is off. No player character, no hero, no protagonist figure in frame.

**CS-14 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted. Above a dark shop window, a blank wooden plank where a sign would hang, no paint. The window reflects the fire ring and the stone, not a person. Moonlit stone around it. 16:9, 1280×720. Bottom band is the dark window.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no for-sale words. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** Buy is CS-15, objects only. Not yet is CS-17, an empty court. The plank never gains a word.

---

## CS-17 — Not Yet

**Act 3. Should. New. Player in frame: no.**

**Story beat.** The computer stays on the counter. The shop stays open. The court is quiet. Plan `END`, the not-yet result. A later clear does not get a second sermon.

**Decision.** The back walking out was the player. The stall stays lit and empty. Nobody crosses the court. Lead is the open stall.

**Where it is implemented.** New. PR #59 `finishShop(false)` calls `StoryState.deferShop` (`shopWaiting` true, `endingSeen` true, `paidInFull` false) and then `showSportingComplete`, plus a toast. The main menu can open the shop again via `openShop` → `playEnding(true)` while `shopWaiting`. On `main` there is no shop. Once for this picture. The return visit reuses CS-14 panel 2.

**Image spec.** Two stills. Folder `not-yet`. No character sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-17-01-leave.png` | `public/assets/ui/cutscenes/not-yet/01-leave.webp` |
| 2 | `public/assets/cutscenes/cs-17-02-court.png` | `public/assets/ui/cutscenes/not-yet/02-court.webp` |

**Motif.** The monitor stays dark. The doorway frames an empty court. The fire ring is the same ring as the opening.

**Shot 1.** From inside the stall, looking out. The computer remains on the counter, screen off. The doorway shows empty moonlit stone.

**Shot 2.** The court, wide. The shutter is up and the inside is dim. No one is on the stone.

### Prompts

**CS-17 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. From inside a dim stall, looking out through an empty doorway onto moonlit stone. On the counter, one bulky computer, screen off, no writing. No person in the doorway or in the stall. 16:9, 1280×720. Bottom band is dark floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-17 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, wide moonlit court #07060f, fire ring. A stall in the wall is open and dim, one dark monitor barely seen. The stone court is empty. No one walking. 16:9, 1280×720. Left side is empty court.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No one in the stall. No player character, no hero, no protagonist figure in frame.

**Continuity.** Buying later still uses CS-15. A second clear does not get a new ending.

---

## CS-20 — The Third Sip

**Act 3. Should. New. Player in frame: no.**

**Story beat.** The oasis in Sahil’s arena is drunk a third time and, for a moment, is a place with a past instead of only a heal. Plan `SE-8`. The name is a caption. The water has no letters.

**Decision.** The blue hand at the rim was the player. Sahil leads, plan-tied to his own spring (CS-02 and CS-03 are the same man). He stands at the basin. The near side of the water is empty. Three ripples. The reflection is the moonlit court, not a face.

**Where it is implemented.** Not a story card. On `main` the oasis is a heal in Sahil’s layout. On PR #59, `StoryDirector.onSpring` counts sips with `StoryState.sipOasis`. The third returns true once and `HUD.showQuip` shows `oasisGrantLine` for about 3 seconds. The fight does not pause. This picture is a small plate behind that quip, not a full-screen `showStory`. Flag `items.oasisName`.

**Image spec.** Two stills. Folder `oasis`. Attach Sahil’s stage-1 sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-20-01-spring.png` | `public/assets/ui/cutscenes/oasis/01-spring.webp` |
| 2 | `public/assets/cutscenes/cs-20-02-third.png` | `public/assets/ui/cutscenes/oasis/02-third.webp` |

**Motif.** The same spring. Three identical ripples. On the third, the water shows a tiny moonlit court instead of a face. Sahil’s fez and beard at the far rim. No name in the sand.

**Shot 1.** A stone basin in the bazaar, teal glint, sand light. Sahil stands at the far side, fez, beard, not drinking for the camera. One ripple. The near rim is empty.

**Shot 2.** Closer on the water. Three ripples. The reflection is the moonlit court, tiny. Sahil’s reflection is not required. No face that is not his, and preferably the court only.

### Prompts

**CS-20 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, grand bazaar at dusk, sand, warm sun #ffa258. A round stone basin with teal water, one ripple. Sahil stands at the far rim: stocky, tan, black beard, red fez, maroon vest, not reaching into the water. The near rim is empty stone. Stalls behind, no signs. 16:9, 1280×720. Bottom band is sand.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no shop signs. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-20 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Close on bazaar water. Three identical ripples. In the reflection, a tiny moonlit circular court with a fire ring, not a face, not writing. Warm sand at the edges. No hands. 16:9, 1280×720. Left side is stone rim.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No portrait in the water. No player character, no hero, no protagonist figure in frame.

**Continuity.** Sahil’s fight is still on. CS-03’s rug is a different keepsake from the same man.

---

## CS-24 — The Shelf

**Act 3. Should. New. Player in frame: no.**

**Story beat.** After several keepsakes exist, they can sit together once: the rug, a blank phone, a black clipboard, the corked bottle, the crown, the Remote. None of them are labeled. This is not Sprotel’s bar and not a trophy UI.

**Decision.** The hovering blue hand and the staff were the player. The shelf is only the objects. No hand reaches. Lead is the shelf.

**Where it is implemented.** New. No function on `main` or on PR #59 gathers them into a room. A later optional card, only if `items` already holds more than one, and it must not grant anything. Moonlit alcove, not a new arena. Once. Not on a sport-mode win.

**Image spec.** Two stills. Folder `shelf`. No character sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-24-01-shelf.png` | `public/assets/ui/cutscenes/shelf/01-shelf.webp` |
| 2 | `public/assets/cutscenes/cs-24-02-hand.png` | `public/assets/ui/cutscenes/shelf/02-hand.webp` |

**Motif.** A stone shelf in the ruins. Objects from other courts, none with writing, none being touched.

**Shot 1.** The shelf, wide. Rolled red-and-gold rug with a blank diamond peeking out. A phone face-down. A clipboard almost all black. A corked bottle. A plain crown. The Remote, glass dark. Firelight only.

**Shot 2.** Closer on the Remote, still on the shelf, glass dark. The other objects sit unlabeled behind it. Nothing reaches.

### Prompts

**CS-24 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, a stone shelf in moonlit ruins #07060f. On it, unlabeled and untouched: a rolled red-and-gold rug with one blank diamond on the cloth, a phone lying face down, a clipboard almost entirely black, a small corked bottle, a plain gold-and-black crown with no engraving, and a small dark handheld with a dark glass. No paper tags. No hands. Firelight. 16:9, 1280×720. Bottom band is stone.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no labels. No robots. No creator. No bitcoin mark. No player character, no hero, no protagonist figure in frame.

**CS-24 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Close on the dark handheld sitting on that stone shelf, glass blank. The other unlabeled objects are soft behind it. No hand, no staff, no wooden grin. Moonlit. 16:9, 1280×720. Left side is shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** Nothing on this shelf opens the real world. The computer, if it has not been bought, is not on the shelf.
