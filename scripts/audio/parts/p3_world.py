# ---------------- Wizard movement and state ----------------
A = "Wizard movement and state"
W = dict(bus="sfx", grp="player", sp="3d", prio=70, scope="match")
LOOP = "constant level, no attack or tail, seamless loop"

add("sfx_wizard_footstep_stone", "wizard_movement", A, **{**W, "mx": 4, "jit": 0.06, "gain": -8, "prio": 45}, d=0.5, pi=0.5,
    p="Single footstep on stone, {v}, short, close-mic",
    v=["soft leather boot tap", "light scuff with grit", "firm heel click", "padded step with a sandy scrape",
       "quick toe tap", "slightly heavier stomp with a robe swish"],
    trig=["footstep.stone"],
    notes="Needs a step hook (`Animator.phase` / `WizardVisual.stepPhase` crossings). Themes moonlit, city, volcano.")
add("sfx_wizard_footstep_sand", "wizard_movement", A, **{**W, "mx": 4, "jit": 0.06, "gain": -8, "prio": 45, "scope": "arena:desert"}, d=0.5, pi=0.5,
    p="Single footstep on dry sand, {v}, short, close-mic",
    v=["soft crunchy squish", "light gritty shuffle", "firm sandy thud", "quick sandy scuff"],
    trig=["footstep.sand"], notes="Desert (Grand Bazaar).")
add("sfx_wizard_footstep_tile", "wizard_movement", A, **{**W, "mx": 4, "jit": 0.06, "gain": -8, "prio": 45, "scope": "arena:office"}, d=0.5, pi=0.5,
    p="Single footstep on a hard office floor, {v}, short, close-mic",
    v=["crisp shoe tap on tile", "soft thud on thin carpet", "squeaky sole tap", "firm heel click on linoleum"],
    trig=["footstep.tile"], notes="Office.")
add("sfx_wizard_footstep_metal", "wizard_movement", A, **{**W, "mx": 4, "jit": 0.06, "gain": -8, "prio": 45, "scope": "arena:void"}, d=0.5, pi=0.5,
    p="Single footstep on a hollow resonant metal panel, {v}, short, close-mic",
    v=["soft clang", "light ringing tap", "dull hollow thunk", "bright tinny step"],
    trig=["footstep.metal"], notes="Blockchain Void floating platform.")
add("sfx_wizard_jump", "wizard_movement", A, **{**W, "mx": 2, "jit": 0.05}, d=0.5, pi=0.5,
    p="Quick jump takeoff, {v}, short, close-mic",
    v=["light cloth whoosh with a foot push", "springy robe swish", "airy hop with a soft scuff"],
    trig=["jump"], fb="dodge", notes="Also leaping off the carpet.")
add("sfx_wizard_land_light", "wizard_movement", A, **{**W, "mx": 2, "jit": 0.06}, d=0.5, pi=0.5,
    p="Light landing on stone, {v}, short, close-mic",
    v=["soft double foot thud", "padded tap with a robe flap", "quick gritty scuff"],
    trig=["land.light"], fb="pillarHit", notes="`land.speed` ≤ 10 m/s; gain scales with speed.")
add("sfx_wizard_land_heavy", "wizard_movement", A, **{**W, "mx": 2, "jit": 0.05}, d=0.8, pi=0.6,
    p="Heavy landing on stone, {v}, punchy transient, short dust tail",
    v=["deep thud with a gravel spray", "weighty stomp with a cloth whump"],
    trig=["land.heavy"], fb="pillarHit", notes="`land.speed` > 10 m/s, + `sfx_cover_debris`.")
add("sfx_wizard_hurt", "wizard_movement", A, **{**W, "sp": "2d", "mx": 3, "jit": 0.06, "prio": 78}, d=0.6, pi=0.6,
    p="Cartoon character takes a hit, {v}, punchy transient, short, close-mic",
    v=["soft body thump with a quick descending boing", "padded smack with a cloth flap",
       "muffled thud with a short warble drop"],
    trig=["damage.player"], fb="hurt",
    notes="Local player, 2D. Non-vocal. Skipped for amount 0 (→ `sfx_hit_immune`), fire and scorch (→ burn).")
