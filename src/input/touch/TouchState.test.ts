import { beforeEach, describe, expect, it } from 'vitest';
import { TOUCH } from './touchConfig';
import { buttonAt, TouchState, type TouchAction, type TouchButton, type TouchLayout } from './TouchState';

const button = (id: TouchAction, x: number, y: number, r = 30): TouchButton => ({ id, x, y, halfW: r, halfH: r, round: r });
const LAYOUT: TouchLayout = {
  width: 844,
  height: 390,
  stick: { left: 0, top: 80, right: 350, bottom: 390 },
  radius: 50,
  buttons: [button('bolt', 780, 330, 44), button('dodge', 694, 330), button('blast', 780, 244), button('shield', 719, 269), { id: 'pause', x: 814, y: 30, halfW: 22, halfH: 22, round: 12 }],
};
/** The middle of nothing on the right: turns the camera. */
const OPEN = { x: 500, y: 150 };

let t: TouchState;
beforeEach(() => {
  t = new TouchState();
  t.setLayout(LAYOUT);
});

describe('touch: the move stick', () => {
  it('appears where the finger lands, is analog, and centers when it lifts', () => {
    t.down(1, 150, 300);
    expect(t.stick).toMatchObject({ x: 150, y: 300, dx: 0, dy: 0 });
    expect(t.move).toEqual({ x: 0, y: 0 });
    t.drag(1, 150 + 30, 300);
    const half = t.move.x;
    expect(half).toBeGreaterThan(0.3);
    expect(half).toBeLessThan(0.7);
    t.drag(1, 150, 300 - 50);
    expect(t.move.x).toBeCloseTo(0);
    expect(t.move.y).toBeCloseTo(-1);
    t.up(1);
    expect(t.stick).toBeNull();
    expect(t.move).toEqual({ x: 0, y: 0 });
  });

  it('a resting thumb inside the dead zone does not walk', () => {
    t.down(1, 150, 300);
    t.drag(1, 150 + 50 * TOUCH.stick.deadzone * 0.9, 300);
    expect(t.move.x).toBe(0);
  });

  it('sprints past the edge, with hysteresis, and never moves faster than 1', () => {
    t.down(1, 150, 250);
    t.drag(1, 150 + 50 * 1.4, 250);
    expect(t.sprint).toBe(false);
    t.drag(1, 150 + 50 * 1.6, 250);
    expect(t.sprint).toBe(true);
    expect(Math.hypot(t.move.x, t.move.y)).toBeCloseTo(1);
    t.drag(1, 150 + 50 * 1.4, 250);
    expect(t.sprint).toBe(true);
    t.drag(1, 150 + 50 * 1.1, 250);
    expect(t.sprint).toBe(false);
    expect(t.move.x).toBeCloseTo(1);
  });

  it('follows a finger that runs far away, so turning back is short', () => {
    t.down(1, 100, 250);
    t.drag(1, 300, 250);
    expect(t.stick!.dx).toBeCloseTo(50 * TOUCH.stick.follow);
    // From there a quarter of the way back already points left.
    t.drag(1, 300 - 50 * (TOUCH.stick.follow + 1), 250);
    expect(t.move.x).toBeLessThan(-0.9);
  });

  it('sprints toward a screen edge that leaves no room for the push', () => {
    t.down(1, 60, 250);
    t.drag(1, 2, 250);
    expect(t.move.x).toBeCloseTo(-1);
    expect(t.sprint).toBe(true);
  });

  it('a thumb that lands close to the edge still gets full speed and a sprint toward it', () => {
    for (const from of [20, 40, 56]) {
      t.down(1, from, 250);
      expect(t.sprint, `landing at ${from}`).toBe(false);
      t.drag(1, 2, 250);
      expect(t.move.x, `from ${from}`).toBeCloseTo(-1);
      expect(t.sprint, `from ${from}`).toBe(true);
      t.up(1);
    }
  });

  it('a hand resting on the edge of the phone does not sprint', () => {
    t.down(1, 3, 250);
    t.drag(1, 1, 253);
    expect(t.sprint).toBe(false);
    expect(Math.hypot(t.move.x, t.move.y)).toBeLessThan(1);
  });

  it('keeps the finger that wanders onto a button, and does not press it', () => {
    t.down(1, 150, 300);
    t.drag(1, 780, 330);
    expect(t.isDown('bolt')).toBe(false);
    expect(t.wasPressed('bolt')).toBe(false);
    expect(t.move.x).toBeGreaterThan(0.9);
  });

  it('a second finger on the stick side turns the camera instead', () => {
    t.down(1, 150, 300);
    t.down(2, 250, 200);
    t.drag(2, 270, 200);
    expect(t.stick).toMatchObject({ x: 150, y: 300 });
    expect(t.consumeLook()).toEqual({ x: 20, y: 0 });
  });
});

