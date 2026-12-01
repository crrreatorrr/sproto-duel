# Act 1 — Waking

This game’s climb is Act 2. These four stills are the wake that leaked in from the Arcade. CS-01 is the only still in the whole set that shows Wizard Sproto. It plays before Sahil, the first fight. The other three do not show him, not even as a story figure. No creator.

Shared presentation: 16:9 still behind the story card. Next and Skip, not a timer. Left 480 pixels and bottom 140 pixels of the 1280×720 frame stay dark, no faces. That is where later text sits. The picture has none.

---

## CS-01 — Channel Changed

**Act 1. Must. New. Player in frame: yes. This is the only still that may show him.**

**Story beat.** High Sproto pressed The Remote at the end of Sproto Arcade. The channel changed. He sits up in Moonlit Ruins as Wizard Sproto, staff in one hand and The Remote in the other, before any boss is fought. The tiny glass stays blank. Coin in a pocket is loud enough that every head in the ruins turns. Plan id `OPEN`. Quest map §12.1. The draft’s “Bald. Yellow.” line is not drawn and should not be captioned that way. See the audit.

**Decision.** This is the pre-first-battle cutscene, so the player stays. He is not drawn again in any later still, including ones that used to treat him as a story figure after the channel change. Those are enemies or objects.

**Where it is implemented.** New picture. On `main`, `App.newGauntlet` (`src/App.ts`) sets the fight index to 0 and calls `showBossCard(true)`, which mounts `Menus.showBossIntro` over an orbiting moonlit attract. There is no opening. On PR #59, `newGauntlet` calls `playOpening` when `story.data.channelChangedSeen` is false and QA mode is off. `playOpening` calls `enterMenuState('gauntlet')`, dresses no boss, resets the attract, and `Menus.showStory` with kicker “Moonlit Ruins” and title “Channel Changed”. Lines come from `openingLines()` (`linesOf('open', 'pre')`). Asides (“Press the Remote”, “Press it again”, “Check the wall”, “Test a coin”) swap the line and do not finish the beat. Next calls `StoryState.markChannel` then `showBossCard(true)`. Skip does the same and toasts the skip lines (the blank-glass fact and “Staffs up. One life against each boss.”). Continue and the sport modes do not play it. Before: the main menu. After: Sahil’s boss card, Fight 1 of 5. Once per browser (`channelChangedSeen`). Replay only if that flag is absent. Not timed.

**Image spec.** Four stills. Folder `open`. Attach the Wizard Sproto sheet. Do not attach it to any other cutscene.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-01-01-sit.png` | `public/assets/ui/cutscenes/open/01-sit.webp` |
| 2 | `public/assets/cutscenes/cs-01-02-glass.png` | `public/assets/ui/cutscenes/open/02-glass.webp` |
| 3 | `public/assets/cutscenes/cs-01-03-coin.png` | `public/assets/ui/cutscenes/open/03-coin.webp` |
| 4 | `public/assets/cutscenes/cs-01-04-heads.png` | `public/assets/ui/cutscenes/open/04-heads.webp` |

**Motif.** A specific face waking in a court that runs without him. The fire ring is the same fire twice. The Remote’s glass is a blank dark rectangle with a cyan edge. Heads in the distance share one turn.

**Shot 1.** Low, moonlit circular court. Fog `#140c22`, sky almost `#07060f`, a cold moon, the fire ring a dull orange at the rim. Wizard Sproto sits up on the stone, staff in the right hand, a small dark Remote in the left. He looks at his own blue hand. No boss is close.

**Shot 2.** The Remote fills the right half. Its screen is blank glass, a faint cyan rim, no glyphs. His split face is reflected and out of focus. The staff’s orb glows at the edge of frame.

**Shot 3.** A loose gold coin in the robe’s fold, catching the firelight. The coin is a blank disc. His hand has not closed on it yet.

**Shot 4.** Wide. He is small on the right. Across the court, several hooded onlookers — generic pointed hats, not copies of his face, and not the later bosses — have all turned toward him at the same angle. The fire ring repeats its braziers. No shop yet. No computer.

### Prompts

**CS-01 panel 1**

Stylized 3D game still, Sproto Duel, matching the boss portraits in public/assets/ui/bosses: hand-painted texture, chunky readable silhouette, slightly exaggerated proportions, arcade spell-duel, not photoreal, not pixel art, not anime. Night lighting, bloom only on magic. Background ink #07060f, moonlit fog #140c22, gold #ffd27a, cyan magic #46c8ff. Wizard Sproto sits up on ancient stone: head split blue on the viewer's left and yellow on the viewer's right, spiky hair split the same way, heavy-lidded eyes, round red nose, red lips, black academic robe, white collar, red tie with two gold diagonal stripes, blue hands, gnarled brown staff with a small carved grin in the wood and a glowing cyan orb in his right hand, a small dark handheld with a blank glass in his left. He is a consciousness in a costume, not a robot, not bald, not a human mage in a pointed hat. Moonlit circular duel court, cold moon, dull orange fire ring far behind him. He looks at his own blue hand. This is the only cutscene in the game that shows him, and it is before the first fight. 16:9, 1280×720. The left 480 pixels and the bottom 140 pixels are dark stone, empty of faces.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no speech bubbles. Sprotos are not robots. No creator, no maker, no face in the sky. He is not bald. The handheld screen is blank.

