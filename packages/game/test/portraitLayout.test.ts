import { describe, expect, it } from 'vitest';
import { MIN_HIT } from '../src/view/buttons';
import { portraitButtons, portraitCardPositions, portraitHudAnchors } from '../src/view/portraitLayout';
import { computeView, safeRect, type Rect } from '../src/view/scaling';

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, outer: Rect) =>
  a.x >= outer.x && a.y >= outer.y && a.x + a.w <= outer.x + outer.w && a.y + a.h <= outer.y + outer.h;

describe('portrait layout (360×640)', () => {
  const v = computeView(390, 844, 3, 'auto');
  const safe = safeRect(v, { left: 0, right: 0, top: 59, bottom: 34 });

  it('keeps 1–4 thumb-zone buttons ≥ 44×44, non-overlapping, and inside safeRect', () => {
    for (const labels of [['DEAL'], ['BET 4X', 'CHECK'], ['BET 4X', 'CHECK', 'ASK ARTIE'], ['NEXT HAND', 'TRIPS: OFF', 'END', 'MODES']]) {
      const slots = portraitButtons(labels, safe);
      expect(slots).toHaveLength(labels.length);
      for (const s of slots) {
        expect(s.hit.w).toBeGreaterThanOrEqual(MIN_HIT);
        expect(s.hit.h).toBeGreaterThanOrEqual(MIN_HIT);
        expect(inside(s.visible, s.hit)).toBe(true);
        expect(inside(s.hit, safe)).toBe(true);
      }
      for (let i = 0; i < slots.length; i++) {
        for (let j = i + 1; j < slots.length; j++) {
          expect(overlaps(slots[i]!.hit, slots[j]!.hit)).toBe(false);
        }
      }
    }
  });

  it('anchors HUD inside safe area and places cards cleanly above the button bar', () => {
    const hud = portraitHudAnchors(safe);
    expect(hud.left).toBe(safe.x + 8);
    expect(hud.right).toBe(safe.x + safe.w - 8);
    const cards = portraitCardPositions(safe);
    const buttons = portraitButtons(['BET 4X', 'CHECK', 'ASK ARTIE', 'MODES'], safe);
    const topButtonY = Math.min(...buttons.map((b) => b.hit.y));
    for (const p of [...cards.dealer, ...cards.board, ...cards.player]) {
      expect(p.y + 36).toBeLessThan(topButtonY);
    }
  });
});
