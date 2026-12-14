# ---------------- Bosses (shared helper) ----------------
LOOP = "constant level, no attack or tail, seamless loop"
BOSS_NAMES = {"sahil": "Sahil, the RugMaster", "pumpdump": "Pump & Dump Duo (obama + midget)",
              "broccoli": "Broccoli Head", "agent": "Glowie", "tinubu": "Tinubu"}


def bsfx(bid, sid, p, *, d=1.0, pi=0.5, v=None, trig=(), notes="", fb=None, prio=85, mx=2, gain=0,
         jit=0.03, loop=False, sp="3d", scope=None, grp="boss"):
    add(sid, f"boss_{bid}", f"Boss: {BOSS_NAMES[bid]}", bus="sfx", grp=grp, sp=sp, prio=prio, mx=mx,
        gain=gain, jit=jit, scope=scope or f"boss:{bid}", d=d, pi=pi, p=p, v=v, trig=trig, fb=fb,
        notes=notes, loop=loop)


def boss_core(bid, wid, intro_p, riser_p, burst_p, slam_p, death_p, death_d=2.0):
    """Intro sting and the three transformation beats plus the death, per boss."""
    ids = wid if isinstance(wid, (list, tuple)) else [wid]
    add(f"sting_boss_{bid}_intro", f"boss_{bid}", f"Boss: {BOSS_NAMES[bid]}", bus="music", grp=None,
        sp="2d", prio=95, mx=1, jit=0, scope=f"boss:{bid}", kind="stinger", d=3.0, pi=0.5, p=intro_p,
        trig=[f"roundIntro.boss.{ids[0]}"],
        notes="SFX model, 3 s. Music dips to −18 dB; theme enters on `roundStart`.")
    bsfx(bid, f"sfx_boss_{bid}_transform_riser", riser_p, d=3.0, pi=0.4, sp="2d", prio=90, mx=1, jit=0,
         trig=[f"bossCinematic.start.{i}" for i in ids], fb="bossRise",
         notes="Music ducks to about 15 % under it. Headless `bossEvolve`: riser + burst.")
    bsfx(bid, f"sfx_boss_{bid}_transform_burst", burst_p, d=1.5, pi=0.6, sp="2d", prio=90, mx=1, jit=0,
         trig=[f"bossCinematic.burst.{i}" for i in ids] + [f"bossCinematic.falseBurst.{i}" for i in ids],
         fb="bossRoar", notes="Stage-3 false burst plays it at −8 dB, rate 1.1.")
    bsfx(bid, f"sfx_boss_{bid}_transform_slam", slam_p, d=1.5, pi=0.6, sp="2d", prio=90, mx=1, jit=0,
         trig=[f"bossCinematic.slam.{i}" for i in ids], fb="bossSlam")
    bsfx(bid, f"sfx_boss_{bid}_death", death_p, d=death_d, pi=0.5, sp="3d", prio=95, mx=1, jit=0,
         trig=[f"ko.boss.{i}" for i in ids], fb="bossSlam",
         notes="The final KO, after `sting_ko_hit`; battle music stops at the KO.")


def cine(bid, cue, p, *, d=1.0, v=None, notes="", fb=None, scope=None):
    bsfx(bid, f"sfx_cine_{cue}", p, d=d, pi=0.5, v=v, sp="2d", prio=88, mx=3, jit=0,
         trig=[f"bossCinematicCue.{cue}"], fb=fb, scope=scope,
         notes=("Cinematic cue; the event's `rate` scales pitch. " + notes).strip())


# ---------------- Sahil ----------------
b = "sahil"
boss_core(b, "sahil",
          "Short bazaar fanfare, darbuka drum roll and frame drum hits under a sly reed flute flourish, ending on a bright cymbal and a coin jingle",
          "Whirlwind of fabric rising, swirling rugs flapping in a growing wind with a rising reed flute tone, building swell",
          "Explosive burst of fabric and coins, big whoomp with flapping cloth and a shower of coins",
          "Heavy landing on a stack of rugs, deep padded thud with a frame drum boom and dust",
          "Heavy body fall onto a pile of rugs, rugs collapsing in a heap with a long descending slide whistle and a final coin clatter")
