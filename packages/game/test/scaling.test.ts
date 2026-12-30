import { describe, expect, it } from 'vitest';
import { computeView, deviceToWorld, safeRect, worldToDevice } from '../src/view/scaling';

// PLAN §3 table: device landscape pixels → k and game width.
const PLAN_ROWS = [
  { name: 'iPhone 13/14', cssW: 844, cssH: 390, dpr: 3, k: 3, gameW: 844 },
  { name: 'iPhone 15/16', cssW: 852, cssH: 393, dpr: 3, k: 3, gameW: 852 },
  { name: 'iPhone Pro Max', cssW: 956, cssH: 440, dpr: 3, k: 3, gameW: 956 },
  { name: 'iPhone SE', cssW: 667, cssH: 375, dpr: 2, k: 2, gameW: 667 },
  { name: 'iPad', cssW: 1180, cssH: 820, dpr: 2, k: 3, gameW: 786 },
  { name: '1080p browser', cssW: 1920, cssH: 950, dpr: 1, k: 2, gameW: 960 },
] as const;

describe('computeView (PLAN §3)', () => {
  for (const row of PLAN_ROWS) {
    it(`${row.name}: k=${row.k}, game width ${row.gameW}`, () => {
      const v = computeView(row.cssW, row.cssH, row.dpr);
      expect(v.k).toBe(row.k);
      expect(v.gameW).toBe(row.gameW);
      expect(v.gameH).toBe(360);
      expect(v.canvasW).toBe(row.gameW * row.k);
      expect(v.canvasH).toBe(360 * row.k);
      expect(v.fits).toBe(true);
    });
  }

  it('k is the largest integer that fits both axes', () => {
    for (let w = 640; w <= 4000; w += 37) {
      for (let h = 360; h <= 2400; h += 29) {
        const v = computeView(w, h, 1);
        expect(640 * v.k).toBeLessThanOrEqual(w);
        expect(360 * v.k).toBeLessThanOrEqual(h);
        expect(640 * (v.k + 1) > w || 360 * (v.k + 1) > h).toBe(true);
        expect(v.canvasW).toBeLessThanOrEqual(w);
        expect(v.gameW).toBeGreaterThanOrEqual(640);
        expect(v.gameW).toBeLessThanOrEqual(960);
      }
    }
  });

  it('keeps the 640 core inside the visible world and centres it', () => {
    for (const row of PLAN_ROWS) {
      const v = computeView(row.cssW, row.cssH, row.dpr);
      expect(v.offX).toBeLessThanOrEqual(160);
      expect(v.offX + v.gameW).toBeGreaterThanOrEqual(800);
      expect(Number.isInteger(v.offX)).toBe(true);
      expect(Math.abs(v.offX - (960 - v.offX - v.gameW))).toBeLessThanOrEqual(1);
    }
  });

  it('CSS size of the canvas maps every art pixel to exactly k device pixels', () => {
    const v = computeView(844, 390, 3);
    expect(v.cssW * 3).toBe(v.canvasW);
    expect(v.cssH * 3).toBe(v.canvasH);
  });

  it('centres the canvas and letterboxes the remainder', () => {
    const v = computeView(1180, 820, 2); // iPad: letterboxed top and bottom
    expect(v.marginX).toBeCloseTo(0.5); // 2360 device px, canvas 786·3 = 2358
    expect(v.marginY).toBeCloseTo((820 - 540) / 2);
    const w = computeView(1000, 380, 1); // wider than 960 at k=1
    expect(w.gameW).toBe(960);
    expect(w.marginX).toBe(20);
  });

  it('falls back to k=1 and shrinks to fit below 640×360', () => {
    const v = computeView(568, 320, 1);
    expect(v.k).toBe(1);
    expect(v.fits).toBe(false);
    expect(v.gameW).toBe(640);
    expect(v.cssW).toBeLessThanOrEqual(568);
    expect(v.cssH).toBeLessThanOrEqual(320);
    expect(v.cssW / v.cssH).toBeCloseTo(640 / 360);
  });

  it('rejects nonsense input instead of producing NaN', () => {
    const v = computeView(0, 0, 0);
    expect(v.k).toBe(1);
    expect(Number.isFinite(v.cssW)).toBe(true);
  });
});

