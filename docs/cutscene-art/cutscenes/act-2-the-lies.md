# Act 2 — The lies

The market. Every boss wants the coin, except the last, who wants what is under it. The player is not in these stills. The near side of each court, where he would stand, is empty. A boss leads more than one still only when the plan ties the pitch, the look-closer, and the win.

Shared presentation: 16:9 still behind the story card, Next and Skip, not timed. Left 480 pixels and bottom 140 pixels of 1280×720 stay dark and empty of faces. Pitches play once (`seenPitch`). Connectives play once on a saved win (`seenConnect`). The 3D stage cinematic stays inside the fight and is not these stills.

Bosses match the portraits in `public/assets/ui/bosses/`. Stage 1 unless a shot says otherwise.

---

## CS-02 — Lifetime Guarantee

**Act 2. Must. New. Player in frame: no.**

**Story beat.** Sahil offers a celebrity rug that is supposed to pay for a computer. It will not. Plan `sahil` pre. The Grand Bazaar. He is a man with a carpet, not a machine.

**Decision.** The wizard, the crossing staff, and the Remote in a blue hand were the player. Sahil offers the rug to an empty court. The Remote is not in the picture. He leads the pitch. CS-03 is the same rug after the win, plan-tied.

**Where it is implemented.** New. On `main`, Begin on Sahil’s card calls `App.startBossFight`. On PR #59, `shouldPitch` is true until `seenPitch` contains `sahil`, and `playPitch` marks the pitch then `Menus.showStory` with kicker “Fight 1 of 5” and the boss’s display name. Done and Skip both call `startBossFight`. Before: Sahil’s boss card. After: the bazaar duel, stage Friendly Discount, no cinematic yet. Once. Retry does not replay it. QA skips it.

**Image spec.** Three stills. Folder `sahil-pitch`. Attach Sahil’s sheet only.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-02-01-bazaar.png` | `public/assets/ui/cutscenes/sahil-pitch/01-bazaar.webp` |
| 2 | `public/assets/cutscenes/cs-02-02-rug.png` | `public/assets/ui/cutscenes/sahil-pitch/02-rug.webp` |
| 3 | `public/assets/cutscenes/cs-02-03-staff.png` | `public/assets/ui/cutscenes/sahil-pitch/03-staff.webp` |

**Motif.** A warm court that repeats its stalls. The rug is offered toward empty sand. One blank diamond in the weave, not yet explained. His lamp-staff is his, not the player’s.

**Shot 1.** Grand Bazaar, low sun `#ffa258`, sand, stalls with blank awnings. Sahil, stage 1, faces the empty near side of the court.

**Shot 2.** The carpet unrolled a third of the way toward nobody, red and gold geometry, no words. His open hand over it.

**Shot 3.** He smiles, lamp-staff planted. The carpet’s near corner, closest to the empty court, has one blank diamond.

### Prompts

**CS-02 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouette, not photoreal, not pixel art. Grand bazaar at low sun, sand, fog warmth #2e1a12, sun #ffa258, stalls with plain awnings and no signs. Sahil alone: stocky, tan, thick black beard, red fez with a gold tassel, cream shirt, maroon vest with gold embroidery, brown harem pants, red curled-toe slippers, a rolled red-and-gold carpet under one arm, an ornate gold staff with an orange lamp-gem. He faces an empty stretch of sand. 16:9, 1280×720. Left 480 pixels and bottom 140 pixels are dark sand, no faces.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no prices. No robots. No creator. Sahil is a man. No player character, no hero, no protagonist figure in frame.

**CS-02 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A red-and-gold carpet unrolled partway across empty sand, geometric diamonds, no writing. Sahil's open hand above it, fez and beard. No one on the near side of the carpet. Warm bazaar light. 16:9, 1280×720. Bottom band is carpet edge and sand.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no guarantee. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-02 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted. Sahil smiles, fez, beard, his own lamp-staff planted in the sand. One blank diamond in the near corner of the red-and-gold carpet, no letters inside it. The sand in front of him is empty. Bazaar dusk. 16:9, 1280×720. Left side is shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The diamond is empty. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-03 is the same carpet after he falls, underside up, still with no customer. The stage cinematics stay in the fight.

---

## CS-03 — The Underside

**Act 2. Must. New. Player in frame: no.**

**Story beat.** The rug is left behind. It unravels. The underside is a press-mark: a blank diamond, not a word, not a person. It will not buy a computer. Plan `CONNECT-1` and `SQ-1`.

