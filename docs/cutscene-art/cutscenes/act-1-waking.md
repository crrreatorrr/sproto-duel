# Act 1 — Waking

This game’s climb is Act 2. These four stills are the wake that leaked in from the Arcade: a specific mind in a costume, a memory in a blank pane, a rival who has not noticed, a chirp under the stone. No creator.

Shared presentation: 16:9 still behind the story card. Next and Skip, not a timer. Left 480 pixels and bottom 140 pixels of the 1280×720 frame stay dark, no faces. That is where later text sits. The picture has none.

Wizard Sproto in every shot is the shipped mesh: split blue and yellow head, spiky hair, red nose, black robe, striped tie, blue hands, staff with a cyan orb. Not bald. Not a pointed hat.

---

## CS-01 — Channel Changed

**Act 1. Must. New.**

**Story beat.** High Sproto pressed The Remote at the end of Sproto Arcade. The channel changed. He sits up in Moonlit Ruins as Wizard Sproto, staff in one hand and The Remote in the other. The tiny glass stays blank. Coin in a pocket is loud enough that every head in the ruins turns. Plan id `OPEN`. Quest map §12.1. The draft’s “Bald. Yellow.” line is not drawn and should not be captioned that way. See the audit.

**Where it is implemented.** New picture. On `main`, `App.newGauntlet` (`src/App.ts`) sets the fight index to 0 and calls `showBossCard(true)`, which mounts `Menus.showBossIntro` over an orbiting moonlit attract. There is no opening. On PR #59, `newGauntlet` calls `playOpening` when `story.data.channelChangedSeen` is false and QA mode is off. `playOpening` calls `enterMenuState('gauntlet')`, dresses no boss, resets the attract, and `Menus.showStory` with kicker “Moonlit Ruins” and title “Channel Changed”. Lines come from `openingLines()` (`linesOf('open', 'pre')`). Asides (“Press the Remote”, “Press it again”, “Check the wall”, “Test a coin”) swap the line and do not finish the beat. Next calls `StoryState.markChannel` then `showBossCard(true)`. Skip does the same and toasts the skip lines (the blank-glass fact and “Staffs up. One life against each boss.”). Continue and the sport modes do not play it. Before: the main menu. After: Sahil’s boss card, Fight 1 of 5. Once per browser (`channelChangedSeen`). Replay only if that flag is absent. Not timed.

**Image spec.** Four stills. Folder `open`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-01-01-sit.png` | `public/assets/ui/cutscenes/open/01-sit.webp` |
| 2 | `public/assets/cutscenes/cs-01-02-glass.png` | `public/assets/ui/cutscenes/open/02-glass.webp` |
| 3 | `public/assets/cutscenes/cs-01-03-coin.png` | `public/assets/ui/cutscenes/open/03-coin.webp` |
| 4 | `public/assets/cutscenes/cs-01-04-heads.png` | `public/assets/ui/cutscenes/open/04-heads.webp` |

**Motif.** A specific face waking in a court that runs without him. The fire ring is the same fire twice. The Remote’s glass is a blank dark rectangle with a cyan edge. Heads in the distance share one turn.

**Shot 1.** Low, moonlit circular court. Fog `#140c22`, sky almost `#07060f`, a cold moon, the fire ring a dull orange at the rim. Wizard Sproto sits up on the stone, staff in the right hand, a small dark Remote in the left. He looks at his own blue hand, not at a camera UI. No one else is close.

**Shot 2.** The Remote fills the right half. Its screen is blank glass, a faint cyan rim, no glyphs. His split face is reflected and out of focus. The staff’s orb glows at the edge of frame.

**Shot 3.** A loose gold coin in the robe’s fold, catching the firelight. The coin is a blank disc. His hand has not closed on it yet.

**Shot 4.** Wide. He is small on the right. Across the court, several hooded onlookers — generic pointed hats, not copies of his face — have all turned toward him at the same angle. The fire ring repeats its braziers. No shop yet. No computer.

### Prompts

**CS-01 panel 1**

Stylized 3D game still, Sproto Duel, matching the boss portraits in public/assets/ui/bosses: hand-painted texture, chunky readable silhouette, slightly exaggerated proportions, arcade spell-duel, not photoreal, not pixel art, not anime. Night lighting, bloom only on magic. Background ink #07060f, moonlit fog #140c22, gold #ffd27a, cyan magic #46c8ff. Wizard Sproto sits up on ancient stone: head split blue on the viewer's left and yellow on the viewer's right, spiky hair split the same way, heavy-lidded eyes, round red nose, red lips, black academic robe, white collar, red tie with two gold diagonal stripes, blue hands, gnarled brown staff with a small carved grin in the wood and a glowing cyan orb in his right hand, a small dark handheld with a blank glass in his left. He is a consciousness in a costume, not a robot, not bald, not a human mage in a pointed hat. Moonlit circular duel court, cold moon, dull orange fire ring far behind him. He looks at his own blue hand. 16:9, 1280×720. The left 480 pixels and the bottom 140 pixels are dark stone, empty of faces.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no speech bubbles. Sprotos are not robots. No creator, no maker, no face in the sky. He is not bald. The handheld screen is blank.