describe('touch: looking', () => {
  it('adds up drags since the last read, whatever the number of events', () => {
    t.down(5, OPEN.x, OPEN.y);
    t.drag(5, OPEN.x + 10, OPEN.y - 4);
    t.drag(5, OPEN.x + 25, OPEN.y - 9);
    expect(t.consumeLook()).toEqual({ x: 25, y: -9 });
    expect(t.consumeLook()).toEqual({ x: 0, y: 0 });
  });

  it('look nobody read in a frame (a cinematic) is dropped', () => {
    t.down(5, OPEN.x, OPEN.y);
    t.drag(5, OPEN.x + 40, OPEN.y);
    t.endFrame();
    expect(t.consumeLook()).toEqual({ x: 0, y: 0 });
    t.drag(5, OPEN.x + 45, OPEN.y);
    expect(t.consumeLook().x).toBe(5);
  });

  it('dragging the finger that holds Bolt aims, after a small slop that a tap never leaves', () => {
    t.down(3, 780, 330);
    t.drag(3, 783, 332);
    expect(t.consumeLook()).toEqual({ x: 0, y: 0 });
    t.drag(3, 770, 330);
    expect(t.consumeLook()).toEqual({ x: 0, y: 0 });
    t.drag(3, 740, 320);
    expect(t.consumeLook()).toEqual({ x: -30, y: -10 });
    // Still firing, well off the button.
    expect(t.isDown('bolt')).toBe(true);
    // Pause is for pressing only.
    t.down(4, 814, 30);
    t.drag(4, 700, 100);
    expect(t.consumeLook()).toEqual({ x: 0, y: 0 });
  });
});

describe('touch: buttons', () => {
  it('a press lives for one frame, a hold until the finger lifts', () => {
    t.down(1, 780, 330);
    expect(t.wasPressed('bolt')).toBe(true);
    t.endFrame();
    expect(t.wasPressed('bolt')).toBe(false);
    expect(t.isDown('bolt')).toBe(true);
    t.up(1);
    expect(t.isDown('bolt')).toBe(false);
  });

  it('a tap that starts and ends between two frames is still a press', () => {
    t.down(1, 780, 244);
    t.up(1);
    expect(t.isDown('blast')).toBe(false);
    expect(t.wasPressed('blast')).toBe(true);
    t.endFrame();
    expect(t.wasPressed('blast')).toBe(false);
  });

  it('two fingers on one button hold it until both lift', () => {
    t.down(1, 770, 330);
    t.down(2, 795, 330);
    t.up(1);
    expect(t.isDown('bolt')).toBe(true);
    t.cancel(2);
    expect(t.isDown('bolt')).toBe(false);
  });

  it('the nearest button wins, and a near miss still counts', () => {
    // 6 px off Roll's edge, toward Bolt's (10 px away).
    expect(buttonAt(LAYOUT.buttons, 730, 330)?.id).toBe('dodge');
    // Between Roll and Bolt, closer to Bolt.
    expect(buttonAt(LAYOUT.buttons, 733, 330)?.id).toBe('bolt');
    expect(buttonAt(LAYOUT.buttons, 780, 206)?.id).toBe('blast');
    expect(buttonAt(LAYOUT.buttons, 780, 200)).toBeNull();
    // A rounded square: its corner is not a corner of its box.
    expect(buttonAt(LAYOUT.buttons, 790, 8, 0)).toBeNull();
    expect(buttonAt(LAYOUT.buttons, 814, 9, 0)?.id).toBe('pause');
  });
});

