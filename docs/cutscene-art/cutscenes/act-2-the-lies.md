# Act 2 — The lies

The market. Every boss wants the coin, except the last, who wants what is under it. The scam is the cage: a rug that pays for itself, a pump, a donation, an inquiry, a soul. Comedy first. Tinubu is the one who stops selling.

Shared presentation: 16:9 still behind the story card, Next and Skip, not timed. Left 480 pixels and bottom 140 pixels of 1280×720 stay dark and empty of faces. Pitches play once (`seenPitch`). Connectives play once on a saved win (`seenConnect`). The 3D stage cinematic stays inside the fight and is not these stills.

Wizard Sproto is the split-face sproto in the black robe. Bosses match the portraits in `public/assets/ui/bosses/`. Stage 1 unless a shot says otherwise.

---

## CS-02 — Lifetime Guarantee

**Act 2. Must. New.**

**Story beat.** Sahil tries to buy The Remote with a celebrity rug that will pay for the computer in a month. It will not. Plan `sahil` pre. Arena The Grand Bazaar. He is a man with a carpet, not a machine.

**Where it is implemented.** New. On `main`, Begin on Sahil’s card calls `App.startBossFight`. On PR #59, `shouldPitch` is true until `seenPitch` contains `sahil`, and `playPitch` marks the pitch then `Menus.showStory` with kicker “Fight 1 of 5” and the boss’s display name. Done and Skip both call `startBossFight`. Before: Sahil’s boss card (`Menus.showBossIntro`, intro line on `main` is the lifetime-guarantee sentence). After: the bazaar duel, stage Friendly Discount, no cinematic yet (stage 1 has none). Once. Retry does not replay it. QA skips it.

**Image spec.** Three stills. Folder `sahil-pitch`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-02-01-bazaar.png` | `public/assets/ui/cutscenes/sahil-pitch/01-bazaar.webp` |
| 2 | `public/assets/cutscenes/cs-02-02-rug.png` | `public/assets/ui/cutscenes/sahil-pitch/02-rug.webp` |
| 3 | `public/assets/cutscenes/cs-02-03-staff.png` | `public/assets/ui/cutscenes/sahil-pitch/03-staff.webp` |

**Motif.** A warm court that repeats its stalls. The rug is offered like a door. The staff stays between the rug and the Remote. No price thread that could be read.

**Shot 1.** Grand Bazaar, low sun `#ffa258`, sand, stalls with blank awnings. Sahil, stage 1: fez, beard, cream shirt, maroon vest, brown pants, curled slippers, lamp-staff, rolled carpet. Wizard Sproto opposite, smaller in the light.

**Shot 2.** The carpet unrolled a third of the way, red and gold geometry, no words. Sahil’s open hand over it. The Remote is still in the wizard’s other hand, glass blank.

**Shot 3.** The cyan staff crosses the gap, a refusal. Sahil’s smile holds. The carpet’s near corner has one blank diamond in the weave, not yet explained.

### Prompts

**CS-02 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouettes, not photoreal, not pixel art. Grand bazaar at low sun, sand, fog warmth #2e1a12, sun #ffa258, stalls with plain awnings and no signs. Sahil: stocky, tan, thick black beard, red fez with a gold tassel, cream shirt, maroon vest with gold embroidery, brown harem pants, red curled-toe slippers, a rolled red-and-gold carpet under one arm, an ornate gold staff with an orange lamp-gem. Opposite him, Wizard Sproto, smaller: split blue and yellow head, spiky hair, red nose, black robe, red tie with two gold stripes, blue hands, cyan-orb staff. 16:9, 1280×720. Left 480 pixels and bottom 140 pixels are dark sand, no faces.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no prices. No robots. No creator. Sahil is a man.

**CS-02 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A red-and-gold carpet unrolled partway on sand, geometric diamonds, no writing. Sahil's open hand above it, fez and beard in frame. Wizard Sproto's blue hand holds a small dark handheld with a blank glass, away from the carpet. Warm bazaar light. 16:9, 1280×720. Bottom band is carpet edge and sand.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no guarantee. No robots. No creator.

**CS-02 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted. A gnarled staff with a glowing cyan orb crosses the foreground, between a rolled carpet and a blank handheld. Sahil smiles behind the carpet, fez, beard, lamp-staff. Wizard Sproto's split face is set, not angry. One blank diamond shape in the carpet's near corner, no letters inside it. Bazaar dusk. 16:9, 1280×720. Left side is shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The diamond is empty.