**Decision.** The standing wizard and the handheld in his hand were the player. The fez is on the sand, not on a head. The carpet’s underside is the subject. Sahil leads by his left-behind things, plan-tied to CS-02. A Remote may lie on the sand as an object, glass blank, with no hand.

**Where it is implemented.** New. On `main`, the win is results and maybe the Magic Carpet reveal. On PR #59, `playPending` after that button, `beginConnect('sahil')` sets `items.floydRug` and `floydRugUnravel` to at least 1. “Look closer” calls `inspect('sq-1')` and sets `floydRugUnravel` to 3, then a second `showStory`. This still is that second card. Once. Before: bazaar results. After: the duo’s card.

**Image spec.** Two stills. Folder `underside`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-03-01-left.png` | `public/assets/ui/cutscenes/underside/01-left.webp` |
| 2 | `public/assets/cutscenes/cs-03-02-diamond.png` | `public/assets/ui/cutscenes/underside/02-diamond.webp` |

**Motif.** The same diamond, larger, still empty. A loose thread repeats. No one stands over the rug.

**Shot 1.** The carpet slumped on the sand. Sahil’s fez on the ground. The court is empty.

**Shot 2.** Close on the underside. One pressed diamond, smooth, no glyph. A thread curling the same way twice. The Remote lies at the edge of the cloth, blank, untouched.

### Prompts

**CS-03 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, bazaar sand, low sun. A red-and-gold carpet slumped, and a red fez on the sand with no one wearing it. No one standing. Warm dusk #ffa258. 16:9, 1280×720. Bottom band is sand.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-03 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Close on the underside of a carpet. One pressed blank diamond in the weave, smooth, no glyph, no face, no letter. A loose thread curls the same way twice. A small dark handheld lies at the edge of the cloth, glass empty, no hand on it. Warm sand light. 16:9, 1280×720. Left side is cloth shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The diamond is not a sigil you can read. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-19 is The Midget reaching for this rug on the void floor. CS-24 can shelve it.

---

## CS-04 — Two Offers

**Act 2. Must. New. Player in frame: no.**

**Story beat.** Bitcoin Obama and The Midget at once. One wants the coin for a cause the picture does not explain. The other wants it and has no reason. Plan `obama` pre. The Blockchain Void. Phones stay blank. Buttons are plain gold discs.

**Decision.** The wizard facing them, and the closed blue hand, were the player. The duo pitch to an empty island. They lead together. CS-05 is the same pair after the win. CS-19 is The Midget alone with the rug, still plan-tied, and Obama is not the lead there.

**Where it is implemented.** New. On `main`, Begin starts the double fight. On PR #59, `playPitch` for id `obama`. Kicker “Fight 2 of 5”. Before: the duo’s boss card. After: the void fight, both stage 1. Once.

**Image spec.** Three stills. Folder `two-offers`. Attach both sheets.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-04-01-void.png` | `public/assets/ui/cutscenes/two-offers/01-void.webp` |
| 2 | `public/assets/cutscenes/cs-04-02-phone.png` | `public/assets/ui/cutscenes/two-offers/02-phone.webp` |
| 3 | `public/assets/cutscenes/cs-04-03-finger.png` | `public/assets/ui/cutscenes/two-offers/03-finger.webp` |

**Motif.** Two salesmen, no customer. Three bars of green light far behind them, no numerals, a loop they have not started.

**Shot 1.** Floating dark island, violet nebula `#0e0818`. Obama tall, The Midget at his hip, much shorter. They face empty stone.

**Shot 2.** Obama’s phone, glass blank, offered toward the empty side. No chart on the coat yet.

**Shot 3.** The Midget’s finger up, his own phone blank. Nothing in the picture explains the finger. The near side is empty.

### Prompts

**CS-04 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouettes. A dark floating island, violet night #0e0818, a little green light far away as three plain vertical bars with no numerals. Bitcoin Obama: tall, dark-skinned, yellow wide-brim hat, black double-breasted coat, plain gold disc buttons, light blue t-shirt, black trousers, a black phone with a blank screen. Beside him, much shorter, The Midget: dark-skinned, small goatee, brown top hat with a gold band, royal blue tunic, sandals, a blank phone, one finger raised. They face an empty stretch of the island. 16:9, 1280×720. Left and bottom are dark island.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no bitcoin symbol. No robots. No creator. Both are men. No player character, no hero, no protagonist figure in frame.

