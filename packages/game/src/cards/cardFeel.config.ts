// Every card-feel number from PROJECT_BRIEF §7b, in one place. Tune in CardLab, then commit.
//
// PLAN §2.3: §7b pixel values were written for a 270-tall base and scale by 4/3 to the
// 360-tall base. S0 already applied that to the brief, so these are the brief's numbers;
// V1_PIXELS records the pre-scale values so a test proves nothing is scaled twice.

export const SCALE_360 = 360 / 270;

export const cardFeel = {
  /** CardSpring: slightly under-damped → tiny overshoot. */
  spring: { stiffness: 220, damping: 22 },
  /** rotation = clamp(vx · factor, ±maxRotation), vx in art px/s. */
  velocityTilt: { factor: 0.0018 },
  maxRotation: 0.22,
  idleSway: { rotDeg: 1.5, yPx: 1, periodMinS: 2.4, periodMaxS: 3.2 },
  fan: { radiusPx: 800, spreadDeg: 6, arcPx: 5 },
  hover: { liftPx: -8, scale: 1.08, durationMs: 160, shadowPx: 4, maxTiltDeg: 12, squashY: 0.96 },
  release: { settleFrom: 1.02, durationMs: 120 },
  /** arcPx is CardLab's own number: how high the deal arc rises above the straight line. */
  deal: { durationMs: 220, staggerMs: 40, arcPx: 24, landSquashY: 0.92, landMs: 90 },
  flip: { inMs: 70, outMs: 90, pop: 1.06, squashY: 0.96, liftPx: 3 },
  /** The card swaps to its folded art, lifts floatPx and loses its shadow. */
  fold: { durationMs: 350, floatPx: -4 },
  winPop: { scale: 1.15, durationMs: 100, rotDeg: 3, staggerMs: 80 },
  /** Resting shadow: ink at this alpha, offset down-right. */
  shadow: { alpha: 0.38, x: 2, y: 3 },
} as const;

/** Pixel values that came from v1 (270-tall). scaled=false means PLAN §2.3 says it stays. */
export const V1_PIXELS: Record<string, { v1: number; scaled: boolean }> = {
  'hover.liftPx': { v1: -6, scaled: true },
  'hover.shadowPx': { v1: 3, scaled: true },
  'fan.radiusPx': { v1: 600, scaled: true },
  'idleSway.yPx': { v1: 1, scaled: false },
};

export type CardFeel = typeof cardFeel;
