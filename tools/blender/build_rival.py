"""
Tripo auto-rig (mixamo spec, preset retargets baked) -> sproto-duel rigged wizard.

  Blender -b --python tools/blender/build_rival.py -- in.glb out.glb [--height 1.85]
      [--stage preview|final] [--plan plan.json] [--report report.json] [--static static.glb]

What it does (see ASSETS.md "Rigged characters"):
- Drops stray meshes and renames `mixamorig:*` to the game's 24-joint skeleton. The spine order
  matches the player: Hips > Spine02 > Spine01 > Spine > neck > Head > head_end/headfront.
- Merges finger weights into the hands and Toe_End weights into ToeBase, then deletes those bones.
- Turns the rig to face glTF +Z, puts the feet centre at the origin and the soles at y = 0, and fits
  it to --height. The bones and mesh are in centimetres under an `Armature` (and mesh) scale of 0.01.
- preview: exports every source action as `raw_<name>` so the ranges can be picked from renders.
- final: builds the clips from the plan (trim, speed, reverse, additive bone offsets, loop
  crossfade, root motion pinned, a hips lift, and `staff_aim`: the right hand twisted per frame so
  the staff points where the plan says). It adds `socket_staff` under RightHand so the orb is at the
  plan's sim muzzle in the idle, and exports one GLB.
- --static (final only): also the idle's first frame baked into a plain mesh in metres, with its
  own `socket_staff` (the manifest's static fallback).
"""
import bpy, sys, math, json
from mathutils import Matrix, Vector, Quaternion, Euler

argv = sys.argv[sys.argv.index('--') + 1:]
INP, OUT = argv[0], argv[1]
def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
HEIGHT = float(opt('--height', 1.85))
STAGE = opt('--stage', 'preview')
PLAN = json.load(open(opt('--plan'))) if opt('--plan') else None
REPORT = opt('--report')
report = {}

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24
bpy.ops.import_scene.gltf(filepath=INP)

for o in list(bpy.data.objects):
    if o.type == 'MESH' and not o.vertex_groups:
        bpy.data.objects.remove(o, do_unlink=True)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
arm.name = 'Armature'
mesh.name = 'char1'


def channelbags(act):
    for L in act.layers:
        for s in L.strips:
            for cb in s.channelbags:
                yield cb


def fcurves(act):
    out = []
    for cb in channelbags(act):
        out.extend(cb.fcurves)
    return out


def remove_fcurve(act, fc):
    for cb in channelbags(act):
        if fc in cb.fcurves[:]:
            cb.fcurves.remove(fc)
            return


P = 'mixamorig:'
RENAME = {'Hips': 'Hips', 'Spine': 'Spine02', 'Spine1': 'Spine01', 'Spine2': 'Spine', 'Neck': 'neck',
          'Head': 'Head', 'HeadTop_End': 'head_end'}
for side in ('Left', 'Right'):
    for part in ('Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase'):
        RENAME[side + part] = side + part
MERGE = {}
for b in arm.data.bones:
    n = b.name[len(P):] if b.name.startswith(P) else b.name
    for side in ('Left', 'Right'):
        if n.startswith(side + 'Hand') and n != side + 'Hand':
            MERGE[b.name] = side + 'Hand'
        if n == side + 'Toe_End':
            MERGE[b.name] = side + 'ToeBase'
unknown = [b.name for b in arm.data.bones if b.name not in MERGE and b.name[len(P):] not in RENAME]
assert not unknown, unknown

# --- weights: fingers into hands ---------------------------------------------------------------
vg = mesh.vertex_groups
src_to_dst = {}
for g in vg:
    if g.name in MERGE:
        src_to_dst[g.index] = P + MERGE[g.name]
add = {}
for v in mesh.data.vertices:
    for g in v.groups:
        if g.group in src_to_dst and g.weight > 0:
            key = (src_to_dst[g.group], v.index)
            add[key] = add.get(key, 0.0) + g.weight
for (dst, vi), w in add.items():
    if dst not in vg:
        vg.new(name=dst)
    vg[dst].add([vi], w, 'ADD')
for name in list(MERGE):
    if name in vg:
        vg.remove(vg[name])
report['merged_groups'] = len(MERGE)

# --- bones: delete merged, rename ---------------------------------------------------------------
bpy.context.view_layer.objects.active = arm
for o in bpy.context.selected_objects:
    o.select_set(False)
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
for name in sorted(MERGE, key=lambda n: -len(eb[n].parent_recursive)):
    eb.remove(eb[name])
