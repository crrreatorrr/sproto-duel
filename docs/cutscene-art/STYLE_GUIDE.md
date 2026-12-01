# Style guide — measured from this repo

Cutscene stills have to look like Sproto Duel, not like Sproto Arena and not like a generic fantasy illustration. This game’s pictures are stylized 3D character art: hand-painted, chunky silhouettes, slightly exaggerated proportions, night lighting, bloom only on magic. `ASSETS.md` states that look. The boss portraits in `public/assets/ui/bosses/` are the proof.

The WebGL view is the window. `#game canvas` is `position: fixed; inset: 0` (`src/styles.css`). There is no 1280×720 game buffer. Renderer: antialias off, pixel ratio `min(devicePixelRatio, 1.5)`, ACES Filmic, exposure 1 (`src/render/Renderer.ts`). Camera FOV 64, near 0.06, far 400. Boss cinematics use FOV 52 (`src/config.ts`, `campaign.cinematic.fov`). Stills are 16:9 at 1280×720 because the menu backdrop `src/ui/sigil-art/arena.webp` is 1672×941, the same ratio, and ChatGPT holds 1280×720 cleanly. Boss portraits are 512×512 (measured on `tinubu_stage3.webp` and `sahil.webp`). They are character reference, not the cutscene frame.

## Style anchor

Paste this at the top of every scene prompt. The scene sentence comes after it. The negative block comes last. Do not shorten it when you paste.

```
Stylized 3D game still, Sproto Duel, matching the boss portraits in public/assets/ui/bosses: hand-painted texture, chunky readable silhouette, slightly exaggerated proportions, arcade spell-duel, not photoreal, not pixel art, not anime. Night lighting, bloom only on magic. Background ink #07060f, moonlit fog #140c22, gold #ffd27a, cyan magic #46c8ff. Wizard Sproto, unless the shot says he is turned: head split blue on the viewer's left and yellow on the viewer's right, spiky hair split the same way, heavy-lidded eyes, round red nose, red lips, black academic robe, white collar, red tie with two gold diagonal stripes, blue hands, gnarled brown staff with a small carved grin in the wood and a glowing cyan orb. He is a consciousness in a costume, not a robot, not bald, not a human mage in a pointed hat. 16:9, 1280×720. The left 480 pixels and the bottom 140 pixels are dark and empty of faces.
```

```
NEGATIVE: no text, no letters, no numbers, no captions, no logos, no watermark, no UI, no speech bubbles, no price tags, no signs with writing, no bitcoin symbols, no chart numerals. Sprotos are not robots. No creator, no maker, no author at a desk, no face or silhouette waiting in the bright. Wizard Sproto is not bald and not a cobalt pointed-hat mage.
```

## What the shipped wizard actually is

`public/assets/models/rigged/wizard_player.glb` is the body the game prefers (`ASSETS.md`, rigged characters; `src/assets/manifest.ts` key `wizardPlayer`, fit height 1.9 m). Its albedo, and the unused but matching `public/assets/ui/player.png` (512×512), show:

- A sproto head, split down the middle. Viewer’s left is blue, viewer’s right is yellow, including the spiky hair.
- Heavy-lidded eyes, small pupils, a round red nose, wide red lips.
- A black academic robe over a white collar, and a red tie with two gold diagonal stripes.
- Blue hands.
- A gnarled brown staff. A knot in the wood reads as a small grin. The head is a glowing cyan orb held in a wooden claw. The grin is wood, not a second person and not a creator.

`ASSETS.md` still prompts a “young battle-mage in a fitted cobalt-blue robe” with “a tall pointed hat” and “a slim dark-wood wand”. That prompt is stale. The mesh on disk is the sproto above. HUD spell colour stays cobalt/cyan because `CONFIG.teams[0]` is robe `#26407e`, trim `#c9d6ff`, spell `#46c8ff` (`src/config.ts`). Those values tint bolts and plates. They do not recolour the robe in the texture. Stills follow the texture.

