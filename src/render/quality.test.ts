import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import {
  QUALITY, SLOW, SlowWatch, autoGraphics, autoLevel, deviceFacts, graphicsLabel, lowerLevel, mayStepDown, pixelRatioFor, resolveLevel,
  type DeviceFacts,
} from './quality';

const DESKTOP: DeviceFacts = { coarse: false, fine: true, shortSide: 1080, memory: 8, cores: 10 };
const PHONE: DeviceFacts = { coarse: true, fine: false, shortSide: 390 };

describe('graphics levels', () => {
  it('High is the look the game always had, straight from CONFIG', () => {
    expect(QUALITY.high).toMatchObject({
      maxPixelRatio: CONFIG.render.maxPixelRatio, bloom: true, bloomDivisor: 2, splitBloomDivisor: CONFIG.versus.bloomResDivisor,
      shadows: true, shadowMapSize: CONFIG.render.shadowMapSize, splitShadowMapSize: CONFIG.versus.shadowMapSize,
    });
    for (const [dpr, w, h] of [[1, 1920, 1080], [2, 1728, 1117], [2, 3840, 2160]]) {
      expect(pixelRatioFor(QUALITY.high, dpr, w, h)).toBe(Math.min(dpr, CONFIG.render.maxPixelRatio));
    }
  });

  it('each level down draws no more of anything', () => {
    for (const [a, b] of [[QUALITY.high, QUALITY.medium], [QUALITY.medium, QUALITY.low]]) {
      expect(b.maxPixelRatio).toBeLessThan(a.maxPixelRatio);
      expect(b.maxPixels).toBeLessThan(a.maxPixels);
      expect(Number(b.bloom)).toBeLessThanOrEqual(Number(a.bloom));
      expect(Number(b.shadows)).toBeLessThanOrEqual(Number(a.shadows));
      expect(b.shadowMapSize).toBeLessThanOrEqual(a.shadowMapSize);
      expect(b.splitShadowMapSize).toBeLessThanOrEqual(a.splitShadowMapSize);
    }
  });

  it('a big window keeps to the pixel budget, a phone gets its full ratio', () => {
    const r = pixelRatioFor(QUALITY.low, 1, 2560, 1440);
    expect(2560 * 1440 * r * r).toBeCloseTo(QUALITY.low.maxPixels, -2);
    expect(pixelRatioFor(QUALITY.medium, 3, 844, 390)).toBe(QUALITY.medium.maxPixelRatio);
    expect(pixelRatioFor(QUALITY.low, 1, 7680, 4320)).toBe(0.5);
  });
});

describe('Auto', () => {
  it('a computer gets High, whatever it reports and however small its screen', () => {
    expect(autoLevel(DESKTOP)).toBe('high');
    expect(autoLevel({ ...DESKTOP, memory: 2, cores: 2 })).toBe('high');
    expect(autoLevel({ coarse: false, fine: false, shortSide: Infinity })).toBe('high');
  });

  it('a touch laptop is a computer, also at 960x540; a phone with a mouse is a phone', () => {
    const level = (media: string[]) => {
      vi.stubGlobal('navigator', { maxTouchPoints: 10, deviceMemory: 8, hardwareConcurrency: 8 });
      vi.stubGlobal('screen', { width: 960, height: 540 });
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: media.includes(q) }));
      try {
        return autoLevel(deviceFacts());
      } finally {
        vi.unstubAllGlobals();
      }
    };
    expect(level(['(pointer: fine)', '(any-pointer: fine)', '(any-pointer: coarse)'])).toBe('high');
    expect(level(['(pointer: coarse)', '(any-pointer: fine)', '(any-pointer: coarse)'])).toBe('medium');
  });

  it('phones and tablets get Medium, also when they report nothing (iPhone) or have a stylus', () => {
    expect(autoLevel(PHONE)).toBe('medium');
    expect(autoLevel({ ...PHONE, cores: 2 })).toBe('medium');
    expect(autoLevel({ ...PHONE, shortSide: 820 })).toBe('medium');
    expect(autoLevel({ ...PHONE, fine: true })).toBe('medium');
    expect(autoLevel({ ...PHONE, memory: 8, cores: 8 })).toBe('medium');
  });

  it('a clearly weak one gets Low', () => {
    expect(autoLevel({ ...PHONE, memory: 2, cores: 8 })).toBe('low');
    expect(autoLevel({ ...PHONE, memory: 4, cores: 4 })).toBe('low');
    expect(autoLevel({ ...PHONE, memory: 4, cores: 8 })).toBe('medium');
    expect(autoLevel({ ...PHONE, shortSide: 320 })).toBe('low');
  });
});

