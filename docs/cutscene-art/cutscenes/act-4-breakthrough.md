# Act 4 — Breakthrough

A door out of this layer, not the real world, and not the creator. The light has no one in it. The Voice is a ripple. People’s Bitcoin is the next room, and this repo does not load it, so the stills stop at the glass.

Shared presentation: 16:9 still behind `Menus.showStory` on the buy card. Next and Skip. Skip on this card buys (PR #59). Left 480 pixels and bottom 140 pixels stay dark. No letters in the picture, including no swearing-in and no gavel carved as a word.

---

## CS-15 — The Sleeve

**Act 4. Must. New.**

**Story beat.** He pays with the coin he kept. The glass thinks, then takes him: sleeve first, then the rest, staff and Remote and the closed bottle with him. Plan `END`, the buy. He is still himself on the way through.

**Where it is implemented.** New. On `main`, Claim Victory calls `App.showCampaignComplete`, which mounts the sporting clear immediately. On PR #59, that method calls `playEnding(false)` when the win was saved, `remote >= 5`, `paidInFull` is false, and `endingSeen` is false. The approach card is CS-14. Choosing Buy, or Skip, calls `finishShop(true)` → `StoryState.buy` → a second `showStory` whose lines are `endingPurchase()` plus `endingPull()`. This still is the first half of that second card. Before: the shop window (CS-14). After: CS-29 and CS-16, then `showSportingComplete` (the boss roll, “Conquered”). Once. A return visit does not replay the pull (`shopWaiting` shows the choice, and `buy` is terminal).

**Image spec.** Three stills. Folder `sleeve`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-15-01-pay.png` | `public/assets/ui/cutscenes/sleeve/01-pay.webp` |
| 2 | `public/assets/cutscenes/cs-15-02-sleeve.png` | `public/assets/ui/cutscenes/sleeve/02-sleeve.webp` |
| 3 | `public/assets/cutscenes/cs-15-03-through.png` | `public/assets/ui/cutscenes/sleeve/03-through.webp` |

**Motif.** Blank coins on a plain counter. Light from a monitor with no picture on it grabs cloth. He goes in carrying the staff, the Remote, and a corked bottle. The bright has no silhouette.

**Shot 1.** A battered counter in the moonlit wall. One bulky monitor, screen a warm empty rectangle. His blue hand sets down a stack of blank gold discs. No till display.

**Shot 2.** The same monitor. A band of warm light has closed on his black sleeve. The split face is turned toward the glass, startled, not holy.

**Shot 3.** He is halfway into the rectangle of light: staff, Remote, and a small corked bottle still visible, the bottle’s liquid swirling and not pouring. The interior of the light is blown out and empty of people.

### Prompts

**CS-15 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouette, not photoreal, not pixel art. A moonlit ruin wall opened into a small battered shop. One bulky old monitor on a plain counter, its screen a warm empty rectangle with no picture and no letters. Wizard Sproto's blue hand sets down a short stack of blank gold discs, no mint marks. Split blue and yellow head, black robe, red tie, at the right. Staff with a cyan orb leans on the counter. 16:9, 1280×720. Left 480 pixels are dark wall, bottom 140 pixels are counter shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no price, no for-sale sign. No robots. No creator. No one behind the counter. No face in the monitor.

**CS-15 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Close on a black sleeve caught by a band of warm monitor light. Wizard Sproto's split face, blue on the viewer's left and yellow on the viewer's right, red nose, heavy-lidded eyes, turned toward the glass, startled. The screen behind the light is empty white-gold with nobody in it. Cyan staff-glow at the corner. 16:9, 1280×720. Bottom band is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No silhouette in the bright.

**CS-15 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit shop. Wizard Sproto is halfway through a rectangle of warm light: black robe, split head still visible, brown staff with cyan orb, a small dark handheld with a blank glass, and a small corked glass bottle whose liquid swirls and does not spill. The light beyond him is empty. No street, no salt air, no second figure. 16:9, 1280×720. Left side is the dark shop wall.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No one waiting in the light. The bottle has no label.

**Continuity.** CS-29 is the ripple across that same glass. CS-16 is the room on the other side, then the glass gone still.

---

## CS-29 — The Alarm

**Act 4. Must. New.**

**Story beat.** The same unnamed alarm from the trenches, with no body: he should not be awake. He is already through the glass when it reaches. Plan `END`. The speaker id in PR #59 is `voice`, displayed as “The Voice”. The picture does not give it a face. Do not draw the line.

**Where it is implemented.** Same card as CS-15. `endingPull()` lines include the voice speaker. `StoryState.buy` sets `voiceTrenchRecognized` again. There is no separate function. Panel order inside the one `showStory`: sleeve, then this ripple, then CS-16. Skip buys and can skip the pictures along with the lines. Once.

**Image spec.** Two stills. Folder `alarm`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-29-01-ripple.png` | `public/assets/ui/cutscenes/alarm/01-ripple.webp` |
| 2 | `public/assets/cutscenes/cs-29-02-eyes.png` | `public/assets/ui/cutscenes/alarm/02-eyes.webp` |

**Motif.** A pale ripple `#f3ecff` skims the monitor glass and breaks. It has no source in the room. His eyes stay heavy-lidded and his own colours. He does not answer a person.

**Shot 1.** The monitor, seen from the shop. He is a shape inside the light, small. A pale ripple travels the glass and is tearing.

**Shot 2.** Tight on his eyes, still blue-side and yellow-side, a pale reflection crossing them like a window, not a new iris colour. No mouth in the reflection.

### Prompts

**CS-29 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, not photoreal. An old monitor in a moonlit shop. Inside its warm empty light, Wizard Sproto is small, black robe, split head, staff barely seen. A thin pale ripple #f3ecff moves across the glass and is tearing. The ripple has no face, no mouth, no body, and no source in the room. 16:9, 1280×720. Bottom band is the dark counter.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no subtitles. No robots. No creator. No speaker. No face in the ripple.

**CS-29 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Tight on Wizard Sproto's eyes: the viewer's left eye sits in blue skin, the viewer's right eye in yellow skin, heavy lids, small pupils, his own colours. A pale reflection #f3ecff crosses both eyes like window light, not a new eye colour and not a second face. Red nose just in frame. No mouth speaking. Dark background. 16:9, 1280×720. Bottom band is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. Do not recolour the irises. No mask.

**Continuity.** He still has not seen who keeps the count. CS-16 does not introduce them.

---

## CS-16 — Another Room

**Act 4. Must. New.**

**Story beat.** The light was another room, not the street. A gavel-shaped shadow on a far bench, no letters, no ceremony he can read, no one sitting there. Then the glass goes still and only the ruins reflect. The caption, later, can say he paid. The picture does not.

**Where it is implemented.** The last panels of the same buy card as CS-15, still `finishShop(true)` → `showStory` → `showSportingComplete`. Before: he is inside the light. After: the moonlit attract and the five portraits on the complete screen. The complete screen’s tagline on `main` still says “wand”; the audit proposes “staff”. That screen is not replaced. There is no People’s Bitcoin load in this repo (`App` on PR #59 ends on the sporting clear).

**Image spec.** Two stills. Folder `another-room`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-16-01-room.png` | `public/assets/ui/cutscenes/another-room/01-room.webp` |
| 2 | `public/assets/cutscenes/cs-16-02-still.png` | `public/assets/ui/cutscenes/another-room/02-still.webp` |

**Motif.** A dim office of paper stacks with no writing visible, a wooden gavel lying on its side, the head a plain shape. An empty chair. Then the monitor in the ruins, dark, reflecting stone and fire, nobody in the reflection except a smear of blue and yellow that is already gone.

**Shot 1.** He stands small in a dim room, staff lit cyan, bottle in hand. Stacks of paper are blank cream blocks. A gavel lies on its side. The chair behind a bench is empty. No seal, no flag with a mark.

**Shot 2.** Back outside. The monitor is a dead dark rectangle set in the moonlit wall. It reflects the fire ring and a blur of his colours leaving the frame. The shop shutter is down. No one is in the glass.

### Prompts

**CS-16 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouette. A dim room seen from inside a monitor's light. Wizard Sproto stands small, split blue and yellow head, black robe, cyan staff-orb, a corked bottle in one hand. Stacks of paper are blank cream blocks with no writing. A wooden gavel lies on its side on a bench, a plain shape, no engraving. The chair behind the bench is empty. No seal, no flag, no person waiting. 16:9, 1280×720. Bottom band is dark floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no legal words, no swearing-in. No robots. No creator, no judge, no silhouette in the chair. The paper is blank.

**CS-16 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit ruins #07060f, fog #140c22, fire ring. An old monitor is set into a stone wall, screen dark, shutter half down. The glass reflects the fire and a smear of blue and yellow leaving the frame, not a clear portrait and not a second person. No one stands in the glass. The court is empty. 16:9, 1280×720. Left side is empty ruin.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No face waiting in the reflection.

**Continuity.** The sporting clear, with the five portraits, is the next screen and already exists. Do not draw “Conquered”. The real street in Nassau is a later game. It is not this room.
