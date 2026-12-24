import * as THREE from 'three';
import { glowTexture } from '../fx/textures';

/**
 * The look of this player's bolts when an item changes it (The Remote: TV static). Colour only, and
 * only on this screen: the size, the hitbox, the sounds, the fight's log and the online snapshots
 * stay the staff's own. The grey has the brightness of the colour it replaces, so a bolt is about as
 * easy to see (the bloom gives the static of the palest staffs, Moonward and Nobu, some more light).
 */
export type BoltLook = 'static';

/** Pictures a second, as on an old television. */
const FRAMES = 24;
/** How far one picture is lighter or darker than the bolt itself. The mean over time is 1. */
const FLICKER = 0.16;

const tmp = new THREE.Color();

/** The grey with the brightness (linear luminance) of `hex`. */
export function staticGrey(hex: number): number {
  tmp.setHex(hex);
  const light = 0.2126 * tmp.r + 0.7152 * tmp.g + 0.0722 * tmp.b;
  return tmp.setRGB(light, light, light).getHex();
}

/** The colour a bolt of this look has instead of `hex`. */
export const boltLookColor = (look: BoltLook | null | undefined, hex: number): number => (look === 'static' ? staticGrey(hex) : hex);

/** 0..1, new for every picture and bolt. Not Math.random: nothing else that draws from it may shift. */
export function staticNoise(bolt: number, time: number): number {
  const n = Math.sin(Math.floor(time * FRAMES) * 12.9898 + bolt * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

/** The picture's light, around 1. */
export const staticLight = (noise: number): number => 1 + (noise * 2 - 1) * FLICKER;

/** The player asked their device for less motion: a bolt then keeps one still picture. */
export const stillPicture = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let snow: THREE.Texture | null = null;

/**
 * The bolt's round glow (`glowTexture`) broken into light and dark specks. A speck that is lighter on
 * one side is as much darker across the middle, so the glow as a whole keeps its brightness. Built
 * once, when the look is first worn.
 */
export function staticGlowTexture(): THREE.Texture {
  if (snow) return snow;
  const source = glowTexture().image as HTMLCanvasElement;
  const size = source.width;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.drawImage(source, 0, 0);
  const image = g.getImageData(0, 0, size, size);
  const px = image.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const across = size * size - 1 - i;
      if (i >= across) continue;
      // Wide, flat specks: the lines of the picture.
      const n = staticNoise(Math.floor(x / 7) + Math.floor(y / 4) * 31, 1);
      const alpha = px[i * 4 + 3];
      const swing = Math.round(Math.min(alpha, 255 - alpha) * 0.8 * (n * 2 - 1));
      px[i * 4 + 3] = alpha + swing;
      px[across * 4 + 3] = px[across * 4 + 3] - swing;
    }
  }
  g.putImageData(image, 0, 0);
  snow = new THREE.CanvasTexture(canvas);
  snow.colorSpace = THREE.SRGBColorSpace;
  return snow;
}
