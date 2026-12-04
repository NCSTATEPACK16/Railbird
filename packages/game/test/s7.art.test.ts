import { describe, expect, it } from 'vitest';
import { EMPTY_META, FLOORS, MODIFIER_IDS, MODIFIERS, parseCards, recordRun } from '@railbird/core';
import { bubbleLines } from '../src/coach/bubble';
import { textWidth } from '../src/cards/glyphs';
import { getPixel, hex, PALETTE } from '../src/cards/pixels';
import { drawMetaCard, drawShopBackdrop, drawShopCard, EFFECT_TOP, EFFECT_W, LINE_H } from '../src/climb/climbArt';
import { applyFloorLook, drawFloorSign, FLOOR_LOOKS, feltOf, lookColours, SIGN } from '../src/climb/floorLook';
import { inPalette } from '../src/art/palette';
import { drawBust, drawFeltPrint, drawPitFeltPrint } from '../src/table/coachArt';
import { drawTable } from '../src/table/tableArt';
import { drawMiniCard, drawSeatPanel, drawSparkline, MINI_H, MINI_W, PANEL_H, PANEL_W, SPARK_H, SPARK_W } from '../src/pit/pitArt';
import { SHOP_CARD_H, SHOP_CARD_W } from '../src/view/shopLayout';
import { SPOTS } from '../src/view/spots';

const same = (a: { data: Uint8ClampedArray }, b: { data: Uint8ClampedArray }) =>
  a.data.length === b.data.length && a.data.every((v, i) => v === b.data[i]);
const differs = (a: { data: Uint8ClampedArray }, b: { data: Uint8ClampedArray }) => !same(a, b);

describe('drawn placeholder busts', () => {
  it('Artie and Nora (no sprite sheets yet) are 96×96 and look different', () => {
    const imgs = (['artie', 'nora'] as const).map((w) => drawBust(w));
    for (const i of imgs) expect([i.w, i.h]).toEqual([96, 96]);
    expect(differs(imgs[0]!, imgs[1]!)).toBe(true);
  });

  it('keep their body colours and name tags', () => {
    expect(hex(getPixel(drawBust('artie'), 48, 90))).not.toBe(PALETTE.burgundy); // tag text area
    expect(hex(getPixel(drawBust('artie'), 20, 92))).toBe(PALETTE.burgundy);
    expect(hex(getPixel(drawBust('nora'), 20, 92))).toBe(PALETTE.teal);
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

  it('item cards are 160×84 and change with the state', () => {
    for (const id of MODIFIER_IDS) {
      const buy = drawShopCard(id, 8, 'buy');
      expect([buy.w, buy.h]).toEqual([SHOP_CARD_W, SHOP_CARD_H]);
      expect(differs(buy, drawShopCard(id, 8, 'owned'))).toBe(true);
      expect(differs(buy, drawShopCard(id, 8, 'short'))).toBe(true);
    }
    expect(differs(drawShopCard('hotTrips', 12, 'buy'), drawShopCard('insurance4x', 12, 'buy'))).toBe(true);
    expect(differs(drawShopCard('peek', 2, 'buy'), drawShopCard('whisper', 2, 'buy'))).toBe(true);
  });

  it("every item's name, price and effect fit inside its card", () => {
    for (const id of MODIFIER_IDS) {
      expect(44 + textWidth(MODIFIERS[id].name)).toBeLessThanOrEqual(SHOP_CARD_W - 4);
      expect(44 + textWidth('88 COMPS', 2)).toBeLessThanOrEqual(SHOP_CARD_W - 4);
      const lines = bubbleLines(MODIFIERS[id].effect, EFFECT_W);
      for (const l of lines) expect(textWidth(l)).toBeLessThanOrEqual(EFFECT_W);
      expect(EFFECT_TOP + lines.length * LINE_H).toBeLessThanOrEqual(SHOP_CARD_H - 2);
    }
  });

  it('the YOUR CLIMB card shows the meta', () => {
    const empty = drawMetaCard(EMPTY_META);
    expect([empty.w, empty.h]).toEqual([SHOP_CARD_W, SHOP_CARD_H]);
    expect(differs(empty, drawMetaCard(recordRun(EMPTY_META, { phase: 'failed', floorsCleared: 1, floor: 1 })))).toBe(true);
    for (const row of [...FLOORS.map((f) => `FURTHEST: ${f.name}`), 'MOST CLEARED: 4 OF 4', 'RUNS 999  RUNS CLEARED 999']) {
      expect(6 + textWidth(row), row).toBeLessThanOrEqual(SHOP_CARD_W - 4);
    }
  });
});

describe('floor looks (palette-only until G11)', () => {
  const base = () => drawTable(SPOTS);

  it('every look uses palette lines only', () => {
    for (const look of Object.values(FLOOR_LOOKS)) for (const c of lookColours(look)) expect(inPalette(c), c).toBe(true);
  });

  it('Tunica keeps the S7 table; the other three floors each look different', () => {
    const t = base();
    applyFloorLook(t, 'tunica');
    expect(same(t, base())).toBe(true);
    const imgs = FLOORS.map((f) => {
      const img = base();
      applyFloorLook(img, f.id);
      return img;
    });
    for (let i = 0; i < imgs.length; i++) for (let j = i + 1; j < imgs.length; j++) expect(differs(imgs[i]!, imgs[j]!)).toBe(true);
    expect(new Set(FLOORS.map((f) => feltOf(f.id))).size).toBe(4);
  });

  it('recolours the felt and the wall, and leaves the rings, rail and shoe alone', () => {
    const img = base();
    applyFloorLook(img, 'monaco');
    const ref = base();
    const at = (i: typeof img, x: number, y: number) => hex(getPixel(i, x, y));
    expect(at(img, 480, 200)).not.toBe(at(ref, 480, 200)); // felt
    expect(at(img, 10, 20)).not.toBe(at(ref, 10, 20)); // wall
    expect(at(img, 10, 70)).toBe(at(ref, 10, 70)); // wooden panel
    const ring = SPOTS.spots.ante;
    expect(at(img, Math.round(ring.cx), Math.round(ring.cy - ring.ry + 0.5))).toBe(at(ref, Math.round(ring.cx), Math.round(ring.cy - ring.ry + 0.5)));
  });

  it('hangs a name sign right of Dolly, clear of the right HUD, inside the core', () => {
    expect(SIGN.x).toBeGreaterThanOrEqual(530);
    expect(SIGN.x + SIGN.w).toBeLessThanOrEqual(690);
    const a = base();
    const b = base();
    drawFloorSign(a, FLOORS[1]!, 1);
    drawFloorSign(b, FLOORS[2]!, 2);
    expect(differs(a, b)).toBe(true);
  });
});