describe('touch: many fingers', () => {
  it('move, look, fire and cast with four fingers at once, each on its own', () => {
    t.down(10, 120, 300);
    t.drag(10, 120, 250);
    t.down(11, 780, 330);
    t.down(12, OPEN.x, OPEN.y);
    t.drag(12, OPEN.x + 12, OPEN.y);
    t.endFrame();
    t.down(13, 780, 244);
    t.drag(12, OPEN.x + 30, OPEN.y);
    expect(t.count).toBe(4);
    expect(t.move.y).toBeCloseTo(-1);
    expect(t.isDown('bolt')).toBe(true);
    expect(t.wasPressed('bolt')).toBe(false);
    expect(t.wasPressed('blast')).toBe(true);
    expect(t.consumeLook()).toEqual({ x: 18, y: 0 });
    // A fifth on Roll, then the stick finger lifts: nothing else changes.
    t.down(14, 694, 330);
    t.up(10);
    expect(t.move).toEqual({ x: 0, y: 0 });
    expect(t.wasPressed('dodge')).toBe(true);
    expect(t.isDown('bolt')).toBe(true);
  });

  it('cancel of one finger leaves the others, and its unread press did not happen', () => {
    t.down(1, 120, 300);
    t.drag(1, 170, 300);
    t.down(2, 780, 330);
    t.down(3, 780, 244);
    t.cancel(3);
    expect(t.wasPressed('blast')).toBe(false);
    expect(t.wasPressed('bolt')).toBe(true);
    expect(t.isDown('bolt')).toBe(true);
    expect(t.move.x).toBeCloseTo(1);
    t.cancel(1);
    expect(t.stick).toBeNull();
    expect(t.isDown('bolt')).toBe(true);
  });

  it('a cancel does not take back a press another finger also made', () => {
    t.down(1, 780, 244);
    t.down(2, 785, 244);
    t.cancel(1);
    expect(t.wasPressed('blast')).toBe(true);
  });

  it('a finger that lifted and one that is cancelled after its press was read change nothing', () => {
    t.down(1, 780, 330);
    t.endFrame();
    t.down(2, 780, 330);
    t.cancel(1);
    expect(t.wasPressed('bolt')).toBe(true);
    // lostpointercapture after pointerup.
    t.up(2);
    t.cancel(2);
    expect(t.wasPressed('bolt')).toBe(true);
  });

  it('releaseAll lets go of everything, and fingers still down do nothing until they land again', () => {
    t.down(1, 120, 300);
    t.drag(1, 220, 300);
    t.down(2, 780, 330);
    t.down(3, OPEN.x, OPEN.y);
    t.drag(3, OPEN.x + 50, OPEN.y);
    t.releaseAll();
    const idle = () => {
      expect(t.count).toBe(0);
      expect(t.move).toEqual({ x: 0, y: 0 });
      expect(t.sprint).toBe(false);
      expect(t.isDown('bolt')).toBe(false);
      expect(t.wasPressed('bolt')).toBe(false);
      expect(t.tapped).toBe(false);
      expect(t.consumeLook()).toEqual({ x: 0, y: 0 });
    };
    idle();
    t.drag(1, 300, 200);
    t.drag(2, 700, 200);
    t.drag(3, 100, 100);
    t.up(1);
    t.cancel(2);
    idle();
    t.down(2, 780, 330);
    expect(t.isDown('bolt')).toBe(true);
  });

  it('ids come back for new fingers, also without an up in between', () => {
    t.down(1, 780, 330);
    t.up(1);
    t.down(1, 120, 300);
    expect(t.stick).not.toBeNull();
    expect(t.isDown('bolt')).toBe(false);
    t.down(1, 780, 330);
    expect(t.stick).toBeNull();
    expect(t.move).toEqual({ x: 0, y: 0 });
    expect(t.isDown('bolt')).toBe(true);
    expect(t.count).toBe(1);
  });

  it('ignores ids it never saw', () => {
    t.drag(99, 300, 300);
    t.up(99);
    t.cancel(99);
    expect(t.count).toBe(0);
    expect(t.consumeLook()).toEqual({ x: 0, y: 0 });
  });
});

describe('touch: the layout changes under the fingers', () => {
  it('a turned phone or another button size lets go of everything', () => {
    for (const next of [{ ...LAYOUT, width: 390, height: 844 }, { ...LAYOUT, radius: 60 }, { ...LAYOUT, stick: { ...LAYOUT.stick, left: 490, right: 844 } }]) {
      t.setLayout(LAYOUT);
      t.down(1, 120, 300);
      t.down(2, 780, 330);
      t.setLayout(next);
      expect(t.count).toBe(0);
      expect(t.wasPressed('bolt')).toBe(false);
    }
  });

  it('a button that comes or goes leaves the fingers alone', () => {
    t.down(1, 120, 300);
    t.drag(1, 170, 300);
    t.down(2, 780, 330);
    t.setLayout({ ...LAYOUT, buttons: [...LAYOUT.buttons, button('carpet', 560, 340)] });
    expect(t.isDown('bolt')).toBe(true);
    expect(t.move.x).toBeCloseTo(1);
    t.down(3, 560, 340);
    expect(t.wasPressed('carpet')).toBe(true);
  });
});

describe('touch: tap to skip', () => {
  it('any finger counts for one frame, but Pause is only Pause', () => {
    t.down(1, 814, 30);
    expect(t.wasPressed('pause')).toBe(true);
    expect(t.tapped).toBe(false);
    t.down(2, OPEN.x, OPEN.y);
    expect(t.tapped).toBe(true);
    t.endFrame();
    expect(t.tapped).toBe(false);
  });
});
