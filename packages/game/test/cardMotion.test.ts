import { describe, expect, it } from 'vitest';
import { createMotion, motionAtRest, placeMotion, stepMotion } from '../src/cards/cardMotion';

const FRAME = 1 / 60;

/** Step frames until the card reports rest, as the e2e suite waits on busy() going false. */
function settle(m: ReturnType<typeof createMotion>, maxFrames = 600): number {
  for (let i = 0; i < maxFrames; i++) {
    stepMotion(m, FRAME, true);
    if (motionAtRest(m)) return i;
  }
  throw new Error('never came to rest');
}

describe('card motion at rest', () => {
  it('once at rest, the tilt is exactly 0 after a slide (no leftover rotation)', () => {
    const m = createMotion(368, 218);
    m.sx.target = 480; // a slide across the board
    settle(m);
    expect(m.tilt.value).toBe(0);
    expect(m.tilt.velocity).toBe(0);
    expect(m.sx.value).toBe(480);
  });

  it('a landing a fraction of a pixel off does not leave a tilt behind', () => {
    // A deal hands over to the spring with a sub-pixel residual; the whole-pixel snap moves the card a hair.
    const m = createMotion(368, 218);
    placeMotion(m, 368.04, 218);
    m.sx.target = 368;
    settle(m);
    expect(m.sx.value).toBe(368);
    expect(m.tilt.value).toBe(0);
  });

  it('stays exactly at rest on later frames', () => {
    const m = createMotion(100, 100);
    m.sx.target = 160;
    settle(m);
    for (let i = 0; i < 30; i++) stepMotion(m, FRAME, true);
    expect([m.sx.value, m.sy.value, m.tilt.value]).toEqual([160, 100, 0]);
  });

  it('is not at rest while the card is still tilting', () => {
    const m = createMotion(100, 100);
    m.tilt.value = 0.01;
    expect(motionAtRest(m)).toBe(false);
  });
});