bsfx(b, "sfx_boss_sahil_carpet_sweep_tell",
     "Rising reed flute swoop with a heavy rug flapping open, building tension, close-mic", d=1.2,
     trig=["bossPower.cast.sahil.sweep"], fb="stunCharge", notes="Carpet Sweep, fits the 1.1 s warning.")
bsfx(b, "sfx_boss_sahil_carpet_sweep_fire",
     "Huge carpet swept low across the floor, long heavy fabric whoosh with a gritty floor scrape, sustained then fading", d=2.0,
     trig=["bossPower.fire.sahil.sweep"], fb="stunBeam", notes="Carpet Sweep, 200° over 1.9 s; panner follows the beam tip.")
bsfx(b, "sfx_boss_sahil_bazaar_rain_tell",
     "Cash register ka-ching followed by an accelerating darbuka drum roll, close-mic", d=1.2,
     trig=["bossPower.cast.sahil.barrage"], fb="blastCharge", notes="Bazaar Rain, 1.15 s warning per circle.")
bsfx(b, "sfx_boss_sahil_bazaar_rain_impact", "Rolled rug slamming onto stone, {v}, punchy transient, short", d=0.6, pi=0.6,
     v=["heavy fabric thump with dust", "woolly whump with a tiny coin clink", "dull cloth thud with a scrape"],
     trig=["bossPower.fire.sahil.barrage"], fb="blastExplode", mx=4, jit=0.06, notes="Bazaar Rain, ×7 landings.")
bsfx(b, "sfx_boss_sahil_carpet_drop_tell",
     "Small brass hand bell shaking with a soft shimmering whoosh overhead, close-mic", d=1.0,
     trig=["bossPower.cast.sahil.strike"], fb="lockBeep", notes="Magic Carpet Drop, during the 1.6 s track.")
bsfx(b, "sfx_boss_sahil_carpet_drop_lock", "Single brass bell ding, bright and clear, short ring", d=0.5, pi=0.6, jit=0,
     trig=["bossPower.lock.sahil.strike"], fb="lockBeep", notes="Reticle locks; 0.85 s to impact.")
bsfx(b, "sfx_boss_sahil_carpet_drop_impact",
     "Descending cartoon whistle into a massive carpet slam on stone, heavy thud with a dust burst", d=1.2, pi=0.6,
     trig=["bossPower.fire.sahil.strike"], fb="blastExplode")
bsfx(b, "sfx_boss_sahil_volley",
     "Three quick fabric whip cracks in a fast flurry with a jingle of coins, close-mic", d=1.0,
     trig=["volley.sahil"], notes="Rug Barrage (stage 3); each shot also plays its skin launch.")
cine(b, "coins", "Shower of gold coins, {v}, bright jingling, short tail",
     v=["cascading coins spilling onto stone", "jangling coin burst with a till drawer slam"], fb="pumpCoin",
     notes="Bazaar burst.")
bsfx(b, "sfx_boss_sahil_quicksand_loop",
     f"Quicksand pit, steady sucking sand churn with a soft grainy hiss, {LOOP}", d=3.0, pi=0.3, loop=True,
     grp="world", prio=30, mx=3, gain=-10, jit=0, trig=["arenaShift.pool.sahil"], notes="Quicksand pools (stage 2).")
bsfx(b, "sfx_boss_sahil_geyser_erupt",
     "Sand geyser erupting, powerful rush of sand and air bursting upward with a gritty spray", d=1.2,
     grp="world", prio=65, mx=3, trig=["ventErupt.sahil"], fb="fireRoar", notes="Sand Geysers (stage 3), after `sfx_vent_warn`.")

# ---------------- Pump & Dump Duo ----------------
b = "pumpdump"
boss_core(b, ["obama", "midget"],
          "Short synth-funk rally hit, slap bass riff, marching snare roll and a brass stab, ending on a cash register ding",
          "Pumping synth riser, accelerating dance music build with a rising noise sweep and a quickening snare roll",
          "Big synth drop hit, deep sub boom with a crunchy distorted burst and a coin spray",
          "Heavy landing, deep bass thud with a glitchy synth stab and a rumble",
          "Long descending synth pitch dive into a deflated thud and a final coin clink")