bpy.ops.object.mode_set(mode='OBJECT')
for act in bpy.data.actions:
    for fc in list(fcurves(act)):
        if any(f'pose.bones["{n}"]' in fc.data_path for n in MERGE):
            remove_fcurve(act, fc)
for b in list(arm.data.bones):
    new = RENAME[b.name[len(P):]]
    old = b.name
    b.name = new
    if old in vg:
        vg[old].name = new
    for act in bpy.data.actions:
        for fc in fcurves(act):
            if f'pose.bones["{old}"]' in fc.data_path:
                fc.data_path = fc.data_path.replace(f'pose.bones["{old}"]', f'pose.bones["{new}"]')
for g in vg:
    assert g.name in arm.data.bones, g.name

# --- transform: face +Z (Blender -Y), feet at origin, fit height, centimetres -------------------
mw = mesh.matrix_world.copy()
mesh.parent = None
mesh.matrix_world = mw
mesh.data.transform(mw)
mesh.matrix_world = Matrix.Identity(4)
A = arm.matrix_world.copy()
R = Matrix.Rotation(math.radians(-90), 4, 'Z') @ A
mesh.data.transform(Matrix.Rotation(math.radians(-90), 4, 'Z'))
zs = [v.co.z for v in mesh.data.vertices]
zmin, zmax = min(zs), max(zs)
h = zmax - zmin
feet = [v.co for v in mesh.data.vertices if v.co.z < zmin + 0.04 * h]
cx = sum(c.x for c in feet) / len(feet)
cy = sum(c.y for c in feet) / len(feet)
k = HEIGHT / h
F = 100.0 * k
T = Matrix.Translation((-cx, -cy, -zmin))
S = Matrix.Scale(F, 4)
mesh.data.transform(S @ T)
M_arm = S @ T @ R  # rest bones live in armature space (A applied to them as well)
arm.matrix_world = Matrix.Identity(4)
bpy.ops.object.mode_set(mode='EDIT')
for b in arm.data.edit_bones:
    b.transform(M_arm, scale=True, roll=True)
bpy.ops.object.mode_set(mode='OBJECT')
for act in bpy.data.actions:
    for fc in fcurves(act):
        if fc.data_path.endswith('.location'):
            for kp in fc.keyframe_points:
                kp.co.y *= F
                kp.handle_left.y *= F
                kp.handle_right.y *= F
report['source_height_m'] = round(h, 4)
report['scale_to_cm'] = round(F, 3)

# Armature modifier on the unparented mesh.
mod = next((m for m in mesh.modifiers if m.type == 'ARMATURE'), None) or mesh.modifiers.new('Armature', 'ARMATURE')
mod.object = arm

# headfront: a short bone at the face, pointing forward (Blender -Y).
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
head = eb['Head']
top = eb['head_end']
face_z = head.head.z + 0.35 * (top.head.z - head.head.z)
front_y = min((v.co.y for v in mesh.data.vertices if abs(v.co.z - face_z) < 3 and abs(v.co.x - head.head.x) < 4), default=head.head.y - 10)
hf = eb.new('headfront')
hf.head = Vector((head.head.x, front_y, face_z))
hf.tail = hf.head + Vector((0, -5, 0))
hf.parent = head
bpy.ops.object.mode_set(mode='OBJECT')

# One material, baseColor only (as the shipped rigs): metal/rough factors, no normal map.
mat = mesh.data.materials[0]
mat.name = 'wizard_rival'
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
for inp_name in ('Metallic', 'Roughness', 'Normal'):
    for l in list(bsdf.inputs[inp_name].links):
        nt.links.remove(l)
bsdf.inputs['Metallic'].default_value = 0.0
bsdf.inputs['Roughness'].default_value = 0.8
for n in list(nt.nodes):
    if n.type in ('TEX_IMAGE', 'NORMAL_MAP', 'SEPARATE_COLOR', 'SEPARATE_RGB') and not any(o.links for o in n.outputs):
        nt.nodes.remove(n)
report['materials'] = len(mesh.data.materials)

names = sorted(b.name for b in arm.data.bones)
report['bones'] = len(names)
assert len(names) == 24, names

arm.scale = (0.01, 0.01, 0.01)
mesh.scale = (0.01, 0.01, 0.01)
bpy.context.view_layer.update()