**CS-01 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, not photoreal, not pixel art. Close on a small dark handheld, blank glass, only a thin cyan rim #46c8ff. In the glass, an out-of-focus reflection of Wizard Sproto's split blue-and-yellow face, red nose, no letters. A glow of a cyan orb at the frame edge. Night, ink #07060f. This is the opening, before the first fight, the only scene that may show him. 16:9, 1280×720. Left side and bottom band are dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no words on the glass. No robots. No creator.

**CS-01 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted, not photoreal. A blank gold disc, no mint mark and no numerals, caught in a fold of Wizard Sproto's black robe, lit by distant orange fire. A blue hand hovers and has not closed. Split-colour hair just in frame at the top. Moonlit stone. Opening only, before the first fight. 16:9, 1280×720. Bottom band is dark cloth.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no currency name. No robots. No creator.

**CS-01 panel 4**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouettes, night court #07060f and fog #140c22, fire ring of repeated braziers. Wizard Sproto small at the right: split blue and yellow head, black robe, cyan staff-orb. Across the court, several generic onlookers in plain pointed hats, not copies of his face and not the later bosses, all turned toward him at the same angle. No shop, no computer, no bright doorway. Opening only, before the first fight. 16:9, 1280×720. Left 480 pixels are empty court, bottom 140 pixels are dark stone.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no speech bubbles. No robots. No creator. Do not give the onlookers the player's split face.

**Continuity.** CS-02 is Sahil alone in the bazaar. The player is not in it.

---

## CS-08 — Trench in the Glass

**Act 1. Must. New. Player in frame: no.**

**Story beat.** After Broccoli Head falls, the Remote flickers a trench and an arcade. The alarm is recognized and not named. Plan `CONNECT-3`. Flag `voiceTrenchRecognized`. The Hatchery is not a place in this game. A pale green wash stays a wash, with no egg and no face.

**Decision.** This used to be the player holding the Remote and looking up. It is after a fight, so he is gone. Broccoli Head is the lead, plan-tied to CS-06 and CS-07. The Remote lies on the plaza. The glass shows a blurred trench with nobody in it. The ripple has no body.

**Where it is implemented.** New. On `main`, a saved Broccoli win goes to results (`App.showResults`) and, if the spell is new, `showSpellReveal` for Vape Cloud, then the next boss card. On PR #59, the results button calls `playPending`. `StoryState.beginConnect('broccoli', true)` sets `remote` to the trench step and `voiceTrenchRecognized`. `Menus.showStory` kicker “The Remote”, title “Between fights”. Once (`seenConnect` contains `broccoli`). Before: Broccoli’s K.O. on the Los Angeles court. After: the look-closer (CS-07) if asked, then Glowie’s card. The 3D cinematic has already played inside the fight and is not this still.

**Image spec.** Two stills. Folder `trench-glass`. Attach Broccoli’s sheet only.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-08-01-glass.png` | `public/assets/ui/cutscenes/trench-glass/01-glass.webp` |
| 2 | `public/assets/cutscenes/cs-08-02-ripple.png` | `public/assets/ui/cutscenes/trench-glass/02-ripple.webp` |

**Motif.** A memory inside blank glass: mud and a cold moon, out of focus, no person. A pale ripple `#f3ecff` with no source. Broccoli’s eyes stay green.

**Shot 1.** Broccoli Head, stage-1 size, slumped on the dusk plaza, floret head, leaf robe. A small dark Remote lies on the concrete in front of him, not in a hand. Inside its blank glass, a blurred trench. No egg.

**Shot 2.** He looks up from the ground. A thin pale ripple crosses the empty air and is already breaking. No mouth, no mask, no body. The near side of the plaza, where a winner would stand, is empty.

### Prompts

**CS-08 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, not photoreal, not pixel art. Broccoli Head slumped on a dusk plaza, broccoli floret head, green eyes, dark green leaf robe, stage-one size, not a giant. In front of him on the concrete, a small dark handheld nobody is holding. Its glass is blank of writing. Inside the glass only, a blurred dark trench and a cold distant light, no people, no eggs. Cyan rim #46c8ff. Pink-teal city night. The near side of the plaza is empty. 16:9, 1280×720. Left and bottom are dark concrete.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No face inside the glass. No egg. No player character, no hero, no protagonist figure in frame.

**CS-08 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, Los Angeles dusk. Broccoli Head on the ground, floret head, green eyes, looks up. Above him a thin pale ripple #f3ecff crosses empty air and is breaking apart. The ripple has no face, no mouth, no mask, no body. The near half of the plaza is empty stone. 16:9, 1280×720. Bottom band is empty concrete.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no subtitles. No robots. No creator. No speaker. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-07 is the same night’s phone, Broccoli only. CS-11 is Glowie and a Remote on stone, still with no hand.

---

## CS-18 — Still Looping