**CS-01 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouette, not photoreal, not pixel art. Close on a small dark handheld, blank glass, only a thin cyan rim #46c8ff. In the glass, an out-of-focus reflection of a split blue-and-yellow sproto face, red nose, no letters. A glow of a cyan orb at the frame edge. Night, ink #07060f. 16:9, 1280×720. Left side and bottom band are dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no “no signal”, no words on the glass. No robots. No creator.

**CS-01 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted, not photoreal. A blank gold disc, no mint mark and no numerals, caught in a fold of a black robe, lit by distant orange fire. A blue hand hovers and has not closed. Split-colour hair just in frame at the top, not centered. Moonlit stone. 16:9, 1280×720. Bottom band is dark cloth.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no currency name. No robots. No creator.

**CS-01 panel 4**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouettes, night court #07060f and fog #140c22, fire ring of repeated braziers. Wizard Sproto small at the right: split blue and yellow head, black robe, cyan staff-orb. Across the court, several generic onlookers in plain pointed hats, not copies of his face, all turned toward him at the same angle. No shop, no computer, no bright doorway. 16:9, 1280×720. Left 480 pixels are empty court, bottom 140 pixels are dark stone.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no speech bubbles. No robots. No creator. Do not give the onlookers the player's split face.

**Continuity.** CS-02 is the first pitch, in the bazaar, after Begin on Sahil’s card. The Remote is still blank.

---

## CS-08 — Trench in the Glass

**Act 1. Must. New.**

**Story beat.** After Broccoli Head falls, the Remote flickers a trench and an arcade the wizard only half remembers. He recognizes the alarm and does not get a name for it. Plan `CONNECT-3`. Flag `voiceTrenchRecognized`. The Hatchery is not a place in this game. If a memory reads as a pale green wash, it stays a wash, with no egg and no face.

**Where it is implemented.** New. On `main`, a saved Broccoli win goes to results (`App.showResults`) and, if the spell is new, `showSpellReveal` for Vape Cloud, then the next boss card. On PR #59, the results button calls `playPending`. `StoryState.beginConnect('broccoli', true)` sets `remote` to the trench step and `voiceTrenchRecognized`. `Menus.showStory` kicker “The Remote”, title “Between fights”. Once (`seenConnect` contains `broccoli`). Before: Broccoli’s K.O. on the Los Angeles court. After: the look-closer (CS-07) if he asks, then Glowie’s card. The fight is already over. The 3D cinematic has already played inside the fight and is not this still.

**Image spec.** Two stills. Folder `trench-glass`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-08-01-glass.png` | `public/assets/ui/cutscenes/trench-glass/01-glass.webp` |
| 2 | `public/assets/cutscenes/cs-08-02-ripple.png` | `public/assets/ui/cutscenes/trench-glass/02-ripple.webp` |

**Motif.** A memory inside blank glass: mud, a cold moon, out of focus. A pale ripple in the air of the ruins, `#f3ecff`, with no source. His eyes stay his own eyes.

**Shot 1.** The Remote in his blue hand, held up in moonlit ruins. Inside the blank glass, a blurred trench of dark water and a far cold light. No shapes that could be read. No egg.

**Shot 2.** He lowers it. A thin pale ripple crosses the empty air above the court and is already breaking. No mouth, no mask, no body. He is clear-eyed and uneasy. The fire ring is quiet.

### Prompts

**CS-08 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, not photoreal, not pixel art. Wizard Sproto in moonlit ruins, split blue and yellow head, black robe, red tie with two gold stripes, blue hands, holds up a small dark handheld. The glass is blank of writing. Inside the glass only, a blurred memory of a dark muddy trench and a cold distant light, out of focus, no people, no eggs, no letters. Cyan rim on the glass #46c8ff. Staff orb dim at his side. 16:9, 1280×720. Left and bottom are dark stone.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No face inside the glass. No egg.

**CS-08 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit court #07060f. Wizard Sproto, split face, heavy-lidded eyes still his own colours, looks up. Above him a thin pale ripple #f3ecff crosses empty air and is breaking apart. The ripple has no face, no mouth, no mask, no body. Fire ring low and quiet. 16:9, 1280×720. Bottom band is empty stone.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no subtitles. No robots. No creator. No speaker. Do not recolour his eyes.

**Continuity.** CS-07 is the same connective’s phone, if he looks closer. CS-11 is the later Remote, after Glowie, when the glass grows one bar of light.

---

## CS-18 — Still Looping

**Act 1. Should. New.**

**Story beat.** The Rival in Quick Duel fights like someone who has not noticed the loop. He is not a story boss and he does not sell the computer. Plan `SQ-5`. One line, once, after the first Quick Duel win once the gauntlet story is active. Optional flavor only.