**CS-04 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Bitcoin Obama offers a black phone toward empty space, the glass completely blank. Yellow hat, black coat, plain gold buttons, light blue shirt, serious face. Violet void. No charts on the coat. No one receiving the phone. 16:9, 1280×720. Bottom band is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no bitcoin mark. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-04 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted. The Midget, short, brown top hat, blue tunic, sandals, grins and points up at nothing, a blank phone in the other hand. The space in front of him is empty. Violet night. 16:9, 1280×720. Left side is empty dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-05 is after both bars are empty. CS-19 is the rug on the floor and The Midget’s reach.

---

## CS-05 — Candles Out

**Act 2. Should. New. Player in frame: no.**

**Story beat.** The pump ends. The same three bars that were green are red and fallen. Plan `CONNECT-2`. The live cinematic already crashes candles in 3D. This still is the quiet after.

**Decision.** The closed hand with a coin was the player. The coins, if any, are blank discs on the void floor, not held. Obama and The Midget lead, plan-tied to CS-04.

**Where it is implemented.** New. PR #59 `playPending` for `obama` after results. `beginConnect` sets both refusals. Spell reveal for Pump It may have played first. Once. Before: the void fight’s end. After: Broccoli’s card, unless CS-19 is opened.

**Image spec.** Two stills. Folder `candles`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-05-01-fallen.png` | `public/assets/ui/cutscenes/candles/01-fallen.webp` |
| 2 | `public/assets/cutscenes/cs-05-02-standing.png` | `public/assets/ui/cutscenes/candles/02-standing.webp` |

**Motif.** Three identical bars, now dark red and lying down. No axis, no numerals. Both bosses awake, phones dark. The near floor is empty.

**Shot 1.** The void floor, three thick bars of dead red light, toppled, identical. No people.

**Shot 2.** Obama kneeling, The Midget sitting, phones face-down, their own eyes. Empty stone in front of them.

### Prompts

**CS-05 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. Dark void floor #0e0818. Three identical thick bars of dead red light, toppled, no numerals, no axis, no labels. A little violet nebula. No people. 16:9, 1280×720. Bottom band is the dark floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no chart numbers. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-05 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. On that void floor, Bitcoin Obama kneels, yellow hat askew, black coat, plain gold buttons, phone face down. The Midget sits, short, brown top hat, blue tunic, phone face down. Both have their own eyes, not glowing. The stone in front of them is empty. 16:9, 1280×720. Left side is empty floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** The green lining and laser eyes belong to the stage-3 cinematic, which has already ended.

---

## CS-06 — For the Other Heads

**Act 2. Must. New. Player in frame: no.**

**Story beat.** Broccoli Head wants the coin to impress the other heads. A donation glow hangs in the air with no total on it. Plan `broccoli` pre. Los Angeles. He is a plant-bodied consciousness, not a machine.

**Decision.** The skeptical wizard and the staff at the edge were the player. Broccoli pitches to an empty plaza. He leads. CS-07 and CS-08 are the same fight’s aftermath, plan-tied.

**Where it is implemented.** New. `playPitch` for `broccoli` on PR #59. On `main`, Begin starts the city fight. Kicker “Fight 3 of 5”. Before: his card. After: stage Sprout. Once.

**Image spec.** Three stills. Folder `broccoli-pitch`. Attach his sheet only.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-06-01-city.png` | `public/assets/ui/cutscenes/broccoli-pitch/01-city.webp` |
| 2 | `public/assets/cutscenes/cs-06-02-glow.png` | `public/assets/ui/cutscenes/broccoli-pitch/02-glow.webp` |
| 3 | `public/assets/cutscenes/cs-06-03-pen.png` | `public/assets/ui/cutscenes/broccoli-pitch/03-pen.webp` |

**Motif.** A dusk city that could be an exit and is not. A rectangle of green light with no digits. Pastel smoke in a loop. Empty plaza in front of him.

**Shot 1.** Los Angeles dusk, smog `#5a2c4a`, palms, freeway pillars. Broccoli Head stage 1 faces the empty plaza.

**Shot 2.** A floating rectangle of soft green light in front of him, empty inside.

**Shot 3.** The vape pen and a pastel wisp curling twice. His floret behind it. No second staff.

### Prompts

