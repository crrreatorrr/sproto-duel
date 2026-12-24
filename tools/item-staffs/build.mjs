// Builds the two models an item from another game puts in the player's hand (src/staff/itemLooks.ts):
// the Marina Anchor (Sproto Coop Battle) and The Gavel (The People's Bitcoin). They are drawn in
// place of the equipped staff's model, so they keep a staff's measures: the grip at the origin, the
// shaft along +Y from -1.09 to about 0.8, and the middle of the head where the staff orbs sit
// (y 0.65 to 0.72), which is where the spells' glow is drawn. No textures: the colours are in the vertices.
//
//   node tools/item-staffs/build.mjs            # writes public/assets/models/staffs/look_*.glb
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'assets', 'models', 'staffs');
const BOTTOM = -1.09;

/** 0..1 from a place on the model: the same wear on every run, and none that splits at a seam. */
const spot = (p) => {
  const n = Math.sin(Math.round(p.x * 500) * 12.9898 + Math.round(p.y * 500) * 78.233 + Math.round(p.z * 500) * 37.719) * 43758.5453;
  return n - Math.floor(n);
};

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);

/** One part: `color` (sRGB), a little darker toward `dark` where `shade(position)` is 0. */
function part(geometry, color, { at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1], shade = () => 1, wear = 0.06 } = {}) {
  const g = geometry.index ? geometry : geometry.clone();
  g.applyMatrix4(new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), V(...scale)));
  g.deleteAttribute('uv');
  g.deleteAttribute('uv1');
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const base = new THREE.Color(color);
  const c = new THREE.Color();
  const p = V(0, 0, 0);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    c.copy(base).multiplyScalar(0.45 + 0.55 * Math.min(1, Math.max(0, shade(p)))).multiplyScalar(1 - wear + spot(p) * 2 * wear);
    colors.set([Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b)], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** A turned shape round +Y: `profile` is [radius, y] from the bottom up. */
const lathe = (profile, segments) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), segments);
const tube = (points, radius, along, around, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), along, radius, around, closed);

// ------------------------------------------------------------------ Marina Anchor

