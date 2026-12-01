// A card's springy position and velocity tilt, without Phaser, so it can be unit-tested.
import { cardFeel } from './cardFeel.config';
import { createSpring, isAtRest, stepSpring, velocityTilt, type Spring } from './CardSpring';

export interface CardMotion {
  readonly sx: Spring;
  readonly sy: Spring;
  readonly tilt: Spring;
  /** sx.value last frame, for the velocity that drives the tilt. */
  prevX: number;
}

export function createMotion(x: number, y: number): CardMotion {
  return { sx: createSpring(x), sy: createSpring(y), tilt: createSpring(0), prevX: x };
}

/** Jump straight to a point, motion cancelled. */
export function placeMotion(m: CardMotion, x: number, y: number): void {
  for (const s of [m.sx, m.sy]) s.velocity = 0;
  m.sx.value = m.sx.target = x;
  m.sy.value = m.sy.target = y;
  m.tilt.value = m.tilt.velocity = m.tilt.target = 0;
  m.prevX = x;
}

/** One frame. `springing` = the position follows its springs (not mid-deal). */
export function stepMotion(m: CardMotion, dtSeconds: number, springing: boolean): void {
  if (springing) {
    stepSpring(m.sx, cardFeel.spring, dtSeconds);
    stepSpring(m.sy, cardFeel.spring, dtSeconds);
    // Brief §7b: resting positions snap to whole pixels at the base resolution.
    if (isAtRest(m.sx) && isAtRest(m.sy)) {
      // The snap is not motion: shift prevX with it so it doesn't kick the tilt.
      const snapX = Math.round(m.sx.target);
      m.prevX += snapX - m.sx.value;
      m.sx.value = m.sx.target = snapX;
      m.sy.value = m.sy.target = Math.round(m.sy.target);
      m.sx.velocity = m.sy.velocity = 0;
    }
  }
  const vx = dtSeconds > 0 ? (m.sx.value - m.prevX) / dtSeconds : 0;
  m.prevX = m.sx.value;
  m.tilt.target = velocityTilt(vx);
  stepSpring(m.tilt, cardFeel.spring, dtSeconds);
  // A spring only approaches its target; once the tilt is within a hair of it, land exactly.
  if (tiltAtRest(m)) {
    m.tilt.value = m.tilt.target;
    m.tilt.velocity = 0;
  }
}

/** Radians: 0.001 rad is 0.06°, far below one art pixel of movement at a card's corner. */
const TILT_EPS = 1e-3;

function tiltAtRest(m: CardMotion): boolean {
  return Math.abs(m.tilt.value - m.tilt.target) < TILT_EPS && Math.abs(m.tilt.velocity) < TILT_EPS * 10;
}

/** Nothing left to move: position settled and the tilt back at exactly 0. */
export function motionAtRest(m: CardMotion): boolean {
  return isAtRest(m.sx) && isAtRest(m.sy) && m.tilt.value === 0 && m.tilt.velocity === 0;
}