**Continuity.** CS-03 is the same carpet after he falls, underside up. The stage-2 and stage-3 cinematics stay in the fight.

---

## CS-03 — The Underside

**Act 2. Must. New.**

**Story beat.** The rug is left behind. It unravels. The underside is a press-mark: a blank diamond, not a word, not a person. It will not buy a computer. Plan `CONNECT-1` and `SQ-1`.

**Where it is implemented.** New. On `main`, the win is results and maybe the Magic Carpet reveal (`Menus.showSpellReveal`). On PR #59, `playPending` after that button, `beginConnect('sahil')` sets `items.floydRug` and `floydRugUnravel` to at least 1. “Look closer” calls `inspect('sq-1')` and sets `floydRugUnravel` to 3, then a second `showStory`. This still is that second card. Once. Before: bazaar results. After: Obama’s card.

**Image spec.** Two stills. Folder `underside`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-03-01-left.png` | `public/assets/ui/cutscenes/underside/01-left.webp` |
| 2 | `public/assets/cutscenes/cs-03-02-diamond.png` | `public/assets/ui/cutscenes/underside/02-diamond.webp` |

**Motif.** The same diamond, larger, still empty. A loose thread repeats. Sahil is not standing over it. The Remote, elsewhere in frame, is still blank: the rug was not the signal.

**Shot 1.** The carpet slumped on the sand, Sahil’s fez on the ground, not on a head. The wizard stands back.

**Shot 2.** Close on the underside. One pressed diamond, smooth, no glyph. A thread curling the same way twice.

### Prompts

**CS-03 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, bazaar sand, low sun. A red-and-gold carpet slumped, and a red fez on the sand with no one wearing it. Wizard Sproto stands back, split face, black robe, cyan staff, not triumphant. No body on the ground as a corpse portrait. Warm dusk #ffa258. 16:9, 1280×720. Bottom band is sand.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**CS-03 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Close on the underside of a carpet. One pressed blank diamond in the weave, smooth, no glyph, no face, no letter. A loose thread curls the same way twice. Warm sand light. A corner of a blank dark handheld at the edge, glass empty. 16:9, 1280×720. Left side is cloth shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The diamond is not a sigil you can read.

**Continuity.** CS-19 is The Midget asking for this rug later. CS-24 can shelve it.

---

## CS-04 — Two Offers

**Act 2. Must. New.**

**Story beat.** Bitcoin Obama and The Midget at once. Obama wants the coin for a cause the picture does not explain. The Midget wants it and has no reason. Plan `obama` pre. Arena The Blockchain Void. Phones stay blank. Buttons are plain gold discs.

**Where it is implemented.** New. On `main`, Begin starts the double fight (`boss.partner` in `levels.ts`). On PR #59, `playPitch` for id `obama`. Kicker “Fight 2 of 5”. Before: the duo’s boss card (portrait is the pair, `obama.webp`). After: the void fight, both stage 1, no cinematic until a bar breaks. Once.

**Image spec.** Three stills. Folder `two-offers`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-04-01-void.png` | `public/assets/ui/cutscenes/two-offers/01-void.webp` |
| 2 | `public/assets/cutscenes/cs-04-02-phone.png` | `public/assets/ui/cutscenes/two-offers/02-phone.webp` |
| 3 | `public/assets/cutscenes/cs-04-03-finger.png` | `public/assets/ui/cutscenes/two-offers/03-finger.webp` |

**Motif.** Two salesmen, one pocket. The void’s green accent repeats in three bars of light with no numerals, far behind them, like a loop they have not started yet.

**Shot 1.** Floating dark island, violet nebula `#0e0818`. Obama tall in the yellow hat and black coat, plain gold buttons, light blue shirt, blank phone. The Midget at his hip, much shorter, brown top hat, blue tunic, sandals. Wizard Sproto faces both.

**Shot 2.** Obama’s phone, glass blank, offered. His face is serious. No chart on the coat yet (that is stage 3).

**Shot 3.** The Midget’s finger up, phone in the other hand, also blank. He is grinning. There is no prop that explains why. The wizard’s coin-hand stays closed.

### Prompts

**CS-04 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouettes. A dark floating island, violet night #0e0818, a little green light far away as three plain vertical bars with no numerals. Bitcoin Obama: tall, dark-skinned, yellow wide-brim hat, black double-breasted coat, plain gold disc buttons, light blue t-shirt, black trousers, a black phone with a blank screen. Beside him, much shorter, The Midget: dark-skinned, small goatee, brown top hat with a gold band, royal blue tunic, sandals, a blank phone, one finger raised. Wizard Sproto faces them, split blue and yellow head, black robe, cyan staff. 16:9, 1280×720. Left and bottom are dark island.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no bitcoin symbol. No robots. No creator. Both are men.

