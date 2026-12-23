/**
 * Tunables of the touch controls. Here and not in src/config.ts on purpose: that file is compiled
 * into the server's sim bundle, and the sim never sees a finger (only the intents they make).
 * Lengths are CSS pixels, which are about the same size under a thumb on every phone.
 */
export const TOUCH = {
  /** Camera turn per pixel dragged, radians (x the Settings slider). */
  look: { yaw: 0.0066, pitch: 0.0048 },
  /** A finger on a button turns the camera only once it has moved this far, so a tap never nudges the aim. */
  buttonDragSlop: 7,
  stick: {
    /** Finger travel for full speed. */
    radius: 52,
    /** Share of the radius that does nothing (a resting thumb). */
    deadzone: 0.14,
    /** Sprint starts past this many radii and ends below the second number (no flicker at the edge). */
    sprintOn: 1.55,
    sprintOff: 1.25,
    /** Past this many radii the stick follows the finger, so turning back takes one short move. */
    follow: 1.9,
    /** A finger landing this close (radii) to the screen's edge still gets room to push outward. */
    edge: 0.8,
    /** Pushed out to the screen's edge, this many radii are a full push and a sprint: there is no room for more. */
    edgePush: 0.65,
  },
  /** A finger this far outside a button still presses it (the nearest one wins). */
  buttonSlop: 10,
  /** No button is smaller than this, whatever the size setting. */
  minTarget: 44,
  aimAssist: {
    /** The same helpers as CONFIG.gamepad.aimAssist, a little stronger: a thumb covers no mouse. */
    coneDegrees: 12,
    magnetismDegrees: 9,
    magnetismRate: 1.8,
    pitchScale: 0.5,
    friction: 0.4,
  },
  /** Browsers send mouse events after a tap for old pages; for this long (ms) they are not a mouse. */
  emulatedMouseMs: 1000,
} as const;
