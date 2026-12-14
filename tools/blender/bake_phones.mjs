// Puts a phone mesh in a rigged model's hands, skinned rigidly to the hand bone, so the phone moves
// with every clip (in place of the code-built phone, MuzzlePoint.prop).
//
//   node tools/blender/bake_phones.mjs <rig.glb> <phone.glb> <out.glb> <placements.json>
//   (e.g. tools/blender/boss_phones.json, keyed by the rig's file name: obama_stage3, midget_stage3)
//
// phone.glb comes from tools/blender/prep_phone.py: one primitive in the code-built phone's frame
// (1 unit tall along +Y, screen toward +Z, centred). placements.json is a list of
// `{ "bone": "RightHand", "matrix": [16 numbers], "lift"?: 0.25, "grow"?: 1.15 }`: the phone's frame in the bone's local frame
// (column-major, as three.js Matrix4.elements), measured in the game from the code-built phone at
// the idle's first frame (its scale is the phone's height). The rest of the file is copied as it
// is (the rig stays meshopt-compressed and quantized).
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix3, Matrix4, Vector3 } from 'three';

const [rigPath, phonePath, outPath, placePath] = process.argv.slice(2);
if (!placePath) {
  console.error('usage: bake_phones.mjs <rig.glb> <phone.glb> <out.glb> <placements.json>');
  process.exit(1);
}
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(rigPath);
const src = await io.read(phonePath);
// A list, or (tools/blender/boss_phones.json) a map of lists by rig file name.
const loaded = JSON.parse(fs.readFileSync(placePath, 'utf8'));
const rigName = rigPath.split('/').pop().replace(/\.glb$/, '');
const places = Array.isArray(loaded) ? loaded : loaded[rigName];
if (!places) throw new Error(`no placements for ${rigName}`);
const root = doc.getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const ibm = skin.getInverseBindMatrices();
const skinned = root.listNodes().find((n) => n.getSkin() === skin && n.getMesh());
const buffer = root.listBuffers()[0];

// The phone's material and texture, copied over once.
const sPrim = src.getRoot().listMeshes()[0].listPrimitives()[0];
const sMat = sPrim.getMaterial();
const sTex = sMat.getBaseColorTexture();
const tex = doc.createTexture('boss_phone').setImage(sTex.getImage()).setMimeType(sTex.getMimeType());
const mat = doc.createMaterial('boss_phone')
  .setBaseColorFactor(sMat.getBaseColorFactor()).setBaseColorTexture(tex)
  .setMetallicFactor(sMat.getMetallicFactor()).setRoughnessFactor(sMat.getRoughnessFactor());

const sPos = sPrim.getAttribute('POSITION'), sNor = sPrim.getAttribute('NORMAL'), sUv = sPrim.getAttribute('TEXCOORD_0');
const count = sPos.getCount();
const indices = Uint32Array.from(sPrim.getIndices().getArray());
const mesh = doc.createMesh('boss_phones');
const report = [];
for (const place of places) {
  const j = joints.findIndex((n) => n.getName() === place.bone);
  if (j < 0) throw new Error(`no joint ${place.bone}`);
  // Bind space -> joint: IBM. A vertex skinned only to the joint lands at jointWorld · IBM · v, and
  // the phone must land at jointWorld · L · u, so v = IBM⁻¹ · L · u (and normals by its rotation).
  const ibmJ = new Matrix4().fromArray(ibm.getElement(j, []));
  // Optional: `lift` slides the phone up its own long axis (in phone heights), `grow` scales it.
  const L = new Matrix4().fromArray(place.matrix)
    .multiply(new Matrix4().makeTranslation(0, place.lift ?? 0, 0))
    .multiply(new Matrix4().makeScale(place.grow ?? 1, place.grow ?? 1, place.grow ?? 1));
  const M = ibmJ.invert().multiply(L);
  const N = new Matrix3().getNormalMatrix(M);
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  const v = new Vector3(), el = [];
  for (let i = 0; i < count; i++) {
    v.fromArray(sPos.getElement(i, el)).applyMatrix4(M).toArray(pos, i * 3);
    v.fromArray(sNor.getElement(i, el)).applyMatrix3(N).normalize().toArray(nor, i * 3);
    uv.set(sUv.getElement(i, [0, 0]), i * 2);
  }
  const jnt = new Uint16Array(count * 4), wgt = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    jnt[i * 4] = j;
    wgt[i * 4] = 1;
  }
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', pos)).setAttribute('NORMAL', acc('VEC3', nor)).setAttribute('TEXCOORD_0', acc('VEC2', uv))
    .setAttribute('JOINTS_0', acc('VEC4', jnt)).setAttribute('WEIGHTS_0', acc('VEC4', wgt))
    .setIndices(acc('SCALAR', indices.slice())).setMaterial(mat);
  mesh.addPrimitive(prim);
  report.push({ bone: place.bone, joint: j });
}
// A sibling of the body's skinned node, with the same transform (three.js binds with the node's world matrix).
const node = doc.createNode('boss_phones').setMesh(mesh).setSkin(skin)
  .setTranslation(skinned.getTranslation()).setRotation(skinned.getRotation()).setScale(skinned.getScale());
const parent = skinned.getParentNode();
if (parent) parent.addChild(node);
else for (const scene of root.listScenes()) if (scene.listChildren().includes(skinned)) scene.addChild(node);
// The phone's texture as a small WebP, like the rig's own (theirs are already compressed and stay as they are).
await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], pattern: /^boss_phone$/ }));
await io.write(outPath, doc);
console.log('BAKED', JSON.stringify({ phones: report, tris: places.length * (indices.length / 3) }));