add("sfx_wizard_hurt_dot", "wizard_movement", A, **{**W, "sp": "2d", "mx": 2, "jit": 0.05, "gain": -4}, d=0.5, pi=0.5,
    p="Damage-over-time tick, {v}, short, close-mic",
    v=["quick hissing sizzle", "bubbly acidic fizz"],
    trig=["damage.player.toxic", "damage.player.pool", "damage.player.vent", "damage.player.trail"], fb="fireBurn",
    notes="Hazard ticks instead of the full hurt thump.")
add("sfx_wizard_ko", "wizard_movement", A, **{**W, "sp": "2d", "mx": 1, "prio": 95}, d=1.5, pi=0.5,
    p="Cartoon character knocked out, heavy body collapse onto stone with a long descending slide whistle and a soft dust thump",
    trig=["ko.player"], notes="Local player KO; + `sting_ko_hit` when it ends the round.")
add("sfx_wizard_low_health_loop", "wizard_movement", A, **{**W, "sp": "2d", "mx": 1, "jit": 0, "gain": -6, "prio": 70}, d=3.0, pi=0.4, loop=True,
    p=f"Slow heavy heartbeat, deep muffled double thump, steady rhythm, {LOOP}",
    trig=["player.lowHealth.enter"],
    notes="On below 0.30 HP, off above 0.40 / KO / round end; music low-passes to 1.2 kHz with it.")
add("sfx_wizard_stunned", "wizard_movement", A, **{**W, "mx": 2}, d=1.0, pi=0.5,
    p="Cartoon dizziness, tiny twinkling bells circling with a wobbly warble, short, close-mic",
    trig=["stunned", "blinded"], fb="stunHit", notes="Layer under `sfx_stun_hit`; the flashbang blind too.")
add("sfx_wizard_burn", "wizard_movement", A, **{**W, "mx": 2, "jit": 0.06}, d=0.6, pi=0.5,
    p="Fire scorching, {v}, short, close-mic",
    v=["quick crackling flare with a hiss", "sizzling flame lick", "popping ember burst"],
    trig=["burn", "damage.scorch"], fb="fireBurn", notes="Fire ring, lava; Hellfire Breath scorch at −6 dB.")
add("sfx_wizard_no_mana", "wizard_movement", A, **{**W, "sp": "2d", "mx": 1, "jit": 0}, d=0.5, pi=0.6,
    p="Empty magic sputter, short dry fizzle with a hollow click, dry close-mic",
    trig=["noMana.player"], fb="noMana", notes="Rate-limited to once per 0.6 s.")

# ---------------- Reward spells ----------------
A = "Reward spells (gauntlet)"
R = dict(bus="sfx", grp="player", sp="3d", prio=78, scope="match")
add("sfx_reward_carpet_summon", "reward_spells", A, **{**R, "mx": 2}, d=1.2, pi=0.5,
    p="Magic carpet unrolling and lifting off, quick fabric snap into a rising airy whoosh with a sparkle, close-mic",
    trig=["rewardCast.carpet"], fb="carpetWhoosh")
add("sfx_reward_carpet_ride_loop", "reward_spells", A, **{**R, "mx": 2, "gain": -6}, d=3.0, pi=0.4, loop=True,
    p=f"Flying carpet ride, steady soft cloth flutter with a gentle rushing wind, {LOOP}",
    trig=["carpet.flying"], notes="While `wizard.flying`; pitch follows speed.")
add("sfx_reward_carpet_ram", "reward_spells", A, **{**R, "mx": 2, "prio": 82}, d=0.8, pi=0.6,
    p="Flying carpet rams into a body, {v}, heavy punchy transient, short",
    v=["thick fabric whump with a body thud", "heavy cloth slam with a whoosh"],
    trig=["carpetRam"], fb="pillarHit")
add("sfx_reward_carpet_land", "reward_spells", A, **{**R, "mx": 2}, d=0.6, pi=0.5,
    p="Carpet settling on stone, soft fabric flop with a light thud, short",
    trig=["rewardEnd.carpet"], fb="pillarHit")
add("sfx_reward_pump_start", "reward_spells", A, **{**R, "mx": 1}, d=1.5, pi=0.5,
    p="Power boost activating, rapid cascade of jingling coins into a rising synth swell and a punchy bass hit",
    trig=["rewardCast.pump"], fb="pumpCoin")