**CS-04 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Bitcoin Obama offers a black phone, the glass completely blank. Yellow hat, black coat, plain gold buttons, light blue shirt, serious face. Violet void behind him. No charts on the coat. 16:9, 1280×720. Bottom band is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no bitcoin mark. No robots. No creator.

**CS-04 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted. The Midget, short, brown top hat, blue tunic, sandals, grins and points up, a blank phone in the other hand. No prop explains the point. At the frame edge, Wizard Sproto's blue hand is closed around a blank gold disc. Violet night. 16:9, 1280×720. Left side is empty dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**Continuity.** CS-05 is after both bars are empty. CS-19 is the rug asked for again.

---

## CS-05 — Candles Out

**Act 2. Should. New.**

**Story beat.** The pump ends. The same three bars that were green are red and fallen. Nobody got a moon. Plan `CONNECT-2`. The live cinematic already crashes candles in 3D (`transformStyles`, style `shill`). This still is the quiet after, not a second transformation.

**Where it is implemented.** New. PR #59 `playPending` for `obama` after results. `beginConnect` sets both refusals (`obamaPork`, `midgetJustBecause`). Spell reveal for Pump It may have played first. Once. Before: the void fight’s end. After: Broccoli’s card, unless he looks at CS-19.

**Image spec.** Two stills. Folder `candles`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-05-01-fallen.png` | `public/assets/ui/cutscenes/candles/01-fallen.webp` |
| 2 | `public/assets/cutscenes/cs-05-02-standing.png` | `public/assets/ui/cutscenes/candles/02-standing.webp` |

**Motif.** Three bars, repeated, now dark red and lying down. No axis, no numerals. Both bosses are on their feet or their knees as people, phones dark. The wizard still has his blank coin.

**Shot 1.** The void floor, three thick bars of dead red light, toppled, identical.

**Shot 2.** Obama and The Midget down but awake, clear eyes, phones face-down. Wizard Sproto has not taken anything off them.

### Prompts

**CS-05 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. Dark void floor #0e0818. Three identical thick bars of dead red light, toppled, no numerals, no axis, no labels. A little violet nebula. No people in this panel. 16:9, 1280×720. Bottom band is the dark floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no chart numbers. No robots. No creator.

**CS-05 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. On that void floor, Bitcoin Obama kneels, yellow hat askew, black coat, plain gold buttons, phone face down. The Midget sits, short, brown top hat, blue tunic, phone face down. Both have their own eyes, not glowing. Wizard Sproto stands, split face, black robe, a blank gold disc still in a closed blue hand. 16:9, 1280×720. Left side is empty floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**Continuity.** The green lining and laser eyes belong to the stage-3 cinematic, which has already ended.

---

## CS-06 — For the Other Heads

**Act 2. Must. New.**

**Story beat.** Broccoli Head needs the coin to impress the other heads. A donation glow hangs in the air with no total on it. Plan `broccoli` pre. Los Angeles. He is a plant-bodied consciousness, not a machine.

**Where it is implemented.** New. `playPitch` for `broccoli` on PR #59. On `main`, Begin starts the city fight. Kicker “Fight 3 of 5”. Before: his card, intro on `main` “Leads the LA Vape Cabal.” After: stage Sprout, vape pen, no cinematic yet. Once.

**Image spec.** Three stills. Folder `broccoli-pitch`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-06-01-city.png` | `public/assets/ui/cutscenes/broccoli-pitch/01-city.webp` |
| 2 | `public/assets/cutscenes/cs-06-02-glow.png` | `public/assets/ui/cutscenes/broccoli-pitch/02-glow.webp` |
| 3 | `public/assets/cutscenes/cs-06-03-pen.png` | `public/assets/ui/cutscenes/broccoli-pitch/03-pen.webp` |

**Motif.** A dusk city that could be an exit and is not. A rectangle of green light with no digits, like a goal that does not fill. Pastel smoke in a loop.

**Shot 1.** Los Angeles dusk, smog `#5a2c4a`, low sun, palms, freeway pillars. Broccoli Head stage 1: floret head, green eyes, leaf robe, rope belt, vape pen. Wizard Sproto on the plaza.

**Shot 2.** A floating rectangle of soft green light between them, empty inside, no frame labels.

