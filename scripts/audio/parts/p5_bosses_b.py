# ---------------- Glowie (agent) ----------------
b = "agent"
boss_core(b, "agent",
          "Short spy thriller hit, twangy surf guitar riff, walking upright bass and a muted trumpet stab, ending on a tense chord",
          "Tense surveillance riser, rising glitchy static and a building alarm synth with accelerating beeps",
          "Sharp digital burst, bitcrushed crash with a heavy bass hit and a static snap",
          "Heavy boots landing on a hard office floor, deep thud with rattling metal and a brass hit",
          "Radio static crackle, long descending power-down whine and a heavy body thud")
bsfx(b, "sfx_boss_agent_drone_strike_tell",
     "Small quadcopter drone approaching, high buzzing propeller whine growing louder, close", d=2.0, pi=0.4,
     trig=["bossPower.cast.agent.strike"], fb="lockBeep", notes="Drone Strike; panner follows the reticle for the 1.8 s track.")
bsfx(b, "sfx_boss_agent_drone_strike_lock", "Targeting lock-on, rapid triple electronic beep, sharp, dry", d=0.5, pi=0.6, jit=0,
     trig=["bossPower.lock.agent.strike"], fb="lockBeep", notes="0.75 s to impact.")
bsfx(b, "sfx_boss_agent_drone_strike_impact",
     "Falling whistle into a punchy explosion with metal debris, short rumbling tail", d=1.2, pi=0.6,
     trig=["bossPower.fire.agent.strike"], fb="blastExplode")
bsfx(b, "sfx_boss_agent_flashbang_tell",
     "Grenade pin pulled with a metallic tink, then a metal canister bouncing and rolling on a hard floor, close-mic", d=1.2, pi=0.6,
     trig=["bossPower.cast.agent.flash"], fb="grenadeThump", notes="Flashbang, 1.15 s warning; look away.")
bsfx(b, "sfx_boss_agent_flashbang_fire",
     "Flashbang detonation, sharp deafening bang followed by a high ringing tinnitus whine", d=1.5, pi=0.6,
     trig=["bossPower.fire.agent.flash"], fb="stunHit",
     notes="If the player is blinded, low-pass everything to 800 Hz for the 1.6 s stun.")
bsfx(b, "sfx_boss_agent_suppressing_fire_tell", "Gun slide racked, crisp metallic chk-chk, close-mic", d=0.8, pi=0.6,
     trig=["bossPower.cast.agent.sweep"], fb="stunCharge", notes="Suppressing Fire, 0.95 s warning.")
bsfx(b, "sfx_boss_agent_suppressing_fire_fire",
     "Sustained automatic gunfire burst, rapid cartoon machine gun rattle, steady then stopping", d=2.0, pi=0.5,
     trig=["bossPower.fire.agent.sweep"], fb="gunshot", notes="240° over 1.6 s; panner follows the sweep.")
bsfx(b, "sfx_boss_agent_volley", "Radio squelch click, short static burst with a click, dry", d=0.5, pi=0.6, jit=0,
     trig=["volley.agent"], notes="Burst Fire (stage 2) and Full Auto (stage 3); the shots are bullet skin launches.")
cine(b, "glitch", "Digital glitch, {v}, short, dry", d=0.8,
     v=["stuttering bitcrushed buzz", "chopped static zap with a data warble"], fb="stunBeam", notes="Glitch start and burst.")
cine(b, "beep", "Single targeting beep, clean electronic tone, short, dry", d=0.5, fb="lockBeep",
     notes="Target-lock beeps rising 0.9 → 1.5.")
cine(b, "gunfire", "Single gunshot into the sky, {v}, sharp transient, short echo", d=0.5,
     v=["crisp pistol crack", "punchy rifle pop", "snappy bang with a metallic ping"], fb="gunshot",
     notes="10 or 16 shots.")
cine(b, "casing", "Brass shell casings, {v}, short, close-mic", d=0.5,
     v=["a few casings tinkling on a hard floor", "bright metallic clinks bouncing"], fb="pillarHit", notes="Glitch slam.")
bsfx(b, "sfx_boss_agent_live_wires_loop",
     f"Exposed live electrical wires, steady crackling electric buzz with sputtering sparks, {LOOP}", d=3.0, pi=0.3, loop=True,
     grp="world", prio=30, mx=3, gain=-10, jit=0, trig=["arenaShift.pool.agent"], notes="Live Wires (stage 2).")
bsfx(b, "sfx_boss_agent_server_meltdown_erupt",
     "Overheating server bursting, electric spark burst with a whining fan and a hissing pop", d=1.2,
     grp="world", prio=65, mx=3, trig=["ventErupt.agent"], fb="fireRoar", notes="Server Meltdown (stage 3).")