add("sfx_reward_pump_end", "reward_spells", A, **{**R, "mx": 1, "gain": -3}, d=0.8, pi=0.5,
    p="Power boost wearing off, descending deflating synth tone with a couple of falling coin clinks, short",
    trig=["pump.end"], notes="Edge-detect `pumpTime` reaching 0 (no event today).")
add("sfx_reward_vape_drop", "reward_spells", A, **{**R, "mx": 2}, d=1.2, pi=0.4,
    p="Large smoke cloud released, thick puffing exhale whoosh with a soft hiss spreading out",
    trig=["rewardCast.vape"], fb="vapePuff")
add("sfx_reward_vape_cloud_loop", "reward_spells", A, **{**R, "mx": 2, "gain": -8, "grp": "world", "prio": 50}, d=4.0, pi=0.3, loop=True,
    p=f"Drifting smoke cloud, steady soft airy hiss with gentle bubbling, {LOOP}",
    trig=["vape.cloud"], notes="At the cloud's centre for its 6 s; ends on `rewardEnd.vape`.")
add("sfx_reward_vape_heal_tick", "reward_spells", A, **{**R, "sp": "2d", "mx": 2, "jit": 0.02, "gain": -6}, d=0.5, pi=0.6,
    p="Healing tick, {v}, very short, dry",
    v=["soft bubbly chime", "gentle warm sparkle ping"],
    trig=["rewardHeal"], notes="Was silent.")
add("sfx_reward_lockon_on", "reward_spells", A, **{**R, "sp": "2d", "mx": 1, "jit": 0}, d=1.0, pi=0.6,
    p="Target lock-on engaged, quick electronic triple beep rising into a steady confirm tone, dry",
    trig=["rewardCast.lockon"], fb="lockBeep")
add("sfx_reward_lockon_beep", "reward_spells", A, **{**R, "mx": 3, "jit": 0}, d=0.5, pi=0.6,
    p="Homing tracker beep, {v}, very short, dry",
    v=["crisp high electronic blip", "short bright digital chirp"],
    trig=["cast.bolt.lockon"], fb="lockBeep", notes="Layered on each homing bolt while Lock-On is active.")
add("sfx_reward_lockon_end", "reward_spells", A, **{**R, "sp": "2d", "mx": 1, "jit": 0}, d=0.6, pi=0.6,
    p="Targeting system powering down, descending electronic blip with a soft click, short, dry",
    trig=["lockon.end"], notes="Edge-detect `lockTime` reaching 0.")
add("sfx_reward_breath_start", "reward_spells", A, **{**R, "mx": 1}, d=1.0, pi=0.5,
    p="Fire breath ignition, deep inhale whoosh bursting into a roaring flame, strong attack, close-mic",
    trig=["rewardCast.breath"], fb="breathRoar")
add("sfx_reward_breath_loop", "reward_spells", A, **{**R, "mx": 1, "gain": -3}, d=2.5, pi=0.4, loop=True,
    p=f"Fire breath stream, steady roaring flamethrower blast with crackling, {LOOP}",
    trig=["breath.channel"], notes="For the 2 s channel (`breathTime`).")
add("sfx_reward_breath_end", "reward_spells", A, **{**R, "mx": 1}, d=0.8, pi=0.5,
    p="Fire breath stopping, roaring flame cutting off into a smoky hiss and a few crackles, short tail",
    trig=["rewardEnd.breath"])

# ---------------- Arena ----------------
A = "Arena: cover, fire ring, pickups, shifts"
X = dict(bus="sfx", grp="world", sp="3d", prio=50, scope="match")
add("sfx_cover_hit", "arena", A, **{**X, "mx": 4, "jit": 0.06}, d=0.6, pi=0.6,
    p="Stone column struck, {v}, punchy transient, short",
    v=["dull rock knock with chips", "gritty crack with dust", "heavy stone thud", "sharp chip with a pebble rattle"],
    trig=["pillarHit"], fb="pillarHit", notes="Any source: blast, wave, power (was bolt only).")
add("sfx_cover_crumble", "arena", A, **{**X, "mx": 2, "prio": 60}, d=1.5, pi=0.6,
    p="Stone column collapsing, {v}, big crash, rumbling tail",
    v=["cracking rocks tumbling to the floor", "heavy stone blocks crumbling with dust"],
    trig=["pillarBreak"], fb="pillarCrumble")
