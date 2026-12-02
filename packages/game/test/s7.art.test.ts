import { describe, expect, it } from 'vitest';
import { MODIFIER_IDS, parseCards } from '@railbird/core';
import { getPixel, hex, PALETTE } from '../src/cards/pixels';
import { drawShopBackdrop, drawShopCard } from '../src/climb/climbArt';
import { drawBust, drawFeltPrint, drawPitFeltPrint } from '../src/table/coachArt';
import { drawTable } from '../src/table/tableArt';
import { drawMiniCard, drawSeatPanel, drawSparkline, MINI_H, MINI_W, PANEL_H, PANEL_W, SPARK_H, SPARK_W } from '../src/pit/pitArt';
import { SHOP_CARD_H, SHOP_CARD_W } from '../src/view/shopLayout';
import { SPOTS } from '../src/view/spots';

const same = (a: { data: Uint8ClampedArray }, b: { data: Uint8ClampedArray }) =>
  a.data.length === b.data.length && a.data.every((v, i) => v === b.data[i]);
const differs = (a: { data: Uint8ClampedArray }, b: { data: Uint8ClampedArray }) => !same(a, b);

describe('regulars busts', () => {
  it('Frank, Nora and Trixie are 96×96, look different from each other and from Artie and Dolly', () => {
    const who = ['frank', 'nora', 'trixie', 'artie', 'dolly'] as const;
    const imgs = who.map((w) => drawBust(w));
    for (const i of imgs) expect([i.w, i.h]).toEqual([96, 96]);
    for (let i = 0; i < imgs.length; i++) for (let j = i + 1; j < imgs.length; j++) expect(differs(imgs[i]!, imgs[j]!)).toBe(true);
  });

  it('Artie and Dolly are drawn exactly as before (no extras)', () => {
    // A pixel from each S5 bust's body and name tag keeps its colour.
    expect(hex(getPixel(drawBust('artie'), 48, 90))).not.toBe(PALETTE.burgundy); // tag text area
    expect(hex(getPixel(drawBust('artie'), 20, 92))).toBe(PALETTE.burgundy);
    expect(hex(getPixel(drawBust('dolly'), 20, 92))).toBe(PALETTE.navy);
  });
});

describe('felt print', () => {
  it('shows a changed qualifier and Trips table in warm, and is unchanged without them', () => {
    const a = drawTable(SPOTS);
    const b = drawTable(SPOTS);
    drawFeltPrint(a, SPOTS);
    drawFeltPrint(b, SPOTS, {});
    expect(same(a, b)).toBe(true);
    const c = drawTable(SPOTS);
    drawFeltPrint(c, SPOTS, { qualifier: 'PAIR, OR ANTE PAYS 1:1' });
    expect(same(a, c)).toBe(false);
  });

  it("the pit print leaves the top band free for the regulars' panels", () => {
    const plain = drawTable(SPOTS);
    const printed = drawTable(SPOTS);
    drawPitFeltPrint(printed, SPOTS);
    let top = 0;
    let left = 0;
    for (let y = 90; y < 245; y++) {
      for (let x = 170; x < 340; x++) {
        if (hex(getPixel(plain, x, y)) === hex(getPixel(printed, x, y))) continue;
        if (y < 155) top++;
        else left++;
      }
    }
    expect(top).toBe(0);
    expect(left).toBeGreaterThan(300);
  });
});

describe('pit art', () => {
  it('mini cards are 14×20: the face shows its card, the back is the same for every card', () => {
    const [as, kh] = parseCards('As Kh');
    expect([drawMiniCard(as!).w, drawMiniCard(as!).h]).toEqual([MINI_W, MINI_H]);
    expect(differs(drawMiniCard(as!), drawMiniCard(kh!))).toBe(true);
    expect(same(drawMiniCard(null), drawMiniCard(null))).toBe(true);
    expect(hex(getPixel(drawMiniCard(kh!), 2, 2))).toBe(PALETTE.red); // the K's top-left pixel
  });

  it('the sparkline rises and falls with the bank', () => {
    const up = drawSparkline([1000, 1100, 1200], 1000);
    const down = drawSparkline([1000, 900, 800], 1000);
    expect([up.w, up.h]).toEqual([SPARK_W, SPARK_H]);
    expect(hex(getPixel(up, SPARK_W - 1, 0))).toBe(PALETTE.warm); // ends at the top
    expect(hex(getPixel(down, SPARK_W - 1, SPARK_H - 1))).toBe(PALETTE.accentLight); // ends at the bottom
    expect(drawSparkline([], 1000).w).toBe(SPARK_W);
    expect(drawSparkline([1000], 1000).w).toBe(SPARK_W);
  });

  it('the seat panel is 64×50 and shows the cards only when face up', () => {
    const hole = parseCards('As Kh');
    const view = { hole, faceUp: false, trips: true, tag: '4X', bank: 1040, history: [1000, 1040], start: 1000 };
    const down = drawSeatPanel(view);
    const up = drawSeatPanel({ ...view, faceUp: true });
    expect([down.w, down.h]).toEqual([PANEL_W, PANEL_H]);
    expect(differs(down, up)).toBe(true);
    expect(differs(down, drawSeatPanel({ ...view, tag: 'FOLD -20' }))).toBe(true);
    expect(drawSeatPanel({ ...view, hole: null }).w).toBe(PANEL_W);
  });
});

describe('shop art', () => {
  it('the backdrop is 960×360', () => {
    const b = drawShopBackdrop();
    expect([b.w, b.h]).toEqual([960, 360]);
  });

  it('item cards are 164×136 and change with the state', () => {
    for (const id of MODIFIER_IDS) {
      const buy = drawShopCard(id, 8, 'buy');
      expect([buy.w, buy.h]).toEqual([SHOP_CARD_W, SHOP_CARD_H]);
      expect(differs(buy, drawShopCard(id, 8, 'owned'))).toBe(true);
      expect(differs(buy, drawShopCard(id, 8, 'short'))).toBe(true);
    }
    expect(differs(drawShopCard('hotTrips', 12, 'buy'), drawShopCard('insurance4x', 12, 'buy'))).toBe(true);
  });
});
