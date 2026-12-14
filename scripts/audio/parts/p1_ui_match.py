# ---------------- UI ----------------
A = "UI and menus"
U = dict(bus="ui", grp=None, kind="ui", sp="2d", prio=40, scope="boot", pi=0.6, d=0.5, jit=0.02)

add("ui_hover", "ui", A, **{**U, "mx": 2, "gain": -6},
    p="Soft menu hover tick, {v}, very short gentle transient, dry close-mic",
    v=["light wooden tap with a tiny sparkle", "soft glassy tick with a faint shimmer",
       "muted pluck with a small bright chime"],
    trig=["ui.hover", "ui.focus"], fb="uiHover", notes="Mouse hover and gamepad focus (MenuNav).")
add("ui_click", "ui", A, **{**U, "jit": 0},
    p="Menu confirm click, {v}, crisp transient with a short bright ring, dry close-mic",
    v=["wooden knock layered with a high bell ping", "soft button press with a sparkly chime"],
    trig=["ui.click", "ui.confirm", "versus.join"], fb="uiClick", notes="Any button; Versus join.")
add("ui_back", "ui", A, **U,
    p="Menu back click, soft descending two-note wooden blip, short and muted, dry close-mic",
    trig=["ui.back", "versus.leave"], fb="uiClick", notes="Back, Esc, Versus leave.")
add("ui_toggle_on", "ui", A, **U,
    p="Small switch flipped on, rising plastic click with a bright little chime, very short, dry close-mic",
    trig=["ui.toggle.on"], fb="uiClick", notes="Settings toggles.")
add("ui_toggle_off", "ui", A, **U,
    p="Small switch flipped off, falling plastic click with a dull soft tone, very short, dry close-mic",
    trig=["ui.toggle.off"], fb="uiClick")
add("ui_slider_tick", "ui", A, **{**U, "mx": 2, "gain": -4},
    p="Tiny slider notch tick, {v}, extremely short, dry close-mic",
    v=["dry plastic detent click", "soft wooden ratchet tick"],
    trig=["ui.slider.step"], fb="uiHover",
    notes="Once per 5 % step; the volume sliders preview on their own bus.")
add("ui_staff_rack_scroll", "ui", A, **{**U, "mx": 2},
    p="Wooden staff rack slides one slot, {v}, short soft rattle, close-mic",
    v=["light wooden clack on a rail", "gentle hollow wood knock with a faint rattle"],
    trig=["loadout.staff.scroll"], fb="uiHover", notes="Loadout staff rack, one per slot.")
add("ui_staff_equip", "ui", A, **{**U, "d": 0.6},
    p="Wooden staff grabbed and locked into place, solid wood thunk with a small metal ring clasp and a soft rising sparkle, short, close-mic",
    trig=["loadout.staff.equip"], fb="uiClick",
    notes="Then tag the staff's own cast variant 1 (`sfx_staff_<id>_cast`) 120 ms later, so each staff sounds like itself.")
add("ui_start_match", "ui", A, **{**U, "d": 0.6},
    p="Big confirm button, deep drum hit layered with a bright rising chime swell, short and decisive, close-mic",
    trig=["menu.mode.start", "bossCard.begin"], fb="uiClick", notes="Mode sigils and the boss card's Begin.")
add("ui_pause", "ui", A, **U,
    p="Pause blip, soft descending muffled two-tone chime, short, dry",
    trig=["app.pause"], notes="Music ducks to 0.4× with a low-pass.")
add("ui_unpause", "ui", A, **U,
    p="Resume blip, soft ascending clear two-tone chime, short, dry",
    trig=["app.resume"])
add("ui_error", "ui", A, **U,
    p="Denied button buzz, low dull wooden double knock with a short muted buzz, short, dry close-mic",
    trig=["ui.error", "ui.locked"], fb="uiClick", notes="Locked staff or mode, invalid action.")
add("ui_menu_open", "ui", A, **U,
    p="Menu panel opens, soft paper swish with a light rising sparkle, short, close-mic",
    trig=["menu.open"], notes="Settings, How to Play, Controls, Ticket Exchange panels.")
add("ui_menu_close", "ui", A, **U,
    p="Menu panel closes, soft paper swish falling with a muted tap, short, close-mic",
    trig=["menu.close"])
add("ui_boss_card_reveal", "ui", A, **{**U, "d": 1.0, "prio": 45},
    p="Heavy card slammed onto a table, fast whoosh into a deep wooden thump with a low drum boom, short tail, close-mic",
    trig=["bossCard.show"], notes="`App.showBossCard`; 1.0 s, longer than other UI on purpose.")
add("ui_story_advance", "ui", A, **{**U, "mx": 2},
    p="Page turn tick, {v}, very short and soft, dry close-mic",
    v=["crisp paper flick", "soft parchment flip with a tiny tap"],
    trig=["story.next", "story.skip"], fb="uiClick", notes="Story scenes, one per line.")