add("sfx_cover_glass_shatter", "arena", A, **{**X, "mx": 2, "prio": 60}, d=1.2, pi=0.6,
    p="Glass panel shattering, {v}, sharp crash, tinkling tail",
    v=["bright crash with tinkling shards", "heavy glass burst with scattering pieces"],
    trig=["pillarBreak.glass"], fb="pillarCrumble", notes="Office partitions and see-through cover.")
add("sfx_cover_debris", "arena", A, **{**X, "mx": 3, "jit": 0.06, "gain": -6, "prio": 40}, d=0.6, pi=0.5,
    p="Small stone debris settling, {v}, short, close-mic",
    v=["light pebble patter", "gritty gravel trickle", "a few rock chips bouncing"],
    trig=["pillarHit.debris", "pillarBreak.tail"], notes="200 ms after the hit or crumble.")
add("sfx_fire_ring_loop", "arena", A, **{**X, "mx": 2, "gain": -3, "jit": 0, "prio": 35}, d=4.0, pi=0.3, loop=True,
    p=f"Wall of fire burning, steady roaring flames with dense crackling, {LOOP}",
    trig=["match.start", "fireRing.radius"], fb="fireLoop",
    notes="Positional: 2 voices at the ring points nearest the listener; louder and brighter as `fireRadius` shrinks. Off in menus.")
add("sfx_fire_ring_close", "arena", A, **{**X, "sp": "2d", "mx": 1, "prio": 70}, d=2.0, pi=0.5,
    p="Ring of fire surging inward, big rising flame whoosh with a deep roaring swell",
    trig=["suddenDeath", "fightCap", "arenaShift.ring"], notes="With the sudden-death / fight-cap stinger.")
add("sfx_brazier_loop", "arena", A, **{**X, "mx": 4, "gain": -10, "jit": 0, "prio": 30}, d=3.0, pi=0.3, loop=True,
    p=f"Small brazier fire, steady gentle crackling flames with soft pops, {LOOP}",
    trig=["arena.brazier"], notes="The 4 braziers nearest the listener of the 10; random start offset each.")
add("sfx_lifepack_spawn", "arena", A, **{**X, "mx": 2, "jit": 0, "prio": 60}, d=1.0, pi=0.5,
    p="Healing item appears, soft warm chime with a gentle rising sparkle",
    trig=["lifePackSpawn"], fb="lifePackSpawn")
add("sfx_lifepack_pickup", "arena", A, **{**X, "sp": "2d", "mx": 1, "jit": 0, "prio": 75}, d=1.0, pi=0.5,
    p="Healing pickup, bright warm ascending chime with a soft bubbly swell",
    trig=["lifePackPickup"], fb="lifePackPickup")
add("sfx_lifepack_expire", "arena", A, **{**X, "mx": 2, "gain": -3}, d=0.6, pi=0.5,
    p="Item fading away, soft descending sparkle with a tiny pop",
    trig=["lifePackExpire"], fb="ticketExpire")
add("sfx_ticket_spawn", "arena", A, **{**X, "mx": 3, "prio": 55}, d=1.0, pi=0.5,
    p="Golden pickup appears, bright shimmering bell sparkle with a paper flutter",
    trig=["ticketSpawn"], fb="ticketSpawn")
add("sfx_ticket_hover_loop", "arena", A, **{**X, "mx": 3, "gain": -12, "jit": 0, "prio": 30}, d=2.5, pi=0.3, loop=True,
    p=f"Hovering golden pickup, steady soft twinkling shimmer with a faint paper flutter, {LOOP}",
    trig=["ticket.alive"], notes="Per live ticket, keyed by ticket `id`.")
add("sfx_ticket_pickup", "arena", A, **{**X, "mx": 2, "jit": 0, "prio": 70}, d=1.0, pi=0.6,
    p="Golden pickup collected, crisp paper snap into a bright cascading coin and bell jingle",
    trig=["ticketPickup"], fb="ticketPickup", notes="2D for the local player, 3D for the opponent.")