**CS-06 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouette. Los Angeles dusk, smog #5a2c4a, low sun #ffa070, palms, plain freeway pillars, no billboards. Broccoli Head alone: a broccoli floret for a head, glowing green eyes, pale green stalk, dark green hooded robe with leaf trim, rope belt, vine-wrapped boots, a thin vape pen. He faces an empty plaza. 16:9, 1280×720. Left and bottom are dark plaza.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no posters. No robots. No creator. He is a plant-bodied person, not a machine. No player character, no hero, no protagonist figure in frame.

**CS-06 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Broccoli Head faces a floating rectangle of soft green light, empty inside, no digits, no frame text. Dusk city, palms. The plaza beyond the light is empty. 16:9, 1280×720. Bottom band is plaza.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no donation total. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-06 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted. Close on a thin vape pen and a pastel wisp of smoke curling the same way twice. Behind it, Broccoli Head's floret and green eyes. No second figure, no second staff. City dusk. 16:9, 1280×720. Left side is smoke and dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no brand on the pen. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-07 is the phone after he falls. CS-08 is the Remote on the same plaza.

---

## CS-07 — The Log Is Blank

**Act 2. Must. New. Player in frame: no.**

**Story beat.** His phone is a log the captions will describe later. The picture shows a blank glow. Plan `SQ-3` on `CONNECT-3`.

**Decision.** The blue-and-yellow smear in the screen was the player. The glow is empty. Broccoli leads, plan-tied to CS-06, slumped at stage-1 size.

**Where it is implemented.** New. PR #59 “Look closer” on the broccoli connective calls `inspect('sq-3')` and a second `showStory`. On `main` there is no phone item. Once. Before: CS-08 can share the connective. After: Glowie’s card.

**Image spec.** Two stills. Folder `log`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-07-01-down.png` | `public/assets/ui/cutscenes/log/01-down.webp` |
| 2 | `public/assets/cutscenes/cs-07-02-glow.png` | `public/assets/ui/cutscenes/log/02-glow.webp` |

**Motif.** A phone on pink-dusk concrete, then a blank pale glow. No chat bubbles. No face in the glass.

**Shot 1.** The phone face-down. Broccoli slumped, out of focus, floret and leaf robe.

**Shot 2.** The screen, an empty warm-white glow. His green fingers at the edge. Nothing else reflected.

### Prompts

**CS-07 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. A black phone lies face down on dusk plaza concrete, no logo. Out of focus behind it, Broccoli Head slumped, floret head, leaf robe, stage-one size, not a giant. Pink-teal city night. The near concrete is empty. 16:9, 1280×720. Bottom band is concrete.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-07 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. The phone is turned up. Its screen is an empty pale glow, no bubbles, no rows, no letters, no reflected face. Green fingers at the edge, Broccoli Head's. 16:9, 1280×720. Left side is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no chat. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** The bundle is a hook into another game. Do not draw that game.

---

## CS-09 — Agency on the Card

**Act 2. Must. New. Player in frame: no.**

**Story beat.** Glowie is the Agency on the card: a man in a suit, a blank badge, a dry room. The Bureau is not written anywhere. Plan `agent` pre. Government Office. Stage 1, not the armour.

**Decision.** The out-of-place wizard and the cyan staff were the player. Glowie stands in the office facing an empty stretch of carpet. He leads. CS-10 is his clipboard. CS-11 is his back after the win. CS-26 is the closet and does not put him in frame again.

**Where it is implemented.** New. `playPitch` for `agent` on PR #59. On `main`, Begin starts the office fight. Kicker “Fight 4 of 5”. Before: the card whose intro is “Unknown”. After: stage Routine Inquiry. Once.

**Image spec.** Three stills. Folder `agency`. Attach his stage-1 sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-09-01-office.png` | `public/assets/ui/cutscenes/agency/01-office.webp` |
| 2 | `public/assets/cutscenes/cs-09-02-badge.png` | `public/assets/ui/cutscenes/agency/02-badge.webp` |
| 3 | `public/assets/cutscenes/cs-09-03-shades.png` | `public/assets/ui/cutscenes/agency/03-shades.webp` |

**Motif.** Cubicles that repeat. Screens glow blank green `#58ff96`. The badge is a white rectangle with no photo and no type. He is a man. The armour is a later cinematic.

**Shot 1.** Office, dim, a blank monitor. Glowie, pistol lowered, faces empty carpet.

**Shot 2.** The badge, blank. A clipboard under his arm, also blank for now. His cuff, not a blue hand.