The story draft and PR #59’s `storyLines.ts` call him bald and yellow (“...Bald. Yellow. Holding a stick. Okay.”). The mesh is not bald and not one colour. Art follows the mesh. Proposed lines are in [EXISTING_CUTSCENES.md](EXISTING_CUTSCENES.md). Identity still holds: this costume is High Sproto after the Arcade channel change, the same mind, in this world’s wizard loop. The HUD on `main` says “You”, not his name (`App` sets the plate to `You`).

`models/wizard_rival.glb` is named in `manifest.ts` (`wizardRival`, fit 1.85 m) and is not in `public/assets/models/`. With the file missing, Quick Duel draws the placeholder in `WizardVisual.buildPlaceholder`: pointed hat, brim, skin `#e8c4a8`, and team Rival colours robe `#7a1d2c`, trim `#ffd2a8`, spell `#ff5a36`. He is the program’s default duellist. He is not a second copy of the player’s face. If a rival GLB is added later, redo that one sheet.

## UI frame (for the safe area, not for the picture)

Do not draw this frame inside the still.

| Token | Value | Where |
| --- | --- | --- |
| `--ink` | `#f3ecff` | `src/styles.css` |
| `--ink-dim` | `#b8acd6` | same |
| `--gold` | `#ffd27a` | same |
| `--blue` | `#46c8ff` | same |
| `--red` | `#ff5a36` | same |
| `--panel` | `rgba(14, 10, 28, 0.72)` | same |
| `--edge` | `rgba(190, 170, 255, 0.22)` | same |
| Page | `#07060f` | `styles.css` `body`, and the moonlit scene background |

Fonts, from `index.html` and `styles.css`: Cinzel 600/800 for titles (`--display`), Rajdhani 500/700 for the HUD (`--hud`). Buttons: gold gradient `#f5c96a` to `#c9892c`, text `#1d1206`. Panels are about `min(440px, 100cqw - 32px)`, radius 8 px. The story card on PR #59 is `.menu-panel.story` with a kicker, a title, a speaker, one line, and Next / Skip. That card is why the left 480 pixels and the bottom 140 pixels of every still stay dark.

The Voice, in this game’s palette, is the same pale ink `#f3ecff` as `--ink`, used as a ripple in empty air. It is not a character colour and not a recolour of the eyes. Fighter’s magenta-eye convention does not belong here.

## Arenas

Eight themes in `src/arena/themes.ts`. Card names are `ARENA_NAMES` in `src/campaign/levels.ts`. Fog is a hex plus a density. The sun is a directional light. Stills should feel like these courts, seen from a low or eye-level camera, not from a diagram.

| Id | Card name | Fog | Sun | Use it for |
| --- | --- | --- | --- | --- |
| `moonlit` | Moonlit Ruins | `#140c22` | `#c4d2ff` | Opening, Remote, shop, ending. Circular night court, violet sky, fire ring, rune stone. Scene background `#07060f`. |
| `desert` | The Grand Bazaar | `#2e1a12` | `#ffa258` | Sahil. Warm sand, low sun, gold and teal rune accents, stalls. |
| `void` | The Blockchain Void | `#0e0818` | `#d0b0ff` | Obama and The Midget. Near-black, violet nebula, green accent light, floating island. |
| `city` | Los Angeles | `#5a2c4a` | `#ffa070` | Broccoli Head. Dusk smog, pink and teal, palms, low sun. Graffiti paint in code is `#ff4aa8`, `#2ee6d6`, `#ffd23a` — shapes only, no words. |
| `office` | Government Office | `#4a544c` | `#eefff2` | Glowie. Dim interior, green screens, beige desks. Screens stay blank. |
| `volcano` | Hellfire Caldera | `#2a0c06` | `#ffa070` | Tinubu. Ash, lava `#ff5a1a`, no stars. |
| `grove` | The Vegetable Grove | `#0e1a14` | `#ffc274` | Wilter only. Dusk, moss, no boss on the ladder. |
| `glacier` | Frostspire Black Site | `#0c1428` | `#c8d8ff` | The Archive Drone only. Ice, aurora, no boss on the ladder. |