**Where it is implemented.** New card, not a gauntlet pitch. On `main`, Quick Duel results are `Menus.showResults` with “You bested the Rival.” or “The Rival wins this time.” and a Rematch button. The rival model path `models/wizard_rival.glb` is in `src/assets/manifest.ts` and the file is not on disk, so the body is the placeholder in `WizardVisual`: pointed crimson hat, robe `#7a1d2c`, skin `#e8c4a8`. On PR #59, `StoryState.noteQuick` and `quickCadenceLine` add one wizard line. They do not open `showStory`. A still here would be a single extra card on that first results screen. Sport mode must not show a shop. Once (`quickCadenceSeen`).

**Image spec.** Two stills. Folder `rival`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-18-01-default.png` | `public/assets/ui/cutscenes/rival/01-default.webp` |
| 2 | `public/assets/cutscenes/cs-18-02-reset.png` | `public/assets/ui/cutscenes/rival/02-reset.webp` |

**Motif.** Two bodies that are not the same kind of waking. The player is the specific sproto. The rival is the court’s default pointed-hat wizard. After the win he is already back in his opening stance, as if the round had not happened. The fire ring has not moved.

**Shot 1.** Moonlit court. Wizard Sproto on the right, split face, black robe, cyan orb. Opposite him, the Rival: human-proportioned, pointed crimson hat, crimson robe, peach-gold trim, orange spell glow, plain bone-coloured staff, skin `#e8c4a8`. He does not have the split face.

**Shot 2.** The same framing a moment later. The Rival has snapped back to a neutral guard, hat straight, as if reset. Wizard Sproto is still breathing hard. No trophy, no shop.

### Prompts

**CS-18 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouettes, moonlit court #07060f, fog #140c22, fire ring. On the right, Wizard Sproto: split blue and yellow head, spiky hair, red nose, black academic robe, red tie with two gold stripes, blue hands, brown staff, cyan orb. Opposite him, a different person: a default duel wizard with a pointed crimson hat, crimson robe #7a1d2c, peach-gold trim #ffd2a8, light skin #e8c4a8, orange spell glow #ff5a36, a plain pale staff. He does not have a split face. Both in guard. 16:9, 1280×720. Left edge and bottom are dark court.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. Do not make the rival a copy of the split-face wizard.

**CS-18 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted, same moonlit court and the same fire ring, unmoved. The crimson pointed-hat rival has snapped back to a neat neutral stance, hat straight, not tired. Wizard Sproto, split face, black robe, is still mid-breath, staff lowered. No trophy, no doorway, no shop. 16:9, 1280×720. Bottom band is stone.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**Continuity.** He never gets a relic. A Quick Duel win does not open CS-14.

---

## CS-27 — Buried

**Act 1. Nice. New.**

**Story beat.** After the trench flicker, the same chirp is under a stone in the ruins. The Remote answers with a blank glass. Plan `SE-7`. It must not reveal a speaker.

**Where it is implemented.** New, and deferred. PR #59 lists `se-7` in `DEFERRED_QUESTS`: the lines exist, there is no prop and no roam. On `main` the moonlit court has no Remote mesh. A later secret would play `showStory` only if `voiceTrenchRecognized` is set, once (`seenSide` includes `se-7`). Before: the ruins after CS-08, not during a fight. After: back to the menu or the next card. Not the shop.

**Image spec.** Two stills. Folder `buried`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-27-01-stone.png` | `public/assets/ui/cutscenes/buried/01-stone.webp` |
| 2 | `public/assets/cutscenes/cs-27-02-answer.png` | `public/assets/ui/cutscenes/buried/02-answer.webp` |

**Motif.** A loose rune-stone, the same rune shape repeated on the pillars, lifted an inch. Under it, darkness and a faint cyan chirp drawn as light, not as a symbol. The Remote’s glass stays blank.

**Shot 1.** His blue hand lifts a moonlit paving stone. Under it is a thin cyan glint, no device with a label.

**Shot 2.** He holds the Remote over the hole. Both glasses are blank. The pale ripple is not here. This one is only a buried light.

### Prompts

**CS-27 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit ruins #07060f. A blue hand lifts one paving stone. The stone's carved rune is a simple notch repeated on the pillars behind, not a letter. Under the stone, a thin cyan glint #46c8ff in the dark, no gadget, no label. Split-colour hair at the top edge only. 16:9, 1280×720. Bottom band is dark earth.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The rune is not writing.

**CS-27 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Wizard Sproto kneels, split blue and yellow head, black robe, holding a small dark handheld with a completely blank glass over a dark gap in the moonlit floor. A faint cyan glint in the gap. No ripple, no second person, no shop. 16:9, 1280×720. Left side is empty court.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No face in the gap.

**Continuity.** CS-11 is the Remote learning a bar of light after Glowie. This chirp does not sell a computer.