**Shot 3.** Sunglasses, mouth a straight line. No second weapon in frame. No red visor.

### Prompts

**CS-09 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouette. A dim government office, beige desks, cubicles repeating, monitors glowing blank green #58ff96 with no type. Glowie alone: a muscular man, short brown hair, black suit, white shirt, black tie, black sunglasses, coiled earpiece, pistol lowered, blank white badge. He faces an empty stretch of carpet. 16:9, 1280×720. Left and bottom are dark carpet.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no screen content. No robots. No creator. He is a man in a suit, not armour. No player character, no hero, no protagonist figure in frame.

**CS-09 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Close on a blank white badge on a black lanyard, no photo, no type, no seal. Under the arm, a clipboard with a blank top sheet. Black suit cuff, white shirt. The hand is his, adult, not blue. Office green light. 16:9, 1280×720. Bottom band is dark cloth.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-09 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted. Glowie's face, sunglasses, short brown hair, mouth a straight line, black suit. Empty office behind him. No red visor, no gun raised, no second figure. 16:9, 1280×720. Left side is shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. Do not put him in powered armour. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-10 is the clipboard after the fight. The minigun is the stage-3 cinematic.

---

## CS-10 — One Slip

**Act 2. Must. New. Player in frame: no.**

**Story beat.** Almost every line on the clipboard is blacked out. One slip is pale. The words are a rumor for a later caption, not a maker. Plan `SQ-4`.

**Decision.** The blue finger was the player. Glowie’s own hand holds the page. He leads, plan-tied to CS-09.

**Where it is implemented.** New. PR #59 `inspect('sq-4')` on the agent connective, second `showStory`. Once. Before: CS-11 can share the connective. After: Tinubu’s card.

**Image spec.** Two stills. Folder `slip`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-10-01-black.png` | `public/assets/ui/cutscenes/slip/01-black.webp` |
| 2 | `public/assets/cutscenes/cs-10-02-pale.png` | `public/assets/ui/cutscenes/slip/02-pale.webp` |

**Motif.** Black bars as solid ink, not letter-shaped holes. One pale rectangle, empty. A blank circle.

**Shot 1.** The clipboard, almost entirely black. Glowie’s suit cuff. No armour.

**Shot 2.** One pale slip, featureless. A plain circle of wax or metal, no emblem. His hand, not a blue one, holds the corner.

### Prompts

**CS-10 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. A clipboard almost entirely covered in solid black bars, the bars plain rectangles, not letter shapes. Glowie's hand in a black suit cuff holds it. Dim green office light. No armour. 16:9, 1280×720. Bottom band is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no words under the bars. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-10 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. One small pale rectangle of paper, completely blank, on a field of black. Beside it a plain circle of wax, no emblem. Glowie's hand, light skin, black cuff, holds the page corner. Not a blue hand. 16:9, 1280×720. Left side is black.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The pale slip has no writing. No player character, no hero, no protagonist figure in frame.

**Continuity.** Do not letter the slip later. Captions live outside the frame.

---

## CS-12 — Under the Money

**Act 2. Must. New. Player in frame: no.**

**Story beat.** Everyone else wanted coin. Tinubu wants what is underneath. He does not pitch like a shop. Plan `tinubu` pre. Hellfire Caldera. Stage 1: white robe and red horns, not the fire wings yet. One empty coat at the edge is a hollow echo, not an army and not a second boss.

**Decision.** The small wizard with the Remote was the player. Tinubu faces empty basalt. The Remote is not in the picture. The empty coat stays. He leads. CS-13 is after he falls, plan-tied.

**Where it is implemented.** New. `playPitch` for `tinubu` on PR #59. On `main`, Begin starts the caldera fight. Kicker “Fight 5 of 5”. Before: his card. After: stage Emi Lokan. Once.

**Image spec.** Three stills. Folder `under-the-money`. Attach his stage-1 sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-12-01-caldera.png` | `public/assets/ui/cutscenes/under-the-money/01-caldera.webp` |
| 2 | `public/assets/cutscenes/cs-12-02-palm.png` | `public/assets/ui/cutscenes/under-the-money/02-palm.webp` |
| 3 | `public/assets/cutscenes/cs-12-03-coat.png` | `public/assets/ui/cutscenes/under-the-money/03-coat.webp` |

