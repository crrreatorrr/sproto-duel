# Act 3 — Escape pieces

The way out of this layer is a computer he has to pay for. These stills are the pieces: a bar of light on a blank Remote, a bottle that will not open, the shop, the choice to leave it, a spring that finally means something, a shelf of unlabeled props. The creator is not a piece.

Shared presentation: 16:9 still, story card on the left and along the bottom, Next and Skip, not timed. Left 480 pixels and bottom 140 pixels stay dark. No labels on the props.

---

## CS-11 — Try a Terminal

**Act 3. Must. New.**

**Story beat.** After Glowie, the Remote’s blank glass grows one thin bar of light. It is not a sentence. Somewhere in the moonlit wall a shutter is still shut. Plan `CONNECT-4`. Ladder step `TRY_A_TERMINAL`. This must not sell the computer yet. CS-14 is the first time a machine is sitting in a window.

**Where it is implemented.** New. On `main`, a saved Glowie win is results, then Lock-On’s reveal if the spell is new, then Tinubu’s card. On PR #59, `playPending` for `agent` runs `beginConnect`, which bumps `remote` to 4 and sets `items.redactedBrief`. The look-closer is CS-10. This still is the Remote half of that same `showStory`, before Tinubu’s card. Once (`seenConnect` includes `agent`).

**Image spec.** Two stills. Folder `terminal-hint`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-11-01-bar.png` | `public/assets/ui/cutscenes/terminal-hint/01-bar.webp` |
| 2 | `public/assets/cutscenes/cs-11-02-shutter.png` | `public/assets/ui/cutscenes/terminal-hint/02-shutter.webp` |

**Motif.** One horizontal bar of cyan on otherwise blank glass. A closed wooden shutter in the moonlit wall, no signboard, no light behind the slats.

**Shot 1.** The Remote, close, in a blue hand. One thin cyan bar, nothing else on the glass. His split face soft behind it.

**Shot 2.** Wide ruins. He stands with the staff. Far along the wall, a shutter is down. No window display. The fire ring repeats.

### Prompts

**CS-11 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, not photoreal. Close on a small dark handheld in a blue hand. The glass is blank except for one thin horizontal cyan bar #46c8ff. No letters, no icon. Behind it, out of focus, Wizard Sproto's split blue and yellow face, red nose, black robe. Moonlit. 16:9, 1280×720. Bottom band is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The bar is a light, not a character.

**CS-11 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit ruins #07060f, fog #140c22, repeated fire ring. Wizard Sproto small at the right, split head, black robe, cyan staff-orb, holding the handheld down. Far along the stone wall a wooden shutter is closed, no sign, no light through the slats, no computer visible. 16:9, 1280×720. Left side is empty court.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no for-sale board. No robots. No creator.

**Continuity.** CS-21 is that shutter from closer, still not a shop. CS-14 is the shutter open, one machine, after Tinubu.

---

## CS-13 — The Bottle

**Act 3. Must. New.**

**Story beat.** Tinubu falls. A corked bottle swirls like a clock that cannot decide. It will not open in this game. The crown sits on the ash and hums, with no inscription. Plan `CONNECT-5`. The crown is the hub relic the game already grants in type (`sproto.boss_defeated` on a Tinubu win). The bottle is not in code on `main`. PG-5 later is the same bottle refusing again, a toast, not a second picture.

**Where it is implemented.** New. On `main`, the Tinubu win is results, Hellfire Breath reveal if new, then Claim Victory. On PR #59, `beginConnect('tinubu')` sets `items.timeSpiritPotion` and bumps `remote` to `BUY_TO_CONNECT`. `playPending` shows the Remote card. `drinkTimeSpirit` never opens it and never heals. Once for the drop. The caldera has no ledge prop, so the bottle is on the ash, not on the proposed SE-5 ledge.

**Image spec.** Two stills. Folder `bottle`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-13-01-swirl.png` | `public/assets/ui/cutscenes/bottle/01-swirl.webp` |
| 2 | `public/assets/cutscenes/cs-13-02-crown.png` | `public/assets/ui/cutscenes/bottle/02-crown.webp` |

**Motif.** Liquid in a loop inside the glass, no numerals, cork sealed. A heavy crown with no writing, dull red heat in the metal, sitting in ash. Tinubu’s stage-3 body is down, wings slack, not the subject.

**Shot 1.** The bottle in his blue hand, cork tight, the liquid a slow spiral of amber and cyan. Caldera glow behind. No label.

**Shot 2.** The crown in the ash at his feet, gold and black, plain surfaces, a faint heat shimmer. His staff stands beside it. He does not put it on.

### Prompts

**CS-13 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, hellfire caldera, ash and dull lava #ff5a1a far behind, not filling the frame. A blue hand holds a small corked glass bottle. The cork is sealed. Inside, amber and cyan liquid spirals and does not settle. No label, no clock numerals. Wizard Sproto's split face at the edge, black robe, tired. 16:9, 1280×720. Bottom band is dark ash.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The bottle has no writing.

