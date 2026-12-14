# ---------------- Player spells (shared by every wizard; 3D at the caster) ----------------
A = "Spells: Bolt impacts, Blast, Shield, Stun, Ultimate, clash, dodge"
P = dict(bus="sfx", grp="player", sp="3d", prio=75, scope="match")
LOOP = "constant level, no attack or tail, seamless loop"

# Bolt (cast and travel are per staff, below). Generic impact sets:
add("sfx_bolt_impact_wizard", "player_spells", A, **{**P, "mx": 6, "jit": 0.06}, d=0.5, pi=0.6,
    p="Small energy bolt hits a body, {v}, sharp punchy transient, very short",
    v=["bright zap with a soft thud", "crackling snap with a muffled thump",
       "fizzy pop with a cloth hit", "electric smack with a short sizzle"],
    trig=["impact.bolt.wizard"], fb="boltHit",
    notes="Staffs without their own impact (sproto, momentum, fighter) and boss skins.")
add("sfx_bolt_impact_cover", "player_spells", A, **{**P, "mx": 6, "jit": 0.06, "grp": "world", "prio": 55}, d=0.6, pi=0.6,
    p="Small energy bolt strikes a stone column, {v}, sharp transient, short gritty tail",
    v=["zap with a stone chip crack", "crackling snap and a pebble spray", "fizzy hit with a dull rock knock"],
    trig=["impact.bolt.pillar"], fb="pillarHit", notes="+ `sfx_cover_debris` at −6 dB.")
add("sfx_bolt_fizzle", "player_spells", A, **{**P, "mx": 4, "jit": 0.06, "grp": "world", "prio": 50}, d=0.5, pi=0.6,
    p="Small energy bolt splashes on stone ground, {v}, quick decay, close-mic",
    v=["soft fizzing sizzle", "crackling spark spatter", "short hissing pop"],
    trig=["impact.bolt.floor", "impact.bolt.wall"], fb="fizzle")
add("sfx_bolt_timeout", "player_spells", A, **{**P, "mx": 4, "jit": 0.05, "grp": "world", "prio": 45, "gain": -4}, d=0.5, pi=0.5,
    p="Small energy orb fizzles out in the air, {v}, fading quickly, close-mic",
    v=["soft descending sparkle puff", "airy fizz dying away"],
    trig=["projectile.timeout"], fb="fizzle",
    notes="Needs the sim `fizzle` translated in SimDriver.ts:308 (today it is dropped).")

# Blast
add("sfx_blast_windup", "player_spells", A, **{**P, "mx": 2}, d=0.5, pi=0.5,
    p="Arcane energy charging up, quick rising suction whoosh with crackling sparks, short swell, close-mic",
    trig=["castStart.blast"], fb="blastCharge", notes="0.16 s windup; stop on a cancelled windup.")
add("sfx_blast_cast", "player_spells", A, **{**P, "mx": 3}, d=1.0, pi=0.5,
    p="Heavy magic blast launched, {v}, strong punchy transient with a short roaring tail, close-mic",
    v=["deep whump with a crackling fireball whoosh", "thick bass thump with a hissing energy burst"],
    trig=["cast.blast"], fb="blastCast", notes="Object-skinned blasts play their skin launch instead.")
add("sfx_blast_travel_loop", "player_spells", A, **{**P, "mx": 4, "gain": -4, "jit": 0.04, "prio": 70}, d=3.0, pi=0.4, loop=True,
    p=f"Large ball of crackling magic energy flying, steady roaring rumble with fizzing sparks, {LOOP}",
    trig=["projectile.travel.blast"], notes="Per live blast, keyed by `netId`; plain orb blasts only.")
add("sfx_blast_explode", "player_spells", A, **{**P, "mx": 3, "jit": 0.06, "prio": 80}, d=1.5, pi=0.6,
    p="Magic blast explosion, {v}, huge punchy transient, short rumbling tail",
    v=["deep boom with sparkling crackles", "round bassy explosion with a fizzing burst",
       "big whumping blast with scattered crackling embers"],
    trig=["explosion"], fb="blastExplode",
    notes="Direct hit, shield-eaten and timed-out blasts. Ducks music −4 dB for 250 ms.")