**Shot 3.** The vape pen, thin, a pastel wisp curling twice. His floret head behind it, eager. The wizard’s staff is down, unimpressed.

### Prompts

**CS-06 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouettes. Los Angeles dusk, smog #5a2c4a, low sun #ffa070, palms, plain freeway pillars, no billboards. Broccoli Head: a broccoli floret for a head, glowing green eyes, pale green stalk, dark green hooded robe with leaf trim, rope belt, vine-wrapped boots, a thin vape pen. Wizard Sproto opposite, split blue and yellow head, black robe, cyan staff. 16:9, 1280×720. Left and bottom are dark plaza.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no posters. No robots. No creator. He is a plant-bodied person, not a machine.

**CS-06 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Between Broccoli Head and Wizard Sproto, a floating rectangle of soft green light, empty inside, no digits, no frame text. Dusk city behind, palms. Broccoli's floret head and leaf robe. Wizard's split face, skeptical. 16:9, 1280×720. Bottom band is plaza.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no donation total. No robots. No creator.

**CS-06 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted. Close on a thin vape pen and a pastel wisp of smoke curling the same way twice. Behind it, Broccoli Head's floret and green eyes, eager. A cyan staff-orb at the edge, the wizard unimpressed. City dusk. 16:9, 1280×720. Left side is smoke and dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no brand on the pen. No robots. No creator.

**Continuity.** CS-07 is the phone after he falls. CS-08 is the trench in the Remote on the same night.

---

## CS-07 — The Log Is Blank

**Act 2. Must. New.**

**Story beat.** His phone is a log of a donation and a plan to bundle. The picture shows a blank glow. The words are for later captions. Plan `SQ-3` on `CONNECT-3`.

**Where it is implemented.** New. PR #59 “Look closer” on the broccoli connective calls `inspect('sq-3')` and a second `showStory`. On `main` there is no phone item. Once. Before: CS-08’s card can be the same connective. After: Glowie’s card.

**Image spec.** Two stills. Folder `log`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-07-01-down.png` | `public/assets/ui/cutscenes/log/01-down.webp` |
| 2 | `public/assets/cutscenes/cs-07-02-glow.png` | `public/assets/ui/cutscenes/log/02-glow.webp` |

**Motif.** A phone face-down on pink-dusk concrete, then turned, and the screen is an empty pale glow. No chat bubbles. Broccoli is slumped, stage-1 size, not the colossus.

**Shot 1.** The phone on the plaza, dark. A floret and a leaf robe out of focus behind it.

**Shot 2.** The screen, a blank warm-white glow, his green fingers at the edge, the wizard’s face in the glow as a colour smear only.

### Prompts

**CS-07 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. A black phone lies face down on dusk plaza concrete, no logo. Out of focus behind it, Broccoli Head slumped, floret head, leaf robe, stage-one size, not a giant. Pink-teal city night. 16:9, 1280×720. Bottom band is concrete.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**CS-07 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. The phone is turned up. Its screen is an empty pale glow, no bubbles, no rows, no letters. Green fingers at the edge. In the glow, only a smear of blue and yellow, not a readable face. 16:9, 1280×720. Left side is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no chat. No robots. No creator.

**Continuity.** The bundle is a hook into another game. Do not draw that game.

---

## CS-09 — Agency on the Card

**Act 2. Must. New.**

**Story beat.** Glowie is the Agency on the card: a man in a suit, a blank badge, a dry room. The Bureau is not written anywhere in the picture. Plan `agent` pre. Government Office. Stage 1, not the armour.

**Where it is implemented.** New. `playPitch` for `agent` on PR #59. On `main`, Begin starts the office fight. The card intro is “Unknown”. Kicker “Fight 4 of 5”. Before: that card. After: stage Routine Inquiry. Once.

**Image spec.** Three stills. Folder `agency`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-09-01-office.png` | `public/assets/ui/cutscenes/agency/01-office.webp` |
| 2 | `public/assets/cutscenes/cs-09-02-badge.png` | `public/assets/ui/cutscenes/agency/02-badge.webp` |
| 3 | `public/assets/cutscenes/cs-09-03-shades.png` | `public/assets/ui/cutscenes/agency/03-shades.webp` |

**Motif.** A tidy room that repeats its cubicles. Screens glow blank green `#58ff96`. The badge is a white rectangle with no photo and no type. He is a man. The armour is a later cinematic.

**Shot 1.** Office interior, dim, carpet, a desk, a blank monitor. Glowie: brown hair, black suit, white shirt, black tie, sunglasses, earpiece, pistol lowered. Wizard Sproto looks out of place.

