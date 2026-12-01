// A tiny damped spring (unit mass). Cards move by springing to a target, never by snapping.
// Fixed sub-steps keep it frame-rate independent; long frames are capped so it can't explode.
import { cardFeel } from './cardFeel.config';

export interface Spring {
  value: number;
  velocity: number;
  target: number;
}

export interface SpringParams {
  stiffness: number;
  damping: number;
}

const SUB_STEP = 1 / 240;
const MAX_FRAME = 1 / 15;

export function createSpring(value: number): Spring {
  return { value, velocity: 0, target: value };
}

export function stepSpring(s: Spring, p: SpringParams, dtSeconds: number): void {
  let remaining = Math.min(Math.max(dtSeconds, 0), MAX_FRAME);
  while (remaining > 1e-9) {
    const h = Math.min(SUB_STEP, remaining);
    const accel = -p.stiffness * (s.value - s.target) - p.damping * s.velocity;
    s.velocity += accel * h; // semi-implicit Euler
    s.value += s.velocity * h;
    remaining -= h;
  }
}

export function isAtRest(s: Spring, eps = 0.05): boolean {
  return Math.abs(s.value - s.target) < eps && Math.abs(s.velocity) < eps * 10;
}

/** Brief §7b velocity tilt: rotation = clamp(vx · 0.0018, −0.22, 0.22) rad. */
export function velocityTilt(vx: number): number {
  const r = vx * cardFeel.velocityTilt.factor;
  return Math.max(-cardFeel.maxRotation, Math.min(cardFeel.maxRotation, r));
}
