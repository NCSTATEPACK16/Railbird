import { describe, expect, it } from 'vitest';
import { BLIND_PAY_TABLE, TRIPS_PAY_TABLE } from '@railbird/core';
import { getPixel, hex, PALETTE } from '../src/cards/pixels';
import { drawTable } from '../src/table/tableArt';
import {
  drawBubble,
  drawBust,
  drawChipStack,
  drawFeltPrint,
  drawHeatBar,
  drawPanel,
  HEAT_W,
  payLabel,
  payRows,
  tripsRange,
} from '../src/table/coachArt';
import { BUBBLE_W } from '../src/coach/bubble';
import { SPOTS } from '../src/view/spots';

const same = (a: { data: Uint8ClampedArray }, b: { data: Uint8ClampedArray }) =>
  a.data.length === b.data.length && a.data.every((v, i) => v === b.data[i]);

describe('felt print', () => {
  it('formats odds the way the felt shows them', () => {
    expect(payLabel(500)).toBe('500:1');
    expect(payLabel(1.5)).toBe('3:2');
    expect(payLabel(1)).toBe('1:1');
  });

  it('reads the Blind pay table from core, best hand first', () => {
    const rows = payRows(BLIND_PAY_TABLE);
    expect(rows[0]).toEqual(['ROYAL FLUSH', '500:1']);
    expect(rows.find(([n]) => n === 'FLUSH')).toEqual(['FLUSH', '3:2']);
    expect(rows.at(-1)).toEqual(['STRAIGHT', '1:1']);
    expect(rows).toHaveLength(Object.keys(BLIND_PAY_TABLE).length);
  });

  it('gives the Trips range from core', () => {
    expect(tripsRange(TRIPS_PAY_TABLE)).toBe('TRIPS PAYS 3:1 TO 50:1');
  });

  it('prints on the felt to the left of the cards and leaves the rest alone', () => {
    const plain = drawTable(SPOTS);
    const printed = drawTable(SPOTS);
    drawFeltPrint(printed, SPOTS);
    let changedLeft = 0;
    let changedCards = 0;
    for (let y = 100; y < 245; y++) {
      for (let x = 170; x < 310; x++) if (hex(getPixel(plain, x, y)) !== hex(getPixel(printed, x, y))) changedLeft++;
      for (let x = 340; x < 620; x++) if (y < 180 && hex(getPixel(plain, x, y)) !== hex(getPixel(printed, x, y))) changedCards++;
    }
    expect(changedLeft).toBeGreaterThan(500);
    expect(changedCards).toBe(0);
  });
});

describe('placeholders', () => {
  it('busts are 96×96 and each pose looks different', () => {
    const poses = (['idle', 'nod', 'wince', 'advise'] as const).map((p) => drawBust('artie', p));
    for (const p of poses) expect([p.w, p.h]).toEqual([96, 96]);
    for (let i = 0; i < poses.length; i++) for (let j = i + 1; j < poses.length; j++) expect(same(poses[i]!, poses[j]!)).toBe(false);
    expect(same(drawBust('artie'), drawBust('nora'))).toBe(false);
  });

  it('the bubble is dark velvet with a brass rim and a tail on the right', () => {
    const b = drawBubble(['HELLO', 'THERE']);
    expect(b.w).toBe(BUBBLE_W + 6);
    expect(hex(getPixel(b, 3, 3))).toBe(PALETTE.panel);
    expect(getPixel(b, BUBBLE_W + 1, b.h - 12)[3]).toBe(255);
    expect(getPixel(b, BUBBLE_W + 3, 0)[3]).toBe(0);
  });

  it('chip stacks grow with the count and cap at 10', () => {
    expect(drawChipStack(4, PALETTE.red).h).toBeGreaterThan(drawChipStack(1, PALETTE.red).h);
    expect(drawChipStack(40, PALETTE.red).h).toBe(drawChipStack(10, PALETTE.red).h);
  });

  it('the heat bar lights one segment per right call, up to 10', () => {
    const lit = (img: ReturnType<typeof drawHeatBar>) => {
      let n = 0;
      for (let i = 0; i < 10; i++) if (hex(getPixel(img, Math.round(1 + (i + 0.5) * ((HEAT_W - 2) / 10)), 5)) !== PALETTE.panel) n++;
      return n;
    };
    expect(lit(drawHeatBar(0))).toBe(0);
    expect(lit(drawHeatBar(3))).toBe(3);
    expect(lit(drawHeatBar(14))).toBe(10);
  });

  it('panels size to their text', () => {
    expect(drawPanel(['A LONGER LINE']).w).toBeGreaterThan(drawPanel(['SHORT']).w);
    expect(drawPanel(['ONE', 'TWO']).h).toBeGreaterThan(drawPanel(['ONE']).h);
  });
});
