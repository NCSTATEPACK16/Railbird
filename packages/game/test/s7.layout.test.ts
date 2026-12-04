import { describe, expect, it } from 'vitest';
import { textWidth } from '../src/cards/glyphs';
import { BUTTON_W, MIN_HIT } from '../src/view/buttons';
import { bubbleRect, bustRect, coachButtons } from '../src/view/coachLayout';
import { PIT_DEALER_LABEL, seatRects } from '../src/view/pitLayout';
import { buySlots, shopCards } from '../src/view/shopLayout';
import { BUBBLE_LINES } from '../src/coach/bubble';
import { cardRect, cardRestPositions, shoePoint, SPOTS, type Rect } from '../src/view/spots';

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, o: Rect) => a.x >= o.x && a.y >= o.y && a.x + a.w <= o.x + o.w && a.y + a.h <= o.y + o.h;

const rest = cardRestPositions(SPOTS);
const cards = [...rest.dealer, ...rest.board, ...rest.player].map((p) => cardRect(p, SPOTS.card));
const dolly = bustRect(SPOTS.anchors.dealerBust, SPOTS);
const artie = bustRect(SPOTS.anchors.artieBust, SPOTS);
const shoe = { x: shoePoint(SPOTS).x - 22, y: shoePoint(SPOTS).y - 14, w: 44, h: 28 };
const hudRight: Rect = { x: 680, y: 0, w: 120, h: 50 };

describe("Regulars' Pit layout", () => {
  const seats = seatRects();
  const all = seats.flatMap((s) => [s.bust, s.panel]);

  it('three 96×96 busts and 64×50 panels, inside the core', () => {
    expect(seats.map((s) => [s.bust.w, s.bust.h])).toEqual([[96, 96], [96, 96], [96, 96]]);
    for (const r of all) expect(inside(r, SPOTS.core)).toBe(true);
  });

  it('nothing overlaps: busts, panels, Dolly, the cards, the shoe, the right HUD, the four buttons', () => {
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlaps(all[i]!, all[j]!)).toBe(false);
    const buttons = coachButtons(['A', 'B', 'C', 'D'], SPOTS).map((b) => b.hit);
    for (const r of all) {
      for (const other of [dolly, shoe, hudRight, artie, ...cards, ...buttons]) expect(overlaps(r, other), JSON.stringify([r, other])).toBe(false);
    }
  });

  it("the dealer's result label starts below Trixie's panel", () => {
    expect(PIT_DEALER_LABEL.y).toBeGreaterThanOrEqual(seats[2]!.panel.y + seats[2]!.panel.h);
  });
});

describe('Comp Shop layout', () => {
  const cardsR = shopCards();
  const buys = buySlots(['BUY A', 'BUY B', 'BUY C', 'BUY D', 'BUY E']);
  const column = coachButtons(['TO THE FLOOR', 'MODES'], SPOTS);
  const hudLeft: Rect = { x: 160, y: 0, w: 200, h: 32 };

  it('six cards (five items and YOUR CLIMB) and five BUY buttons with 44 px hit areas, inside the core', () => {
    expect(cardsR).toHaveLength(6);
    for (const b of buys) {
      expect(b.hit.h).toBeGreaterThanOrEqual(MIN_HIT);
      expect(b.hit.w).toBeGreaterThanOrEqual(MIN_HIT);
      expect(inside(b.visible, b.hit)).toBe(true);
    }
    for (const r of [...cardsR, ...buys.map((b) => b.hit), ...column.map((b) => b.hit)]) expect(inside(r, SPOTS.core)).toBe(true);
  });

  it('nothing overlaps: cards, BUY buttons, the column, the HUD, Artie and his tallest bubble', () => {
    const rects = [...cardsR, ...buys.map((b) => b.hit), ...column.map((b) => b.hit), artie, bubbleRect(BUBBLE_LINES), hudLeft, hudRight];
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlaps(rects[i]!, rects[j]!), `${i} ${j}`).toBe(false);
  });

  it('each BUY button sits under its own card', () => {
    buys.forEach((b, i) => {
      const c = cardsR[i]!;
      expect(b.visible.y).toBeGreaterThan(c.y + c.h);
      expect(b.visible.x + b.visible.w / 2).toBe(c.x + c.w / 2);
    });
  });

  it('has no BUY button for the YOUR CLIMB card', () => {
    expect(() => buySlots(['A', 'B', 'C', 'D', 'E', 'F'])).toThrow();
  });
});

describe('labels fit their buttons', () => {
  it.each(["REGULARS' PIT", 'HEAT CHECK', 'COACH TABLE', 'CLIMB', 'MODES', 'BACK', 'WATCH 25', 'TO THE FLOOR', 'NEW RUN', 'BUY STUMBLES', 'BUY INSURANCE', 'BUY HOT TRIPS', 'BUY PEEK', 'BUY WHISPER', 'COMP SHOP', 'OWNED'])(
    '%s',
    (label) => expect(textWidth(label)).toBeLessThanOrEqual(BUTTON_W - 8),
  );
});