add("sfx_ticket_expire", "arena", A, **{**X, "mx": 2, "gain": -3}, d=0.6, pi=0.5,
    p="Pickup vanishing, quick descending sparkle with a soft paper crumple",
    trig=["ticketExpire"], fb="ticketExpire", notes="`reason: 'fire'` adds `sfx_wizard_burn` at −8 dB.")
add("sfx_mana_boost_end", "arena", A, **{**X, "sp": "2d", "mx": 1, "jit": 0, "prio": 55}, d=0.8, pi=0.5,
    p="Power boost fading, soft descending shimmer winding down, short",
    trig=["manaBoostEnd.player"], fb="ticketExpire")
add("sfx_phase_potion", "arena", A, **{**X, "sp": "2d", "mx": 1, "jit": 0, "prio": 70}, d=1.2, pi=0.5,
    p="Drinking a healing potion, quick glass bottle gulp with a bubbly rising sparkle",
    trig=["phasePotion.player"], fb="lifePackPickup", notes="After the transformation's resume.")
add("sfx_arena_shift_rumble", "arena", A, **{**X, "sp": "2d", "mx": 1, "prio": 70}, d=2.5, pi=0.4,
    p="Arena floor shifting, deep earthquake rumble with grinding stone and debris, swelling then settling",
    trig=["arenaShift"], fb="ultWave", notes="+ the boss's pool / vent layer starting.")
add("sfx_vent_warn", "arena", A, **{**X, "mx": 3, "prio": 65}, d=1.0, pi=0.5,
    p="Steam vent about to blow, {v}, rising, close",
    v=["building pressurized hiss with gurgling", "rising rumbling hiss with a whistle"],
    trig=["ventWarn"], fb="stunCharge", notes="Generic; bosses override the eruption flavour.")
add("sfx_vent_erupt", "arena", A, **{**X, "mx": 3, "prio": 65}, d=1.2, pi=0.5,
    p="Vent erupting, {v}, strong attack, short tail",
    v=["powerful steam blast with a roar", "explosive gush of hot air and rocks"],
    trig=["ventErupt"], fb="fireRoar", notes="Fallback for a boss without its own vent erupt.")
add("sfx_spring_heal", "arena", A, **{**X, "sp": "2d", "mx": 1, "jit": 0.02, "gain": -4}, d=0.5, pi=0.6,
    p="Healing spring tick, {v}, short, dry",
    v=["soft watery chime", "bubbly bright sparkle"],
    trig=["springHeal.player"], fb="lifePackPickup")
add("sfx_spring_loop", "arena", A, **{**X, "mx": 1, "gain": -10, "jit": 0, "prio": 30}, d=3.0, pi=0.3, loop=True,
    p=f"Bubbling healing spring, steady gentle water burble with soft chimes, {LOOP}",
    trig=["arenaShift.spring"], notes="At the spring from stage 2 (Oasis, Airdrop, Fire Hydrant, Water Cooler, Hot Spring).")
add("sfx_hazard_pool_loop", "arena", A, **{**X, "mx": 3, "gain": -10, "jit": 0, "prio": 30}, d=3.0, pi=0.3, loop=True,
    p=f"Bubbling hazard pool, steady thick bubbling liquid with occasional pops, {LOOP}",
    trig=["arenaShift.pool"], notes="Fallback for a boss without its own pool loop; nearest 3 pools.")

# ---------------- Ambience ----------------
A = "Ambience beds"
B = dict(bus="ambience", grp=None, sp="2d", prio=30, mx=1, jit=0, kind="ambience", d=24.0, pi=0.3, loop=True)
add("amb_moonlit", "ambience", A, **B, scope="arena:moonlit",
    p="Night ambience in open stone ruins, soft wind through ruined columns, distant crickets, an occasional faint owl hoot, quiet hollow stone resonance, calm and spacious, seamless loop",
    trig=["arena.theme.moonlit"], fb="fireLoop",
    notes="Quick Duel, Online, Versus, Practice and the menus' attract duel (−6 dB in menus).")
add("amb_desert", "ambience", A, **B, scope="arena:desert",
    p="Desert marketplace ambience at dusk, warm wind with drifting sand hiss, cloth awnings flapping, soft wind chimes, distant market murmur, seamless loop",
    trig=["arena.theme.desert"], fb="fireLoop", notes="Sahil, Grand Bazaar.")