bsfx(b, "sfx_boss_pumpdump_green_candles_tell",
     "Ascending synth blip arpeggio, bright stepping square-wave tones climbing quickly, dry", d=1.0, pi=0.6,
     trig=["bossPower.cast.obama.march"], fb="stunCharge", notes="Green Candles (Obama), 0.95 s warning.")
bsfx(b, "sfx_boss_pumpdump_green_candles_fire", "Synth eruption pop, {v}, punchy transient, short", d=0.5, pi=0.6,
     v=["rising zap with a bassy whoomp", "bright blip with a crunchy burst", "plucky synth hit with a rumble"],
     trig=["bossPower.fire.obama.march"], fb="blastExplode", mx=4, jit=0,
     notes="×7 steps 0.14 s apart; pitch rises a semitone per step.")
bsfx(b, "sfx_boss_pumpdump_shill_calls_tell",
     "Cartoon smartphone ringtone burst, cheerful repeating electronic melody with a phone vibration buzz, dry", d=1.0, pi=0.6,
     trig=["bossPower.cast.obama.seekers"], fb="phoneBlip", notes="Shill Calls (no warning; plays as the phones launch).")
bsfx(b, "sfx_boss_pumpdump_shill_calls_end",
     "Phone call hang up, short electronic disconnect beep with a plastic clack", d=0.5, pi=0.6, mx=3, jit=0,
     trig=["bossPower.end.obama.seekers"], fb="boltHit", notes="A seeker phone is gone.")
bsfx(b, "sfx_boss_pumpdump_liquidation_tell",
     "Descending wah-wah synth trombone, sad sliding falling notes, comedic, dry", d=1.2, pi=0.6,
     trig=["bossPower.cast.obama.rings"], fb="ultCharge", notes="Liquidation (Obama), 0.95 s warning.")
bsfx(b, "sfx_boss_pumpdump_liquidation_fire", "Low synth shockwave rolling out, {v}, punchy attack, short", d=0.8,
     v=["deep whooshing bass sweep", "wobbly sub thump with a hiss"],
     trig=["bossPower.fire.obama.rings"], fb="ultWave", mx=3, notes="×3 rings, 0.75 s apart.")
bsfx(b, "sfx_boss_pumpdump_tantrum_stomp_tell",
     "Small angry stomping, rapid toy kick drum thumps with a squeaky rubber squeal, close-mic", d=1.0,
     trig=["bossPower.cast.midget.rings"], fb="ultCharge", notes="Tantrum Stomp (Midget), 0.85 s warning.")
bsfx(b, "sfx_boss_pumpdump_tantrum_stomp_fire",
     "Heavy stomp shockwave, deep punchy thud with a rumbling floor crack", d=0.8, pi=0.6, mx=3,
     trig=["bossPower.fire.midget.rings"], fb="ultWave", notes="×2 rings.")
bsfx(b, "sfx_boss_pumpdump_to_the_moon_tell",
     "Cartoon rocket riser, rising whistling engine whine building with a rumble, close-mic", d=1.5,
     trig=["bossPower.cast.midget.strike"], fb="lockBeep", notes="To the Moon (Midget), over the 1.4 s track.")
bsfx(b, "sfx_boss_pumpdump_to_the_moon_lock", "Single electronic ping, bright digital lock tone, short", d=0.5, pi=0.6, jit=0,
     trig=["bossPower.lock.midget.strike"], fb="lockBeep")
bsfx(b, "sfx_boss_pumpdump_to_the_moon_impact",
     "Phone crashing down from above, descending whistle into a crunchy plastic smash and a small explosion", d=1.2, pi=0.6,
     trig=["bossPower.fire.midget.strike"], fb="blastExplode")
bsfx(b, "sfx_boss_pumpdump_pig_rain_tell",
     "Chorus of cartoon pig squeals rising in pitch, excited oinking, close-mic", d=1.0,
     trig=["bossPower.cast.midget.barrage"], fb="blastCharge", notes="Pig Rain (Midget), 0.95 s warning per circle.")
