import { describe, expect, it } from 'vitest';
import { cardRect, cardRestPositions, shoePoint, SPOTS, type Rect } from '../src/view/spots';
import { buttonLayout, MIN_HIT } from '../src/view/buttons';

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, outer: Rect) =>
  a.x >= outer.x && a.y >= outer.y && a.x + a.w <= outer.x + outer.w && a.y + a.h <= outer.y + outer.h;

describe('spots.json → card rest positions', () => {
  const rest = cardRestPositions(SPOTS);
  const all = [...rest.dealer, ...rest.board, ...rest.player];

  it('reads the card size and core from spots.json', () => {
    expect(SPOTS.card).toEqual({ w: 52, h: 72 });
    expect(SPOTS.core).toEqual({ x: 160, y: 0, w: 640, h: 360 });
  });

  it('has 2 dealer, 5 board and 2 player cards, taken from the anchors', () => {
    expect(rest.dealer).toHaveLength(2);
    expect(rest.board).toHaveLength(5);
    expect(rest.player).toHaveLength(2);
    expect(rest.board[2]).toEqual({ x: 480, y: 218 });
    expect(rest.player[0]).toEqual({ x: 338, y: 300 });
  });

  it('snaps every rest position so card edges land on whole art pixels', () => {
    for (const p of all) {
      const r = cardRect(p, SPOTS.card);
      expect(Number.isInteger(r.x)).toBe(true);
      expect(Number.isInteger(r.y)).toBe(true);
    }
  });

  it('keeps every card inside the 640 core and on screen', () => {
    for (const p of all) expect(inside(cardRect(p, SPOTS.card), SPOTS.core)).toBe(true);
  });

  it('never overlaps two cards, and spaces the board by at least a card width', () => {
    const rects = all.map((p) => cardRect(p, SPOTS.card));
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlaps(rects[i]!, rects[j]!)).toBe(false);
    for (let i = 1; i < rest.board.length; i++) expect(rest.board[i]!.x - rest.board[i - 1]!.x).toBeGreaterThanOrEqual(SPOTS.card.w);
  });

  it('rounds the shoe anchor to a whole pixel', () => {
    expect(shoePoint(SPOTS)).toEqual({ x: 631, y: 128 });
  });
});

describe('button column', () => {
  const labels = ['DEAL', 'FLIP', 'SLIDE', 'WIN POP', 'FOLD', 'RESET'];
  const buttons = buttonLayout(labels, SPOTS);
  const rest = cardRestPositions(SPOTS);
  const cards = [...rest.dealer, ...rest.board, ...rest.player].map((p) => cardRect(p, SPOTS.card));

  it('gives every button a hit area of at least 44×44 art px', () => {
    expect(MIN_HIT).toBe(44);
    for (const b of buttons) {
      expect(b.hit.w).toBeGreaterThanOrEqual(44);
      expect(b.hit.h).toBeGreaterThanOrEqual(44);
      expect(inside(b.visible, b.hit)).toBe(true);
    }
  });

  it('keeps buttons inside the core, apart from each other and off the cards', () => {
    for (const b of buttons) {
      expect(inside(b.hit, SPOTS.core)).toBe(true);
      for (const c of cards) expect(overlaps(b.hit, c)).toBe(false);
    }
    for (let i = 0; i < buttons.length; i++)
      for (let j = i + 1; j < buttons.length; j++) expect(overlaps(buttons[i]!.hit, buttons[j]!.hit)).toBe(false);
  });

  it('keeps labels in order and visible rects on whole pixels', () => {
    expect(buttons.map((b) => b.label)).toEqual(labels);
    for (const b of buttons) for (const n of [b.visible.x, b.visible.y, b.hit.x, b.hit.y]) expect(Number.isInteger(n)).toBe(true);
  });

  it('throws when the column cannot fit', () => {
    expect(() => buttonLayout(Array.from({ length: 9 }, (_, i) => `B${i}`), SPOTS)).toThrow(/fit/);
  });
});
