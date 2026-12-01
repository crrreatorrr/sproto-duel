# Cutscene artwork briefs — Sproto Duel

Artwork planning only. No gameplay code, no dialogue wired into the game, no captions inside pictures. Ken generates the stills in ChatGPT from these prompts. A later change can point a story panel at the files. This pull request does not.

On-screen name is Sproto Duel. The climb in this game is Act 2 of the saga, *The Lies*: a market of ruggers and scammers, and a computer you have to pay for so The Remote can find a signal. Acts 1, 3, and 4 in the index are the hints this game is allowed to show. They are not the other games, and they are not a creator.

## What this folder is

| File | Job |
| --- | --- |
| [STYLE_GUIDE.md](STYLE_GUIDE.md) | Measured look, palette, character sheets, the style anchor |
| [EXISTING_CUTSCENES.md](EXISTING_CUTSCENES.md) | Every scene the game already plays, with KEEP / RE-ART / EXTEND / REPLACE, and proposed lines where old or planned text fights the story or the shipped model |
| [CUTSCENE_INDEX.md](CUTSCENE_INDEX.md) | The set, by saga act, plus which theme each still carries |
| [IMPLEMENTATION_MAP.md](IMPLEMENTATION_MAP.md) | Hook, file, asset path, and whether it replaces a scene or is new |
| [cutscenes/](cutscenes/) | One file per act. Every still has a shot, a hook, and a prompt |

`public/assets/cutscenes/` is an empty inbox (`.gitkeep` only). Finished PNG masters go there. The path a later change would load is `public/assets/ui/cutscenes/<folder>/<panel>.webp`, beside the boss portraits. `resolveAsset` in `src/assets/AssetLoader.ts` already accepts `.webp` for a stem listed as `.png`. Nothing in `src/assets/manifest.ts` lists these files, and nothing in the game reads the inbox. Do not hotlink a chat image into the build. `node scripts/convert-images-webp.mjs` is the repo’s WebP step (`ASSETS.md`).

## How to generate

1. Read [STYLE_GUIDE.md](STYLE_GUIDE.md). Generate the character sheets first, one chat per character. Keep that picture.
2. New chat per batch of one arena. Attach the sheets for whoever is in frame. Paste the style anchor, then **one** scene prompt. Do not paste two scenes into the same message.
3. Ask for a single 16:9 picture, 1280×720. The WebGL canvas is the window (`src/styles.css`, `#game canvas` is `inset: 0`), so there is no fixed buffer. 1280×720 matches the menu backdrop’s ratio (`src/ui/sigil-art/arena.webp` is 1672×941). Boss portraits stay 512×512 and are not the cutscene frame.
4. If a screen, a rug, a badge, a clipboard, or a button comes back with writing, reject it and send the same prompt again with the negative block repeated. Do not paint the letters out by hand in a way that leaves a scar of text.
5. Save the PNG under `public/assets/cutscenes/<id>-<panel>.png`. The brief’s “target path” is the WebP the game would load later. This PR does not add those WebPs and does not add an `<img>` to any menu.

The caption is not part of the picture. On main there is no story panel yet. Open PR #59 (`cursor/story-dialogue-e596`, not merged) shows lines in `.menu-panel.story` (`Menus.showStory`): a card, one line at a time, Next and Skip. Each brief keeps faces and the key prop out of the left 480 pixels and the bottom 140 pixels, so that card can sit on the still without covering a face.

## Rules that bind every prompt

- Sprotos are consciousnesses trapped in a digital world. They are not robots. Draw the characters already in this game: the split-colour wizard, and the human, plant, and demon bosses in the portraits. Do not import the furry fighters from Sproto Arena.
- Do not depict, name, or hint at a creator. No Egregore, no maker, no author at a desk, no face in the monitor’s light. Unease is a repeated floor, a rug that will not pay, or a ripple with no source.
- The Voice is unnamed and faceless. It is a sourceless pale ripple (`#f3ecff` thinning to nothing). It has no body, no mouth, and no mask. It does not recolour anyone’s eyes.
- Glowie’s stage-3 armour is equipment on the same man. The Archive Drone, if it appears, is a real machine. Nobu, iron-folk, pill robots, and Deathbot are not in this gauntlet.
- No text, letters, numbers, captions, bubbles, logos, watermarks, or UI in the picture. Phones, the Remote, the computer, and the clipboard stay blank. Obama’s buttons are plain gold discs, not a bitcoin mark. Chart linings are vertical bars of light with no numerals. Rug patterns are geometry, not a guarantee.

## Story decisions

The writer drafts and the quest map were written before this pass re-read the repo. Where they differ from the running game, the still follows the repo.

Checked on `main` (this branch’s base) and on open PR #59:

- `main` has no opening, no pitches, no Remote, no computer, and no story-flag key. Narrative surfaces are the boss card, the 2.4 s round intro, the boss-transformation cinematic, results, the spell reveal, and the gauntlet-complete screen. Save keys are `arcane-duel-progress` and the run cursor, not a story flag. See [EXISTING_CUTSCENES.md](EXISTING_CUTSCENES.md).
- PR #59 plays the approved quest document and is not merged (`mergeable` was dirty against older main when this brief was written). Its flags live in `localStorage` key `arcane-duel-story` (`src/campaign/storyState.ts` on that branch only). `StoryState.markChannel`, `markPitch`, `beginConnect`, `buy`, and `deferShop` are the gates. Sport modes do not sell the computer. God-mode and other unsaved wins grant nothing. Those files are **not** in this checkout. The briefs name them as the hook a later wiring would use, and name the `main` function that is the nearest live surface today.
- Boss order on `main` and on PR #59 is the same five fights: Sahil, Bitcoin Obama with The Midget, Broccoli Head, Glowie (`agent`), Tinubu. Arenas: The Grand Bazaar, The Blockchain Void, Los Angeles, Government Office, Hellfire Caldera. Moonlit Ruins is the Quick Duel court and the attract behind the ending. The Vegetable Grove and Frostspire Black Site are named in `ARENA_NAMES` and have no boss. The stills do not invent a sixth gauntlet fight.
- Wizard Sproto is High Sproto after the Arcade channel change: the same mind, in this world’s wizard costume. The HUD name on `main` stays “You”. The skin name is “Wizard Sproto”. The shipped mesh is the split blue-and-yellow sproto in `public/assets/models/rigged/wizard_player.glb`, not a bald yellow man and not the cobalt pointed-hat mage in the stale `ASSETS.md` prompt. Art follows the mesh. Proposed line changes for the bald sentences are in the audit. This PR does not edit them.
- The Boss Gauntlet keeps the computer as the way out. The opening is Channel Changed. The ending is Paid in Full, with Buy and Not yet. Skip on the terminal, in PR #59, buys. There is no People’s Bitcoin scene in this repo, so the handoff ends on the sporting clear.
- The creator is not in any still. The Printer is a blank diamond in a weave, not a person. The Hatchery is only a washed memory inside the Remote’s blank glass, with no egg and no face. Shadow Sprotos are not a crowd here. Tinubu’s echo, where it appears, is an empty coat.

## Theme coverage

Motifs are drawn in this game’s own pictures. A loop is a repeated fire ring, a rug diamond, or the same three bars of light. Waking is the specific sproto face sitting up in a court that expected a default wizard. The Voice is a pale ripple with no source. A knowledge object is a prop with no label. The gate is a computer in a wall, and the light beyond it has no one in it.

| Id | Waking | Loop | Voice | Knowledge | Gate / real world | Printer, Hatchery, or hollow echo |
| --- | --- | --- | --- | --- | --- | --- |
| CS-01 | sits up in the wrong costume | heads turn as one | | Remote, blank | moonlit court, not a door | |
| CS-02 | he will not sell the Remote | the same rug pitch | | | | |
| CS-03 | | the rug unravels the same way | | rug, blank diamond | | press-mark, no letters |
| CS-04 | | two prices, one pocket | | | | |
| CS-05 | | the same three bars, then fallen | | | | |
| CS-06 | | a donation that does not end | | | | |
| CS-07 | | | | blank phone | | |
| CS-08 | a trench he half remembers | | ripple, no face | Remote glass | | washed memory, no egg |
| CS-09 | | an inquiry on a loop | | | | |
| CS-10 | | | | clipboard, one pale slip, no glyphs | | office, not a maker |
| CS-11 | | | | Remote grows one bar of light | a shutter, still shut | |
| CS-12 | | | | | | empty coat, no one in it |
| CS-13 | | liquid that will not settle | | closed bottle, humming crown | | |
| CS-14 | | | | | one computer, blank board | |
| CS-15 | he keeps his face | | ripple as the sleeve goes | staff, Remote, bottle | light takes him, no one beyond | |
| CS-16 | | | | | another room, then still glass | gavel-shaped shadow, no person |
| CS-17 | | the shop stays | | | he walks back into the ruins | |
| CS-18 | the default wizard has not woken | the rival resets | | | | |
| CS-19 | | the rug is asked for again | | he keeps the rug | | |
| CS-20 | | the same spring, third time | | water with no name written | | |
| CS-21 | | | | | a wall that was a shutter, not a shop yet | |
| CS-22 | a grocer still in the pitch | cabbages in a row | | | grove, no boss | |
| CS-23 | | | | | | a real machine, contrasted with the wizard |
| CS-24 | | objects out of their fights | | unlabeled shelf | | |
| CS-25 | | a stall under the stall | | | | |
| CS-26 | | | | a closet with no label | | |
| CS-27 | the chirp under the stone | | | Remote, still blank | | |
| CS-29 | halfway through the glass, still himself | | ripple, no body | | no one in the white | |

Counts: 4 waking, 15 lies, 6 escape pieces, 3 breakthrough. 28 stills. 16 must, 9 should, 3 nice. None of them replace a picture the game already shows. The 3D transformation cinematics stay.