**Motif.** Heat, and a coat with no one in it. He offers the raised hand to empty air. A blank gold disc on the basalt is a ticket with no owner, if a glint is needed. No label.

**Shot 1.** Caldera, ash, lava far, sky `#2a0c06`. Tinubu stage 1 faces the empty rock.

**Shot 2.** The raised hand, claws, rings, no weapon. The space in front of the palm is empty.

**Shot 3.** At the rim, an empty coat, limp, no face, no horns. Tinubu does not look at it. It is not a person.

### Prompts

**CS-12 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouette. Hellfire caldera, ash, lava far off #ff5a1a, sky #2a0c06, no stars. Tinubu alone, stage one, not winged: heavyset, dark-skinned, white robe with gold chain-shaped embroidery that is ornament not writing, black cap, red horns, gold rings, black shoes, one hand raised, red eyes. He faces empty basalt. 16:9, 1280×720. Left and bottom are dark rock.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No wings yet. He is not a machine. No player character, no hero, no protagonist figure in frame.

**CS-12 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Close on Tinubu's raised hand, dark skin, gold rings, claws, no weapon. The air in front of the palm is empty. Heat haze. Red eyes soft in the background. 16:9, 1280×720. Bottom band is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-12 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted, caldera rim. An empty coat stands in the heat, limp, no head, no horns, no face, not a person. Tinubu, white robe and red horns, does not look at it. No one else. Ash and lava. 16:9, 1280×720. Left side is empty heat.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The coat is empty. Do not put a crowd of copies behind him. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-13 is this court after he falls, bottle and crown on the ash. The winged form is the cinematic, not this entrance.

---

## CS-19 — Just Because

**Act 2. Should. New. Player in frame: no.**

**Story beat.** The Midget reaches for the rug again, still with no reason. Plan `SQ-2`.

**Decision.** The wizard clutching the roll was the player. The carpet lies on the void floor. The Midget reaches and stops. He leads this still. Obama may be a blur, not the subject. The duo already lead CS-04 and CS-05. This one is tied to that same win, and it is The Midget’s beat so Obama is not given a third portrait.

**Where it is implemented.** The lines exist on PR #59 as `sideScript('sq-2')`. The look-closer button is only passed for sq-1, sq-3, and sq-4. This still is for a button that is not wired. If it is added, it sits on the obama `playPending` card. On `main` there is no rug item. Once, `seenSide` includes `sq-2`.

**Image spec.** Two stills. Folder `because`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-19-01-reach.png` | `public/assets/ui/cutscenes/because/01-reach.webp` |
| 2 | `public/assets/cutscenes/cs-19-02-keep.png` | `public/assets/ui/cutscenes/because/02-keep.webp` |

**Motif.** A short arm and a carpet on the floor. No reason-prop. The diamond stays blank. Nobody holds the roll.

**Shot 1.** The Midget reaches down. The carpet is on the void floor.

**Shot 2.** His hand has stopped above the roll. He does not take it. Obama is a blur, yellow hat, not the subject.

### Prompts

**CS-19 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. The Midget, short, brown top hat, blue tunic, sandals, reaches down toward a rolled red-and-gold carpet lying on the floor. No one else holds it. Dark void floor #0e0818. No labels. 16:9, 1280×720. Bottom band is floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-19 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. The carpet roll lies on the void floor. The Midget's hand has stopped above it, empty. A blank diamond peeks from the underside. Bitcoin Obama is a soft blur behind, yellow hat, not the subject. 16:9, 1280×720. Left side is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** The rug still will not pay for the computer in CS-14.

---

## CS-21 — The Shutter

**Act 2. Should. New. Player in frame: no.**

**Story beat.** After Glowie, before Tinubu’s win, a stretch of moonlit wall is a shutter, not a shop. It can be noticed. Nothing can be bought. Plan `SE-6`. The still must not show a computer.

**Decision.** The hand on the wall and the eye at the crack were the player. The wall is the subject. No enemy stands here, so Glowie is not given another portrait. Lead is the wall.

**Where it is implemented.** Deferred. PR #59 lists `se-6` in `DEFERRED_QUESTS`. `endingApproach` only adds the wall line when `sideSeen('se-6')`. There is no roam on the moonlit court on `main`. A later card would be `showStory` between fights, after the terminal hint and before `paidInFull`. Once.

**Image spec.** Two stills. Folder `shutter`. No character sheet.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-21-01-wall.png` | `public/assets/ui/cutscenes/shutter/01-wall.webp` |
| 2 | `public/assets/cutscenes/cs-21-02-crack.png` | `public/assets/ui/cutscenes/shutter/02-crack.webp` |