**Shot 2.** The badge on a lanyard, blank. A clipboard under his arm, also blank for now.

**Shot 3.** Sunglasses, his mouth a straight line. The wizard’s staff is in frame like an object he is about to call unlicensed. No red visor yet.

### Prompts

**CS-09 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouettes. A dim government office, beige desks, cubicles repeating, monitors glowing blank green #58ff96 with no windows of type. Glowie: a muscular man, short brown hair, black suit, white shirt, black tie, black sunglasses, coiled earpiece, pistol lowered, blank white badge. Wizard Sproto opposite, split blue and yellow head, black academic robe, cyan staff, visibly out of place. 16:9, 1280×720. Left and bottom are dark carpet.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no screen content. No robots. No creator. He is a man in a suit, not armour.

**CS-09 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Close on a blank white badge on a black lanyard, no photo, no type, no seal. Under the arm, a clipboard with a blank top sheet. Black suit, white shirt. Office green light. 16:9, 1280×720. Bottom band is dark cloth.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**CS-09 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted. Glowie's face, sunglasses, short brown hair, mouth a straight line, black suit. At the edge, Wizard Sproto's cyan staff-orb, not pointed at him yet. No red visor, no gun raised. Dim office. 16:9, 1280×720. Left side is shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. Do not put him in powered armour.

**Continuity.** CS-10 is the clipboard after the fight, one pale slip. The minigun is the stage-3 cinematic, already its own shot.

---

## CS-10 — One Slip

**Act 2. Must. New.**

**Story beat.** Almost every line on the clipboard is blacked out. One slip is pale. The words, later, are a rumor of an office, not a maker. The picture has no glyphs. Plan `SQ-4`.

**Where it is implemented.** New. PR #59 `inspect('sq-4')` on the agent connective, second `showStory`. Sets nothing beyond `seenSide` (the brief flag is already set in `beginConnect`). Once. Before: CS-11’s Remote card can share the connective. After: Tinubu’s card.

**Image spec.** Two stills. Folder `slip`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-10-01-black.png` | `public/assets/ui/cutscenes/slip/01-black.webp` |
| 2 | `public/assets/cutscenes/cs-10-02-pale.png` | `public/assets/ui/cutscenes/slip/02-pale.webp` |

**Motif.** Black bars as solid ink, not as letter-shaped holes. One pale rectangle, empty. A blank circular seal.

**Shot 1.** The clipboard, almost entirely black. Glowie’s hand, suit cuff, not armoured.

**Shot 2.** One pale slip, featureless. A circle of plain wax or metal beside it, no emblem. The wizard’s blue finger holds the page.

### Prompts

**CS-10 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. A clipboard almost entirely covered in solid black bars, the bars are plain rectangles, not letter shapes. A man's hand in a black suit cuff holds it. Dim green office light. No armour. 16:9, 1280×720. Bottom band is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no words under the bars. No robots. No creator.

**CS-10 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. One small pale rectangle of paper, completely blank, on a field of black. Beside it a plain circle of wax, no emblem. A blue finger holds the page corner. 16:9, 1280×720. Left side is black.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The pale slip has no writing.

**Continuity.** Do not letter the slip in a later edit of the same image. Captions live outside the frame.

---

## CS-12 — Under the Money

**Act 2. Must. New.**

**Story beat.** Everyone else wanted coin. Tinubu wants what is underneath. He does not pitch like a shop. Plan `tinubu` pre. Hellfire Caldera. Stage 1: the man in the white robe and the red horns, not the fire wings yet. One empty coat at the edge is a hollow echo, not an army and not a second boss.

**Where it is implemented.** New. `playPitch` for `tinubu` on PR #59. On `main`, Begin starts the caldera fight. Kicker “Fight 5 of 5”. Card intro on `main`: “Infects you to make you sell your tickets.” Before: that card, after CS-13 has not happened yet (the bottle is the win). After: stage Emi Lokan. Pillars of fire may already be in the arena as hazards. Once.

**Image spec.** Three stills. Folder `under-the-money`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-12-01-caldera.png` | `public/assets/ui/cutscenes/under-the-money/01-caldera.webp` |
| 2 | `public/assets/cutscenes/cs-12-02-palm.png` | `public/assets/ui/cutscenes/under-the-money/02-palm.webp` |
| 3 | `public/assets/cutscenes/cs-12-03-coat.png` | `public/assets/ui/cutscenes/under-the-money/03-coat.webp` |