# Shield
add("sfx_shield_up", "player_spells", A, **{**P, "mx": 2}, d=0.8, pi=0.5,
    p="Magic shield bubble snapping on, {v}, fast rising swell into a soft hum, close-mic",
    v=["crystalline glassy whoosh", "bright humming energy chime"],
    trig=["cast.shield", "shieldUp"], fb="shieldUp",
    notes="Bubble lasts 0.8 s, so no hold loop.")
add("sfx_shield_block", "player_spells", A, **{**P, "mx": 4, "jit": 0.05}, d=0.5, pi=0.6,
    p="Small energy bolt deflected off a magic shield, {v}, sharp transient, short ringing tail",
    v=["glassy ping with a crackle", "bright metallic tink with a fizz", "crisp crystal clang",
       "resonant glassy knock"],
    trig=["block.bolt"], fb="shieldBlock")
add("sfx_shield_block_heavy", "player_spells", A, **{**P, "mx": 3, "jit": 0.04}, d=0.8, pi=0.6,
    p="Heavy blast absorbed by a magic shield, {v}, strong transient, short humming ring",
    v=["deep glassy thud with a crackling burst", "bassy crystal boom with a wobble"],
    trig=["block.blast", "block.ultimate", "block.power"], fb="shieldBlock",
    notes="Blast splash, ult wave and boss powers (`spell` = 'power'). Also the \"break\" feel for a heavy hit.")
add("sfx_shield_block_beam", "player_spells", A, **{**P, "mx": 2}, d=0.6, pi=0.6,
    p="Energy beam deflected off a magic shield, sharp electric crackle against a ringing glassy surface, quick decay",
    trig=["block.stun"], fb="shieldBlock")
add("sfx_shield_perfect", "player_spells", A, **{**P, "mx": 2, "jit": 0, "prio": 85}, d=1.0, pi=0.6,
    p="Perfect parry, {v}, very bright crisp transient with a long shimmering ring, close-mic",
    v=["sword-like metallic ting with a crystal bell chord", "sharp glassy clang with a sparkling chime swell"],
    trig=["block.perfect"], fb="shieldPerfect", notes="Exact pitch; slow-mo and PERFECT! callout.")
add("sfx_shield_reflect", "player_spells", A, **{**P, "mx": 3}, d=0.6, pi=0.5,
    p="Energy projectile flung back, fast reversed whoosh with a rising sparkly zing, short, close-mic",
    trig=["block.perfect.reflect"], notes="Layer on the reflected projectile; its travel loop continues with the new owner.")
add("sfx_shield_expire", "player_spells", A, **{**P, "mx": 2, "gain": -4}, d=0.5, pi=0.5,
    p="Magic shield bubble fading out, soft descending glassy shimmer with a tiny pop, short",
    trig=["shield.expire"], notes="Edge-detect `shieldTime` reaching 0 (no event today).")

# Stun
add("sfx_stun_windup", "player_spells", A, **{**P, "mx": 2}, d=0.5, pi=0.5,
    p="Electric charge building, fast rising crackling buzz, short swell, close-mic",
    trig=["castStart.stun"], fb="stunCharge", notes="0.2 s windup; stop on cancel.")
add("sfx_stun_beam", "player_spells", A, **{**P, "mx": 2}, d=0.8, pi=0.5,
    p="Instant electric stun beam fired, {v}, sharp attack, short tail",
    v=["sharp crackling zap with a high whine", "buzzing lightning snap with a sizzle"],
    trig=["cast.stun"], fb="stunBeam")
add("sfx_stun_hit", "player_spells", A, **{**P, "mx": 2, "prio": 80}, d=0.8, pi=0.6,
    p="Electric stun hits a body, {v}, sharp crackle, short tail",
    v=["buzzing zap with a cartoon boing", "sizzling jolt with a twangy wobble"],
    trig=["stunned", "impact.stun.wizard"], fb="stunHit",
    notes="Also on `impact` stun-on-wizard so a stun-immune target is not silent. + `sfx_wizard_stunned`.")