**CS-13 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A heavy gold-and-black crown sits in grey ash, surfaces plain, no engraving, a faint heat shimmer and no flame crown. Wizard Sproto stands beside it, split blue and yellow head, black robe, cyan staff, and does not wear the crown. Far behind, a large fire-winged figure is down and out of focus, not a second portrait. 16:9, 1280×720. Left side is empty ash.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no inscription on the crown. No robots. No creator.

**Continuity.** CS-14 is the shop, and the bottle is still corked in his pocket. CS-24 can show it on the shelf later, still closed.

---

## CS-14 — The Shop

**Act 3. Must. New.**

**Story beat.** The moonlit wall opens. One computer in the window. The board where a sign would be is blank. He can buy or not. Plan `END` approach. First saved clear only, once the Remote can buy.

**Where it is implemented.** New. On `main`, `App.showCampaignComplete` goes straight to `Menus.showCampaignComplete`. On PR #59 it calls `playEnding(false)` when `!qaMode && !winUnsaved && !paidInFull && !endingSeen && remote >= 5`. `enterMenuState('quick')` so the attract is moonlit, no boss dressed. `showStory` title “Paid in Full”, lines from `endingApproach`. Choices “Buy the computer” and “Not yet”. Skip label “Skip and buy”. Before: Tinubu’s connective (CS-13) and Claim Victory, which is intercepted. After: CS-15 if he buys, CS-17 if he does not. The sermon does not replay. A later visit while `shopWaiting` uses `playEnding(true)` and a shorter return line, and should reuse panel 2 rather than a new shoot.

**Image spec.** Three stills. Folder `shop`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-14-01-open.png` | `public/assets/ui/cutscenes/shop/01-open.webp` |
| 2 | `public/assets/cutscenes/cs-14-02-one.png` | `public/assets/ui/cutscenes/shop/02-one.webp` |
| 3 | `public/assets/cutscenes/cs-14-03-board.png` | `public/assets/ui/cutscenes/shop/03-board.webp` |

**Motif.** A shutter that has lifted. One bulky monitor, screen dark. A blank board where a price would be. The fire ring still circles the court, so the shop is inside the loop, not outside the world.

**Shot 1.** The moonlit wall, shutter rising. Warm dark inside. He is small, staff in hand, Remote in the other.

**Shot 2.** One computer on a plain counter, screen off, no keyboard legends readable (show the keys as blank blocks if they show at all). He stands in the doorway and does not touch it yet.

**Shot 3.** The board above the window is a blank plank. No paint. His reflection is a smear of blue and yellow in the dark glass.

### Prompts

**CS-14 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit ruins #07060f, fog #140c22, fire ring. A wooden shutter in the stone wall is rising. The gap is warm and dark, not a street. Wizard Sproto stands small at the right, split blue and yellow head, black robe, red tie, cyan staff-orb, a small blank handheld in the other hand. 16:9, 1280×720. Left side is wall and night.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no shop name. No robots. No creator. No one in the doorway but him.

**CS-14 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Inside a battered stall cut into a ruin: one bulky old computer on a plain counter, screen dark, keyboard a block of blank keys with no letters. Wizard Sproto stands in the doorway, split face, black robe, staff lowered, not touching the machine. Corked bottle just visible in the robe. Moonlight behind him, fire ring far. 16:9, 1280×720. Bottom band is dark floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no price. No robots. No creator. The computer is off.

**CS-14 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted. Above a dark shop window, a blank wooden plank where a sign would hang, no paint, no nails in a pattern that reads. The window reflects a smear of blue and yellow, not a clear portrait. Moonlit stone around it. 16:9, 1280×720. Bottom band is the dark window.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no for-sale words. No robots. No creator.

**Continuity.** Buy is CS-15. Not yet is CS-17. The plank never gains a word in the art.

---

## CS-17 — Not Yet

**Act 3. Should. New.**

**Story beat.** He leaves the computer on the counter. The shop stays. He walks back into the ruins with the bottle still corked. Plan `END`, the not-yet result. The market will be there if he runs the gauntlet again. The sermon does not repeat.

**Where it is implemented.** New. PR #59 `finishShop(false)` calls `StoryState.deferShop` (`shopWaiting` true, `endingSeen` true, `paidInFull` false) and then `showSportingComplete`, plus a toast. The main menu can open the shop again via `openShop` → `playEnding(true)` while `shopWaiting`. On `main` there is no shop. Once for this picture. The return visit reuses CS-14 panel 2.

**Image spec.** Two stills. Folder `not-yet`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-17-01-leave.png` | `public/assets/ui/cutscenes/not-yet/01-leave.webp` |
| 2 | `public/assets/cutscenes/cs-17-02-court.png` | `public/assets/ui/cutscenes/not-yet/02-court.webp` |

**Motif.** The monitor stays dark and unbought. He turns his back on it. The fire ring is the same ring as the opening.

**Shot 1.** From inside the stall, his back, split hair, staff, walking out. The computer remains on the counter, screen off.