add("ui_toast", "ui", A, **U,
    p="Small notification pop, soft bubbly pluck with a gentle bell, short, dry",
    trig=["menus.toast", "online.peer", "online.cancel", "online.rematch"],
    notes="Toasts and online session notices (opponent left or back, rematch request).")
add("ui_match_found", "ui", A, **{**U, "d": 1.0, "prio": 45},
    p="Match found alert, bright ascending three-note bell chime with a soft whoosh, short ring-out, dry",
    trig=["online.found"])
add("ui_cooldown_ready", "ui", A, **{**U, "gain": -8, "mx": 2},
    p="Ability ready ping, tiny bright crystal ting, very short, dry close-mic",
    trig=["hud.cooldownReady.player"],
    notes="Player only, Blast / Stun / Shield slot sweep ends; edge-detect `wizard.cd`.")
add("ui_quip_blip", "ui", A, **{**U, "gain": -8, "mx": 2},
    p="Text dialogue blip, {v}, very short, dry",
    v=["soft woody pluck", "muted marimba tick"],
    trig=["storyDirector.quip"], notes="Gauntlet HUD quip line appears (no voice-over this pass).")
add("ui_unlock", "ui", A, **{**U, "d": 1.0},
    p="Item unlocked jingle, sparkly ascending chime run with a soft padlock click, short ring-out, dry",
    trig=["toast.characterUnlocked"], notes="\"Character unlocked\" toast.")
add("ui_lesson_complete", "ui", A, **{**U, "d": 0.8},
    p="Small success chime, two bright ascending bell notes with a soft sparkle, short, dry",
    trig=["tutorial.lessonComplete"], notes="`Tutorial.changed()` lesson done.")

# ---------------- Match flow stingers ----------------
A = "Match flow stingers"
S = dict(bus="music", grp=None, sp="2d", prio=95, mx=1, jit=0, scope="match")

add("sting_countdown_tick", "match_stingers", A, **{**S, "kind": "stinger", "d": 0.5, "pi": 0.6},
    p="Countdown beat, deep wooden drum hit with a short metallic bell ping on top, tight transient, short decay, dry",
    trig=["countdown.3", "countdown.2", "countdown.1", "bossCinematic.count"], fb="countdown",
    notes="Exact rates 1.0 / 1.12 / 1.26 for 3 / 2 / 1.")
add("sting_countdown_go", "match_stingers", A, **{**S, "kind": "stinger", "d": 1.2, "pi": 0.6},
    p="Duel start hit, big taiko drum and bright cymbal crash with a short brass-like horn stab, strong transient, quick ring-out, dry",
    trig=["roundStart", "bossCinematic.resume"], fb="roundStart", notes="\"Duel!\" Battle music enters on this downbeat.")
add("sting_round_intro", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 3},
    p="Short orchestral fantasy stinger, snare roll building into two bold brass chords and a timpani hit, confident and expectant, 3 seconds, clear ending.",
    trig=["roundIntro"], notes="\"Round N\" banner, when it is not match point or final round.")
add("sting_match_point", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 3},
    p="Tense orchestral stinger, low string tremolo rising into a sharp brass accent and a single timpani hit, suspenseful, 3 seconds, clear ending.",
    trig=["roundIntro.matchPoint"], notes="One side on match point (either side; the HUD names who).")
add("sting_final_round", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 4},
    p="Dramatic orchestral stinger, pounding taiko and timpani with a rising brass fanfare and a cymbal swell, high stakes and intense, 4 seconds, clear ending.",
    trig=["roundIntro.finalRound"], notes="Both on match point (HUD.ts:418 rule). Duel music switches to its final-round energy.")
add("sting_round_won", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 3},
    p="Bright cartoon orchestral win stinger, quick ascending brass and pizzicato flourish ending on a major chord with a cymbal tap, cheerful, 3 seconds, clear ending.",
    trig=["roundEnd.win"], fb="roundWin", notes="Not in a single-round gauntlet fight (matchEnd's sting plays instead).")
add("sting_round_lost", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 3},
    p="Cartoon orchestral lose stinger, short descending muted brass phrase with a soft bassoon and a low pizzicato ending, deflated but light, 3 seconds, clear ending.",
    trig=["roundEnd.lose"], fb="roundLose", notes="Not in a single-round gauntlet fight.")
add("sting_draw", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 3},
    p="Neutral orchestral stinger, two unresolved suspended brass chords over a soft timpani roll, inconclusive, 3 seconds, clear ending.",
    trig=["roundEnd.draw", "matchEnd.draw"], notes="Fixes a drawn match playing `defeat`.")
add("sting_time_up", "match_stingers", A, **{**S, "kind": "stinger", "d": 1.0, "pi": 0.6},
    p="Time up buzzer, bright brass horn blast with a sharp bell clang, short, dry",
    trig=["roundEnd.time"], notes="\"Time!\" Plays before the round-won / lost / draw sting.")
add("sting_victory", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 5},
    p="Triumphant whimsical orchestral fanfare, bold brass melody over driving strings and timpani, sparkling celesta and a cymbal swell, ascending to a big major final chord, joyful, 5 seconds, clear ending.",
    trig=["matchEnd.win"], fb="victory", notes="Battle music already stopped at the KO.")
