# Act 4 — Breakthrough

A door out of this layer, not the real world, and not the creator. The light has no one in it. The player is not in these stills. The pull is objects crossing into the glass. The Voice is a ripple.

Shared presentation: 16:9 still behind `Menus.showStory` on the buy card. Next and Skip. Skip on this card buys (PR #59). Left 480 pixels and bottom 140 pixels stay dark. No letters in the picture, including no swearing-in.

---

## CS-15 — The Sleeve

**Act 4. Must. New. Player in frame: no.**

**Story beat.** The coin he kept pays for the computer. The glass takes the sleeve, then the rest, staff and Remote and the closed bottle. Plan `END`, the buy. The picture does not show a body going through.

**Decision.** The sleeve, the face, and the staff were the player. Re-expressed as objects: blank coins, the corked bottle, and the dark handheld slide toward an empty rectangle of light. No robe, no hand, no cyan orb. Lead is the monitor.

**Where it is implemented.** New. On `main`, Claim Victory calls `App.showCampaignComplete`, which mounts the sporting clear immediately. On PR #59, that method calls `playEnding(false)` when the win was saved, `remote >= 5`, `paidInFull` is false, and `endingSeen` is false. The approach card is CS-14. Choosing Buy, or Skip, calls `finishShop(true)` → `StoryState.buy` → a second `showStory` whose lines are `endingPurchase()` plus `endingPull()`. This still is the first half of that second card. Before: the shop window (CS-14). After: CS-29 and CS-16, then `showSportingComplete`. Once. A return visit does not replay the pull.

**Image spec.** Three stills. Folder `sleeve`. No character sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-15-01-pay.png` | `public/assets/ui/cutscenes/sleeve/01-pay.webp` |
| 2 | `public/assets/cutscenes/cs-15-02-sleeve.png` | `public/assets/ui/cutscenes/sleeve/02-sleeve.webp` |
| 3 | `public/assets/cutscenes/cs-15-03-through.png` | `public/assets/ui/cutscenes/sleeve/03-through.webp` |

**Motif.** Blank coins on a plain counter. A warm empty monitor. A corked bottle and a blank handheld drawn toward the glass by the light, with no one pushing them. The bright has no silhouette.

**Shot 1.** A battered counter in the moonlit wall. One bulky monitor, screen a warm empty rectangle. A stack of blank gold discs already on the counter. No till. No customer.

**Shot 2.** The same monitor. The light has brightened. The bottle and the handheld sit closer to the glass than they did, as if the light tugged them. No cloth caught in the beam.

**Shot 3.** The bottle and the handheld are half into the rectangle of light. The interior is blown out and empty of people. The counter on the near side is bare.

### Prompts

**CS-15 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky shapes, not photoreal, not pixel art. A moonlit ruin wall opened into a small battered shop. One bulky old monitor on a plain counter, its screen a warm empty rectangle with no picture and no letters. A short stack of blank gold discs sits on the counter, no mint marks, no hand. The shop is empty. 16:9, 1280×720. Left 480 pixels are dark wall, bottom 140 pixels are counter shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no price, no for-sale sign. No robots. No creator. No one behind the counter. No face in the monitor. No player character, no hero, no protagonist figure in frame.

**CS-15 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. An old monitor, screen a warm empty glow with nobody in it. On the counter, a small corked bottle and a small dark handheld with a blank glass have slid closer to the light. No sleeve, no hand, no staff. Moonlit shop. 16:9, 1280×720. Bottom band is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No silhouette in the bright. No player character, no hero, no protagonist figure in frame.

**CS-15 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit shop. A corked glass bottle and a small dark handheld are halfway into a rectangle of warm light. The liquid in the bottle swirls and does not spill. The light beyond them is empty. No street, no person, no staff, no robe. The near counter is bare. 16:9, 1280×720. Left side is the dark shop wall.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No one waiting in the light. The bottle has no label. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-29 is the ripple on that glass. CS-16 is the empty room, then the glass gone still.

---

## CS-29 — The Alarm

**Act 4. Must. New. Player in frame: no.**

**Story beat.** The same unnamed alarm from the trenches, with no body. Plan `END`. The speaker id in PR #59 is `voice`, displayed as “The Voice”. The picture does not give it a face, and it does not give it the player’s eyes. Do not draw the line.

**Decision.** The close-up of split-colour eyes was the player. The alarm is only the pale ripple on empty glass. No figure inside the monitor.

**Where it is implemented.** Same card as CS-15. `endingPull()` lines include the voice speaker. `StoryState.buy` sets `voiceTrenchRecognized` again. There is no separate function. Panel order inside the one `showStory`: objects into the light, then this ripple, then CS-16. Skip buys and can skip the pictures along with the lines. Once.

**Image spec.** Two stills. Folder `alarm`. No character sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-29-01-ripple.png` | `public/assets/ui/cutscenes/alarm/01-ripple.webp` |
| 2 | `public/assets/cutscenes/cs-29-02-eyes.png` | `public/assets/ui/cutscenes/alarm/02-eyes.webp` |

**Motif.** A pale ripple `#f3ecff` skims the monitor glass and breaks. It has no source in the room. The glass stays empty.

**Shot 1.** The monitor, seen from the shop. The warm light is empty. A pale ripple travels the glass and is tearing. The bottle is a small shape at the bottom edge of the light, not a person.

**Shot 2.** The glass only. The ripple has no eyes to cross. It breaks into nothing. The shop behind the camera is out of frame. No reflection of a face.

### Prompts

**CS-29 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, not photoreal. An old monitor in a moonlit shop. Its warm light is empty of people. A thin pale ripple #f3ecff moves across the glass and is tearing. The ripple has no face, no mouth, no body, and no source in the room. A corked bottle is a small object at the bottom edge of the light. 16:9, 1280×720. Bottom band is the dark counter.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no subtitles. No robots. No creator. No speaker. No face in the ripple. No player character, no hero, no protagonist figure in frame.

**CS-29 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. The monitor glass fills the frame. A pale ripple #f3ecff breaks apart on empty glass. No eyes, no reflection of a person, no mask. Dark shop around the bezel. 16:9, 1280×720. Bottom band is the bezel.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** He still has not seen who keeps the count, and that person is not drawn. CS-16 does not introduce them.

---

## CS-16 — Another Room

**Act 4. Must. New. Player in frame: no.**

**Story beat.** The light was another room, not the street. A gavel-shaped shadow on a far bench, no letters, no one sitting there. Then the glass goes still and only the ruins reflect. The caption, later, can say the computer was paid for. The picture does not.

**Decision.** The small figure with the staff was the player. The room is empty. The dead monitor reflects the fire ring only, no blue and yellow smear.

**Where it is implemented.** The last panels of the same buy card as CS-15, still `finishShop(true)` → `showStory` → `showSportingComplete`. Before: objects in the light. After: the moonlit attract and the five portraits on the complete screen. The complete screen’s tagline on `main` still says “wand”; the audit proposes “staff”. That screen is not replaced. There is no People’s Bitcoin load in this repo.

**Image spec.** Two stills. Folder `another-room`. No character sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-16-01-room.png` | `public/assets/ui/cutscenes/another-room/01-room.webp` |
| 2 | `public/assets/cutscenes/cs-16-02-still.png` | `public/assets/ui/cutscenes/another-room/02-still.webp` |

**Motif.** A dim office of paper stacks with no writing visible, a wooden gavel lying on its side. An empty chair. Then the monitor in the ruins, dark, reflecting stone and fire, nobody in the reflection.

**Shot 1.** Stacks of paper are blank cream blocks. A gavel lies on its side. The chair behind a bench is empty. No seal, no flag with a mark. The corked bottle sits on the floor, alone.

**Shot 2.** Back outside. The monitor is a dead dark rectangle set in the moonlit wall. It reflects the fire ring and the stone. The shop shutter is down. No one is in the glass.

### Prompts

**CS-16 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky shapes. A dim room. Stacks of paper are blank cream blocks with no writing. A wooden gavel lies on its side on a bench, a plain shape, no engraving. The chair behind the bench is empty. A small corked bottle sits on the floor. No seal, no flag, no person. 16:9, 1280×720. Bottom band is dark floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no legal words, no swearing-in. No robots. No creator, no judge, no silhouette in the chair. The paper is blank. No player character, no hero, no protagonist figure in frame.

**CS-16 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit ruins #07060f, fog #140c22, fire ring. An old monitor is set into a stone wall, screen dark, shutter half down. The glass reflects the fire and the stone only. No person in the reflection. The court is empty. 16:9, 1280×720. Left side is empty ruin.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No face waiting in the reflection. No player character, no hero, no protagonist figure in frame.

**Continuity.** The sporting clear, with the five portraits, is the next screen and already exists. Do not draw “Conquered”. The real street in Nassau is a later game. It is not this room.