add("sfx_stun_beam_end", "player_spells", A, **{**P, "mx": 2, "grp": "world", "prio": 50}, d=0.5, pi=0.6,
    p="Electric beam strikes a stone wall, crackling spark burst with a short gritty sizzle",
    trig=["beamEnd.miss"], notes="Needs the sim `beamEnd` translated (SimDriver.ts:351).")
add("sfx_stun_recover", "player_spells", A, **{**P, "mx": 2, "gain": -3}, d=0.5, pi=0.5,
    p="Shaking off a daze, quick rising sparkle with a soft whoosh, short, close-mic",
    trig=["stun.recover"], notes="Edge-detect `stunTime` reaching 0.")

# Ultimate
add("sfx_ult_windup", "player_spells", A, **{**P, "mx": 2, "prio": 85}, d=1.0, pi=0.5,
    p="Huge energy gathering, deep rising rumble with swirling wind and crackling power, building swell, close-mic",
    trig=["castStart.ultimate"], fb="ultCharge", notes="0.3 s windup; the release overlaps its tail. Stop on cancel.")
add("sfx_ult_release", "player_spells", A, **{**P, "mx": 2, "prio": 90}, d=1.5, pi=0.6,
    p="Massive magic shockwave released, deep booming slam into a roaring wind burst, big punchy transient, rumbling tail",
    trig=["cast.ultimate", "ultWave"], fb="ultWave",
    notes="Now 3D at the caster (enemy ult was 2D). Ducks music −4 dB.")
add("sfx_ult_wave_loop", "player_spells", A, **{**P, "mx": 2, "gain": -3, "prio": 80}, d=3.0, pi=0.4, loop=True,
    p=f"Ground shockwave rolling outward, steady low rumble with rushing wind and gravel scrape, {LOOP}",
    trig=["ultWave.travel"],
    notes="Panner at the wave front nearest the listener (`sim.world.spells.waves`); stop at 40 m.")
add("sfx_ult_wave_hit", "player_spells", A, **{**P, "mx": 2, "prio": 85}, d=0.8, pi=0.6,
    p="Shockwave slams into a body, {v}, heavy punchy transient, short",
    v=["deep whump with a rushing gust", "bassy thud with a crackling burst"],
    trig=["damage.ultimate"])
add("sfx_ult_ready", "player_spells", A, **{**P, "sp": "2d", "mx": 1, "jit": 0}, d=1.0, pi=0.6,
    p="Power ready alert, bright rising harp-like sparkle into a resonant chime, short ring, dry",
    trig=["ultReady.player"], fb="ultReady", notes="Local player(s) only.")
add("sfx_ult_not_charged", "player_spells", A, **{**P, "sp": "2d", "mx": 1}, d=0.5, pi=0.6,
    p="Failed power-up fizzle, short descending sputter with a dull click, dry close-mic",
    trig=["notCharged.player"], fb="noMana",
    notes="Needs the sim `notCharged` translated (SimDriver.ts:404).")

# Clash, dodge
add("sfx_spell_clash", "player_spells", A, **{**P, "mx": 3, "jit": 0.06, "grp": "world", "prio": 70}, d=0.8, pi=0.6,
    p="Two energy bolts collide in mid-air, {v}, sharp punchy transient, short sizzling tail",
    v=["crackling snap with a bright zing", "electric pop with a glassy ring",
       "fizzing burst with a tiny thunderclap"],
    trig=["clash"], fb="clash")
add("sfx_spell_clash_heavy", "player_spells", A, **{**P, "mx": 2, "grp": "world", "prio": 75}, d=1.0, pi=0.6,
    p="Two large magic blasts collide, deep booming crack with a crackling energy burst and a short ringing tail",
    trig=["clash.blast", "clash.ultimate"], fb="clash", notes="When either side is a blast or the ult wave.")
