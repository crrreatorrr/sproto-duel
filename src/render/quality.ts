import { CONFIG } from '../config';

/** The Graphics choice in Settings: a fixed level, or 'auto' for the one this device should handle. */
export type GraphicsLevel = 'low' | 'medium' | 'high';
export type GraphicsSetting = 'auto' | GraphicsLevel;
export const GRAPHICS_SETTINGS: readonly GraphicsSetting[] = ['auto', 'low', 'medium', 'high'];
export const GRAPHICS_LABEL: Record<GraphicsLevel, string> = { low: 'Low', medium: 'Medium', high: 'High' };

/** What a level lets the renderer do. The Bloom and Shadows switches can turn their part off, never on. */
export interface QualitySpec {
  /** Cap on the drawing buffer's pixels per CSS pixel. */
  maxPixelRatio: number;
  /** Cap on the drawing buffer's pixels: a big window on a weak GPU draws fewer per CSS pixel. */
  maxPixels: number;
  bloom: boolean;
  /** The bloom buffers' size: the view's divided by this (one view, and each split-screen half). */
  bloomDivisor: number;
  splitBloomDivisor: number;
  shadows: boolean;
  shadowMapSize: number;
  splitShadowMapSize: number;
}

/** `high` is the game's own look, straight from CONFIG: no pixel cap, half-size bloom, full shadows. */
export const QUALITY: Record<GraphicsLevel, QualitySpec> = {
  high: {
    maxPixelRatio: CONFIG.render.maxPixelRatio, maxPixels: Infinity,
    bloom: true, bloomDivisor: 2, splitBloomDivisor: CONFIG.versus.bloomResDivisor,
    shadows: true, shadowMapSize: CONFIG.render.shadowMapSize, splitShadowMapSize: CONFIG.versus.shadowMapSize,
  },
  medium: {
    maxPixelRatio: 1.25, maxPixels: 1920 * 1080,
    bloom: true, bloomDivisor: 4, splitBloomDivisor: 4,
    shadows: true, shadowMapSize: 1024, splitShadowMapSize: 1024,
  },
  low: {
    maxPixelRatio: 1, maxPixels: 1280 * 720,
    bloom: false, bloomDivisor: 4, splitBloomDivisor: 4,
    shadows: false, shadowMapSize: 1024, splitShadowMapSize: 1024,
  },
};

/** Pixels per CSS pixel for a `w` x `h` window on a screen with `dpr`. */
export function pixelRatioFor(spec: QualitySpec, dpr: number, w: number, h: number): number {
  const ratio = Math.min(dpr, spec.maxPixelRatio);
  const fit = Math.sqrt(spec.maxPixels / Math.max(1, w * h));
  // Never under half: past that, names and spells stop being readable.
  return fit < ratio ? Math.max(Math.min(0.5, ratio), fit) : ratio;
}

/** What the Auto rule knows about the device. */
export interface DeviceFacts {
  /** The main pointer is a finger. */
  coarse: boolean;
  /** Some pointer is precise (mouse, trackpad, stylus). */
  fine: boolean;
  /** The screen's shorter side in CSS pixels, whichever way it is held. */
  shortSide: number;
  /** navigator.deviceMemory (GB, at most 8): Chrome only. */
  memory?: number;
  /** navigator.hardwareConcurrency. Safari rounds it down, so it never counts without `memory`. */
  cores?: number;
}

/** A phone's screen is under this wide (CSS pixels), even with a stylus or a mouse attached. */
const PHONE_SHORT_SIDE = 600;

/** A computer's main pointer is a mouse or trackpad. Neither a touch screen nor a small one makes it a phone. */
const isComputer = (d: DeviceFacts) => !d.coarse;

/**
 * Auto's level: high on a computer, medium on a phone or tablet, low on one that is clearly weak.
 * iPhones report neither memory nor GPU: they get medium, unless the screen is the size of the
 * oldest ones that still run the game.
 */
export function autoLevel(d: DeviceFacts): GraphicsLevel {
  // A tablet with a trackpad or a mouse is as good as one.
  if (isComputer(d) || (d.fine && d.shortSide >= PHONE_SHORT_SIDE)) return 'high';
  if (d.shortSide <= 320) return 'low';
  if (d.memory !== undefined && (d.memory <= 2 || (d.memory <= 4 && (d.cores ?? 8) <= 4))) return 'low';
  return 'medium';
}

/** Read the facts from this browser. */
export function deviceFacts(): DeviceFacts {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const match = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;
  const s = typeof screen === 'undefined' ? null : screen;
  return {
    coarse: match('(pointer: coarse)'),
    fine: match('(any-pointer: fine)'),
    shortSide: s ? Math.min(s.width, s.height) : Infinity,
    memory: nav.deviceMemory,
    cores: nav.hardwareConcurrency,
  };
}

