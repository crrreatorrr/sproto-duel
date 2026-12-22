import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetLoader } from './AssetLoader';
import { MODELS, TEXTURES, type ModelAsset } from './manifest';
import { staffModelPath } from '../staff/catalog';

/** A loader whose requests are answered here. `down` makes every one of them fail. */
function setup() {
  const net = { down: true, asked: [] as string[] };
  const loader = new AssetLoader();
  const answer = async <T>(url: string, make: () => T): Promise<T> => {
    net.asked.push(url.replace(/^.*assets\//, ''));
    await Promise.resolve();
    if (net.down) throw new Error('net::ERR_FAILED');
    return make();
  };
  const inner = loader as unknown as { gltf: { loadAsync(u: string): Promise<unknown> }; texLoader: { loadAsync(u: string): Promise<unknown> } };
  inner.gltf = {
    loadAsync: (url) => answer(url, () => {
      const scene = new THREE.Group();
      scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
      return { scene, animations: [] };
    }),
  };
  inner.texLoader = { loadAsync: (url) => answer(url, () => new THREE.Texture()) };
  const count = (path: string) => net.asked.filter((p) => p === path).length;
  return { loader, net, count };
}

const PILLAR = MODELS.pillar as ModelAsset;
const STAFF = staffModelPath('duel_staff_sproto');

describe('AssetLoader: files that failed to load (SD-26)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });
  afterEach(() => void vi.restoreAllMocks());

  it('settles as missing, then loads on a retry without a page reload', async () => {
    const { loader, net } = setup();
    await loader.loadAll(undefined, ['duel_staff_sproto']);
    expect(loader.instantiate('pillar')).toBeNull();
    expect(loader.modelsReady(['pillar', 'wizardPlayer'])).toBe(true);
    expect(loader.propSettled(STAFF)).toBe(true);

    net.down = false;
    const got = (await loader.retryFailed())!;
    for (const key of ['wizardPlayer', 'wizardRival', 'pillar', 'pillarBroken', 'pillarDebris', 'arenaRuins', 'brazier', 'lifePack'] as const) {
      expect(got.models.has(key), key).toBe(true);
      expect(loader.instantiate(key), key).not.toBeNull();
    }
    expect(loader.instantiateProp(STAFF)).not.toBeNull();
    expect(loader.peekModel(PILLAR.path)).toBeTruthy();
    for (const p of got.paths) if (p === TEXTURES.floorNormal.path) expect(loader.texture('floorNormal')).not.toBeNull();

    // Everything is in: nothing left to ask for.
    const asked = net.asked.length;
    expect(await loader.retryFailed()).toBeNull();
    expect(net.asked).toHaveLength(asked);
  });

  it('the next request for a failed file fetches it again; a loaded one is not fetched twice', async () => {
    const { loader, net, count } = setup();
    expect(await loader.loadModelAsset(PILLAR)).toBeNull();
    expect(await loader.loadProp(STAFF)).toBeNull();
    net.down = false;
    expect(await loader.loadModelAsset(PILLAR)).not.toBeNull();
    expect(await loader.loadProp(STAFF)).not.toBeNull();
    await loader.loadModelAsset(PILLAR);
    await loader.loadProp(STAFF);
    expect(count(PILLAR.path)).toBe(2);
    expect(count(STAFF)).toBe(2);
    await loader.ensureModels(['pillar']);
    expect(loader.instantiate('pillar')).not.toBeNull();
  });

  it('shares requests in flight', async () => {
    const { loader, net, count } = setup();
    await loader.ensureModels(['pillar']);
    net.down = false;
    const before = count(PILLAR.path);
    await Promise.all([loader.retryFailed(), loader.retryFailed(), loader.loadModelAsset(PILLAR), loader.ensureModels(['pillar'])]);
    expect(count(PILLAR.path)).toBe(before + 1);
  });

  it('a dead network gets one request per file and retry, and nothing in between', async () => {
    const { loader, net, count } = setup();
    await loader.ensureModels(['pillar']);
    const first = count(PILLAR.path);
    expect(await loader.retryFailed()).toBeNull();
    expect(count(PILLAR.path)).toBe(first + 1);
    // What the game asks on every frame or menu does not fetch.
    loader.modelsReady(['pillar']);
    loader.instantiate('pillar');
    loader.peekModel(PILLAR.path);
    expect(count(PILLAR.path)).toBe(first + 1);
    net.down = false;
    expect((await loader.retryFailed())!.models.has('pillar')).toBe(true);
  });

  it('a file that is not on disk is not asked for, nor retried', async () => {
    const { loader, net } = setup();
    expect(await loader.loadModelAsset({ path: 'models/qa_nope.glb' })).toBeNull();
    expect(await loader.retryFailed()).toBeNull();
    expect(net.asked).toEqual([]);
  });
});

describe('AssetLoader: copies of a rigged model (SD-16)', () => {
  /** Two skinned parts on one rig; `inverse` moves the second part's rest pose. */
  function rig(inverse = 0) {
    const root = new THREE.Group();
    const bones = [new THREE.Bone(), new THREE.Bone()];
    bones[0].add(bones[1]);
    root.add(bones[0]);
    for (const dx of [0, inverse]) {
      const mesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
      // As GLTFLoader does: a skeleton object per mesh, the bones shared.
      mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4().makeTranslation(dx, 0, 0))), new THREE.Matrix4());
      root.add(mesh);
    }
    return { root, animations: [], skinned: true } as unknown as Parameters<AssetLoader['instantiateModel']>[0];
  }
  const skeletons = (o: THREE.Object3D) => {
    const all: THREE.Skeleton[] = [];
    o.traverse((c) => (c as THREE.SkinnedMesh).isSkinnedMesh && all.push((c as THREE.SkinnedMesh).skeleton));
    return all;
  };

  it('the parts of one rig share a skeleton (one bone texture); two copies do not', () => {
    const loader = new AssetLoader(), t = rig();
    const [a, b] = [skeletons(loader.instantiateModel(t).root), skeletons(loader.instantiateModel(t).root)];
    expect(a).toHaveLength(2);
    expect(a[0]).toBe(a[1]);
    expect(b[0]).not.toBe(a[0]);
    expect(b[0].bones[0]).not.toBe(a[0].bones[0]);
  });

  it('parts with another rest pose keep their own', () => {
    const [x, y] = skeletons(new AssetLoader().instantiateModel(rig(1)).root);
    expect(x).not.toBe(y);
  });
});