# ---------------- Tinubu ----------------
b = "tinubu"
boss_core(b, "tinubu",
          "Ominous talking drum pattern with deep bass drum hits, a low gong and a rumbling drone, dark and powerful",
          "Infernal riser, deep rumbling low choir drone and a crescendo of roaring fire with an accelerating drum roll",
          "Explosive hellfire burst, massive fire whoomp with a gong crash and a deep orchestral hit",
          "Giant clawed feet landing on rock, deep shattering thud with lava splashes",
          "Long fading monster roar into a collapsing fire whoosh and a deep final gong", death_d=3.0)
bsfx(b, "sfx_boss_tinubu_hellfire_pillars_tell",
     "Talking drum pitch bend roll, rising and falling tone accelerating, close-mic", d=1.0,
     trig=["bossPower.cast.tinubu.march"], fb="stunCharge", notes="Hellfire Pillars, 0.85 s warning.")
bsfx(b, "sfx_boss_tinubu_hellfire_pillars_fire", "Fire pillar erupting from the ground, {v}, punchy transient, short", d=0.6, pi=0.6,
     v=["roaring flame burst", "whooshing fire gush with a crackle", "explosive flame jet with a rock crack"],
     trig=["bossPower.fire.tinubu.march"], fb="blastExplode", mx=4, jit=0.06, notes="×8 steps 0.12 s apart.")
bsfx(b, "sfx_boss_tinubu_infection_tell",
     "Sickly detuned bell toll with a swirling breathy noise, eerie, close", d=1.2,
     trig=["bossPower.cast.tinubu.seekers"], fb="phoneBlip", notes="Infection (4 skull seekers that drain mana).")
bsfx(b, "sfx_boss_tinubu_infection_drain",
     "Energy being sucked away, reversed swirling whoosh with a draining descending tone", d=0.8, sp="2d", mx=1,
     trig=["infected.player"], notes="Needs the sim `infected` translated; also ends a golden-ticket boost.")
bsfx(b, "sfx_boss_tinubu_infection_end",
     "Small flaming skull dissipating, ghostly hissing puff with crackling embers", d=0.6, mx=4,
     trig=["bossPower.end.tinubu.seekers"], fb="boltHit")
bsfx(b, "sfx_boss_tinubu_inferno_rings_tell",
     "Large gong swell, deep bronze gong rubbed into a rising shimmer", d=1.2, pi=0.4,
     trig=["bossPower.cast.tinubu.rings"], fb="ultCharge", notes="Inferno Rings, 0.85 s warning.")
bsfx(b, "sfx_boss_tinubu_inferno_rings_fire", "Ring of fire rushing outward, {v}, strong attack, short", d=0.8,
     v=["roaring flame whoosh", "blazing fire wave with a deep boom"],
     trig=["bossPower.fire.tinubu.rings"], fb="ultWave", mx=3, notes="×3 rings, 0.6 s apart.")
bsfx(b, "sfx_boss_tinubu_meteor_rain_tell",
     "Deep low choir moan sliding downward with distant rumbling thunder, ominous", d=1.2, pi=0.4,
     trig=["bossPower.cast.tinubu.barrage"], fb="blastCharge", notes="Meteor Rain, 0.95 s warning per circle.")
bsfx(b, "sfx_boss_tinubu_meteor_rain_impact", "Meteor impact, {v}, heavy transient, short tail", d=0.8, pi=0.6,
     v=["whistling fall into a rocky fiery boom", "fiery crash with rock debris", "deep thud with sizzling lava spatter"],
     trig=["bossPower.fire.tinubu.barrage"], fb="blastExplode", mx=4, jit=0.06, notes="×10 landings.")
bsfx(b, "sfx_boss_tinubu_volley",
     "Demonic fire breath burst, deep guttural growl with a flaming whoosh", d=1.0,
     trig=["volley.tinubu"], notes="Hellfire (stage 2) and Inferno (stage 3) volleys from the mouth.")
cine(b, "fire", "Fire burst, {v}, strong attack, short tail", d=1.0,
     v=["roaring flame puff", "whooshing fire breath gust"], fb="fireRoar", notes="Hellfire start, breaths (~0.55 s apart), slam.")
cine(b, "roar", "Huge demonic monster roar, deep growling bellow with a fiery rumble and a reverberant tail", d=2.0,
     fb="breathRoar", notes="Hellfire burst.")