/** One level down, or null at the bottom. */
export function lowerLevel(level: GraphicsLevel): GraphicsLevel | null {
  return level === 'high' ? 'medium' : level === 'medium' ? 'low' : null;
}

/** When a fight counts as too slow. */
export const SLOW = {
  /** Fight time measured before deciding (s). */
  window: 6,
  /** Skipped first: a fight's opening, or coming back from a pause, hitches while things load (s; a frame counts as in `window`). */
  settle: 2,
  /** Average frames per second under this are too slow. Clearly under 40, so a steady 40 is left alone. */
  fps: 37,
  /** The most one frame counts for (s): a single long hitch never decides. */
  longestFrame: 0.06,
  /** The same for telling whether a lower level helped, where 8 and 12 frames a second must differ (s). */
  longestCompared: 0.5,
  /** A lower level that is not this much faster is taken back, unless the fight itself got this much heavier. */
  gain: 1.1,
};

/** 'slow': draw less. 'no help': the last drop did not make it faster, so put it back. */
export type SlowVerdict = 'slow' | 'no help' | null;

/**
 * Watches the frame times of a fight and says when it runs too slowly. Every drop is a trial: a
 * browser that caps the frame rate (a phone saving power, a 30 Hz screen) looks just like a slow
 * device, and drawing less gains it nothing. Pure: the caller decides what a fight is and what to do.
 */
export class SlowWatch {
  private settled = 0;
  private time = 0;
  private compared = 0;
  private frames = 0;
  /** Frames per second before the drop on trial; 0 when none is. */
  private before = 0;
  private done = false;

  /** A drop is on trial. */
  get judging(): boolean {
    return this.before > 0;
  }

  /** Not fighting now (a menu, a pause, loading): what was measured no longer counts. */
  reset(): void {
    this.settled = this.time = this.compared = this.frames = 0;
  }

  /** One fight frame that took `dt` seconds, however long. `canDrop`: there is a lower level to try. */
  frame(dt: number, canDrop = true): SlowVerdict {
    if (this.done) return null;
    if (this.settled < SLOW.settle) {
      this.settled += Math.min(dt, SLOW.longestFrame);
      return null;
    }
    this.time += Math.min(dt, SLOW.longestFrame);
    this.compared += Math.min(dt, SLOW.longestCompared);
    this.frames++;
    if (this.time < SLOW.window) return null;
    const slow = this.frames / this.time < SLOW.fps;
    const fps = this.frames / this.compared;
    // Clearly slower than before the drop says nothing about the drop: the fight or the heat changed.
    const helped = fps >= this.before * SLOW.gain || fps * SLOW.gain < this.before;
    this.before = this.time = this.compared = this.frames = 0;
    if (!helped || (slow && !canDrop)) this.done = true;
    if (!helped) return 'no help';
    if (!slow || !canDrop) return null;
    this.settled = 0;
    this.before = fps;
    return 'slow';
  }
}

/**
 * May Auto draw less in a slow fight? Never on a computer: there Auto is High, and only the player
 * picks less. Scripted browsers (QA, screenshots) draw in software at a few frames a second: they keep
 * the level they started with, so runs compare. `?autoquality` turns the watcher on there too.
 */
export function mayStepDown(nav: { webdriver?: boolean; userAgent?: string }, search: string, device: DeviceFacts): boolean {
  if (isComputer(device)) return false;
  if (new URLSearchParams(search).has('autoquality')) return true;
  return !nav.webdriver && !/Headless/i.test(nav.userAgent ?? '');
}

/**
 * The level Auto stands for on this visit, shared by the renderer (which steps it down) and the
 * Settings menu (which names it). It starts over with the next visit.
 */
export const autoGraphics = {
  picked: null as GraphicsLevel | null,
  /** The level before the last step down. */
  was: null as GraphicsLevel | null,
  get level(): GraphicsLevel {
    return (this.picked ??= autoLevel(deviceFacts()));
  },
  /** One level down. False at the bottom. */
  stepDown(): boolean {
    const next = lowerLevel(this.level);
    if (!next) return false;
    this.was = this.level;
    this.picked = next;
    return true;
  },
  /** Take the last step down back. False when there is none. */
  stepBack(): boolean {
    if (!this.was) return false;
    this.picked = this.was;
    this.was = null;
    return true;
  },
};

export function resolveLevel(setting: GraphicsSetting): GraphicsLevel {
  return setting === 'auto' ? autoGraphics.level : setting;
}

/** The setting's name in the menu: "Auto (Medium)", "High". */
export function graphicsLabel(setting: GraphicsSetting): string {
  return setting === 'auto' ? `Auto (${GRAPHICS_LABEL[autoGraphics.level]})` : GRAPHICS_LABEL[setting];
}