**Act 1. Should. New. Player in frame: no.**

**Story beat.** The Rival in Quick Duel fights like someone who has not noticed the loop. He does not sell the computer. Plan `SQ-5`. One line, once, after the first Quick Duel win once the gauntlet story is active.

**Decision.** The contrast used to be two bodies, the player and the default wizard. The player is out. The Rival stands alone and resets toward an empty court. That empty half is the point. He leads this still and no other.

**Where it is implemented.** New card, not a gauntlet pitch. On `main`, Quick Duel results are `Menus.showResults` with “You bested the Rival.” or “The Rival wins this time.” and a Rematch button. The rival model path `models/wizard_rival.glb` is in `src/assets/manifest.ts` and the file is not on disk, so the body is the placeholder in `WizardVisual`: pointed crimson hat, robe `#7a1d2c`, skin `#e8c4a8`. On PR #59, `StoryState.noteQuick` and `quickCadenceLine` add one line. They do not open `showStory`. A still here would be a single extra card on that first results screen. Sport mode must not show a shop. Once (`quickCadenceSeen`).

**Image spec.** Two stills. Folder `rival`. Attach the Rival sheet only.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-18-01-default.png` | `public/assets/ui/cutscenes/rival/01-default.webp` |
| 2 | `public/assets/cutscenes/cs-18-02-reset.png` | `public/assets/ui/cutscenes/rival/02-reset.webp` |

**Motif.** One default pointed-hat wizard, and an empty half of the court. After the round he is already back in his opening stance. The fire ring has not moved. Nobody is opposite him.

**Shot 1.** Moonlit court. The Rival alone: human-proportioned, pointed crimson hat, crimson robe, peach-gold trim, orange spell glow, plain bone-coloured staff, skin `#e8c4a8`. He faces the empty half of the court. No second face.

**Shot 2.** The same framing. He has snapped back to a neutral guard, hat straight, as if reset. The empty half is still empty. No trophy, no shop.

### Prompts

**CS-18 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouette, moonlit court #07060f, fog #140c22, fire ring. One figure only: a default duel wizard with a pointed crimson hat, crimson robe #7a1d2c, peach-gold trim #ffd2a8, light skin #e8c4a8, orange spell glow #ff5a36, a plain pale staff. He faces an empty half of the court. No second person. 16:9, 1280×720. Left edge and bottom are dark court.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-18 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, same moonlit court and the same fire ring, unmoved. The crimson pointed-hat rival has snapped back to a neat neutral stance, hat straight, not tired, facing empty stone. No one else. No trophy, no doorway, no shop. 16:9, 1280×720. Bottom band is stone.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** He never gets a relic. A Quick Duel win does not open CS-14.

---

## CS-27 — Buried

**Act 1. Nice. New. Player in frame: no.**

**Story beat.** After the trench flicker, the same chirp is under a stone in the ruins. The Remote answers with a blank glass. Plan `SE-7`. It must not reveal a speaker.

**Decision.** The hand lifting the stone and the kneeling body were the player. The stone lifts on its own in the picture, or sits ajar, and the Remote lies beside the gap. No body. Lead is the glint, not an enemy. This is a secret, not a fight bracket, so an empty court is right.

**Where it is implemented.** New, and deferred. PR #59 lists `se-7` in `DEFERRED_QUESTS`: the lines exist, there is no prop and no roam. On `main` the moonlit court has no Remote mesh. A later secret would play `showStory` only if `voiceTrenchRecognized` is set, once (`seenSide` includes `se-7`). Before: the ruins after CS-08, not during a fight. After: back to the menu or the next card. Not the shop.

**Image spec.** Two stills. Folder `buried`. No character sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-27-01-stone.png` | `public/assets/ui/cutscenes/buried/01-stone.webp` |
| 2 | `public/assets/cutscenes/cs-27-02-answer.png` | `public/assets/ui/cutscenes/buried/02-answer.webp` |

**Motif.** A loose rune-stone, the same notch repeated on the pillars, lifted an inch with no hand. Under it, a faint cyan glint, not a labeled device. The Remote’s glass stays blank, lying on the stone.

**Shot 1.** A moonlit paving stone sits ajar. The carved notch matches the pillars and is not a letter. Under it, a thin cyan glint.

**Shot 2.** The Remote lies on the rim of the gap, glass blank. Both the glass and the hole are empty of faces. No ripple, no person.

### Prompts

**CS-27 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit ruins #07060f. One paving stone sits ajar. Its carved notch is a simple shape repeated on the pillars, not a letter. Under the stone, a thin cyan glint #46c8ff in the dark, no gadget, no label. No hands. Empty court. 16:9, 1280×720. Bottom band is dark earth.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The rune is not writing. No player character, no hero, no protagonist figure in frame.

**CS-27 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A small dark handheld with a completely blank glass lies on the rim of a dark gap in a moonlit floor. A faint cyan glint in the gap. No person, no ripple, no shop. 16:9, 1280×720. Left side is empty court.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No face in the gap. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-11 is Glowie’s Remote learning a bar of light. This chirp does not sell a computer.
