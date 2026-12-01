// Placeholder card art drawn in code at native size (52×72) until the G2–G6 art lands.
// Look follows John's approved Coach Table prototype: cream face, 1-px ink outline with
// clipped corners, a 2× 5×7 rank + 9×9 pip index, and a green-and-gold lattice back.
import { isCard, rankOf, suitOf, type Card } from '@railbird/core/src/cards';
import { drawText, PIP15, PIP9, textWidth } from './glyphs';
import { blit, blitMask, createImage, fillRect, PALETTE, setPixel, type PixelImage } from './pixels';

export const CARD_W = 52;
export const CARD_H = 72;

/** core rank 0..12 → printed label */
export const RANK_LABELS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const;

const ACE = 12;
const FIRST_FACE = 9; // J

function outline(img: PixelImage, fill: string): void {
  const { ink } = PALETTE;
  fillRect(img, 2, 0, CARD_W - 4, 1, ink);
  fillRect(img, 2, CARD_H - 1, CARD_W - 4, 1, ink);
  fillRect(img, 0, 2, 1, CARD_H - 4, ink);
  fillRect(img, CARD_W - 1, 2, 1, CARD_H - 4, ink);
  for (const [x, y] of [[1, 1], [CARD_W - 2, 1], [1, CARD_H - 2], [CARD_W - 2, CARD_H - 2]] as const) setPixel(img, x, y, ink);
  fillRect(img, 1, 2, CARD_W - 2, CARD_H - 4, fill);
  fillRect(img, 2, 1, CARD_W - 4, 1, fill);
  fillRect(img, 2, CARD_H - 2, CARD_W - 4, 1, fill);
}

function suitColour(suit: number): string {
  return suit === 1 || suit === 2 ? PALETTE.red : PALETTE.ink;
}

function cornerIndex(rank: number, suit: number): PixelImage {
  const label = RANK_LABELS[rank]!;
  const colour = suitColour(suit);
  const img = createImage(20, 25);
  drawText(img, label, 0, 0, colour, 2);
  const pipX = Math.max(0, Math.floor((textWidth(label, 2) - 9) / 2));
  blitMask(img, PIP9[suit]!, pipX, 16, colour);
  return img;
}

export function drawFace(card: Card): PixelImage {
  if (!isCard(card)) throw new RangeError(`not a card: ${card}`);
  const rank = rankOf(card);
  const suit = suitOf(card);
  const colour = suitColour(suit);
  const img = createImage(CARD_W, CARD_H);

  outline(img, PALETTE.cream);
  fillRect(img, CARD_W - 2, 2, 1, CARD_H - 4, PALETTE.creamShade);
  fillRect(img, 2, CARD_H - 2, CARD_W - 4, 1, PALETTE.creamShade);

  const index = cornerIndex(rank, suit);
  blit(img, index, 4, 4);
  blit(img, index, CARD_W - 4 - index.w, CARD_H - 4 - index.h, true);

  if (rank === ACE) {
    blitMask(img, PIP9[suit]!, 12, 22, colour, 3);
  } else if (rank >= FIRST_FACE) {
    // Court placeholder. The PLAN's 36×44 portrait won't fit beside a 2× index; see the S4 spec.
    const fx = 14, fy = 16, fw = 24, fh = 40;
    fillRect(img, fx, fy, fw, fh, colour);
    fillRect(img, fx + 1, fy + 1, fw - 2, fh - 2, PALETTE.goldPale);
    for (let y = fy + 2; y < fy + fh - 1; y += 2) fillRect(img, fx + 1, y, fw - 2, 1, PALETTE.gold);
    const label = RANK_LABELS[rank]!;
    drawText(img, label, fx + Math.floor((fw - textWidth(label, 3)) / 2), fy + 4, colour, 3);
    blitMask(img, PIP9[suit]!, fx + Math.floor((fw - 9) / 2), fy + 28, colour);
  } else {
    blitMask(img, PIP15[suit]!, 18, 28, colour);
  }
  return img;
}

export function drawBack(): PixelImage {
  const img = createImage(CARD_W, CARD_H);
  outline(img, PALETTE.cream);
  const cx = (CARD_W - 1) / 2;
  const cy = (CARD_H - 1) / 2;
  for (let y = 3; y <= CARD_H - 4; y++) {
    for (let x = 3; x <= CARD_W - 4; x++) {
      const lattice = (x + y) % 6 === 4 || (((x - y) % 6) + 6) % 6 === 2;
      let c: string = lattice ? PALETTE.goldDark : (x + y) & 1 ? PALETTE.felt : PALETTE.feltLight;
      if (x === 5 || x === CARD_W - 6 || y === 5 || y === CARD_H - 6) {
        if (x >= 5 && x <= CARD_W - 6 && y >= 5 && y <= CARD_H - 6) c = PALETTE.gold;
      }
      const d = Math.abs(x - cx) + Math.abs(y - cy);
      if (d <= 7) c = PALETTE.ink;
      if (d <= 5) c = PALETTE.accent;
      if (d <= 3) c = PALETTE.warm;
      if (d <= 1) c = PALETTE.accent;
      setPixel(img, x, y, c);
    }
  }
  return img;
}