Moonlit has no floor JPG on disk; the court is the procedural night arena (pillars, braziers, fire ring). Other themes have WebP floors, skies, and stone under `public/assets/textures/themes/`.

## Bosses, from the portraits

Portraits are `public/assets/ui/bosses/<id>.webp`, `<id>_stage2.webp`, `<id>_stage3.webp`. Code asks for `.png`; the loader swaps the extension. Palette hexes are `levels.ts`. Heights are `fitHeight` in `manifest.ts`. Stage-3 is the cinematic form. Pitches use stage 1 unless a shot says otherwise. The 3D transformation cinematic already plays the change (`BossCinematic`); stills do not restage it.

**Sahil, the RugMaster.** Robe `#7a1f2b`, trim `#e8b04a`, spell `#ff9a3c`. 2.0 / 2.25 / 2.55 m. Stage 1 portrait: stocky, tan, thick black beard, red fez with a gold tassel, cream shirt, maroon vest with gold embroidery, brown harem pants, red curled-toe slippers, a rolled red-and-gold carpet under one arm, an ornate gold staff with an orange lamp-gem. Stage 3: the shirt is gone, the carpet is worn as a robe with glowing gold diamonds and tassels, same fez, gem brighter. Rug geometry is fine. No prices, no “guarantee”, no letters in the weave. A knowledge mark is a blank diamond, not a word.

**Bitcoin Obama.** Robe `#18181f`, trim `#e0b23a`, spell `#f7931a`. 2.1 / 2.3 / 2.55 m. Tall, dark-skinned, yellow wide-brim hat, black double-breasted coat, white pick-stitching, light blue t-shirt, black trousers, a black phone. Buttons in the portrait are gold and carry a bitcoin mark. Stills use plain gold discs. The phone’s glass is blank. Stage 3: the coat’s lining is vertical bars of green light, eyes green, hat sparking. No numerals on the bars. He is a man. He is not a robot.

**The Midget.** Robe `#1f3f9a`, trim `#c08a3e`, spell `#4f86ff`. 1.25 / 1.4 / 1.6 m. Short, dark-skinned, small goatee, brown top hat with a gold band, royal-blue tunic with side slits, sandals, a blank phone, one finger up. Stage 3 portrait: cracked gold top hat, green eyes, tunic covered in vertical green bars, gold sandals. Same rule: bars of light, no numerals, blank phone. He stays visibly shorter than the wizard.

**Broccoli Head, the Floret Lord.** Robe `#2f5a1f`, trim `#9bd35a`, spell `#6fe03a`. 2.0 / 2.35 / 2.8 m. A broccoli floret for a head, glowing green eyes, pale green stalk, dark green hooded robe with leaf trim, rope belt, vine-wrapped boots, a thin vape pen with a wisp of pastel smoke. Stage 3: larger, root-armored, one claw, a vape cannon with green vials. He is a consciousness with a plant body, not a machine.

**Glowie (`agent`).** Robe `#16181d`, trim `#d8dde6`, spell `#ffd27a`. 2.0 / 2.2 / 2.5 m. A muscular man, short brown hair, black suit, white shirt, black tie, black sunglasses, a coiled earpiece, a pistol, a blank ID badge with no photo and no type. Stage 3: the same face inside black powered armour, red visor, minigun. The armour is worn. He is not a robot. Office screens and the badge stay blank.

**Tinubu, the Unshackled Demon.** Robe `#e9dcc0`, trim `#d4a017`, spell `#ff3a1a`. 2.1 / 2.45 / 2.9 m. Heavyset, dark-skinned, white robe with gold chain-shaped embroidery, black cap, red horns, gold rings, black shoes, one hand raised, red eyes. The chains are ornament, not writing. Stage 3: wings of fire, a crown of flame, the robe becoming lava, the same face. A demon-form sproto, not a machine. No inscription on the crown.