add("sting_defeat", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 4},
    p="Sombre cartoon orchestral defeat stinger, slow descending minor brass line over low strings, a soft harp glissando and a final low timpani note, gentle and sad, 4 seconds, clear ending.",
    trig=["matchEnd.lose"], fb="defeat")
add("sting_sudden_death", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 3},
    p="Urgent orchestral alarm stinger, fast staccato strings and stabbing brass over a pounding drum, rising in pitch, tense, 3 seconds, clear ending.",
    trig=["suddenDeath"], notes="Quick Duel last 30 s; with `sfx_fire_ring_close`. Music enters the `urgency` overlay.")
add("sting_fight_cap", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 4},
    p="Ominous orchestral warning stinger, deep brass swell and a low choir-like pad over rumbling timpani, building to one heavy hit, dangerous, 4 seconds, clear ending.",
    trig=["fightCap"], notes="Gauntlet \"The Fire Closes In\"; with `sfx_fire_ring_close`.")
add("sting_clock_tick", "match_stingers", A, **{**S, "kind": "stinger", "d": 0.5, "pi": 0.6, "mx": 2, "gain": -4},
    p="Clock tick, {v}, sharp tight transient, dry close-mic",
    v=["crisp wooden tick", "slightly lower wooden tock"],
    trig=["clock.lastSeconds"], notes="Each whole second from 10 to 1 of `game.match.timer` (variants alternate tick / tock).")
add("sting_ko_hit", "match_stingers", A, **{**S, "kind": "stinger", "d": 1.5, "pi": 0.6},
    p="Final knockout impact, massive deep boom with a whip crack and a sharp crashing cymbal, heavy sub-bass weight, long low rumble tail",
    trig=["ko.final"], notes="The KO that ends the round. Everything else ducked 150 to 300 ms before it.")
add("sting_checkpoint", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 3},
    p="Hopeful orchestral stinger, soft harp arpeggio rising into warm strings and a gentle horn call, reassuring and determined, 3 seconds, clear ending.",
    trig=["checkpoint"], fb="lifePackSpawn", notes="Then the current boss theme restarts from the top.")

# ---------------- Reward moment ----------------
A = "Reward moment and gauntlet complete"
add("sting_spell_learned", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 6, "scope": "boot"},
    p="Grand magical orchestral reward fanfare, shimmering celesta and harp run into a soaring brass melody over an airy choir-like pad and a timpani roll, resolving on a big major chord, wondrous and triumphant, 6 seconds, clear ending.",
    trig=["reward.reveal"], fb="spellLearned",
    notes="`App.showSpellReveal` (first learn only). `mus_menu` ducked under it.")
add("sfx_reward_reveal_whoosh", "match_stingers", A, bus="ui", grp=None, sp="2d", prio=45, mx=1, jit=0,
    scope="boot", d=1.5, pi=0.5,
    p="Big magical reveal whoosh, rising airy swirl with sparkling chimes, accelerating into a sudden stop, close-mic",
    trig=["reward.reveal"], notes="Starts with the screen; lands on the icon pop.")
add("sfx_reward_reveal_impact", "match_stingers", A, bus="ui", grp=None, sp="2d", prio=45, mx=1, jit=0,
    scope="boot", d=1.5, pi=0.6,
    p="Bright magical reveal impact, deep soft boom layered with a crystal bell strike and a shimmering sparkle burst, long ringing tail",
    trig=["reward.reveal.pop"], notes="On the `reveal-pop` keyframe, about 0.75 s in.")
add("sfx_reward_shimmer_loop", "match_stingers", A, bus="ui", grp=None, sp="2d", prio=40, mx=1, jit=0,
    scope="boot", d=4.0, pi=0.3, loop=True, gain=-10,
    p="Soft magical shimmer bed, gentle sustained twinkling chimes and airy glassy tones, steady and calm, no attack or tail, seamless loop",
    trig=["reward.reveal.hold"], notes="Under the reveal until the button; 1 s fade-out.")
add("sting_gauntlet_complete", "match_stingers", A, **{**S, "node": "music", "kind": "stinger", "d": 6, "scope": "boot"},
    p="Grand triumphant orchestral finale stinger, full brass and strings playing a soaring melody over rolling timpani and crashing cymbals with ringing bells, ending on a huge sustained major chord, 6 seconds, clear ending.",
    trig=["campaign.complete"], notes="`Menus.showCampaignComplete`, before the main theme returns.")

legacy("countdown", "sting_countdown_tick")
legacy("roundStart", "sting_countdown_go")
legacy("roundWin", "sting_round_won")
legacy("roundLose", "sting_round_lost")
legacy("victory", "sting_victory")
legacy("defeat", "sting_defeat")
legacy("uiHover", "ui_hover")
legacy("uiClick", "ui_click", "ui_back", "ui_toggle_on", "ui_toggle_off")
legacy("spellLearned", "sting_spell_learned", "sfx_reward_reveal_whoosh", "sfx_reward_reveal_impact")