bsfx(b, "sfx_boss_tinubu_magma_loop",
     f"Magma fissure, steady deep bubbling lava with popping and hissing, {LOOP}", d=3.0, pi=0.3, loop=True,
     grp="world", prio=30, mx=3, gain=-10, jit=0, trig=["arenaShift.pool.tinubu"], notes="Magma Fissures (stage 2).")
bsfx(b, "sfx_boss_tinubu_eruption_erupt",
     "Volcanic eruption burst, explosive rock and lava blast with a deep roaring boom", d=1.5,
     grp="world", prio=65, mx=3, trig=["ventErupt.tinubu"], fb="fireRoar", notes="Eruptions (stage 3).")

# ---------------- Boss generic fallbacks ----------------
A = "Boss generic: per-kind power fallbacks, shared beats and cues"
G = dict(bus="sfx", grp="boss", sp="3d", prio=82, mx=2, scope="match")


def power(kind, tell_p, fire_p, fire_v=None, tell_d=1.0, fire_d=0.8, fb_tell=None, fb_fire=None, note=""):
    add(f"sfx_power_{kind}_tell", "boss_generic", A, **G, d=tell_d, pi=0.5, p=tell_p,
        trig=[f"bossPower.cast.*.{kind}"], fb=fb_tell, notes=f"Fallback tell for any `{kind}` power without its own. {note}".strip())
    add(f"sfx_power_{kind}_fire", "boss_generic", A, **{**G, "mx": 4, "jit": 0.05}, d=fire_d, pi=0.6, p=fire_p, v=fire_v,
        trig=[f"bossPower.fire.*.{kind}"], fb=fb_fire, notes=f"Fallback per piece for `{kind}`.")


power("strike", "Targeting hum building, rising electronic tone with a soft pulse, close",
      "Heavy strike from above, falling whistle into a deep explosion", fire_d=1.2,
      fb_tell="lockBeep", fb_fire="blastExplode")
add("sfx_power_strike_lock", "boss_generic", A, **G, d=0.5, pi=0.6, jit=0,
    p="Lock-on confirm tone, sharp high electronic ping, dry",
    trig=["bossPower.lock.*.strike"], fb="lockBeep", notes="Fallback lock.")
power("barrage", "Several mortar launches, rapid hollow thumps with a rising whistle",
      "Small zone explosion, {v}, punchy transient, short", ["crisp bang with dirt spray", "dull boom with a crackle"],
      fire_d=0.6, fb_tell="blastCharge", fb_fire="blastExplode")
power("march", "Ground rumble building, rising low tremor with cracking earth",
      "Ground eruption, {v}, punchy transient, short", ["rock burst with a whomp", "cracking earth pop with debris"],
      fire_d=0.5, fb_tell="stunCharge", fb_fire="blastExplode")
power("rings", "Energy gathering, deep rising whoosh with a pulsing hum",
      "Ground shockwave rolling out, deep whooshing rumble with a punchy start",
      fb_tell="ultCharge", fb_fire="ultWave")
power("sweep", "Beam charging, rising electric whine with crackles",
      "Sweeping energy beam, sustained buzzing hum moving across with a sizzling crackle", fire_d=2.0,
      fb_tell="stunCharge", fb_fire="stunBeam")
power("cone", "Charging blast, rising suck of air and crackling energy",
      "Cone blast, wide powerful whoosh with a deep punchy boom", fire_d=1.0,
      fb_tell="blastCharge", fb_fire="blastCast")
power("seekers", "Homing projectiles launching, three quick whooshes with warbling tones",
      "Homing projectile pops, small fizzy burst, short", fire_d=0.5,
      fb_tell="phoneBlip", fb_fire="boltHit", note="Fire = a seeker launching (its skin launch plays too).")
add("sfx_power_seekers_end", "boss_generic", A, **{**G, "mx": 4}, d=0.5, pi=0.6,
    p="Homing projectile fizzles out, soft popping puff with a short hiss",
    trig=["bossPower.end.*.seekers"], fb="boltHit", notes="Fallback end of a seeker.")
power("flash", "Metal canister clinking on the floor, rolling rattle",
      "Bright stun burst, sharp bang with a high ringing whine", fire_d=1.2,
      fb_tell="grenadeThump", fb_fire="stunHit")
power("cloud", "Gas building, rising bubbling hiss",
      "Toxic cloud forming, thick whooshing puff with a lingering hiss", fire_d=1.0,
      fb_tell="vapePuff", fb_fire="vapePuff")