# Unweighted vertices (R-QA).
report['unweighted_vertices'] = sum(1 for v in mesh.data.vertices if not any(g.weight > 1e-4 for g in v.groups))
report['tris'] = sum(len(p.vertices) - 2 for p in mesh.data.polygons)

src_actions = {a.name.split('.')[0]: a for a in bpy.data.actions}
report['source_actions'] = {n: [round(a.frame_range[0], 2), round(a.frame_range[1], 2)] for n, a in src_actions.items()}


# --- clip building ------------------------------------------------------------------------------
def bone_of(path):
    return path.split('"')[1]


def sample(src, times):
    """{(data_path, index): [values]} sampled at source frame times."""
    out = {}
    for fc in fcurves(src):
        out[(fc.data_path, fc.array_index)] = [fc.evaluate(t) for t in times]
    return out


def write(dst, data):
    n = len(next(iter(data.values())))
    for fc in fcurves(dst):
        vals = data.get((fc.data_path, fc.array_index))
        if vals is None:
            continue
        fc.keyframe_points.clear()
        fc.keyframe_points.add(n)
        for i, v in enumerate(vals):
            kp = fc.keyframe_points[i]
            kp.co = (i, v)
            kp.interpolation = 'LINEAR'
        fc.update()
    dst.use_frame_range = True
    dst.frame_start, dst.frame_end = 0, n - 1


def quat_keys(data):
    by = {}
    for (p, i) in data:
        if p.endswith('rotation_quaternion'):
            by.setdefault(p, [None] * 4)[i] = (p, i)
    return by


def fix_hemisphere(data):
    """Keep each bone's quaternion track on one hemisphere (no sign flips between frames)."""
    for p, keys in quat_keys(data).items():
        if None in keys:
            continue
        n = len(data[keys[0]])
        for t in range(1, n):
            d = sum(data[keys[c]][t] * data[keys[c]][t - 1] for c in range(4))
            if d < 0:
                for c in range(4):
                    data[keys[c]][t] = -data[keys[c]][t]


def crossfade_loop(data, frames):
    """Bend the last `frames` frames onto the first, so the clip loops without a pop."""
    fix_hemisphere(data)
    target = {}
    for p, keys in quat_keys(data).items():
        if None in keys:
            continue
        n = len(data[keys[0]])
        s = 1.0 if sum(data[keys[c]][0] * data[keys[c]][n - 1] for c in range(4)) >= 0 else -1.0
        for c in range(4):
            target[keys[c]] = s * data[keys[c]][0]
    for key, vals in data.items():
        n = len(vals)
        d = target.get(key, vals[0]) - vals[n - 1]
        m = min(frames, n - 1)
        for i in range(n - m, n):
            w = (i - (n - m - 1)) / m
            w = w * w * (3 - 2 * w)
            vals[i] += d * w
    for p, keys in quat_keys(data).items():
        if None in keys:
            continue
        n = len(data[keys[0]])
        for t in range(n):
            q = Quaternion([data[keys[c]][t] for c in range(4)]).normalized()
            for c in range(4):
                data[keys[c]][t] = q[c]


def hips_rest_rot():
    return arm.data.bones['Hips'].matrix_local.to_quaternion()


def pin_root(data, keep_travel=False):
    """Hips horizontal (armature X/Y) travel: in-place clips stand over the rest hips (the feet
    centre); a travelling clip (defeat) keeps its path, shifted to start there. Height is kept."""
    keys = [('pose.bones["Hips"].location', i) for i in range(3)]
    if any(k not in data for k in keys):
        return 0.0
    rq = hips_rest_rot()
    n = len(data[keys[0]])
    vs = [rq @ Vector([data[k][t] for k in keys]) for t in range(n)]
    drift = max((Vector((v.x - vs[0].x, v.y - vs[0].y)).length for v in vs), default=0)
    inv = rq.inverted()
    x0, y0 = vs[0].x, vs[0].y
    for t in range(n):
        v = vs[t].copy()
        if keep_travel:
            v.x -= x0
            v.y -= y0
        else:
            v.x, v.y = 0.0, 0.0
        lv = inv @ v
        for c in range(3):
            data[keys[c]][t] = lv[c]
    return drift