**Motif.** Heat, and a coat with no one in it. The wizard holds staff and Remote and does not offer either. Tickets, if a glint appears, are blank gold, not labeled.

**Shot 1.** Caldera, ash, lava far, sky `#2a0c06`. Tinubu stage 1: heavyset, white and gold robe, black cap, red horns, one hand raised, red eyes, black shoes. Wizard Sproto small on the basalt.

**Shot 2.** The raised hand, claws, rings, no weapon. The wizard’s closed hand has the blank Remote.

**Shot 3.** At the rim, an empty coat stands as if worn by no one, limp, no face, no horns. Tinubu does not look at it. It is not a person.

### Prompts

**CS-12 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, chunky silhouettes. Hellfire caldera, ash, lava far off #ff5a1a, sky #2a0c06, no stars. Tinubu, stage one, not winged: heavyset, dark-skinned, white robe with gold chain-shaped embroidery that is ornament not writing, black cap, red horns, gold rings, black shoes, one hand raised, red eyes. Wizard Sproto small on the rock, split blue and yellow head, black robe, cyan staff, a blank handheld in the other hand. 16:9, 1280×720. Left and bottom are dark basalt.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No wings yet. He is not a machine.

**CS-12 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Close on Tinubu's raised hand, dark skin, gold rings, claws, no weapon. Opposite, Wizard Sproto's blue hand closed around a small dark handheld with a blank glass. Heat haze. Red eyes soft in the background. 16:9, 1280×720. Bottom band is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**CS-12 panel 3**

Stylized 3D game still, Sproto Duel, hand-painted, caldera rim. An empty coat stands in the heat, limp, no head, no horns, no face, not a person. Tinubu, white robe and red horns, does not look at it. Wizard Sproto looks at the coat and keeps his staff. Ash and lava. 16:9, 1280×720. Left side is empty heat.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The coat is empty. Do not put a crowd of copies behind him.

**Continuity.** CS-13 is this court after he falls, bottle and crown. The winged form is the cinematic, not this entrance.

---

## CS-19 — Just Because

**Act 2. Should. New.**

**Story beat.** The Midget asks for the rug again, still with no reason. The wizard keeps it. Plan `SQ-2`.

**Where it is implemented.** The lines exist on PR #59 as `sideScript('sq-2')`. The look-closer button is only passed for sq-1, sq-3, and sq-4 (`CONNECT_SIDE`). This still is for a button that is not wired. If it is added, it sits on the obama `playPending` card, the way the others do. On `main` there is no rug item. Once, `seenSide` includes `sq-2`.

**Image spec.** Two stills. Folder `because`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-19-01-reach.png` | `public/assets/ui/cutscenes/because/01-reach.webp` |
| 2 | `public/assets/cutscenes/cs-19-02-keep.png` | `public/assets/ui/cutscenes/because/02-keep.webp` |

**Motif.** A short arm and a long carpet. No speech, no reason-prop. The diamond on the underside stays blank.

**Shot 1.** The Midget reaches. The carpet is in the wizard’s hands. Void floor.

**Shot 2.** The wizard holds the roll against his robe. The Midget’s hand has stopped in the air. Obama is a blur behind, not the subject.

### Prompts

**CS-19 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. The Midget, short, brown top hat, blue tunic, sandals, reaches for a rolled red-and-gold carpet. Wizard Sproto holds the roll, split face, black robe. Dark void floor #0e0818. No labels. 16:9, 1280×720. Bottom band is floor.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**CS-19 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. Wizard Sproto clutches the carpet roll to his black robe, split blue and yellow head, serious. The Midget's hand has stopped in midair, empty. Bitcoin Obama is a soft blur behind them, yellow hat, not the subject. A blank diamond peeks from the carpet's underside. 16:9, 1280×720. Left side is dark.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**Continuity.** The rug still will not pay for CS-14.

---

## CS-21 — The Shutter

**Act 2. Should. New.**

**Story beat.** After Glowie, before Tinubu’s win, a stretch of moonlit wall is a shutter, not a shop. He can notice it. He cannot buy anything. Plan `SE-6`. If he has seen it, the ending approach can mention the wall. The still must not show a computer.

**Where it is implemented.** Deferred. PR #59 lists `se-6` in `DEFERRED_QUESTS`. `endingApproach` only adds the wall line when `sideSeen('se-6')`. There is no roam on the moonlit court on `main`. A later card would be `showStory` between fights, after `remote` has reached the terminal hint (CS-11) and before `paidInFull`. Once.

**Image spec.** Two stills. Folder `shutter`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-21-01-wall.png` | `public/assets/ui/cutscenes/shutter/01-wall.webp` |
| 2 | `public/assets/cutscenes/cs-21-02-crack.png` | `public/assets/ui/cutscenes/shutter/02-crack.webp` |

