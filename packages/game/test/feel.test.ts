import { describe, expect, it } from 'vitest';
import { createSpring, stepSpring, velocityTilt } from '../src/cards/CardSpring';
import { cardFeel, SCALE_360, V1_PIXELS } from '../src/cards/cardFeel.config';

function run(dtS: number, totalS: number, from = 0, to = 100) {
  const s = createSpring(from);
  s.target = to;
  let peak = from;
  for (let i = 0, n = Math.round(totalS / dtS); i < n; i++) {
    stepSpring(s, cardFeel.spring, dtS);
    peak = Math.max(peak, s.value);
  }
  return { s, peak };
}

describe('CardSpring', () => {
  it('settles on the target within a second', () => {
    const { s } = run(1 / 60, 1);
    expect(s.value).toBeCloseTo(100, 0);
    expect(Math.abs(s.velocity)).toBeLessThan(5);
  });

  it('overshoots slightly (stiffness 220, damping 22 is just under-damped)', () => {
    const { peak } = run(1 / 60, 1.5);
    expect(peak).toBeGreaterThan(100.5);
    expect(peak).toBeLessThan(110);
  });

  it('is frame-rate independent', () => {
    const a = run(1 / 60, 0.25).s.value;
    const b = run(1 / 120, 0.25).s.value;
    const c = run(1 / 40, 0.25).s.value;
    expect(Math.abs(a - b)).toBeLessThan(0.5);
    expect(Math.abs(a - c)).toBeLessThan(0.5);
  });

  it('survives a long frame (tab in background) without blowing up', () => {
    const s = createSpring(0);
    s.target = 100;
    stepSpring(s, cardFeel.spring, 5);
    expect(Number.isFinite(s.value)).toBe(true);
    expect(Math.abs(s.value)).toBeLessThan(200);
  });

  it('turns horizontal velocity into a clamped tilt', () => {
    expect(velocityTilt(0)).toBe(0);
    expect(velocityTilt(100)).toBeCloseTo(0.18);
    expect(velocityTilt(10_000)).toBe(cardFeel.maxRotation);
    expect(velocityTilt(-10_000)).toBe(-cardFeel.maxRotation);
  });
});

describe('cardFeel.config', () => {
  it('scales the v1 pixel values by 4/3 exactly once (PLAN §2.3)', () => {
    expect(SCALE_360).toBeCloseTo(4 / 3);
    for (const [path, { v1, scaled }] of Object.entries(V1_PIXELS)) {
      const value = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], cardFeel);
      expect(value, path).toBe(scaled ? Math.round(v1 * SCALE_360) : v1);
    }
  });

  it('matches the amended brief §7b numbers', () => {
    expect(cardFeel.hover.liftPx).toBe(-8);
    expect(cardFeel.hover.shadowPx).toBe(4);
    expect(cardFeel.idleSway.yPx).toBe(1);
    expect(cardFeel.fan.radiusPx).toBe(800);
    expect(cardFeel.deal).toMatchObject({ durationMs: 220, staggerMs: 40, landSquashY: 0.92, landMs: 90 });
    expect(cardFeel.flip).toMatchObject({ inMs: 70, outMs: 90, pop: 1.06 });
    expect(cardFeel.maxRotation).toBe(0.22);
    expect(cardFeel.hover.maxTiltDeg).toBe(12);
  });
});