def apply_offsets(data, offsets, ramp=None):
    """Additive local rotations per bone: {bone: [x, y, z] degrees} (XYZ euler, bone-local), pre-multiplied
    onto the animated rotation. ramp: optional per-frame weight list."""
    for bone, deg in offsets.items():
        keys = [(f'pose.bones["{bone}"].rotation_quaternion', c) for c in range(4)]
        if any(k not in data for k in keys):
            continue
        n = len(data[keys[0]])
        for t in range(n):
            w = ramp[t] if ramp else 1.0
            off = Euler([math.radians(d * w) for d in deg], 'XYZ').to_quaternion()
            q = Quaternion([data[k][t] for k in keys])
            q = q @ off
            for c in range(4):
                data[keys[c]][t] = q[c]


def world_yaw(data, deg):
    """Turn the whole body about the vertical (armature Z) by `deg` (root bone pre-rotation)."""
    keys = [('pose.bones["Hips"].rotation_quaternion', c) for c in range(4)]
    rest = hips_rest_rot()
    pre = rest.inverted() @ Quaternion((0, 0, 1), math.radians(deg)) @ rest
    n = len(data[keys[0]])
    for t in range(n):
        q = pre @ Quaternion([data[k][t] for k in keys])
        for c in range(4):
            data[keys[c]][t] = q[c]


def hips_offset(data, pts):
    keys = [('pose.bones["Hips"].location', i) for i in range(3)]
    rq = hips_rest_rot()
    n = len(data[keys[0]])
    for t in range(n):
        u = t / (n - 1)
        dz = pts[-1][1]
        for (u0, z0), (u1, z1) in zip(pts, pts[1:]):
            if u0 <= u <= u1:
                w = (u - u0) / max(1e-6, u1 - u0)
                w = w * w * (3 - 2 * w)
                dz = z0 + (z1 - z0) * w
                break
        else:
            if u < pts[0][0]:
                dz = pts[0][1]
        v = rq @ Vector([data[k][t] for k in keys])
        v.z += dz
        lv = rq.inverted() @ v
        for c in range(3):
            data[keys[c]][t] = lv[c]


if STAGE == 'preview':
    for n, a in src_actions.items():
        a.name = 'raw_' + n
        a.use_frame_range = True
        a.frame_start, a.frame_end = a.frame_range[0], a.frame_range[1]
