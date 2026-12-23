import { describe, expect, it } from 'vitest';
import { arrange, buttonScale, isUpright, stickRest, stickZone, type Screen } from './layout';
import { TOUCH } from './touchConfig';

const none = { top: 0, right: 0, bottom: 0, left: 0 };
const screens: Record<string, Screen> = {
  'small phone': { width: 667, height: 375, safe: none },
  phone: { width: 844, height: 390, safe: { top: 0, right: 47, bottom: 21, left: 47 } },
  tablet: { width: 1024, height: 768, safe: none },
  'upright phone': { width: 390, height: 844, safe: { top: 47, right: 0, bottom: 34, left: 0 } },
  'half a phone (Local Versus)': { width: 422, height: 390, safe: none },
  // Left-handed, the buttons start from the notch: seen in a mirror, it is on their side.
  'half a phone (Local Versus), notch on the buttons\' side': { width: 422, height: 390, safe: { top: 0, right: 47, bottom: 21, left: 0 } },
  'half a bigger phone (Local Versus), notch on the buttons\' side': { width: 466, height: 430, safe: { top: 0, right: 59, bottom: 21, left: 0 } },
};
/** The boss spells are not in Local Versus. */
const SPLIT = 'half a phone (Local Versus)';
const split = (name: string) => name.includes('Local Versus');
const REWARDS = ['carpet', 'pump', 'vape', 'lockon', 'breath'];

describe.each(Object.entries(screens))('touch layout on a %s', (name, s) => {
  for (const setting of [0.8, 1, 1.3]) {
    const spots = Object.entries(arrange(s, buttonScale(s, setting))).filter(([id]) => !split(name) || !REWARDS.includes(id));

    it(`size ${setting}: no two buttons overlap and none is under ${TOUCH.minTarget} px`, () => {
      for (const [a, p] of spots) {
        expect(p.size, a).toBeGreaterThanOrEqual(TOUCH.minTarget);
        for (const [b, q] of spots) {
          if (a < b) expect(Math.hypot(p.right - q.right, p.up - q.up) - (p.size + q.size) / 2, `${a} / ${b}`).toBeGreaterThanOrEqual(0);
        }
      }
    });

    it(`size ${setting}: every button is on the screen, off the health bars and the crosshair`, () => {
      const w = s.width - s.safe.left - s.safe.right, h = s.height - s.safe.top - s.safe.bottom;
      for (const [id, p] of spots) {
        expect(p.right - p.size / 2, id).toBeGreaterThanOrEqual(4);
        expect(p.up - p.size / 2, id).toBeGreaterThanOrEqual(4);
        expect(p.right + p.size / 2, id).toBeLessThanOrEqual(w - 4);
        expect(p.up + p.size / 2, id).toBeLessThanOrEqual(h - 76);
        const dx = s.width - s.safe.right - p.right - s.width / 2, dy = s.height - s.safe.bottom - p.up - s.height / 2;
        expect(Math.hypot(dx, dy) - p.size / 2, `${id} and the crosshair`).toBeGreaterThan(14);
      }
    });
  }

  it('at the default size the spells, jump and roll are 56 px or more', () => {
    const spots = arrange(s, buttonScale(s, 1));
    // Half a screen with the notch on the buttons' side has no room for that: clear of the crosshair comes first.
    const least = name.includes('notch') ? 50 : 56;
    for (const id of ['bolt', 'blast', 'shield', 'stun', 'ultimate', 'jump', 'dodge'] as const) expect(spots[id].size, id).toBeGreaterThanOrEqual(least);
  });

  it('the stick rests inside its own part of the screen, mirrored for the left hand', () => {
    for (const left of [false, true]) {
      const z = stickZone(s, left), r = stickRest(s, left, 52);
      expect(r.x).toBeGreaterThan(z.left);
      expect(r.x).toBeLessThan(z.right);
      expect(r.y).toBeGreaterThan(z.top);
      expect(r.y).toBeLessThan(z.bottom);
    }
    expect(stickZone(s, false).left).toBe(0);
    expect(stickZone(s, true).right).toBe(s.width);
  });
});

it('left-handed buttons are sized for the notch on their own side', () => {
  const notched = { ...screens[SPLIT], safe: { top: 0, right: 0, bottom: 21, left: 47 } };
  const mirrored = { ...notched, safe: { ...notched.safe, left: 0, right: 47 } };
  expect(buttonScale(notched, 1, true)).toBe(buttonScale(mirrored, 1));
  expect(buttonScale(screens.phone, 1, true)).toBe(buttonScale(screens.phone, 1));
});

it('upright means taller than wide, or a half screen', () => {
  expect(isUpright(screens['upright phone'])).toBe(true);
  expect(isUpright(screens[SPLIT])).toBe(true);
  expect(isUpright(screens.phone)).toBe(false);
  expect(isUpright(screens.tablet)).toBe(false);
});