bsfx(b, "sfx_boss_pumpdump_pig_rain_impact", "Cartoon pig landing, {v}, punchy transient, short", d=0.6, pi=0.6,
     v=["squishy thump with an oink", "bouncy splat with a squeal", "soft belly flop with a snort"],
     trig=["bossPower.fire.midget.barrage"], fb="pigOink", mx=4, jit=0.06, notes="×9 landings.")
bsfx(b, "sfx_boss_pumpdump_volley_pump",
     "Cash register ka-ching with a rising synth zap, bright and punchy, dry", d=1.0, pi=0.6,
     trig=["volley.obama"], notes="Pump & Dump volley (Obama, stage 3).")
bsfx(b, "sfx_boss_pumpdump_volley_moon",
     "Quick triple synth blaster burst rising in pitch, short, dry", d=0.8, pi=0.6,
     trig=["volley.midget"], notes="Moon Shot volley (Midget, stage 3).")
bsfx(b, "sfx_boss_pumpdump_partner_down",
     "Sad trombone wah-wah-wah-wahhh, comedic descending brass, dry", d=1.5, sp="2d", mx=1, jit=0,
     trig=["ko.partner"], notes="First of the duo falls (\"X is down!\"); his music layer drops out. + `sfx_opponent_ko`.")
cine(b, "phone", "Smartphone notification chime with a buzzing vibration, close-mic", fb="phoneBlip",
     notes="Shill and tantrum starts.")
cine(b, "candle", "Synth candle tick, {v}, short, dry", d=0.5, v=["bright rising blip", "plucky upward chirp"],
     fb="pumpCoin", notes="Every second candle, rate rising 0.8 → 1.5.")
cine(b, "crash", "Big descending synth dive into a heavy crashing smash of glass and metal", d=1.5,
     fb="pillarCrumble", notes="Shill burst.")
cine(b, "oink", "Cartoon pig oink, {v}, short, close-mic", d=0.6, v=["loud surprised snort", "squeaky grunting oink"],
     fb="pigOink", notes="Shill burst.")
cine(b, "hop", "Small springy hop, {v}, short, close-mic", d=0.5,
     v=["rubbery boing with a light thump", "quick bouncy spring with a shoe tap"],
     fb="pillarHit", notes="Tantrum hops, rate rising 0.12 each.")
bsfx(b, "sfx_boss_pumpdump_liquidation_pit_loop",
     f"Bubbling red liquid pit, steady thick bubbling with a faint pulsing alarm tone, {LOOP}", d=3.0, pi=0.3, loop=True,
     grp="world", prio=30, mx=3, gain=-10, jit=0, trig=["arenaShift.pool.pumpdump"], notes="Liquidation Pits (stage 2).")
bsfx(b, "sfx_boss_pumpdump_gas_vent_erupt",
     "Gas vent bursting, sharp pressurized hiss blast with a synthetic whoosh", d=1.2,
     grp="world", prio=65, mx=3, trig=["ventErupt.pumpdump"], fb="fireRoar", notes="Gas Fees vents (stage 3).")
bsfx(b, "sfx_boss_pumpdump_block_slide_loop",
     f"Heavy stone block sliding on a rail, steady low grinding hum with a soft mechanical whir, {LOOP}", d=3.0, pi=0.3,
     loop=True, grp="world", prio=30, mx=4, gain=-12, jit=0, scope="arena:void",
     trig=["arena.mover.moving"], notes="The 4 sliding blocks of the `exchange` layout, while `Pillar.moveTo` moves them.")

# ---------------- Broccoli Head ----------------
b = "broccoli"
boss_core(b, "broccoli",
          "Short lo-fi hip-hop hit, vinyl crackle, warm electric piano chord, punchy 808 kick and a long vape exhale whoosh",
          "Smoky riser, long bubbling inhale building with a rising filtered synth sweep and vinyl crackle",
          "Explosive smoke burst, huge exhale whoomp with a crunchy vegetable snap and a deep 808 boom",
          "Heavy landing, deep 808 thud with a crunchy leafy impact and a rumble",
          "Deflating fall, long wheezing exhale into a soggy vegetable flop and a final small puff")