add("sfx_dodge_roll", "player_spells", A, **{**P, "mx": 3, "jit": 0.05}, d=0.6, pi=0.5,
    p="Quick dodge roll, {v}, short, close-mic",
    v=["fast cloth whoosh with a soft shuffle", "swishing robe swoosh with a light thump",
       "airy whoosh with a gravel scuff"],
    trig=["dodge"], fb="dodge", notes="Momentum Staff blinks play `sfx_staff_momentum_blink` instead.")
add("sfx_dodge_evade", "player_spells", A, **{**P, "mx": 3, "jit": 0.05}, d=0.5, pi=0.5,
    p="Projectile narrowly missing, {v}, quick pass-by, close-mic",
    v=["fast whizzing swish", "sharp airy zip"],
    trig=["dodgeEvade"], fb="dodge", notes="DODGE, EVADED and LOOKED AWAY callouts.")

# ---------------- Staffs ----------------
A = "Staffs: bolt cast, travel loop and impact"
T = dict(bus="sfx", grp="player", sp="3d", prio=72, scope="match")


def staff(sid, cast_p, cast_v, cast_d, travel_p, travel_d, impact_p=None, impact_v=None, impact_d=0.8,
          label="", cast_fb="boltCast", extra=""):
    add(f"sfx_staff_{sid}_cast", "staffs", A, **{**T, "mx": 6, "jit": 0.05}, d=cast_d, pi=0.5,
        p=cast_p, v=cast_v, trig=[f"cast.bolt.{sid}"], fb=cast_fb,
        notes=f"{label} Round-robin per shot.{extra}".strip())
    add(f"sfx_staff_{sid}_travel_loop", "staffs", A, **{**T, "mx": 8, "gain": -8, "jit": 0.04, "prio": 62},
        d=travel_d, pi=0.4, loop=True, p=f"{travel_p}, {LOOP}",
        trig=[f"projectile.travel.bolt.{sid}"],
        notes="Per live bolt (`p.caster.staff.id`), nearest 8; bolts live 1.4 s at 52 m/s.")
    if impact_p:
        add(f"sfx_staff_{sid}_impact", "staffs", A, **{**T, "mx": 4, "jit": 0.06, "prio": 75}, d=impact_d, pi=0.6,
            p=impact_p, v=impact_v, trig=[f"impact.bolt.{sid}.wizard"], fb="boltHit",
            notes="On a wizard; cover and floor use the generic sets.")


staff("sproto",
      "Small arcane energy bolt fired from a wooden staff, {v}, quick punchy attack, very short tail, close-mic",
      ["bright crystalline zap", "soft fizzy pew with a shimmer", "crisp sparkly chirp"], 0.6,
      "Small arcane energy bolt flying, steady bright fizzing hum with a light sparkly crackle", 2.5,
      label="Starter staff (arcane cyan).")
staff("momentum",
      "Fast wind-energy bolt fired, {v}, quick attack, short tail, close-mic",
      ["sharp airy whoosh with a zip", "swirling gust snap", "slicing breeze swish with a ping"], 0.6,
      "Fast wind-energy bolt flying, steady whistling airy whoosh with a light hiss", 2.5,
      label="Momentum Staff (whooshy).")
add("sfx_staff_momentum_blink", "staffs", A, **{**T, "mx": 2, "prio": 78}, d=0.8, pi=0.5,
    p="Instant teleport dash, {v}, sharp transient, short tail, close-mic",
    v=["fast sucking whoosh into a bright zap", "swooshing air rip with a crackle"],
    trig=["blink"], fb="dodge", notes="Replaces `sfx_dodge_roll` for the Blink Dash (the paired `dodge`).")
add("sfx_staff_momentum_trail_loop", "staffs", A, **{**T, "mx": 2, "gain": -6, "prio": 60}, d=2.0, pi=0.4, loop=True,
    p=f"Crackling energy trail, steady electric sizzle with a soft airy hiss, {LOOP}",
    trig=["blink.trail"], notes="Midpoint of `blinkFrom` → `pos`, 1.5 s then 300 ms fade.")
