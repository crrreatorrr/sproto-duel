"""Builds docs/audio/prompts.json, src/audio/sound_manifest.json and docs/audio/SOUND_MAP.md
from the data in parts/*.py. Run: python3 -I build.py <repo-root>"""
import json, math, os, sys, glob

REPO = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
STYLE = "stylized cartoon game sound, clean, punchy"
# Ambience beds get the family tag without "punchy" (punchy adds transients to a bed).
AMB_STYLE = "stylized cartoon game ambience, clean"

GROUP_ORDER = ["ui", "match_stingers", "player_spells", "staffs", "opponent_and_projectiles",
               "wizard_movement", "reward_spells", "arena", "ambience", "boss_sahil", "boss_pumpdump",
               "boss_broccoli", "boss_agent", "boss_tinubu", "boss_generic"]

SOUNDS = []   # every manifest entry (with prompt data for generated ones)
AREAS = []    # SOUND_MAP sections, in order of first use
LEGACY = {}   # legacy SoundKey -> list of new ids
SILENT = []   # (event, reason)


def folder(sid):
    if sid.startswith("ui_"): return "audio/ui"
    if sid.startswith("amb_"): return "audio/ambience"
    if sid.startswith("mus_") or sid.startswith("sting_"): return "audio/music"
    return "audio/sfx"


def files_for(sid, n):
    f = folder(sid)
    if n <= 1:
        return [f"{f}/{sid}.ogg", f"{f}/{sid}.m4a"]
    out = []
    for i in range(1, n + 1):
        out += [f"{f}/{sid}_{i:02d}.ogg", f"{f}/{sid}_{i:02d}.m4a"]
    return out


def add(sid, pg, area, *, p, v=None, d=1.0, pi=0.5, kind="sfx", bus="sfx", grp=None, loop=False,
        sp="3d", prio=60, mx=4, gain=0, jit=0.03, scope="match", trig=(), fb=None, notes="",
        node="sfx"):
    assert sid not in {s["id"] for s in SOUNDS}, sid
    assert pg in GROUP_ORDER, pg
    variants = v if v else [None]
    if node == "sfx":
        assert d >= 0.5, (sid, "sfx model minimum is 0.5 s")
    else:
        assert 3 <= d <= 6, sid
    if "{v}" in p:
        assert v, sid
    else:
        assert not v or len(v) == 1, sid
    if area not in AREAS:
        AREAS.append(area)
    SOUNDS.append(dict(id=sid, pg=pg, area=area, p=p, v=variants, d=d, pi=pi, kind=kind, bus=bus,
                       grp=grp, loop=loop, sp=sp, prio=prio, mx=mx, gain=gain, jit=jit, scope=scope,
                       trig=list(trig), fb=fb, notes=notes, node=node))


def music(sid, area, *, bpm, bars, scope, fb=None, trig=(), notes=""):
    if area not in AREAS:
        AREAS.append(area)
    SOUNDS.append(dict(id=sid, pg=None, area=area, p=None, v=[None], d=None, pi=None, kind="music",
                       bus="music", grp=None, loop=True, sp="2d", prio=100, mx=1, gain=0, jit=0,
                       scope=scope, trig=list(trig), fb=fb, notes=notes, node="music",
                       music=dict(bpm=bpm, beatsPerBar=4, bars=bars)))


def legacy(key, *ids):
    LEGACY[key] = list(ids)


def silent(event, reason):
    SILENT.append((event, reason))


for part in sorted(glob.glob(os.path.join(HERE, "parts", "*.py"))):
    exec(open(part).read())


def credits(s):
    if s["node"] == "music":
        return s["d"] * 7.5
    return max(1, math.ceil(round(s["d"] * 1.7, 6)))


def prompt_text(s, var):
    text = s["p"].replace("{v}", var) if var else s["p"]
    if s["node"] == "music":
        return text
    tag = AMB_STYLE if s["kind"] == "ambience" else STYLE
    return f"{text}, {tag}"


# ---------- prompts.json ----------
groups = {g: [] for g in GROUP_ORDER}
for s in SOUNDS:
    if s["p"] is None:
        continue
    for i, var in enumerate(s["v"], 1):
        if s["node"] == "music":
            mp = {"duration_seconds": s["d"], "instrumental": True}
            model = "eleven_music_v2_5"
        else:
            mp = {"duration_seconds": s["d"], "prompt_influence": s["pi"], "loop": s["loop"]}
            model = "eleven_text_to_sound_v3"
        groups[s["pg"]].append({
            "id": s["id"], "variant": i, "node_type": s["node"], "model_id": model,
            "prompt": prompt_text(s, var), "model_parameters": mp, "kind": s["kind"],
            "loop": s["loop"], "est_credits": credits(s),
        })

by_group = {}
tot_e = tot_c = 0
for g in GROUP_ORDER:
    es = groups[g]
    c = sum(e["est_credits"] for e in es)
    c = int(c) if float(c).is_integer() else c
    by_group[g] = {"ids": len({e["id"] for e in es}), "entries": len(es), "est_credits": c}
    tot_e += len(es)
    tot_c += c
tot_c = int(tot_c) if float(tot_c).is_integer() else tot_c
prompts = {"game": "sproto-duel", "style_tag": STYLE,
           "groups": [{"name": g, "entries": groups[g]} for g in GROUP_ORDER if groups[g]],
           "totals": {"entries": tot_e, "est_credits": tot_c, "by_group": by_group}}
os.makedirs(os.path.join(REPO, "docs/audio"), exist_ok=True)
with open(os.path.join(REPO, "docs/audio/prompts.json"), "w") as f:
    json.dump(prompts, f, indent=2, ensure_ascii=False)
    f.write("\n")

# ---------- sound_manifest.json ----------
entries = []
for s in SOUNDS:
    e = {"id": s["id"], "bus": s["bus"], "group": s["grp"], "files": files_for(s["id"], len(s["v"])),
         "variants": len(s["v"]), "loop": s["loop"], "priority": s["prio"], "maxInstances": s["mx"],
         "gainDb": s["gain"], "pitchJitter": s["jit"], "scope": s["scope"], "triggers": s["trig"],
         "status": "new", "source": None, "spatial": s["sp"], "fallback": s["fb"]}
    if "music" in s:
        e["music"] = s["music"]
    entries.append(e)
os.makedirs(os.path.join(REPO, "src/audio"), exist_ok=True)
with open(os.path.join(REPO, "src/audio/sound_manifest.json"), "w") as f:
    json.dump({"version": 1, "sounds": entries}, f, indent=2, ensure_ascii=False)
    f.write("\n")

# ---------- SOUND_MAP.md ----------
exec(open(os.path.join(HERE, "map_md.py")).read())

print(f"ids={len(SOUNDS)} prompt_ids={sum(1 for s in SOUNDS if s['p'])} entries={tot_e} credits={tot_c}")
for g in GROUP_ORDER:
    print(f"  {g:28s} {by_group[g]}")