bsfx(b, "sfx_boss_broccoli_floret_mortar_tell",
     "Mortar tube launches, quick series of hollow thoonk pops with a crunchy vegetable rattle, close-mic", d=1.0,
     trig=["bossPower.cast.broccoli.barrage"], fb="blastCharge", notes="Floret Mortar, 1.0 s warning per circle.")
bsfx(b, "sfx_boss_broccoli_floret_mortar_impact", "Vegetable splat landing, {v}, punchy transient, short", d=0.6, pi=0.6,
     v=["crunchy wet smack", "leafy crunch with a thud", "juicy splat with a crack"],
     trig=["bossPower.fire.broccoli.barrage"], fb="veggieCrunch", mx=4, jit=0.06, notes="×8 landings.")
bsfx(b, "sfx_boss_broccoli_hotbox_tell",
     "Long bubbling vape inhale, gurgling hiss rising, close-mic", d=1.0,
     trig=["bossPower.cast.broccoli.cloud"], fb="vapePuff", notes="Hotbox, 0.95 s warning; music low-passes (\"smoked out\").")
bsfx(b, "sfx_boss_broccoli_hotbox_fire",
     "Thick smoke cloud puffing out, heavy whooshing exhale with a soft hiss spreading", d=1.0,
     trig=["bossPower.fire.broccoli.cloud"], fb="vapePuff")
bsfx(b, "sfx_boss_broccoli_hotbox_loop",
     f"Thick smoke cloud lingering, steady low airy hiss with faint bubbling, {LOOP}", d=3.0, pi=0.3, loop=True,
     prio=60, mx=2, gain=-8, jit=0, trig=["bossPower.hazard.broccoli.cloud"], notes="For the cloud's 6 s life.")
bsfx(b, "sfx_boss_broccoli_big_exhale_tell",
     "Deep long inhale, rising sucking air with a gurgle, building, close-mic", d=1.0,
     trig=["bossPower.cast.broccoli.cone"], fb="blastCharge", notes="Big Exhale, 1.05 s warning.")
bsfx(b, "sfx_boss_broccoli_big_exhale_fire",
     "Massive exhale blast, huge rushing wind whoosh with a deep sub drop and a hiss", d=1.2, pi=0.6,
     trig=["bossPower.fire.broccoli.cone"], fb="blastCast", notes="Knockback 9; ducks music −4 dB.")
bsfx(b, "sfx_boss_broccoli_volley",
     "Donation alert ding, bright two-tone notification chime with a crunchy spray burst, dry", d=0.8, pi=0.6,
     trig=["volley.broccoli"], notes="Floret Spray (stage 3).")
cine(b, "inhale", "Long deep vape inhale, bubbling gurgle and a rising airy suck, close-mic", d=1.5, fb="vapePuff",
     notes="Vape start.")
cine(b, "exhale", "Huge vape exhale, thick billowing smoke whoosh with a soft hiss tail", d=1.5, fb="vapePuff",
     notes="Vape burst.")
cine(b, "crunch", "Vegetable crunch, {v}, punchy transient, short, close-mic", d=0.6,
     v=["big crisp broccoli bite snap", "juicy leafy crunch"], fb="veggieCrunch", notes="Vape burst.")
bsfx(b, "sfx_boss_broccoli_toxic_runoff_loop",
     f"Toxic sludge pool, steady bubbling gloopy liquid with an acidic fizz, {LOOP}", d=3.0, pi=0.3, loop=True,
     grp="world", prio=30, mx=3, gain=-10, jit=0, trig=["arenaShift.pool.broccoli"], notes="Toxic Runoff (stage 2).")
bsfx(b, "sfx_boss_broccoli_sewer_steam_erupt",
     "Sewer steam vent blasting, loud pressurized steam hiss burst with a metal grate rattle", d=1.2,
     grp="world", prio=65, mx=3, trig=["ventErupt.broccoli"], fb="fireRoar", notes="Sewer Steam (stage 3).")