else:
    built = {}
    for clip in PLAN['clips']:
        src = src_actions[clip['src']]
        f0, f1 = clip.get('range', [src.frame_range[0], src.frame_range[1]])
        speed = clip.get('speed', 1.0)
        n = max(2, int(round((f1 - f0) / speed)) + 1)
        times = [f0 + (f1 - f0) * i / (n - 1) for i in range(n)]
        if clip.get('reverse'):
            times.reverse()
        data = sample(src, times)
        fix_hemisphere(data)
        if clip.get('offsets'):
            apply_offsets(data, clip['offsets'])
        for extra in clip.get('timed_offsets', []):
            # {"offsets": {...}, "at": [a, b, c, d]} clip-relative 0..1: ramp up a->b, hold, down c->d
            a, b, c, d = extra['at']
            ramp = []
            for i in range(n):
                u = i / (n - 1)
                w = 0.0 if u <= a or u >= d else 1.0 if b <= u <= c else (u - a) / max(1e-6, b - a) if u < b else (d - u) / max(1e-6, d - c)
                ramp.append(w * w * (3 - 2 * w))
            apply_offsets(data, extra['offsets'], ramp)
        for wave in clip.get('wave_offsets', []):
            # {"offsets": {...}, "cycles": c, "phase": p}: additive, weight sin(2pi(c*u + p)) (loop-safe for whole c)
            c, ph = wave.get('cycles', 1), wave.get('phase', 0.0)
            apply_offsets(data, wave['offsets'], [math.sin(2 * math.pi * (c * i / (n - 1) + ph)) for i in range(n)])
        if clip.get('world_yaw'):
            world_yaw(data, clip['world_yaw'])
        if clip.get('hips_drop_cm'):
            # [[u, cm], ...] clip-relative keys, linear: lower (or raise) the hips in armature Z.
            hips_offset(data, clip['hips_drop_cm'])
        if PLAN.get('hips_lift_cm'):
            # Every clip: the retarget's soles sit a few cm in the floor in the idle.
            hips_offset(data, [[0, PLAN['hips_lift_cm']], [1, PLAN['hips_lift_cm']]])
        drift = pin_root(data, keep_travel=clip.get('travel', False))
        if clip.get('loop'):
            crossfade_loop(data, clip.get('blend', 6))
        act = src.copy()
        act.name = clip['name']
        write(act, data)
        act.use_fake_user = True
        built[clip['name']] = {'frames': n, 'seconds': round((n - 1) / scene.render.fps, 3), 'src': clip['src'],
                               'range': [round(f0, 2), round(f1, 2)], 'root_drift_cm_before_pin': round(drift, 2)}
    for a in list(bpy.data.actions):
        if a.name not in built:
            bpy.data.actions.remove(a)
    report['clips'] = built

    arm.animation_data_create()
    arm.animation_data.action = bpy.data.actions[PLAN['clips'][0]['name']]
    if arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]

    # socket_staff under RightHand: in the idle's first frame the staff's muzzle (0.64 m up its +Y,
    # as on the player's staffs) sits on the sim muzzle and the shaft runs through the hand's grip.
    st = PLAN.get('socket_staff')
    if st:
        scene.frame_set(0)
        bpy.context.view_layer.update()
        pb = arm.pose.bones['RightHand']
        hand_pose = pb.matrix.copy()  # armature space (cm), idle frame 0
        grip = hand_pose @ Vector(st.get('grip_local_cm', (0, 8 * k, 0)))
        gx, gy, gz = st['muzzle_gltf_m']  # glTF metres from the feet: x (left +), y up, z forward
        target = Vector((gx, -gz, gy)) * 100.0
        up = (target - grip).normalized()
        side = Vector((1, 0, 0))
        z = side.cross(up).normalized()  # roughly backwards/forwards
        x = up.cross(z).normalized()
        rot = Matrix((x, up, z)).transposed()
        muzzle_local = Vector(st.get('muzzle_in_socket_m', (0, 0.64, 0))) * 100.0
        loc = target - rot @ muzzle_local
        want = Matrix.Translation(loc) @ rot.to_4x4()  # armature space, cm
        STAFF_WANT = want
        local = hand_pose.inverted() @ want  # in the hand's posed frame
        sock = bpy.data.objects.new('socket_staff', None)
        scene.collection.objects.link(sock)
        sock.parent = arm
        sock.parent_type = 'BONE'
        sock.parent_bone = 'RightHand'
        # Bone parenting is relative to the bone's tail; set the local from the bone's rest matrix.
        bone = arm.data.bones['RightHand']
        tail_off = Matrix.Translation(Vector((0, bone.length, 0)))
        sock.matrix_parent_inverse = Matrix.Identity(4)
        # The glTF exporter turns an object's local frame by +90 deg about X (Blender Z-up object axes
        # to glTF Y-up); pre-turn by -90 so the file's socket +Y runs up the staff (checked in three.js).
        sock.matrix_basis = tail_off.inverted() @ local @ Matrix.Rotation(math.radians(-90), 4, 'X') @ Matrix.Scale(100.0, 4)
        dist = (target - grip).length
        report['socket_staff'] = {
            'grip_to_muzzle_m': round(dist / 100, 3),
            'grip_on_shaft_m': round((0.64 - dist / 100), 3),
            'hand_local_cm': [round(v, 2) for v in local.to_translation()],
        }
        # Hand-local points (cm) for RIG_SOCKETS / StaffSpec: muzzle, glow, tip, butt, grip.
        def hl(p_socket_m):
            return [round(v, 2) for v in (local @ (Vector(p_socket_m) * 100.0))]
        report['staff_hand_local_cm'] = {
            'muzzle': hl(st.get('muzzle_in_socket_m', (0, 0.64, 0))), 'glow': hl((0, 0.693, 0)),
            'tip': hl((0, 0.8, 0)), 'butt': hl((0, -1.098, 0)),
            'grip': [round(v, 2) for v in (hand_pose.inverted() @ grip)],
        }