staff("moonward",
      "Large lunar energy orb launched, {v}, soft heavy attack, short ringing tail",
      ["deep glassy bell tone with a whoomp", "resonant crystal hum with a bassy swell",
       "mellow chime chord with a soft boom"], 1.0,
      "Large lunar energy orb flying, steady deep humming drone with soft shimmering chimes", 3.0,
      "Large lunar orb impact, {v}, heavy transient, ringing tail",
      ["deep glassy boom with a bell shimmer", "bassy crystal crash with sparkles"], 1.0,
      label="Moonward Staff, COOM Bolt (big moon orb, ×1.5 damage).")
staff("nobu",
      "Cartoon dog bark fused with a magic zap, {v}, punchy attack, short, close-mic",
      ["single sharp woof with a bright zap", "gruff bark with a crackling pop",
       "short yappy bark with a fizzy whoosh"], 0.6,
      "Energy bolt flying with a rough growling hum, steady low gritty buzz with a faint air whoosh", 2.5,
      "Heavy knockback hit, {v}, big punchy transient, short",
      ["deep thump with a short bark-like yelp", "meaty wallop with a whooshing shove"], 0.8,
      label="Nobu Staff, Bark Bolt (knockback 6).")
staff("fighters_might",
      "Heavy energy fist punch thrown, {v}, strong transient, short tail, close-mic",
      ["thick whooshing swing into a bassy thump", "powerful cloth whip with a deep punch",
       "slow heavy air push with a knuckle crack"], 0.8,
      "Heavy energy fist flying, steady low roaring whoosh", 3.0,
      "Heavy cartoon punch landing, {v}, big punchy transient, short",
      ["meaty smack with a deep thud", "crunchy wallop with a bass boom", "thick knuckle slam with a slap"], 0.8,
      label="Fighter's Might, Fist Bolt (×2 damage, slow).")
staff("alien_ray",
      "Sci-fi ray gun blast, {v}, sharp attack, short tail, close-mic",
      ["warbling laser zap with a rising whine", "wobbly synth beam pew",
       "thick buzzing ray burst with a ring-mod shimmer"], 0.8,
      "Sci-fi energy ray flying, steady warbling synth hum with a pulsing buzz", 3.0,
      "Sci-fi ray impact, {v}, sharp transient, short tail",
      ["crackling electric splat with a warble", "bubbling plasma burst with a zap"], 0.8,
      label="Alien Ray Staff (×3 damage, big ray).")
staff("shooter",
      "Small missile launched from a tube, {v}, strong transient, short tail, close-mic",
      ["sharp thump with a hissing rocket ignition", "punchy pop with a fiery whoosh",
       "metallic clunk with a roaring burst"], 0.8,
      "Small rocket flying, steady roaring thrust hiss with a light whistle", 3.0,
      "Small missile explosion, {v}, punchy transient, short debris tail",
      ["sharp bang with a metal shrapnel rattle", "crisp boom with a crackling burst"], 1.0,
      label="Shooter Staff (missile skin, ×5.25 damage).", cast_fb="gunshot",
      extra=" Also the `missile` object skin: `skinLaunch` missile plays this id, its travel and impact too.")
staff("fighter",
      "Rapid light energy shot, {v}, very short snappy attack, close-mic",
      ["crisp tiny pew", "quick bright tick-zap", "light snappy fizz pop"], 0.5,
      "Small fast energy shot flying, steady high thin hiss", 2.0,
      label="Fighter Staff (free fast bolts).")

# ---------------- Opponent feedback ----------------
A = "Opponent and hit feedback"
E = dict(bus="sfx", grp="enemy", sp="3d", prio=65, scope="match")
add("sfx_opponent_hurt", "opponent_and_projectiles", A, **{**E, "mx": 3, "jit": 0.06}, d=0.6, pi=0.6,
    p="Cartoon character takes a hit, {v}, punchy transient, short",
    v=["dull body thump with a crackle", "padded smack with a short whoosh",
       "muffled cloth hit with a tiny descending tone"],
    trig=["damage.opponent"], fb="hurt",
    notes="Non-vocal (no VO this pass). Skipped for amount 0; skipped for burn and fire (they have their own).")