**Motif.** Stone courses that do not quite match, like a loop that was bricked over. A hairline of warm dark, not a product.

**Shot 1.** The wizard’s hand on a wall that is too flat for a ruin. Firelight. No sign.

**Shot 2.** A crack of warm darkness between boards. Nothing on a shelf inside. He does not pry it.

### Prompts

**CS-21 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, moonlit ruins #07060f. Wizard Sproto's blue hand on a wall of stone courses that do not quite line up, as if bricked over in a hurry. Split face at the right, black robe, cyan staff dim. No door sign, no shop. Fire ring far. 16:9, 1280×720. Left side is wall.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. No computer.

**CS-21 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A hairline gap between wooden boards in a stone wall, warm darkness behind it, no objects visible, no light bulb, no screen. Wizard Sproto's eye, one blue and the frame cutting off the yellow half, looking, not prying. 16:9, 1280×720. Bottom band is stone.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. Do not show a computer.

**Continuity.** CS-14 opens this wall, and only after Tinubu.

---

## CS-22 — The Stand

**Act 2. Should. New.**

**Story beat.** The Vegetable Grove has no boss. A grocer named Wilter sells like Sahil and is not a second Floret Lord and not Farmer Broccoli. The cabbages repeat. Plan `SE-1`.

**Where it is implemented.** Deferred (`se-1` in `DEFERRED_QUESTS`). Theme `grove` is in `ARENA_NAMES` and `themes.ts` and is not on the ladder. No match starts there on `main`. A later optional fight or card would use the grove lighting and must not advance `Campaign`’s boss index. Once.

**Image spec.** Two stills. Folder `stand`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-22-01-grove.png` | `public/assets/ui/cutscenes/stand/01-grove.webp` |
| 2 | `public/assets/cutscenes/cs-22-02-row.png` | `public/assets/ui/cutscenes/stand/02-row.webp` |

**Motif.** A row of identical cabbages. Wilter is a human grocer in a dull apron, a rug-man’s cousin in manner only, no fez, no floret. Blank crates.

**Shot 1.** Twilight grove, moss, dusk gold. A wooden stand. Wilter, middle-aged, apron, no costume from the ladder. Wizard Sproto approaches.

**Shot 2.** Cabbages in a perfect row, one of them slightly unraveling like cloth, a joke of a rug, no label.

### Prompts

**CS-22 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, twilight vegetable grove, moss, dusk gold horizon, fog #0e1a14. A plain wooden stand. Wilter: a middle-aged human grocer in a dull apron, no fez, no broccoli head, no horns. Wizard Sproto approaches, split blue and yellow head, black robe, cyan staff. Crates with no labels. 16:9, 1280×720. Left side is trees.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no price cards. No robots. No creator. Wilter is not a copy of Sahil or Broccoli Head.

**CS-22 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A perfect row of identical cabbages on a wooden stand. The nearest one is slightly unraveling into red-and-gold cloth, like a rug pretending to be a vegetable, no writing. Dusk grove. 16:9, 1280×720. Bottom band is wood.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**Continuity.** He does not join the five-fight ladder.

---

## CS-23 — The Drone

**Act 2. Should. New.**

**Story beat.** Frostspire Black Site has no boss. An Archive Drone is a real machine. The wizard is not. The contrast is the point. Plan `SE-2`. It does not know a creator. It files, and its reels are blank.

**Where it is implemented.** Deferred (`se-2`). Theme `glacier` is named and unused on the ladder. No match on `main`. A later card in that lighting, once, must not be a sixth gauntlet fight.

**Image spec.** Two stills. Folder `drone`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-23-01-ice.png` | `public/assets/ui/cutscenes/drone/01-ice.webp` |
| 2 | `public/assets/cutscenes/cs-23-02-reel.png` | `public/assets/ui/cutscenes/drone/02-reel.webp` |

**Motif.** A small flying machine, metal, a single lens, no face. Blank film or blank discs. The sproto’s face next to it so the difference is obvious. Ice `#0c1428`, aurora barely there.

**Shot 1.** The drone hovers in the black site, lens lit a cold white. Wizard Sproto watches, staff down. He is flesh and cloth. It is hardware.

**Shot 2.** A reel of blank translucent film, no frames with pictures, no titles. The lens reflects his split colours and does not understand them.

### Prompts

