import { describe, expect, it } from 'vitest';
import { cardRect, cardRestPositions, SPOTS, type Rect } from '../src/view/spots';
import { MIN_HIT } from '../src/view/buttons';
import { BUBBLE_LINES } from '../src/coach/bubble';
import { bubbleRect, bustRect, coachButtons, hudAnchors } from '../src/view/coachLayout';
import { computeView, safeRect } from '../src/view/scaling';

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, outer: Rect) =>
  a.x >= outer.x && a.y >= outer.y && a.x + a.w <= outer.x + outer.w && a.y + a.h <= outer.y + outer.h;

const rest = cardRestPositions(SPOTS);
const cards = [...rest.dealer, ...rest.board, ...rest.player].map((p) => cardRect(p, SPOTS.card));
const artie = bustRect(SPOTS.anchors.artieBust, SPOTS);
const dolly = bustRect(SPOTS.anchors.dealerBust, SPOTS);

describe('coach table buttons', () => {
  const slots = coachButtons(['BET 4X', 'CHECK', 'ASK ARTIE'], SPOTS);

  it('match the approved prototype: x 696, 96×32 at y 128 / 172 / 216', () => {
    expect(slots.map((s) => s.visible)).toEqual([
      { x: 696, y: 128, w: 96, h: 32 },
      { x: 696, y: 172, w: 96, h: 32 },
      { x: 696, y: 216, w: 96, h: 32 },
    ]);
  });

  it('have hit areas of at least 44×44 that contain the visible pill and do not overlap', () => {
    for (const s of slots) {
      expect(s.hit.w).toBeGreaterThanOrEqual(MIN_HIT);
      expect(s.hit.h).toBeGreaterThanOrEqual(MIN_HIT);
      expect(inside(s.visible, s.hit)).toBe(true);
    }
    for (let i = 0; i + 1 < slots.length; i++) expect(overlaps(slots[i]!.hit, slots[i + 1]!.hit)).toBe(false);
  });

  it('stay inside the core and clear of the cards and Artie', () => {
    for (const s of slots) {
      expect(inside(s.hit, SPOTS.core)).toBe(true);
      expect(overlaps(s.hit, artie)).toBe(false);
      for (const c of cards) expect(overlaps(s.hit, c)).toBe(false);
    }
  });

  it('takes one to four labels; four start one slot higher, still clear of the HUD and Artie', () => {
    expect(coachButtons(['NEXT HAND'], SPOTS)).toHaveLength(1);
    const four = coachButtons(['A', 'B', 'C', 'D'], SPOTS);
    expect(four.map((s) => s.visible.y)).toEqual([84, 128, 172, 216]);
    for (const s of four) {
      expect(s.hit.y).toBeGreaterThanOrEqual(8 + 3 * 11 + 8); // below three HUD lines
      expect(overlaps(s.hit, artie)).toBe(false);
      for (const c of cards) expect(overlaps(s.hit, c)).toBe(false);
    }
    expect(() => coachButtons(['A', 'B', 'C', 'D', 'E'], SPOTS)).toThrow();
  });
});

describe('speech bubble', () => {
  it('sits above the rail beside Artie, clear of the cards and buttons, even at full height', () => {
    const b = bubbleRect(BUBBLE_LINES);
    expect(b.x + b.w).toBeLessThanOrEqual(artie.x);
    expect(b.y + b.h).toBe(310);
    for (const c of cards) expect(overlaps(b, c)).toBe(false);
    for (const s of coachButtons(['A', 'B', 'C'], SPOTS)) expect(overlaps(b, s.hit)).toBe(false);
    expect(inside(b, SPOTS.core)).toBe(true);
  });

  it('grows upward with the number of lines', () => {
    expect(bubbleRect(1).h).toBeLessThan(bubbleRect(3).h);
    expect(bubbleRect(1).y + bubbleRect(1).h).toBe(bubbleRect(3).y + bubbleRect(3).h);
  });
});

describe('busts', () => {
  it('Dolly is at the top centre and Artie at the right rail, both inside the core', () => {
    expect(dolly).toEqual({ x: 432, y: 0, w: 96, h: 96 });
    expect(inside(artie, SPOTS.core)).toBe(true);
    for (const c of cards) {
      expect(overlaps(dolly, c)).toBe(false);
      expect(overlaps(artie, c)).toBe(false);
    }
  });
});

describe('HUD anchors', () => {
  it('stay inside the core when the safe area is wider', () => {
    const v = computeView(844, 390, 3);
    const a = hudAnchors(safeRect(v, { left: 47, right: 47, top: 0, bottom: 21 }), SPOTS);
    expect(a.left).toBe(168);
    expect(a.right).toBe(792);
    expect(a.top).toBe(8);
  });

  it('move in when an inset reaches into the core', () => {
    const v = computeView(640, 360, 1);
    const a = hudAnchors(safeRect(v, { left: 20, right: 30, top: 10, bottom: 0 }), SPOTS);
    expect(a.left).toBe(160 + 20 + 4);
    expect(a.right).toBe(800 - 30 - 4);
    expect(a.top).toBe(10 + 4);
  });
});