/** Held by its ring end, the arms up, so the flukes are in view over the shoulder. */
function anchor() {
  const TEAL = 0x2fd0ac, BRASS = 0xe0ac4c, ROPE = 0xd9c08d, IRON = 0x56707c;
  const paint = [], matt = [];
  // Shank: thick at the crown, thin at the ring.
  paint.push(part(lathe([[0.03, -0.93], [0.036, -0.9], [0.034, -0.4], [0.038, 0.1], [0.05, 0.45], [0.066, 0.66], [0.05, 0.75], [0.0, 0.79]], 12), TEAL, { shade: (p) => 0.55 + (p.y + 0.9) * 0.3 }));
  // Arms: one curve from tip to tip through the crown, thinner toward the tips.
  const arm = [];
  for (let i = 0; i <= 20; i++) {
    const a = Math.PI * (0.115 + 0.77 * (i / 20));
    arm.push(V(Math.cos(a) * 0.325, 0.37 + Math.sin(a) * 0.335));
  }
  const arms = tube(arm, 0.046, 40, 10);
  const ap = arms.attributes.position;
  const curve = new THREE.CatmullRomCurve3(arm);
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, mid = curve.getPointAt(t), k = 0.62 + 0.52 * Math.sin(Math.PI * t);
    for (let j = 0; j <= 10; j++) {
      const at = i * 11 + j;
      ap.setXYZ(at, mid.x + (ap.getX(at) - mid.x) * k, mid.y + (ap.getY(at) - mid.y) * k, mid.z + (ap.getZ(at) - mid.z) * k);
    }
  }
  arms.computeVertexNormals();
  paint.push(part(arms, TEAL, { shade: (p) => 0.35 + (p.y - 0.4) * 2 }));
  // The point of the crown, and the flukes: flat arrow heads that point back down the arms.
  paint.push(part(new THREE.ConeGeometry(0.075, 0.12, 4, 1), TEAL, { at: [0, 0.755, 0], turn: [0, Math.PI / 4, 0], scale: [1.25, 1, 0.75] }));
  for (const side of [-1, 1]) {
    paint.push(part(new THREE.ConeGeometry(0.098, 0.2, 4, 2), TEAL, { at: [side * 0.313, 0.41, 0], turn: [Math.PI, 0, side * -0.2], scale: [1, 1, 0.42], shade: (p) => 0.3 + (p.y - 0.3) * 4 }));
    paint.push(part(new THREE.TorusGeometry(0.041, 0.011, 6, 14), BRASS, { at: [side * 0.262, 0.575, 0], turn: [Math.PI / 2, side * 0.62, 0] }));
  }
  // Brass on the crown, front and back, and the collar under it.
  for (const z of [-1, 1]) paint.push(part(new THREE.SphereGeometry(0.05, 14, 8), BRASS, { at: [0, 0.672, z * 0.052], scale: [1, 1, 0.5] }));
  paint.push(part(new THREE.TorusGeometry(0.052, 0.014, 8, 18), BRASS, { at: [0, 0.43, 0], turn: [Math.PI / 2, 0, 0] }));
  // Stock: the crossbar at the ring end, short enough to clear the legs.
  paint.push(part(new THREE.CapsuleGeometry(0.026, 0.24, 4, 10), IRON, { at: [0, -0.8, 0], turn: [0, 0, Math.PI / 2] }));
  for (const side of [-1, 1]) paint.push(part(new THREE.SphereGeometry(0.04, 10, 8), BRASS, { at: [side * 0.145, -0.8, 0] }));
  paint.push(part(new THREE.TorusGeometry(0.062, 0.017, 8, 20), BRASS, { at: [0, BOTTOM + 0.079, 0] }));
  // Rope: wound round the grip, and a loose turn below the crown.
  for (let i = 0; i < 13; i++) matt.push(part(new THREE.TorusGeometry(0.045, 0.0135, 6, 14), ROPE, { at: [0, -0.16 + i * 0.0255, 0], turn: [Math.PI / 2 + 0.09, 0, 0], wear: 0.14 }));
  const turn = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 4.5;
    turn.push(V(Math.cos(a) * 0.056, 0.19 + i * 0.0072, Math.sin(a) * 0.056));
  }
  matt.push(part(tube(turn, 0.0115, 72, 5), ROPE, { wear: 0.14 }));
  return { name: 'look_marina_anchor', parts: [['enamel', paint, 0.35, 0.34], ['rope', matt, 0, 0.95]] };
}

// ------------------------------------------------------------------ The Gavel