**CS-23 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. An ice black site, fog #0c1428, faint aurora, no signage. A small metal drone hovers, one round lens, cold white light, no face, no mouth, clearly a machine. Wizard Sproto stands opposite, split blue and yellow head, black robe, blue hands, cyan staff, clearly a person. 16:9, 1280×720. Left side is ice.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. The drone is a machine. The wizard is not a robot. No creator. No face on the drone.

**CS-23 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A reel of blank translucent film, no pictures, no titles. A drone lens reflects a smear of blue and yellow. Ice light. No person fully in frame except that reflection. 16:9, 1280×720. Bottom band is dark metal.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No creator. The film is blank.

**Continuity.** Do not give the drone a voice with a body. Do not name what it archives.

---

## CS-25 — Under the Stall

**Act 2. Nice. New.**

**Story beat.** Under Sahil’s oasis hatch, a second stall, the same rugs, no customers. Plan `SE-3`. A loop you can climb into. It does not sell the computer.

**Where it is implemented.** Deferred (`se-3`). On `main` the oasis is a heal, not a door (`levels.ts` stage notes for Sahil). A later interact, only in stage 2 or 3, would pause into `showStory` and then return to the fight. Once.

**Image spec.** Two stills. Folder `under-stall`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-25-01-hatch.png` | `public/assets/ui/cutscenes/under-stall/01-hatch.webp` |
| 2 | `public/assets/cutscenes/cs-25-02-below.png` | `public/assets/ui/cutscenes/under-stall/02-below.webp` |

**Motif.** A hatch in the basin. Below, the same carpet pattern, repeated, and no Sahil.

**Shot 1.** The stone basin, a ring that is also a hatch, teal water draining aside.

**Shot 2.** A low room of rolled carpets, all the same red and gold, one blank diamond. Empty of people. His shoes on the ladder.

### Prompts

**CS-25 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted, bazaar. A stone water basin whose rim is also a round hatch, teal water pulling aside. Warm sand light. Wizard Sproto's blue hand on the stone. No signs. 16:9, 1280×720. Bottom band is sand.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**CS-25 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A low room under a bazaar, stacked rolled carpets all the same red and gold, one blank diamond on an underside. No people. A pair of shoes on a short ladder at the top of frame, black robe hem. 16:9, 1280×720. Left side is carpet shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**Continuity.** Climbing back out returns to Sahil’s fight. CS-03 already explained the diamond.

---

## CS-26 — The Cooler

**Act 2. Nice. New.**

**Story beat.** Glowie’s water cooler hides a closet. The closet is empty in the way an office is empty: a hook, a coat that is Glowie’s spare and is not the caldera’s hollow coat, a blank folder. Plan `SE-4`. No Bureau word on the folder.

**Where it is implemented.** Deferred (`se-4`). The office layout names a Water Cooler. It is not a door on `main`. A later interact during the Glowie fight, then back to the fight. Once. Do not pause into a shop.

**Image spec.** Two stills. Folder `cooler`.

| Panel | Master | Later WebP |
| --- | --- | --- |
| 1 | `public/assets/cutscenes/cs-26-01-cooler.png` | `public/assets/ui/cutscenes/cooler/01-cooler.webp` |
| 2 | `public/assets/cutscenes/cs-26-02-closet.png` | `public/assets/ui/cutscenes/cooler/02-closet.webp` |

**Motif.** A cooler with no logo. A closet the width of a man. A spare black suit on a hook, empty. A folder that is a blank cream block.

**Shot 1.** The cooler in the office, bottle blank, green screen-glow from a cubicle, no type.

**Shot 2.** The closet. The suit hangs with no one in it. The folder is shut and blank. The wizard does not take the suit.

### Prompts

**CS-26 panel 1**

Stylized 3D game still, Sproto Duel, hand-painted. A dim office water cooler, no logo, a plain bottle. Blank green monitor glow #58ff96 in the background, no windows of type. Wizard Sproto's black sleeve and blue hand at the right. 16:9, 1280×720. Bottom band is carpet.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator.

**CS-26 panel 2**

Stylized 3D game still, Sproto Duel, hand-painted. A narrow office closet. A black suit hangs on a hook, empty, no head, not a ghost. A shut cream folder with no label. Wizard Sproto looks in, split face, and does not take the suit. Dim green light. 16:9, 1280×720. Left side is the door jamb in shadow.

NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI. No robots. No creator. The folder is blank. The suit is empty.

**Continuity.** This suit is spare office cloth. It is not CS-12’s hollow coat and not a Shadow Sproto.