**Motif.** Stone courses that do not quite match. A hairline of warm dark, not a product. No hand.

**Shot 1.** A wall that is too flat for a ruin. Firelight. No sign. Empty court.

**Shot 2.** A crack of warm darkness between boards. Nothing on a shelf inside. The crack is not wide enough for a face.

### Prompts

**CS-21 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit ruins #07060f. A wall of stone courses that do not quite line up, as if bricked over in a hurry. No hand on it. Fire ring far. No door sign, no shop. The court is empty. 16:9, 1280×720. Left side is wall.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No computer. No player character, no hero, no protagonist figure in frame.

**CS-21 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A hairline gap between wooden boards in a stone wall, warm darkness behind it, no objects visible, no screen. No eye at the gap, no fingers. 16:9, 1280×720. Bottom band is stone.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. Do not show a computer. No player character, no hero, no protagonist figure in frame.

**Continuity.** CS-14 opens this wall, and only after Tinubu, and still with an empty doorway.

---

## CS-22 — The Stand

**Act 2. Should. New. Player in frame: no.**

**Story beat.** The Vegetable Grove has no boss. Wilter sells like a rug man and is not a second Floret Lord. The cabbages repeat. Plan `SE-1`.

**Decision.** The approaching wizard was the player. Wilter and the stand remain. He is a non-player NPC and the lead of this still only.

**Where it is implemented.** Deferred (`se-1`). Theme `grove` is named and is not on the ladder. No match starts there on `main`. A later optional card uses the grove lighting and must not advance the boss index. Once.

**Image spec.** Two stills. Folder `stand`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-22-01-grove.png` | `public/assets/ui/cutscenes/stand/01-grove.webp` |
| 2 | `public/assets/cutscenes/cs-22-02-row.png` | `public/assets/ui/cutscenes/stand/02-row.webp` |

**Motif.** A row of identical cabbages. Wilter is a human grocer in a dull apron, no fez, no floret. Blank crates. The path up to the stand is empty.

**Shot 1.** Twilight grove. Wilter behind the stand. No customer.

**Shot 2.** Cabbages in a perfect row, the nearest one slightly unraveling into red-and-gold cloth, no label.

### Prompts

**CS-22 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, twilight vegetable grove, moss, dusk gold horizon, fog #0e1a14. A plain wooden stand. Wilter alone: a middle-aged human grocer in a dull apron, no fez, no broccoli head, no horns. The path in front of the stand is empty. Crates with no labels. 16:9, 1280×720. Left side is trees.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no price cards. No robots. No creator. Wilter is not a copy of Sahil or Broccoli Head. No player character, no hero, no protagonist figure in frame.

**CS-22 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A perfect row of identical cabbages on a wooden stand. The nearest one is slightly unraveling into red-and-gold cloth, no writing. No hands. Dusk grove. 16:9, 1280×720. Bottom band is wood.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** He does not join the five-fight ladder.

---

## CS-23 — The Drone

**Act 2. Should. New. Player in frame: no.**

**Story beat.** Frostspire Black Site has no boss. The Archive Drone is a real machine. It does not know a creator. Its reels are blank. Plan `SE-2`.

**Decision.** The wizard opposite the drone, and the blue-and-yellow reflection in the lens, were the player. The drone is alone. The lens reflects ice. It leads this still only.

**Where it is implemented.** Deferred (`se-2`). Theme `glacier` is named and unused on the ladder. No match on `main`. A later card in that lighting, once, must not be a sixth gauntlet fight.

**Image spec.** Two stills. Folder `drone`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-23-01-ice.png` | `public/assets/ui/cutscenes/drone/01-ice.webp` |
| 2 | `public/assets/cutscenes/cs-23-02-reel.png` | `public/assets/ui/cutscenes/drone/02-reel.webp` |

**Motif.** A small flying machine, one lens, no face. Blank film. Ice `#0c1428`. The corridor in front of it is empty.

**Shot 1.** The drone hovers. Cold white lens. No person.

**Shot 2.** A reel of blank translucent film, no frames, no titles. The lens reflects ice, not a face.

### Prompts