describe('world ↔ device mapping', () => {
  it('maps world points through offX and k, and back', () => {
    const v = computeView(844, 390, 3);
    expect(v.offX).toBe(58);
    expect(worldToDevice({ x: 160, y: 0 }, v)).toEqual({ x: (160 - 58) * 3, y: 0 });
    for (const p of [{ x: 480, y: 180 }, { x: 368, y: 218 }, { x: 631.3, y: 128.3 }]) {
      const back = deviceToWorld(worldToDevice(p, v), v);
      expect(back.x).toBeCloseTo(p.x);
      expect(back.y).toBeCloseTo(p.y);
    }
  });
});

describe('safeRect', () => {
  it('converts CSS insets to art px and keeps the core inside the safe area on iPhone', () => {
    const v = computeView(844, 390, 3);
    const r = safeRect(v, { left: 47, right: 47, top: 0, bottom: 21 });
    expect(r.x).toBe(v.offX + 47);
    expect(r.x + r.w).toBe(v.offX + v.gameW - 47);
    expect(r.x).toBeLessThanOrEqual(160);
    expect(r.x + r.w).toBeGreaterThanOrEqual(800);
    expect(r.y + r.h).toBe(360 - 6); // 21 CSS px inset minus 15 CSS px of letterbox
  });

  it('ignores the part of an inset that falls in the letterbox margin', () => {
    const v = computeView(1180, 820, 2); // 140 CSS px of margin top and bottom
    const r = safeRect(v, { left: 0, right: 0, top: 24, bottom: 20 });
    expect(r.y).toBe(0);
    expect(r.h).toBe(360);
  });

  it('rounds partial art pixels inward', () => {
    const v = computeView(667, 375, 2);
    const r = safeRect(v, { left: 1, right: 0, top: 0, bottom: 0 });
    expect(r.x).toBe(v.offX + 1);
  });
});

describe('computeView portrait mode (auto)', () => {
  const PORTRAIT_ROWS = [
    { name: 'iPhone 13/14 portrait', cssW: 390, cssH: 844, dpr: 3, k: 3, gameW: 360, gameH: 780 },
    { name: 'iPhone SE portrait', cssW: 375, cssH: 667, dpr: 2, k: 2, gameW: 360, gameH: 667 },
    { name: 'iPad portrait', cssW: 820, cssH: 1180, dpr: 2, k: 3, gameW: 360, gameH: 780 },
  ] as const;

  for (const row of PORTRAIT_ROWS) {
    it(`${row.name}: k=${row.k}, ${row.gameW}×${row.gameH}`, () => {
      const v = computeView(row.cssW, row.cssH, row.dpr, 'auto');
      expect(v.orientation).toBe('portrait');
      expect(v.k).toBe(row.k);
      expect(v.gameW).toBe(row.gameW);
      expect(v.gameH).toBe(row.gameH);
      expect(v.canvasW).toBe(row.gameW * row.k);
      expect(v.canvasH).toBe(row.gameH * row.k);
      expect(v.fits).toBe(true);
    });
  }

  it('keeps landscape orientation on wide screens in auto mode', () => {
    const v = computeView(844, 390, 3, 'auto');
    expect(v.orientation).toBe('landscape');
    expect(v.k).toBe(3);
    expect(v.gameW).toBe(844);
    expect(v.gameH).toBe(360);
  });

  it('maps portrait world ↔ device coordinates cleanly with offY', () => {
    const v = computeView(375, 667, 2, 'auto');
    expect(v.offY).toBeGreaterThan(0);
    const p = { x: 180, y: 390 };
    expect(deviceToWorld(worldToDevice(p, v), v)).toEqual(p);
  });
});

