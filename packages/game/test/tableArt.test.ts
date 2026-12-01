import { describe, expect, it } from 'vitest';
import { drawTable, feltEdgeY, railEdgeY } from '../src/table/tableArt';
import { cardRestPositions, SPOTS } from '../src/view/spots';
import { getPixel, hex, PALETTE } from '../src/cards/pixels';

describe('placeholder table', () => {
  const img = drawTable(SPOTS);

  it('is the full 960×360 canvas and fully opaque', () => {
    expect([img.w, img.h]).toEqual([960, 360]);
    for (let i = 3; i < img.data.length; i += 4) expect(img.data[i]).toBe(255);
  });

  it('draws each betting ring in gold at the spots.json ellipse edge', () => {
    for (const e of Object.values(SPOTS.spots)) {
      expect(hex(getPixel(img, Math.floor(e.cx - e.rx + 0.5), Math.floor(e.cy)))).toBe(PALETTE.gold);
      expect(hex(getPixel(img, Math.round(e.cx), Math.round(e.cy)))).not.toBe(PALETTE.gold);
    }
  });

  it('keeps every card rest position on the felt', () => {
    const rest = cardRestPositions(SPOTS);
    for (const p of [...rest.dealer, ...rest.board, ...rest.player]) {
      expect(p.y + SPOTS.card.h / 2).toBeLessThan(feltEdgeY(p.x));
      expect(p.y - SPOTS.card.h / 2).toBeGreaterThan(86);
    }
  });

  it('puts the rail outside the felt across the whole width', () => {
    for (let x = 0; x < 960; x += 10) expect(railEdgeY(x)).toBeGreaterThanOrEqual(feltEdgeY(x));
  });
});
