// The Daily Heat Check result card (brief §6): 1200×630, drawn as 400×210 pixel art and scaled ×3
// with nearest neighbour. Procedural placeholder until the G16 share frame exists. Pure (no DOM).
import { drawText, textWidth } from '../cards/glyphs';
import { createImage, fillRect, PALETTE, type PixelImage } from '../cards/pixels';
import type { HeatResult } from './heat';

export const CARD_BASE_W = 400;
export const CARD_BASE_H = 210;
export const SHARE_SCALE = 3;
export const SHARE_W = CARD_BASE_W * SHARE_SCALE;
export const SHARE_H = CARD_BASE_H * SHARE_SCALE;

export function formatChips(n: number): string {
  const sign = n < 0 ? '-' : '';
  return sign + String(Math.abs(Math.trunc(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

const SQUARE = 14;
const GAP = 2;
const STRIP_Y = 168;

/** Where hand i's square sits on the 400×210 card. */
export function stripSquare(i: number): { x: number; y: number; w: number; h: number } {
  const total = 20 * (SQUARE + GAP) - GAP;
  const x0 = Math.floor((CARD_BASE_W - total) / 2);
  return { x: x0 + i * (SQUARE + GAP), y: STRIP_Y, w: SQUARE, h: SQUARE };
}

/** Every string drawn on the card, top to bottom. */
export function shareLines(r: HeatResult): string[] {
  return [
    'RAILBIRD',
    'DAILY HEAT CHECK',
    r.day,
    'SCORE',
    formatChips(r.score),
    `CHIPS ${formatChips(r.chips)}  ×  HEAT ${r.multiplier}X`,
    `CORRECT CALLS ${r.correct}/${r.decisions}`,
    `BEST STREAK ${r.bestStreak}`,
    `TOP HEAT ${r.topMultiplier}X`,
    'SAME SHOE FOR EVERYONE TODAY',
  ];
}

/** The text that goes with the image in a share sheet. */
export function shareText(r: HeatResult): string {
  return `Railbird Daily Heat Check ${r.day}: score ${formatChips(r.score)} at ${r.multiplier}X heat, ${r.correct}/${r.decisions} correct calls.`;
}

function frame(img: PixelImage): void {
  const { w, h } = img;
  fillRect(img, 0, 0, w, h, PALETTE.ink);
  for (let y = 4; y < h - 4; y++) {
    for (let x = 4; x < w - 4; x++) {
      const band = Math.floor((y - 4) / 6);
      fillRect(img, x, y, 1, 1, band % 2 === 0 ? PALETTE.burgundyDark : PALETTE.burgundy);
    }
  }
  fillRect(img, 4, 4, w - 8, 2, PALETTE.gold);
  fillRect(img, 4, h - 6, w - 8, 2, PALETTE.gold);
  fillRect(img, 4, 4, 2, h - 8, PALETTE.gold);
  fillRect(img, w - 6, 4, 2, h - 8, PALETTE.gold);
}

function shadowText(img: PixelImage, text: string, x: number, y: number, colour: string, scale = 1): void {
  drawText(img, text, x + scale, y + scale, PALETTE.ink, scale);
  drawText(img, text, x, y, colour, scale);
}

export function drawShareCard(r: HeatResult): PixelImage {
  const img = createImage(CARD_BASE_W, CARD_BASE_H);
  frame(img);
  const [title, mode, day, scoreLabel, scoreText, chipsLine, correctLine, streakLine, topLine, footer] = shareLines(r) as [
    string, string, string, string, string, string, string, string, string, string,
  ];
  shadowText(img, title, 16, 14, PALETTE.goldPale, 3);
  shadowText(img, mode, CARD_BASE_W - 16 - textWidth(mode), 16, PALETTE.warm);
  shadowText(img, day, CARD_BASE_W - 16 - textWidth(day), 27, PALETTE.cream);

  // Score panel.
  fillRect(img, 16, 46, 200, 64, PALETTE.ink);
  fillRect(img, 17, 47, 198, 62, PALETTE.panel);
  shadowText(img, scoreLabel, 24, 52, PALETTE.gold);
  shadowText(img, scoreText, 24, 66, PALETTE.cream, 4);

  // Heat badge: the final multiplier, big.
  const badge = `${r.multiplier}X`;
  fillRect(img, 228, 46, 156, 64, PALETTE.ink);
  fillRect(img, 229, 47, 154, 62, r.multiplier >= 5 ? PALETTE.accentDark : PALETTE.panel);
  shadowText(img, 'HEAT', 236, 52, PALETTE.gold);
  shadowText(img, badge, 384 - 10 - textWidth(badge, 5), 66, PALETTE.warm, 5);

  shadowText(img, chipsLine, 16, 120, PALETTE.cream);
  shadowText(img, correctLine, 16, 133, PALETTE.cream);
  shadowText(img, streakLine, 16, 146, PALETTE.cream);
  shadowText(img, topLine, CARD_BASE_W - 16 - textWidth(topLine), 146, PALETTE.cream);

  // One square per hand.
  for (let i = 0; i < 20; i++) {
    const s = stripSquare(i);
    const mark = r.hands[i];
    fillRect(img, s.x, s.y, s.w, s.h, PALETTE.ink);
    fillRect(img, s.x + 1, s.y + 1, s.w - 2, s.h - 2, mark === 'clean' ? PALETTE.feltLight : mark === 'miss' ? PALETTE.red : PALETTE.panel);
  }

  shadowText(img, footer, Math.floor((CARD_BASE_W - textWidth(footer)) / 2), 190, PALETTE.goldPale);
  return img;
}

/** Nearest-neighbour upscale by an integer factor. */
export function scaleImage(src: PixelImage, k: number): PixelImage {
  const out = createImage(src.w * k, src.h * k);
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      const si = (Math.floor(y / k) * src.w + Math.floor(x / k)) * 4;
      const di = (y * out.w + x) * 4;
      out.data[di] = src.data[si]!;
      out.data[di + 1] = src.data[si + 1]!;
      out.data[di + 2] = src.data[si + 2]!;
      out.data[di + 3] = src.data[si + 3]!;
    }
  }
  return out;
}