add("sfx_boss_transform_riser", "boss_generic", A, **{**G, "sp": "2d", "prio": 90, "mx": 1, "jit": 0}, d=3.0, pi=0.4,
    p="Huge power-up riser, deep rumbling drone with swirling wind rising to a peak",
    trig=["bossCinematic.start", "bossEvolve"], fb="bossRise", notes="Fallback for a boss without its own riser; also headless `bossEvolve`.")
add("sfx_boss_transform_burst", "boss_generic", A, **{**G, "sp": "2d", "prio": 90, "mx": 1, "jit": 0}, d=1.5, pi=0.6,
    p="Massive energy burst, deep boom with a crackling shockwave and a roaring whoosh",
    trig=["bossCinematic.burst", "bossEvolve"], fb="bossRoar", notes="Fallback burst.")
add("sfx_boss_transform_slam", "boss_generic", A, **{**G, "sp": "2d", "prio": 90, "mx": 1, "jit": 0}, d=1.5, pi=0.6,
    p="Giant landing slam on stone, deep sub-bass thud with cracking rock and debris",
    trig=["bossCinematic.slam", "roundIntro.boss"], fb="bossSlam", notes="Fallback slam; also the deep impact under a boss intro sting.")
add("sfx_boss_death", "boss_generic", A, **{**G, "prio": 95, "mx": 1, "jit": 0}, d=2.0, pi=0.5,
    p="Heavy body collapsing onto stone with a descending energy whine and a dust tail",
    trig=["ko.boss"], fb="bossSlam", notes="Fallback boss death.")
add("sfx_boss_volley_tell", "boss_generic", A, **G, d=0.8, pi=0.5,
    p="Rapid triple projectile burst, quick whooshing zaps fanning out",
    trig=["volley.*"], notes="Fallback for a volley without its own sound.")
add("sfx_cine_whoosh", "boss_generic", A, **{**G, "sp": "2d", "prio": 88, "mx": 3, "jit": 0}, d=1.0, pi=0.5,
    p="Big fabric whoosh, {v}, sweeping, short tail",
    v=["heavy rug flapping swirl", "billowing cloth swoosh with wind"],
    trig=["bossCinematicCue.whoosh"], fb="carpetWhoosh",
    notes="Shared cue: bazaar start and burst, tantrum burst. Scope `match` because two bosses use it.")
add("sfx_cine_thud", "boss_generic", A, **{**G, "sp": "2d", "prio": 88, "mx": 3, "jit": 0}, d=0.8, pi=0.6,
    p="Heavy landing thud, {v}, punchy transient, short",
    v=["deep padded boom with dust", "solid stone thump with a rumble"],
    trig=["bossCinematicCue.thud"], fb="pillarHit", notes="Shared cue: every style's slam.")

legacy("bossRise", "sfx_boss_transform_riser", "sfx_boss_<id>_transform_riser")
legacy("bossRoar", "sfx_boss_transform_burst", "sfx_boss_<id>_transform_burst")
legacy("bossSlam", "sfx_boss_transform_slam", "sfx_boss_<id>_transform_slam")

# ---------------- Left silent on purpose ----------------
silent("`bossStage`", "Carries no moment of its own; `bossEvolve` / `bossCinematic` beats sound the change.")
silent("`callout` (BLOCK, PERFECT!, DODGE, COVER, STUNNED...)", "Each callout's source event already sounds; a second sound would double it. COVER uses `sfx_cover_hit` from the power hitting cover.")
silent("`bossCinematic` `end` beat", "The camera has already returned and `resume` played `sting_countdown_go`.")
silent("Sprint start / stop", "No event; footsteps get +2 dB while sprinting instead.")
silent("Shield hold loop", "The bubble lasts 0.8 s; `sfx_shield_up`'s hum tail covers it.")
silent("Pressing a spell on cooldown", "No event, and a sound per press would spam; the HUD sweep shows it.")
silent("Victory pose / celebrate", "`sting_victory` plays at the same time.")
silent("Online `state`, `start`, `acceptEnd`, `rejoin`", "Plain state changes; `found`, `peer`, `cancel` and `rematch` sound through `ui_match_found` / `ui_toast`.")
silent("Boss and wizard voice barks, hurt grunts, story lines", "No voice bus this pass; quips get `ui_quip_blip`. The HUD quip slots are ready for VO later.")
silent("`grove` and `glacier` themes", "Unused in shipping modes (URL flag only); no beds generated.")
silent("Sliding cover outside the void arena", "Only the `exchange` layout has movers; `sfx_boss_pumpdump_block_slide_loop` covers it.")
silent("Ticket expiry by fire, distinct sound", "`sfx_ticket_expire` + `sfx_wizard_burn` at −8 dB instead of a new id.")