add("sfx_opponent_ko", "opponent_and_projectiles", A, **{**E, "mx": 1, "prio": 90}, d=1.5, pi=0.5,
    p="Cartoon character knocked out, heavy body fall onto stone with a cloth flop and a descending whistle, short dust tail",
    trig=["ko.opponent", "ko.partner"],
    notes="Rival or boss partner down (duo: first to fall). Bosses' final KO uses `sfx_boss_<id>_death`.")
add("sfx_hit_confirm", "opponent_and_projectiles", A, bus="sfx", grp="player", sp="2d", prio=60, mx=3, jit=0.02,
    gain=-6, scope="match", d=0.5, pi=0.6,
    p="Hit confirm tick, {v}, very short crisp transient, dry",
    v=["bright metallic tink", "short glassy click", "crisp woodblock pop"],
    trig=["damage.byPlayer"], notes="2D to the attacker so hits read at range. Pitch up 4 % per hit in a 1 s combo.")
add("sfx_hit_immune", "opponent_and_projectiles", A, **{**E, "mx": 2, "prio": 60}, d=0.5, pi=0.6,
    p="Attack bouncing off an invulnerable target, hollow metallic clank with a dull ring, short, dry",
    trig=["damage.immune"], fb="shieldBlock", notes="`damage.amount === 0` (IMMUNE, evolving boss).")

# ---------------- Boss projectile skins ----------------
A = "Boss projectile skins: launch and travel"
K = dict(bus="sfx", grp="enemy", sp="3d", prio=64, scope="match", jit=0.04)


def skin(name, cid, launch_p, launch_v, launch_d, travel_p, travel_d, fb, note=""):
    add(f"sfx_skin_{cid}_launch", "opponent_and_projectiles", A, **{**K, "mx": 4}, d=launch_d, pi=0.5,
        p=launch_p, v=launch_v, trig=[f"skinLaunch.{name}"], fb=fb,
        notes=f"`skinLaunch` skin `{name}` (de-duplicated within 35 ms). {note}".strip())
    add(f"sfx_skin_{cid}_travel_loop", "opponent_and_projectiles", A, **{**K, "mx": 6, "gain": -8, "prio": 58},
        d=travel_d, pi=0.4, loop=True, p=f"{travel_p}, {LOOP}",
        trig=[f"projectile.travel.skin.{name}"], notes="Per live projectile by `p.skin`.")


skin("rugRoll", "rugroll", "Rolled-up rug thrown, {v}, quick attack, short, close-mic",
     ["heavy fabric whoosh with a soft thump", "thick cloth swish with a woolly flap"], 0.6,
     "Rolled carpet tumbling through the air, steady rhythmic fabric whoosh with soft flapping", 2.5,
     "rugWhoosh", "Sahil bolt; Bazaar Rain.")
skin("carpet", "carpet", "Large rug flung open, big fabric snap and billowing whoosh, strong attack, short tail, close-mic",
     None, 1.0, "Large carpet flying, steady flapping cloth flutter with rushing wind", 3.0,
     "rugWhoosh", "Sahil blast; Carpet Sweep and Magic Carpet Drop.")
skin("phone", "phone", "Smartphone thrown, {v}, short, close-mic",
     ["quick electronic blip with a plastic whoosh", "bright notification chirp with a swish"], 0.5,
     "Smartphone spinning through the air, steady buzzing vibration with a faint ringtone warble", 2.5,
     "phoneBlip", "Pump & Dump bolt; Shill Calls seekers; To the Moon.")
skin("pig", "pig", "Cartoon pig launched, {v}, short, close-mic",
     ["surprised oink with a whoosh", "squeaky snort with a springy boing"], 1.0,
     "Cartoon pig flying, steady rushing wind with a sustained high squeal", 3.0,
     "pigOink", "Pump & Dump blast; Pig Rain.")
add("sfx_skin_pig_impact", "opponent_and_projectiles", A, **{**K, "mx": 3}, d=0.8, pi=0.6,
    p="Cartoon pig hits the ground, {v}, punchy transient, short",
    v=["squishy thud with a squeal", "soft splat with a grunting oink"],
    trig=["skin.pig.ended"], fb="pigOink", notes="`ProjectileSkins.ended` (the pig's puff), layered on the explosion.")
