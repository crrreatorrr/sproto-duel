/**
 * Where the touch buttons go, as plain numbers (no DOM): Bolt big in the corner under the thumb,
 * the quick ones (Blast, Shield, Roll) in an arc round it, the rest in a second arc, and the boss
 * spells in a third (a row above the arcs when the phone is upright: there is no width for it).
 * Sizes are for the right-handed layout, measured from the bottom-right corner; the left-handed one
 * is its mirror image. TouchControls hands the numbers to touch.css, which adds the notch.
 */
import type { RewardSpellId } from '../../spells/rewardCatalog';
import type { TouchCast, TouchZone } from './TouchState';
import { TOUCH } from './touchConfig';

/** A button's center from the corner (px, right and up), and its size. */
export interface Spot {
  right: number;
  up: number;
  size: number;
}

export interface Screen {
  width: number;
  height: number;
  /** Notch and home bar. */
  safe: { top: number; right: number; bottom: number; left: number };
}

/** What a size setting of 1 means, in px. */
const BOLT = { right: 62, up: 60, size: 88 };
const MAIN = 60;
const REWARD = 48;
/** Arc: distance from Bolt's center, and the angle of each button (180 = left of it, 90 = above). */
const ARCS: Partial<Record<TouchCast, [ring: number, degrees: number]>> = {
  dodge: [86, 180],
  shield: [86, 135],
  blast: [86, 90],
  jump: [152, 170],
  stun: [152, 140],
  ultimate: [152, 110],
};
const MAIN_IDS = ['bolt', ...Object.keys(ARCS)] as TouchCast[];
/** Under this the buttons are too small to hit, whatever they cover. */
const MIN_SCALE = 0.74;
const REWARDS: readonly RewardSpellId[] = ['carpet', 'pump', 'vape', 'lockon', 'breath'];
const REWARD_ARC = { ring: 214, from: 186, step: -16 };
/** Upright: the boss spells' row, above the second arc. */
const REWARD_ROW = { up: 273, first: 38, step: 56 };
/** How far the arcs reach at size 1: up, and left without and with the boss spells. */
const REACH = { up: 268, left: 243, leftWithRewards: 300 };

/** Taller than wide, or close to it: a phone held upright, and one player's half of a split screen. */
export const isUpright = (s: Screen): boolean => s.width < s.height * 1.25;

/**
 * The button size that fits: the player's setting, a little more on a tablet, and never so big that
 * the arcs reach the health bars, the crosshair or the move stick. Left-handed, the arcs start from
 * the left side's notch.
 */
export function buttonScale(screen: Screen, setting: number, leftHanded = false): number {
  const s = leftHanded ? { ...screen, safe: { ...screen.safe, left: screen.safe.right, right: screen.safe.left } } : screen;
  const w = s.width - s.safe.left - s.safe.right;
  const h = s.height - s.safe.top - s.safe.bottom;
  const tablet = Math.min(s.width, s.height) >= 600 ? 1.15 : 1;
  const across = isUpright(s)
    // The stick needs its own room beside the arcs.
    ? (w - 2 * TOUCH.stick.radius - 24) / REACH.left
    // The crosshair (screen center) stays clear of the boss spells.
    : (s.width / 2 - s.safe.right - 34) / REACH.leftWithRewards;
  // The health bars stay clear of all of them.
  let k = Math.min(setting * tablet, across, (h - 92) / REACH.up);
  // Half a screen (Local Versus) has its crosshair between the arcs' reach and the stick.
  while (k > MIN_SCALE && nearCrosshair(s, k)) k -= 0.02;
  return Math.max(MIN_SCALE, k);
}

/** One of the spells, jump or roll sits on the crosshair, or as good as. */
function nearCrosshair(s: Screen, k: number): boolean {
  const right = s.width / 2 - s.safe.right, up = s.height / 2 - s.safe.bottom;
  const spots = arrange(s, k);
  return MAIN_IDS.some((id) => Math.hypot(spots[id].right - right, spots[id].up - up) < spots[id].size / 2 + 18);
}

/** Every button's spot for button scale `k`. */
export function arrange(s: Screen, k: number): Record<TouchCast, Spot> {
  const out = { bolt: { right: BOLT.right * k, up: BOLT.up * k, size: BOLT.size * k } } as Record<TouchCast, Spot>;
  const onArc = (ring: number, degrees: number, size: number): Spot => {
    const a = (degrees * Math.PI) / 180;
    return { right: (BOLT.right - Math.cos(a) * ring) * k, up: (BOLT.up + Math.sin(a) * ring) * k, size };
  };
  const main = Math.max(TOUCH.minTarget, MAIN * k);
  for (const [id, [ring, degrees]] of Object.entries(ARCS) as [TouchCast, [number, number]][]) out[id] = onArc(ring, degrees, main);
  const size = Math.max(TOUCH.minTarget, REWARD * k);
  const step = Math.max(size + 4, REWARD_ROW.step * k);
  REWARDS.forEach((id, i) => {
    out[id] = isUpright(s)
      ? { right: Math.max(size / 2 + 8, REWARD_ROW.first * k) + step * i, up: REWARD_ROW.up * k, size }
      : onArc(REWARD_ARC.ring, REWARD_ARC.from + REWARD_ARC.step * i, size);
  });
  return out;
}

/** The part of the screen where a finger becomes the move stick (the other side when left-handed). */
export function stickZone(s: Screen, leftHanded: boolean): TouchZone {
  const upright = isUpright(s);
  const across = s.width * (upright ? 0.46 : 0.42);
  return {
    left: leftHanded ? s.width - across : 0,
    right: leftHanded ? s.width : across,
    // Below the health bars; upright, the lower half (the upper one turns the camera).
    top: s.height * (upright ? 0.5 : 0.22),
    bottom: s.height,
  };
}

/** Where the stick waits: a hint of where to put the thumb. */
export function stickRest(s: Screen, leftHanded: boolean, radius: number): { x: number; y: number } {
  const inset = radius + 26;
  return {
    x: leftHanded ? s.width - s.safe.right - inset : s.safe.left + inset,
    y: s.height - s.safe.bottom - radius - 34,
  };
}