**CS-23 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. An ice black site, fog #0c1428, faint aurora, no signage. A small metal drone hovers alone, one round lens, cold white light, no face, no mouth, clearly a machine. The corridor in front of it is empty. 16:9, 1280×720. Left side is ice.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. The drone is a machine. No creator. No face on the drone. No player character, no hero, no protagonist figure in frame.

**CS-23 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A reel of blank translucent film, no pictures, no titles. A drone lens reflects ice and aurora, not a person. 16:9, 1280×720. Bottom band is dark metal.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No creator. The film is blank. No player character, no hero, no protagonist figure in frame.

**Continuity.** Do not give the drone a body with a voice. Do not name what it archives.

---

## CS-25 — Under the Stall

**Act 2. Nice. New. Player in frame: no.**

**Story beat.** Under Sahil’s oasis hatch, a second stall, the same rugs, no customers. Plan `SE-3`. A loop you can climb into. It does not sell the computer.

**Decision.** The hand, the shoes, and the robe hem were the player. The hatch and the carpets are the picture. Sahil is not in frame, so he does not lead a fourth still. CS-02, CS-03, and CS-20 already carry him, plan-tied. Lead here is the carpets.

**Where it is implemented.** Deferred (`se-3`). On `main` the oasis is a heal, not a door. A later interact, only in stage 2 or 3, would pause into `showStory` and then return to the fight. Once.

**Image spec.** Two stills. Folder `under-stall`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-25-01-hatch.png` | `public/assets/ui/cutscenes/under-stall/01-hatch.webp` |
| 2 | `public/assets/cutscenes/cs-25-02-below.png` | `public/assets/ui/cutscenes/under-stall/02-below.webp` |

**Motif.** A hatch in the basin. Below, the same carpet pattern, repeated, and no one.

**Shot 1.** The stone basin, a ring that is also a hatch, teal water draining aside. No hand.

**Shot 2.** A low room of rolled carpets, all the same red and gold, one blank diamond. Empty. The ladder is empty.

### Prompts

**CS-25 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, bazaar. A stone water basin whose rim is also a round hatch, teal water pulling aside. Warm sand light. No hands. 16:9, 1280×720. Bottom band is sand.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-25 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A low room under a bazaar, stacked rolled carpets all the same red and gold, one blank diamond on an underside. No people. An empty short ladder. 16:9, 1280×720. Left side is carpet shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**Continuity.** Climbing back out returns to Sahil’s fight. CS-03 already explained the diamond.

---

## CS-26 — The Cooler

**Act 2. Nice. New. Player in frame: no.**

**Story beat.** Glowie’s water cooler hides a closet. A spare black suit hangs empty. A folder is a blank cream block. Plan `SE-4`. No Bureau word on the folder.

**Decision.** The sleeve at the cooler and the face looking in were the player. The closet is empty except for his spare suit, and he is not standing in it. Glowie already leads CS-09, CS-10, and CS-11, plan-tied. This still does not give him another portrait. Lead is the empty suit.

**Where it is implemented.** Deferred (`se-4`). The office layout names a Water Cooler. It is not a door on `main`. A later interact during the Glowie fight, then back to the fight. Once. Do not pause into a shop.

**Image spec.** Two stills. Folder `cooler`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-26-01-cooler.png` | `public/assets/ui/cutscenes/cooler/01-cooler.webp` |
| 2 | `public/assets/cutscenes/cs-26-02-closet.png` | `public/assets/ui/cutscenes/cooler/02-closet.webp` |

**Motif.** A cooler with no logo. A closet the width of a man. A spare black suit on a hook, empty. A folder that is a blank cream block.

**Shot 1.** The cooler, bottle blank, green screen-glow, no type. No one beside it.

**Shot 2.** The closet. The suit hangs with no one in it. The folder is shut and blank. The doorway is empty.

### Prompts

**CS-26 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. A dim office water cooler, no logo, a plain bottle. Blank green monitor glow #58ff96 in the background, no type. No person beside the cooler. 16:9, 1280×720. Bottom band is carpet.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No player character, no hero, no protagonist figure in frame.

**CS-26 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A narrow office closet. A black suit hangs on a hook, empty, no head, not a ghost and not Glowie standing in it. A shut cream folder with no label. The doorway is empty. Dim green light. 16:9, 1280×720. Left side is the door jamb in shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The folder is blank. The suit is empty. No player character, no hero, no protagonist figure in frame.

**Continuity.** This suit is spare office cloth. It is not CS-12’s hollow coat and not a Shadow Sproto.