add("amb_void", "ambience", A, **B, scope="arena:void",
    p="Deep space ambience, slow evolving low drone, sparse soft digital data blips, faint chain clinks, airy shimmering hum, seamless loop",
    trig=["arena.theme.void"], fb="fireLoop", notes="Pump & Dump, Blockchain Void.")
add("amb_city", "ambience", A, **B, scope="arena:city",
    p="City intersection ambience at sunset, distant freeway traffic, neon sign buzz, palm leaves rustling, a far siren, crosswalk chirps, seamless loop",
    trig=["arena.theme.city"], fb="fireLoop", notes="Broccoli Head, Los Angeles.")
add("amb_office", "ambience", A, **B, scope="arena:office",
    p="Indoor office ambience, steady fluorescent light hum, air conditioning, distant ringing phones, keyboard clatter, copier whirr, dry reflective room, seamless loop",
    trig=["arena.theme.office"], fb="fireLoop", notes="Glowie, Government Office.")
add("amb_volcano", "ambience", A, **B, scope="arena:volcano",
    p="Volcanic caldera ambience, deep lava rumble, popping magma bubbles, hissing ash, distant eruptions, seamless loop",
    trig=["arena.theme.volcano"], fb="fireLoop", notes="Tinubu, Hellfire Caldera.")

# ---------------- Music (generated separately; no prompts here) ----------------
A = "Music loops (generated separately)"
music("mus_menu", A, bpm=96, bars=28, scope="boot", fb="musicMenu",
      trig=["director.menu", "director.story", "director.results"], notes="Title, menus, story, results, reveal (ducked).")
music("mus_duel_moonlit", A, bpm=132, bars=48, scope="match", fb="musicBattle",
      trig=["director.combat"], notes="Quick Duel, Online, Versus, Practice. Final round / sudden death add the urgency overlay.")
for bid, bpm, bars, label in [("sahil", 120, 36, "Sahil"), ("pumpdump", 128, 36, "Pump & Dump Duo"),
                              ("broccoli", 140, 40, "Broccoli Head"), ("agent", 120, 36, "Glowie"),
                              ("tinubu", 100, 30, "Tinubu")]:
    music(f"mus_boss_{bid}_base", A, bpm=bpm, bars=bars, scope=f"boss:{bid}", fb="musicBattle",
          trig=["director.prefight", "director.boss_p1"], notes=f"{label}: boss card (stripped) and stage 1.")
    music(f"mus_boss_{bid}_intense", A, bpm=bpm, bars=bars, scope=f"boss:{bid}", fb="musicBattle",
          trig=["director.boss_p2", "director.boss_p3"],
          notes=f"{label}: stages 2 and 3, crossfaded on the cinematic's `resume` beat at the bar line.")

legacy("hurt", "sfx_wizard_hurt", "sfx_opponent_hurt")
legacy("noMana", "sfx_wizard_no_mana")
legacy("pillarHit", "sfx_cover_hit", "sfx_bolt_impact_cover", "sfx_wizard_land_light")
legacy("pillarCrumble", "sfx_cover_crumble", "sfx_cover_glass_shatter")
legacy("fireBurn", "sfx_wizard_burn")
legacy("fireLoop", "sfx_fire_ring_loop", "amb_moonlit", "amb_desert", "amb_void", "amb_city", "amb_office", "amb_volcano")
legacy("ticketSpawn", "sfx_ticket_spawn")
legacy("ticketPickup", "sfx_ticket_pickup")
legacy("ticketExpire", "sfx_ticket_expire", "sfx_lifepack_expire", "sfx_mana_boost_end")
legacy("lifePackSpawn", "sfx_lifepack_spawn")
legacy("lifePackPickup", "sfx_lifepack_pickup", "sfx_phase_potion", "sfx_spring_heal")
legacy("carpetWhoosh", "sfx_reward_carpet_summon")
legacy("pumpCoin", "sfx_reward_pump_start")
legacy("vapePuff", "sfx_reward_vape_drop")
legacy("lockBeep", "sfx_reward_lockon_on", "sfx_reward_lockon_beep")
legacy("breathRoar", "sfx_reward_breath_start")
legacy("musicMenu", "mus_menu")
legacy("musicBattle", "mus_duel_moonlit", "mus_boss_*_base", "mus_boss_*_intense")
