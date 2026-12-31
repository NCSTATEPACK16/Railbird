// Card art drawn in code at native size (52×72). The face follows the G3 reference
// (art/raw/card_face/card_face.jpg): cream paper with a few dithered flecks, a 1-px ink outline with
// clipped corners, a faint inner line 3 px in, a 2× 5×7 rank + 9×9 pip index; the winning outline
// (magenta inside the ink, warm gold outside it) and the folded state (darker and cooler) come from it too.
import { isCard, rankOf, suitOf, type Card } from '@railbird/core/src/cards';
import { COURT_H, COURT_W, courtPixel, type CourtKey } from './courtSprites';
import { drawText, PIP15, PIP9, textWidth } from './glyphs';
import { foldColour } from '../art/palette';
import { blit, blitMask, createImage, fillRect, getPixel, hex, PALETTE, setPixel, type PixelImage } from './pixels';

export const CARD_W = 52;
export const CARD_H = 72;

/** core rank 0..12 → printed label */
export const RANK_LABELS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const;

const ACE = 12;
const FIRST_FACE = 9; // J

function blitCourt(img: PixelImage, key: CourtKey, x0: number, y0: number): void {
  for (let y = 0; y < COURT_H; y++) {
    for (let x = 0; x < COURT_W; x++) {
      const c = courtPixel(key, x, y);
      if (c) setPixel(img, x0 + x, y0 + y, c);
    }
  }
}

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

/** True inside the card silhouette inset by `i` px (corners clipped one step per px). */
function inShape(x: number, y: number, w: number, h: number, i: number): boolean {
  const dx = Math.min(x - i, w - 1 - i - x);
  const dy = Math.min(y - i, h - 1 - i - y);
  return dx >= 0 && dy >= 0 && dx + dy >= 2;
}

/** The G3 face: a faint inner line 3 px in and a few scattered paper flecks. */
function paper(img: PixelImage): void {
  for (let y = 3; y < CARD_H - 3; y++) {
    for (let x = 3; x < CARD_W - 3; x++) {
      const line = inShape(x, y, CARD_W, CARD_H, 3) && !inShape(x, y, CARD_W, CARD_H, 4);
      const fleck = (x * 37 + y * 91 + ((x * y) % 7)) % 89 === 0;
      if (line || fleck) setPixel(img, x, y, PALETTE.creamShade);
    }
  }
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
  paper(img);

  // The inner line breaks around the two corner indexes, which sit in the margin it frames.
  const index = cornerIndex(rank, suit);
  fillRect(img, 3, 3, index.w + 2, index.h + 1, PALETTE.cream);
  fillRect(img, CARD_W - 5 - index.w, CARD_H - 4 - index.h, index.w + 2, index.h + 1, PALETTE.cream);
  blit(img, index, 4, 4);
  blit(img, index, CARD_W - 4 - index.w, CARD_H - 4 - index.h, true);

  if (rank === ACE && suit === 0) {
    // Ornate gold-and-ink filigree Ace of Spades
    blitCourt(img, 'AS', Math.floor((CARD_W - COURT_W) / 2), Math.floor((CARD_H - COURT_H) / 2));
  } else if (rank === ACE) {
    blitMask(img, PIP9[suit]!, 12, 22, colour, 3);
  } else if (rank >= FIRST_FACE) {
    // Illustrated royal court portrait framed in gold & suit colour
    const fx = 13, fy = 18, fw = 26, fh = 36;
    fillRect(img, fx, fy, fw, fh, colour);
    fillRect(img, fx + 1, fy + 1, fw - 2, fh - 2, PALETTE.goldPale);
    fillRect(img, fx + 2, fy + 2, fw - 4, fh - 4, PALETTE.cream);
    const key = RANK_LABELS[rank] as CourtKey;
    blitCourt(img, key, fx + 1, fy + 3);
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

/** Every colour shifted darker and cooler (G3 "folded"), via the palette's fold map. */
export function foldImage(src: PixelImage): PixelImage {
  const img = createImage(src.w, src.h);
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const p = getPixel(src, x, y);
      if (p[3] !== 0) setPixel(img, x, y, foldColour(hex(p)));
    }
  }
  return img;
}

export const drawFoldedFace = (card: Card): PixelImage => foldImage(drawFace(card));
export const drawFoldedBack = (): PixelImage => foldImage(drawBack());

/** Margin of the winning outline around the card on each side. */
export const WIN_PAD = 2;

/**
 * The winning outline (G3), drawn over the card and 2 px beyond it: warm gold outside, an ink line, the
 * card's own ink edge, then a magenta line just inside it. Transparent in the middle.
 */
export function drawWinOutline(): PixelImage {
  const w = CARD_W + 2 * WIN_PAD;
  const h = CARD_H + 2 * WIN_PAD;
  const img = createImage(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (inShape(x, y, w, h, 0) && !inShape(x, y, w, h, 2)) setPixel(img, x, y, inShape(x, y, w, h, 1) ? PALETTE.ink : PALETTE.warm);
      else if (inShape(x, y, w, h, 3) && !inShape(x, y, w, h, 4)) setPixel(img, x, y, PALETTE.accent);
    }
  }
  return img;
}