describe('SlowWatch', () => {
  /** Feed `seconds` of fight at `fps`; how many times it said "too slow". */
  const run = (w: SlowWatch, seconds: number, fps: number) => {
    let n = 0;
    for (let i = 0; i < Math.round(seconds * fps); i++) if (w.frame(1 / fps) === 'slow') n++;
    return n;
  };
  const enough = SLOW.settle + SLOW.window + 1;

  it('says so after several slow seconds, not before', () => {
    expect(run(new SlowWatch(), SLOW.settle + SLOW.window - 1, 25)).toBe(0);
    expect(run(new SlowWatch(), enough, 25)).toBe(1);
  });

  it('leaves 40, 60 and 120 frames a second alone', () => {
    for (const fps of [40, 60, 120]) expect(run(new SlowWatch(), 60, fps)).toBe(0);
  });

  it('a few hitches do not count', () => {
    const w = new SlowWatch();
    let slow = 0;
    for (let s = 0; s < 30; s++) {
      slow += run(w, 1, 60);
      if (s % 3 === 0 && w.frame(0.8)) slow++;
    }
    expect(slow).toBe(0);
  });

  it('one long stall does not end the wait at the start', () => {
    const w = new SlowWatch();
    w.frame(3);
    expect(run(w, SLOW.window + 1, 25)).toBe(0);
  });

  it('a pause starts it over', () => {
    const w = new SlowWatch();
    for (let i = 0; i < 5; i++) {
      expect(run(w, SLOW.settle + SLOW.window - 1, 25)).toBe(0);
      w.reset();
    }
  });

  /** Verdicts of a long fight in which each drop changes the frame rate to the next of `rates`. */
  const fight = (rates: number[], drops = rates.length - 1) => {
    const w = new SlowWatch();
    const said: string[] = [];
    let level = 0;
    for (let t = 0; t < 120;) {
      const dt = 1 / rates[level];
      t += dt;
      const v = w.frame(dt, level < drops);
      if (!v) continue;
      said.push(v);
      level += v === 'slow' ? 1 : -1;
    }
    return { said, level };
  };

  it('drops once more when the first drop helped but not enough', () => {
    expect(fight([20, 28, 45])).toEqual({ said: ['slow', 'slow'], level: 2 });
    expect(fight([25, 50, 60])).toEqual({ said: ['slow'], level: 1 });
  });

  it('a capped frame rate is not a slow device: the drop is taken back, once', () => {
    expect(fight([30, 30, 30])).toEqual({ said: ['slow', 'no help'], level: 0 });
    expect(fight([20, 30, 30])).toEqual({ said: ['slow', 'slow', 'no help'], level: 1 });
  });

  it('tells 8 from 12 frames a second, and stays at the bottom when nothing is left to drop', () => {
    expect(fight([8, 12, 16])).toEqual({ said: ['slow', 'slow'], level: 2 });
    expect(fight([12], 0)).toEqual({ said: [], level: 0 });
  });

  it('a heavier fight during the trial does not bring the heavier level back', () => {
    const w = new SlowWatch();
    expect(run(w, enough, 30)).toBe(1);
    const said = [];
    // Down to Low, and the next fight only makes 24, then 18: nothing is taken back, nothing is left to drop.
    for (const fps of [24, 18]) for (let i = 0; i < 30 * fps; i++) said.push(w.frame(1 / fps, false));
    expect(said.filter(Boolean)).toEqual([]);
    // With a level left it drops again.
    const v = new SlowWatch();
    expect(run(v, enough, 30)).toBe(1);
    expect(run(v, enough, 24)).toBe(1);
  });

  it('a pause during the trial does not end it', () => {
    const w = new SlowWatch();
    expect(run(w, enough, 30)).toBe(1);
    w.reset();
    expect(w.judging).toBe(true);
    let last: unknown = null;
    for (let i = 0; i < enough * 30; i++) last = w.frame(1 / 30) ?? last;
    expect(last).toBe('no help');
    expect(w.judging).toBe(false);
  });
});

describe('Auto for this visit', () => {
  afterEach(() => { autoGraphics.picked = autoGraphics.was = null; });

  it('steps down to Low and stays there; the menu names the level', () => {
    autoGraphics.picked = 'high';
    expect(graphicsLabel('auto')).toBe('Auto (High)');
    expect(autoGraphics.stepDown()).toBe(true);
    expect(graphicsLabel('auto')).toBe('Auto (Medium)');
    expect(autoGraphics.stepDown()).toBe(true);
    expect(autoGraphics.stepDown()).toBe(false);
    expect(resolveLevel('auto')).toBe('low');
    expect(resolveLevel('high')).toBe('high');
    expect(graphicsLabel('high')).toBe('High');
    expect(lowerLevel('low')).toBeNull();
  });

  it('takes back only the last step', () => {
    autoGraphics.picked = 'high';
    expect(autoGraphics.stepBack()).toBe(false);
    autoGraphics.stepDown();
    autoGraphics.stepDown();
    expect(autoGraphics.stepBack()).toBe(true);
    expect(autoGraphics.level).toBe('medium');
    expect(autoGraphics.stepBack()).toBe(false);
  });

  it('scripted browsers keep their level unless asked', () => {
    expect(mayStepDown({ userAgent: 'Mozilla/5.0 Safari' }, '', PHONE)).toBe(true);
    expect(mayStepDown({ webdriver: true }, '?qa', PHONE)).toBe(false);
    expect(mayStepDown({ userAgent: 'HeadlessChrome/140' }, '', PHONE)).toBe(false);
    expect(mayStepDown({ webdriver: true }, '?autoquality', PHONE)).toBe(true);
  });

  it('a computer never steps down by itself, however slow or small it is', () => {
    const slow = { ...DESKTOP, memory: 2, cores: 2 };
    for (const d of [DESKTOP, slow, { ...slow, shortSide: 540 }]) {
      expect(mayStepDown({ userAgent: 'Mozilla/5.0 Safari' }, '', d)).toBe(false);
      expect(mayStepDown({}, '?autoquality', d)).toBe(false);
    }
  });
});
