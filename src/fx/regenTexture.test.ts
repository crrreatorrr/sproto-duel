// @vitest-environment happy-dom
import * as THREE from 'three';
import { WebGLProperties } from 'three/src/renderers/webgl/WebGLProperties.js';
import { WebGLTextures } from 'three/src/renderers/webgl/WebGLTextures.js';
import { expect, it } from 'vitest';
import { RegenTexture } from './textures';

/**
 * three.js's own texture code on a stand-in for WebGL that remembers how big each texture was made.
 * As in WebGL 2 that size is final: a bigger picture is refused (GL error 1281) and never shows.
 */
function gpu() {
  const made = new Map<object, { size: number; shows: number }>();
  let bound: object = {};
  const gl = new Proxy({ createTexture: () => ({}), deleteTexture: (t: object) => made.delete(t) } as Record<string, unknown>, {
    get: (o, k: string) => o[k] ?? (/^[A-Z]/.test(k) ? k : () => undefined),
  });
  const state = {
    activeTexture() {}, pixelStorei() {},
    bindTexture: (_type: unknown, t: object) => { bound = t; },
    texStorage2D: (_t: unknown, _levels: number, _f: unknown, w: number) => made.set(bound, { size: w, shows: 0 }),
    texSubImage2D: (_t: unknown, _l: number, _x: number, _y: number, _f: unknown, _type: unknown, image: { width: number }) => {
      const t = made.get(bound)!;
      if (image.width <= t.size) t.shows = image.width;
    },
  };
  const info = { memory: { textures: 0, geometries: 0 } };
  const textures = new (WebGLTextures as unknown as new (...a: unknown[]) => WebGLTextures)(
    gl, { has: () => false, get: () => null }, state, new WebGLProperties(), { maxTextureSize: 4096, getMaxAnisotropy: () => 1 }, { convert: () => 0 }, info,
  );
  return {
    info,
    /** Draw something with `t` on it, and return the width of the picture that shows (0: blank). */
    draw(t: THREE.Texture): number {
      textures.setTexture2D(t, 0);
      return made.get(bound)?.shows ?? 0;
    },
  };
}

const picture = () => Object.assign(document.createElement('canvas'), { width: 512, height: 512 });

it('shows its picture again after the warm-up of another fight drew it while it was put away', () => {
  const { draw, info } = gpu();
  const ground = new RegenTexture(picture);
  expect(draw(ground.texture)).toBe(512);
  for (let visit = 0; visit < 3; visit++) {
    ground.release();
    // Renderer.precompile draws the hidden parts of the scene too: this one's 1 px stand-in is uploaded.
    expect(draw(ground.texture)).toBe(1);
    expect(draw(ground.acquire())).toBe(512);
  }
  expect(info.memory.textures).toBe(1);
});

it('frees its picture while it is put away, and keeps it when it is asked for twice', () => {
  const { draw, info } = gpu();
  let drawn = 0;
  const ground = new RegenTexture(() => { drawn++; return picture(); });
  draw(ground.acquire());
  draw(ground.acquire());
  expect([drawn, info.memory.textures]).toEqual([1, 1]);
  ground.release();
  expect(info.memory.textures).toBe(0);
  expect(draw(ground.acquire())).toBe(512);
  expect([drawn, info.memory.textures]).toEqual([2, 1]);
});