# --- staff aim: twist the right hand per frame so the staff points where the plan says ------------
# (the retargets were made empty-handed: a thrust pronates the hand and swings the orb backwards).
if STAGE == 'final' and PLAN.get('socket_staff'):
    sock_rot = local.to_quaternion()  # socket frame in the hand's frame
    scene.frame_set(0)
    arm.animation_data.action = bpy.data.actions[PLAN['clips'][0]['name']]
    bpy.context.view_layer.update()
    pb = arm.pose.bones['RightHand']
    idle_dir = (pb.matrix.to_quaternion() @ sock_rot) @ Vector((0, 1, 0))
    aim_report = {}
    for clip in PLAN['clips']:
        aim = clip.get('staff_aim')
        if not aim:
            continue
        act = bpy.data.actions[clip['name']]
        arm.animation_data.action = act
        if act.slots:
            arm.animation_data.action_slot = act.slots[0]
        n = int(act.frame_end) + 1
        if aim['dir'] == 'idle':
            want_dir = idle_dir.normalized()
        else:
            gx, gy, gz = aim['dir']
            want_dir = Vector((gx, -gz, gy)).normalized()
        a0, a1, a2, a3 = aim.get('at', [0, 0, 1, 1])
        wmax = aim.get('weight', 1.0)
        new_q = []
        worst = 0.0
        for i in range(n):
            scene.frame_set(i)
            bpy.context.view_layer.update()
            u = i / max(1, n - 1)
            w = 0.0 if u < a0 or u > a3 else 1.0 if a1 <= u <= a2 else (u - a0) / max(1e-6, a1 - a0) if u < a1 else (a3 - u) / max(1e-6, a3 - a2)
            w = w * w * (3 - 2 * w) * wmax
            r_hand = pb.matrix.to_quaternion()
            d = (r_hand @ sock_rot) @ Vector((0, 1, 0))
            full = d.rotation_difference(want_dir)
            q = Quaternion().slerp(full, w)
            off = r_hand.inverted() @ q @ r_hand
            new_q.append(pb.rotation_quaternion.copy() @ off)
            worst = max(worst, math.degrees(full.angle) * (1 - w))
        for fc in fcurves(act):
            if fc.data_path == 'pose.bones["RightHand"].rotation_quaternion':
                for i, kp in enumerate(fc.keyframe_points):
                    kp.co.y = new_q[i][fc.array_index]
                fc.update()
        aim_report[clip['name']] = round(worst, 1)
    report['staff_aim_residual_deg'] = aim_report
    arm.animation_data.action = bpy.data.actions[PLAN['clips'][0]['name']]
    if arm.animation_data.action.slots:
        arm.animation_data.action_slot = arm.animation_data.action.slots[0]
    scene.frame_set(0)

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', export_yup=True, export_apply=False,
    export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
    export_frame_step=1, export_anim_single_armature=True, export_reset_pose_bones=True,
    export_def_bones=False, export_skins=True, export_morph=False, export_image_format='AUTO',
    export_texcoords=True, export_normals=True, export_materials='EXPORT')
STATIC = opt('--static')
if STATIC and STAGE == 'final' and 'STAFF_WANT' in globals():
    # Static fallback: the idle's first frame baked into a plain mesh (metres, facing +Z), with
    # socket_staff under the mesh node where the rig holds it.
    scene.frame_set(0)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(mesh.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    st_ob = bpy.data.objects.new('wizard_rival_static', me)
    scene.collection.objects.link(st_ob)
    st_ob.data.transform(mesh.matrix_world)  # cm * 0.01 -> metres
    st_ob.vertex_groups.clear()
    old_sock = bpy.data.objects.get('socket_staff')
    if old_sock:
        bpy.data.objects.remove(old_sock, do_unlink=True)
    sock2 = bpy.data.objects.new('socket_staff', None)
    scene.collection.objects.link(sock2)
    sock2.parent = st_ob
    w = arm.matrix_world @ STAFF_WANT  # metres (armature 0.01 scale applied)
    loc_m = w.to_translation()
    rot_m = w.to_3x3().normalized().to_4x4()
    sock2.matrix_basis = Matrix.Translation(loc_m) @ rot_m @ Matrix.Rotation(math.radians(-90), 4, 'X')
    for o in bpy.context.selected_objects:
        o.select_set(False)
    st_ob.select_set(True)
    sock2.select_set(True)
    bpy.context.view_layer.objects.active = st_ob
    bpy.ops.export_scene.gltf(
        filepath=STATIC, export_format='GLB', export_yup=True, use_selection=True, export_animations=False,
        export_skins=False, export_morph=False, export_texcoords=True, export_normals=True, export_materials='EXPORT')
    vs = [v.co for v in me.vertices]
    report['static'] = {'tris': sum(len(p.vertices) - 2 for p in me.polygons),
                        'height_m': round(max(v.z for v in vs) - min(v.z for v in vs), 3)}

print('REPORT ' + json.dumps(report))
if REPORT:
    json.dump(report, open(REPORT, 'w'), indent=1)
