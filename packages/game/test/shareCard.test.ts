import { describe, expect, it } from 'vitest';
import { getPixel, hex, PALETTE } from '../src/cards/pixels';
import type { HeatResult } from '../src/heat/heat';
import {
  CARD_BASE_H,
  CARD_BASE_W,
  drawShareCard,
  formatChips,
  scaleImage,
  SHARE_H,
  SHARE_W,
  shareLines,
  shareText,
  stripSquare,
} from '../src/heat/shareCard';

const RESULT: HeatResult = {
  day: '2026-12-01',
  score: 6200,
  chips: 1240,
  multiplier: 5,
  topMultiplier: 5,
  correct: 22,
  decisions: 24,
  bestStreak: 14,
  hands: [...Array(18).fill('clean'), 'miss', 'clean'],
};

const same = (a: { data: Uint8ClampedArray }, b: { data: Uint8ClampedArray }) =>
  a.data.length === b.data.length && a.data.every((v, i) => v === b.data[i]);

describe('share card', () => {
  it('is drawn at 400×210 and scaled ×3 to exactly 1200×630', () => {
    const base = drawShareCard(RESULT);
    expect([base.w, base.h]).toEqual([CARD_BASE_W, CARD_BASE_H]);
    const big = scaleImage(base, 3);
    expect([big.w, big.h]).toEqual([SHARE_W, SHARE_H]);
    expect([SHARE_W, SHARE_H]).toEqual([1200, 630]);
    // nearest neighbour: each art pixel becomes a 3×3 block
    expect(getPixel(big, 31, 31)).toEqual(getPixel(base, 10, 10));
    expect(getPixel(big, 33, 33)).toEqual(getPixel(base, 11, 11));
    let allOpaque = true;
    for (let i = 3; i < big.data.length; i += 4) {
      if (big.data[i] !== 255) {
        allOpaque = false;
        break;
      }
    }
    expect(allOpaque).toBe(true);
  });

  it('is the same picture for the same result and differs when the result does', () => {
    expect(same(drawShareCard(RESULT), drawShareCard({ ...RESULT }))).toBe(true);
    expect(same(drawShareCard(RESULT), drawShareCard({ ...RESULT, score: 6205 }))).toBe(false);
  });

  it('shows one square per hand: clean hands in felt green, misses in red', () => {
    const img = drawShareCard(RESULT);
    for (let i = 0; i < RESULT.hands.length; i++) {
      const r = stripSquare(i);
      const c = hex(getPixel(img, r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2)));
      expect(c, `hand ${i + 1}`).toBe(RESULT.hands[i] === 'clean' ? PALETTE.feltLight : PALETTE.red);
    }
  });

  it('says what it shows', () => {
    const text = shareLines(RESULT).join(' | ');
    expect(text).toContain('DAILY HEAT CHECK');
    expect(text).toContain('2026-12-01');
    expect(text).toContain('6,200');
    expect(text).toContain('22/24');
    expect(shareText(RESULT)).toBe('Railbird Daily Heat Check 2026-12-01: score 6,200 at 5X heat, 22/24 correct calls.');
  });

  it('formats chips with thousands separators', () => {
    expect(formatChips(0)).toBe('0');
    expect(formatChips(1240)).toBe('1,240');
    expect(formatChips(1234567)).toBe('1,234,567');
    expect(formatChips(-40)).toBe('-40');
  });

  it('never names a real casino, a banned name, or real money', () => {
    const banned = /casino|vegas|monaco|atlantic|tunica|real money|cash|dollar|\$|£|€|wager|gambl|ultimate|texas|hold.?em|uth\b/i;
    for (const t of [...shareLines(RESULT), shareText(RESULT)]) expect(t).not.toMatch(banned);
  });
});