## Motifs, in this game’s pictures

- **Waking.** The specific split face, sitting up, where a court expected the default pointed-hat wizard. Half-remembered rooms are out of focus inside a blank pane of glass, not a caption.
- **Loop.** The fire ring repeats. A rug diamond repeats. Three bars of light are the same three bars. Heads in a crowd turn on the same frame. The rival resets his stance.
- **Voice.** A thin pale ripple, `#f3ecff`, with no body and no source. Nobody’s mouth is open to match it.
- **Knowledge.** A prop with no label: the Remote, the rug, a phone, a clipboard, a closed bottle, a crown. Looking closer is a camera move, not a paragraph.
- **Gate.** A computer in a moonlit wall. The glass goes bright. Nobody stands in that brightness. The far side, when shown, is another dim room, not a street and not Nassau.
- **Printer.** A blank diamond pressed into a weave. Not a person, not a factory, not letters.
- **Hatchery.** Only inside the Remote, and only as a washed blur. No egg, no face, no nursery set. This game does not visit it.
- **Hollow echo.** One empty coat at the edge of the caldera. Not an army, and not a second Tinubu.

## Character sheets

Generate these before any scene. One chat each. Square, 1024×1024, plain `#07060f` background, full body, neutral stance, the same style anchor’s materials rules. Save under `public/assets/cutscenes/sheets/`. These are reference for later chats. The game does not load them.

**Sheet — Wizard Sproto.** The shipped player, as the anchor describes him, full body, staff in the right hand, cyan orb lit, black robe, split head, blue hands. No hat. No second face except the small wooden grin on the staff. Prompt ends with: “reference sheet, one character, square 1024, plain near-black background #07060f, no scenery, no text.”

**Sheet — The Rival.** Only because `wizard_rival.glb` is missing. Pointed crimson hat with a brim and a pale band, crimson robe `#7a1d2c`, peach-gold trim `#ffd2a8`, skin `#e8c4a8`, orange spell glow `#ff5a36`, a plain bone-coloured staff. Human-proportioned placeholder, not the player’s split face. He looks like a default the court stamped out. Same negative block. “reference sheet, one character, square 1024, plain near-black background, no scenery, no text.”

**Sheet — Sahil.** Stage-1 portrait, full body, fez, carpet roll, lamp-staff. No writing on the carpet. “reference sheet, one character, square 1024, plain near-black background, no scenery, no text.”

**Sheet — Bitcoin Obama.** Stage 1, yellow hat, black coat, plain gold buttons, blank phone. “reference sheet, one character, square 1024, plain near-black background, no scenery, no text, no bitcoin mark, no letters on the phone.”

**Sheet — The Midget.** Stage 1, short, brown top hat, blue tunic, blank phone, finger raised. Put a faint ground line so his height reads against an empty frame, not against Obama. “reference sheet, one character, square 1024, plain near-black background, no scenery, no text.”

**Sheet — Broccoli Head.** Stage 1, floret head, leaf robe, vape pen, pastel wisp. “reference sheet, one character, square 1024, plain near-black background, no scenery, no text.”

**Sheet — Glowie.** Stage 1, the man in the suit, blank badge, sunglasses, pistol lowered. “reference sheet, one character, square 1024, plain near-black background, no scenery, no text, no writing on the badge.”

**Sheet — Tinubu.** Stage 1, white and gold robe, red horns, one hand raised, no wings yet. “reference sheet, one character, square 1024, plain near-black background, no scenery, no text, no inscription.”

Stage-3 forms are in the portraits already. Attach the stage-3 WebP as well when a shot asks for the final form. Do not generate a stage-3 sheet unless a scene comes back off-model.