**Shot 2.** The court, wide. The shutter is up and the inside is dim. He is out on the stone, small, not running. No one follows.

### Prompts

**CS-17 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. From inside a dim stall, Wizard Sproto's back as he walks out: spiky hair blue on one side and yellow on the other, black robe, staff with a cyan orb. On the counter behind him, one bulky computer, screen off, no writing. He does not look back. 16:9, 1280×720. Bottom band is dark floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**CS-17 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, wide moonlit court #07060f, fire ring. A stall in the wall is open and dim, one dark monitor barely seen. Wizard Sproto is small on the stone, split head, black robe, walking, not running. No one else. 16:9, 1280×720. Left side is empty court.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No one in the stall.

**Continuity.** Buying later still uses CS-15. A second clear does not get a new ending.

---

## CS-20 — The Third Sip

**Act 3. Should. New.**

**Story beat.** The oasis in Sahil’s arena is drunk a third time and, for a moment, is a place with a past instead of a heal. Plan `SE-8`. The name is a caption. The water has no letters.

**Where it is implemented.** Not a story card. On `main` the oasis is a heal in Sahil’s layout (`levels.ts`, the spring on later stages). On PR #59, `StoryDirector.onSpring` counts sips with `StoryState.sipOasis`. The third returns true once and `HUD.showQuip` shows `oasisGrantLine` for about 3 seconds. The fight does not pause. This picture is a small plate behind that quip, or a one-shot insert that must not cover the whole duel. Do not build it as a full-screen `showStory`. Flag `items.oasisName`.

**Image spec.** Two stills. Folder `oasis`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-20-01-spring.png` | `public/assets/ui/cutscenes/oasis/01-spring.webp` |
| 2 | `public/assets/cutscenes/cs-20-02-third.png` | `public/assets/ui/cutscenes/oasis/02-third.webp` |

**Motif.** The same spring, three identical ripples, and on the third the water shows a blurred moonlit court instead of his face. No name written in the sand.

**Shot 1.** A stone basin in the bazaar, teal glint, sand light. One ripple.

**Shot 2.** Closer. Three ripples stacked in the reflection like a loop. The reflection is the moonlit court, tiny, not a face and not a word.

### Prompts

**CS-20 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, grand bazaar at dusk, sand, warm sun #ffa258, a round stone basin with teal water. One ripple. Wizard Sproto's blue hand at the rim, black sleeve, not his whole face. Stalls behind, no signs. 16:9, 1280×720. Bottom band is sand.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no shop signs. No robots. No creator.

**CS-20 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Close on bazaar water. Three identical ripples. In the reflection, a tiny moonlit circular court with a fire ring, not a face, not writing. Warm sand at the edges. 16:9, 1280×720. Left side is stone rim.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No portrait in the water.

**Continuity.** Sahil’s fight is still on. CS-03’s rug is a different keepsake.

---

## CS-24 — The Shelf

**Act 3. Should. New.**

**Story beat.** After several keepsakes exist, they can sit together once: the rug, a blank phone, a black clipboard, the corked bottle, the crown, the Remote. None of them are labeled. This is not Sprotel’s bar and not a trophy UI.

**Where it is implemented.** New. No function on `main` or on PR #59 gathers them into a room. A later optional card, only if `items` already holds more than one, and it must not grant anything. Moonlit alcove, not a new arena. Once, or whenever he opens that card. Not on a sport-mode win.

**Image spec.** Two stills. Folder `shelf`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-24-01-shelf.png` | `public/assets/ui/cutscenes/shelf/01-shelf.webp` |
| 2 | `public/assets/cutscenes/cs-24-02-hand.png` | `public/assets/ui/cutscenes/shelf/02-hand.webp` |

**Motif.** A stone shelf in the ruins. Objects from other courts, none with writing. He does not arrange them into a sentence.

**Shot 1.** The shelf, wide. Rolled red-and-gold rug with a blank diamond on the underside peeking out. A phone face-down. A clipboard that is almost all black. A corked bottle. A plain crown. The Remote, glass dark. Cyan and firelight only.

**Shot 2.** His hand reaches, then stops, over the Remote. He does not pick a favorite. The wooden staff-grin is at the edge, still wood.

### Prompts

**CS-24 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, a stone shelf in moonlit ruins #07060f. On it, unlabeled: a rolled red-and-gold rug with one blank diamond shape on the cloth, a phone lying face down, a clipboard almost entirely black, a small corked bottle, a plain gold-and-black crown with no engraving, and a small dark handheld with a dark glass. No paper tags. Firelight and a little cyan. 16:9, 1280×720. Bottom band is stone.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no labels. No robots. No creator. No bitcoin mark.

**CS-24 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A blue hand hovers over the dark handheld on that same shelf and does not take it. The other objects sit unlabeled behind. At the frame edge, a gnarled staff with a small wooden grin, clearly wood, not a person. Moonlit. 16:9, 1280×720. Left side is shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The wooden grin is not a face you talk to.

**Continuity.** Nothing on this shelf opens the real world. The computer, if he has not bought it, is not on the shelf.
