# ---------------- Additions for SOUND_ARCHITECTURE.md hooks ----------------
add("sfx_bolt_flyby", "opponent_and_projectiles", "Opponent and hit feedback",
    bus="sfx", grp="enemy", sp="3d", prio=62, mx=2, jit=0.06, scope="match", d=0.6, pi=0.5,
    p="Small energy projectile flying past close by, {v}, quick doppler pass-by, close-mic",
    v=["whooshing zip with a fizzing tail", "bright sizzling swish", "airy buzzing whizz"],
    trig=["projectile.flyby"],
    notes="An enemy projectile's closest pass within 2.5 m of the listener that does not hit (HRTF). Once per projectile.")

PULSE = "Music-grid pulse in stage 3: one hit on every bar downbeat at −12 dB (SOUND_ARCHITECTURE §7.3)."
for bid, prompt in [
        ("sahil", "Single deep darbuka drum hit with a short frame drum ring, tight, dry"),
        ("pumpdump", "Single punchy electronic kick drum with a short pumping sub tail, tight, dry"),
        ("broccoli", "Single distorted 808 kick with a short cowbell tick, tight, dry"),
        ("agent", "Single muffled heartbeat-like kick drum, deep and tight, dry"),
        ("tinubu", "Single low talking drum hit with a short downward pitch bend, tight, dry")]:
    add(f"sfx_pulse_{bid}", f"boss_{bid}", f"Boss: {BOSS_NAMES[bid]}", bus="music", grp=None, sp="2d",
        prio=60, mx=1, jit=0, gain=-12, scope=f"boss:{bid}", d=0.5, pi=0.6, p=prompt,
        trig=["director.boss_p3.bar"], fb=None, notes=PULSE + " Music bus so it follows the music's ducking and filters.")
add("sfx_pulse_hit", "boss_generic", "Boss generic: per-kind power fallbacks, shared beats and cues",
    bus="music", grp=None, sp="2d", prio=60, mx=1, jit=0, gain=-12, scope="match", d=0.5, pi=0.6,
    p="Single deep tight bass drum hit with a soft sub tail, dry",
    trig=["director.boss_p3.bar"], notes="Fallback pulse for a boss without its own. " + PULSE)
