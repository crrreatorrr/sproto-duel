"""Turns an image-to-3D phone into a hand prop in the code-built phone's frame.

Blender -b --python tools/blender/prep_phone.py -- in.glb out.glb [--tris 600] [--name boss_phone]

One mesh, one material (base colour; the normal map dropped), decimated to --tris. Its principal
axes are lined up with the code-built phone (WizardVisual.makeSlot): the long side along glTF +Y,
1 unit tall, the thin side along Z with the screen (the bluest faces of the texture) facing +Z, and
the box centred on the origin. tools/blender/bake_phones.mjs then places it in a rig's hand.
"""
import argparse
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
p = argparse.ArgumentParser()
p.add_argument('input')
p.add_argument('output')
p.add_argument('--tris', type=int, default=600)
p.add_argument('--name', default='boss_phone')
a = p.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a.input)
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and o.visible_get() and not o.hide_render]
for o in bpy.data.objects:
    if o not in meshes:
        bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# One material, base colour only.
mats = [m for m in ob.data.materials if m]
for i in range(len(ob.material_slots) - 1, 0, -1):
    ob.active_material_index = i
    bpy.ops.object.material_slot_remove()
for poly in ob.data.polygons:
    poly.material_index = 0
mat = mats[0]
mat.name = a.name
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
for inp in ('Metallic', 'Roughness', 'Normal'):
    for l in list(bsdf.inputs[inp].links):
        nt.links.remove(l)
bsdf.inputs['Metallic'].default_value = 0.3
bsdf.inputs['Roughness'].default_value = 0.4
for n in list(nt.nodes):
    if n.type in ('TEX_IMAGE', 'NORMAL_MAP', 'SEPARATE_COLOR') and not any(o.links for o in n.outputs):
        nt.nodes.remove(n)

tris0 = sum(len(p.vertices) - 2 for p in ob.data.polygons)
if tris0 > a.tris:
    mod = ob.modifiers.new('dec', 'DECIMATE')
    mod.ratio = a.tris / tris0
    bpy.ops.object.modifier_apply(modifier=mod.name)

# Principal axes: longest -> up (Blender Z = glTF +Y), shortest -> depth (Blender -Y = glTF +Z).
vs = np.array([v.co[:] for v in ob.data.vertices])
c = vs.mean(axis=0)
w, vec = np.linalg.eigh(np.cov((vs - c).T))
order = np.argsort(w)  # ascending: thin, mid, long
thin, mid, long_ = (Vector(vec[:, i]) for i in order)

# The screen: faces whose texture is clearly blue, by their sampled colour at the face's UV centre.
tex = next((n.image for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image), None)
screen = Vector((0, 0, 0))
if tex:
    W, H = tex.size
    px = np.array(tex.pixels[:]).reshape(H, W, tex.channels)
    uv = ob.data.uv_layers.active.data
    for poly in ob.data.polygons:
        u = sum((uv[li].uv for li in poly.loop_indices), Vector((0, 0))) / poly.loop_total
        r, g, b = px[int(min(H - 1, max(0, u.y * H))), int(min(W - 1, max(0, u.x * W)))][:3]
        if b > r + 0.25 and b > g:
            screen += poly.normal * poly.area
if screen.dot(thin) < 0:
    thin = -thin
side = long_.cross(thin)  # right-handed: (side, long, thin) -> (X, Y_gltf, Z_gltf)
# glTF (X, Y, Z) = Blender (X, Z, -Y): build the rotation taking side->X, long->Z, thin->-Y.
basis_from = Matrix((side, long_, thin)).transposed()
basis_to = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0))).transposed()
rot = (basis_to @ basis_from.inverted()).to_4x4()
ob.data.transform(rot @ Matrix.Translation(-Vector(c)))
vs = [v.co for v in ob.data.vertices]
lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
size = hi - lo
ob.data.transform(Matrix.Scale(1 / size.z, 4) @ Matrix.Translation(-(lo + hi) / 2))
ob.data.update()
ob.name = ob.data.name = a.name

bpy.ops.export_scene.gltf(filepath=a.output, export_format='GLB', export_yup=True, export_animations=False,
                          export_skins=False, export_morph=False, export_materials='EXPORT')
tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
print('PHONE', {'tris': tris, 'size_wh_d': [round(size.x / size.z, 3), 1.0, round(size.y / size.z, 3)],
                'screen_found': screen.length > 0})