function gavel() {
  const WOOD = 0x8a4526, DARK = 0x5a2a18, GOLD = 0xf0bb4a;
  const wood = [], metal = [];
  const grain = (p) => 0.62 + 0.3 * Math.sin(p.y * 46 + Math.sin(p.y * 13 + p.x * 9) * 2.2 + p.z * 21);
  // Handle: a turned shaft with a swell at the grip and a round foot.
  const shaft = [[0, BOTTOM], [0.05, BOTTOM + 0.015], [0.062, BOTTOM + 0.055], [0.05, BOTTOM + 0.1], [0.03, BOTTOM + 0.125], [0.034, -0.9], [0.031, -0.55], [0.036, -0.25], [0.043, -0.05], [0.041, 0.1], [0.032, 0.24], [0.03, 0.4], [0.04, 0.47], [0.03, 0.5], [0.034, 0.58]];
  const steps = [];
  for (let i = 0; i < shaft.length - 1; i++) {
    const [r0, y0] = shaft[i], [r1, y1] = shaft[i + 1];
    const n = Math.max(1, Math.round((y1 - y0) / 0.06));
    for (let k = 0; k < n; k++) steps.push([r0 + (r1 - r0) * (k / n), y0 + (y1 - y0) * (k / n)]);
  }
  steps.push(shaft[shaft.length - 1]);
  wood.push(part(lathe(steps, 14), WOOD, { shade: grain }));
  // Head: a turned barrel lying across the top, darker at its striking faces.
  const L = 0.235;
  const barrel = [[0, -L], [0.112, -L], [0.126, -L + 0.012], [0.128, -L + 0.05], [0.112, -L + 0.065], [0.104, -L + 0.08], [0.119, -L + 0.1], [0.126, -0.07], [0.128, 0], [0.126, 0.07], [0.119, L - 0.1], [0.104, L - 0.08], [0.112, L - 0.065], [0.128, L - 0.05], [0.126, L - 0.012], [0.112, L], [0, L]];
  const lying = { at: [0, 0.68, 0], turn: [0, 0, Math.PI / 2] };
  wood.push(part(lathe(barrel, 26), WOOD, { ...lying, shade: (p) => (Math.abs(p.x) > L - 0.066 ? 0.35 : 0.78 + 0.2 * Math.sin(p.y * 60 + p.z * 44)) }));
  // Gold: the wide band of the icon, a ring by each face, the collar on the handle, and the foot.
  metal.push(part(lathe([[0.12, -0.052], [0.139, -0.046], [0.142, 0], [0.139, 0.046], [0.12, 0.052]], 26), GOLD, { ...lying, wear: 0.03 }));
  for (const side of [-1, 1]) metal.push(part(new THREE.TorusGeometry(0.108, 0.011, 6, 26), GOLD, { at: [side * (L - 0.082), 0.68, 0], turn: [0, Math.PI / 2, 0], wear: 0.03 }));
  metal.push(part(lathe([[0.03, 0.5], [0.05, 0.51], [0.053, 0.545], [0.044, 0.57], [0.03, 0.575]], 16), GOLD, { wear: 0.03 }));
  for (const y of [-0.27, 0.215, BOTTOM + 0.115]) metal.push(part(new THREE.TorusGeometry(0.036, 0.011, 6, 16), GOLD, { at: [0, y, 0], turn: [Math.PI / 2, 0, 0], wear: 0.03 }));
  // Leather on the grip.
  for (let i = 0; i < 9; i++) wood.push(part(new THREE.TorusGeometry(0.04, 0.0125, 6, 14), DARK, { at: [0, -0.115 + i * 0.024, 0], turn: [Math.PI / 2 - 0.1, 0, 0], wear: 0.12 }));
  return { name: 'look_the_gavel', parts: [['wood', wood, 0, 0.5], ['gold', metal, 0.45, 0.28]] };
}

// ------------------------------------------------------------------ write

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

for (const model of [anchor(), gavel()]) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const root = doc.createNode(model.name);
  doc.createScene(model.name).addChild(root);
  let tris = 0;
  for (const [name, geometries, metallic, roughness] of model.parts) {
    const g = mergeGeometries(geometries);
    tris += g.index.count / 3;
    const attribute = (key, type) => doc.createAccessor().setType(type).setArray(new Float32Array(g.attributes[key].array)).setBuffer(buffer);
    const material = doc.createMaterial(`${model.name}_${name}`).setMetallicFactor(metallic).setRoughnessFactor(roughness);
    const primitive = doc.createPrimitive().setMaterial(material)
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(g.index.array)).setBuffer(buffer))
      .setAttribute('POSITION', attribute('position', 'VEC3'))
      .setAttribute('NORMAL', attribute('normal', 'VEC3'))
      .setAttribute('COLOR_0', attribute('color', 'VEC3'));
    root.addChild(doc.createNode(`${model.name}_${name}`).setMesh(doc.createMesh(`${model.name}_${name}`).addPrimitive(primitive)));
  }
  await doc.transform(weld(), dedup(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(path.join(OUT, `${model.name}.glb`), doc);
  console.log(`${model.name}.glb: ${tris} triangles`);
}