skin("floret", "floret", "Broccoli floret flicked, {v}, short, close-mic",
     ["crisp vegetable crunch with a pop", "snappy leafy snap with a whoosh"], 0.5,
     "Small vegetable spinning through the air, steady leafy whirr with a soft rustle", 2.5,
     "veggieCrunch", "Broccoli Head bolt; Floret Mortar.")
skin("broccoli", "broccoli", "Whole broccoli head hurled, big crunchy vegetable snap with a heavy whoosh, strong attack, short, close-mic",
     None, 1.0, "Large vegetable tumbling through the air, steady low whooshing rotation with a leafy rustle", 3.0,
     "veggieCrunch", "Broccoli Head blast.")
skin("bullet", "bullet", "Cartoon pistol shot, {v}, sharp transient, short tail",
     ["crisp snappy crack", "punchy bang with a metallic click", "tight pop with a short echo"], 0.5,
     "Bullet whizzing past, steady high whistling whine", 2.0,
     "gunshot", "Glowie bolt; Burst Fire / Full Auto shots; Suppressing Fire.")
skin("grenade", "grenade", "Grenade lobbed, {v}, short, close-mic",
     ["hollow launcher thunk with a metal rattle", "soft pop with a spinning whoosh"], 0.6,
     "Metal grenade tumbling through the air, steady spinning whir with a faint metallic rattle", 2.5,
     "grenadeThump", "Glowie blast; Drone Strike; Flashbang.")
skin("hellfire", "hellfire", "Fireball hurled, {v}, strong attack, short, close-mic",
     ["roaring flame whoosh with a crackle", "hissing fire burst with a deep whump"], 0.6,
     "Fireball flying, steady roaring flame with crackling embers", 2.5,
     "fireRoar", "Tinubu bolt; Meteor Rain.")
skin("skull", "skull", "Flaming skull launched, deep fire roar with an eerie rising wail and a bony rattle, strong attack, short tail, close-mic",
     None, 1.0, "Flaming skull flying, steady low fire roar with a ghostly moaning whistle", 3.0,
     "fireRoar", "Tinubu blast; Infection seekers.")

legacy("boltCast", "sfx_staff_sproto_cast", "sfx_staff_momentum_cast", "sfx_staff_moonward_cast",
       "sfx_staff_nobu_cast", "sfx_staff_fighters_might_cast", "sfx_staff_alien_ray_cast",
       "sfx_staff_fighter_cast")
legacy("boltHit", "sfx_bolt_impact_wizard")
legacy("fizzle", "sfx_bolt_fizzle", "sfx_bolt_timeout")
legacy("blastCharge", "sfx_blast_windup")
legacy("blastCast", "sfx_blast_cast")
legacy("blastExplode", "sfx_blast_explode")
legacy("shieldUp", "sfx_shield_up")
legacy("shieldBlock", "sfx_shield_block", "sfx_shield_block_heavy", "sfx_shield_block_beam")
legacy("shieldPerfect", "sfx_shield_perfect")
legacy("stunCharge", "sfx_stun_windup")
legacy("stunBeam", "sfx_stun_beam")
legacy("stunHit", "sfx_stun_hit")
legacy("ultReady", "sfx_ult_ready")
legacy("ultCharge", "sfx_ult_windup")
legacy("ultWave", "sfx_ult_release")
legacy("clash", "sfx_spell_clash", "sfx_spell_clash_heavy")
legacy("dodge", "sfx_dodge_roll")
legacy("gunshot", "sfx_skin_bullet_launch", "sfx_staff_shooter_cast")
legacy("grenadeThump", "sfx_skin_grenade_launch")
legacy("rugWhoosh", "sfx_skin_rugroll_launch", "sfx_skin_carpet_launch")
legacy("phoneBlip", "sfx_skin_phone_launch")
legacy("pigOink", "sfx_skin_pig_launch")
legacy("veggieCrunch", "sfx_skin_floret_launch", "sfx_skin_broccoli_launch")
legacy("fireRoar", "sfx_skin_hellfire_launch", "sfx_skin_skull_launch")
