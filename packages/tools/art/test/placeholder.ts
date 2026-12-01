// Procedural 52×72 placeholder cards (PLAN §4 rule 1): stand-ins until the G2 card art exists.
import { createImage, setPx, type Image } from '../lib/image.ts';
import type { RGB } from '../lib/palette.ts';
import { rng } from './helpers.ts';

export const CARD = { w: 52, h: 72 } as const;

const hex = (h: string): RGB => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
const INK = hex('1a1626');
const FACE = hex('fff8ec');
const ACCENTS = ['d6337a', '1f6b45', '2c3a66', '6e2030', 'f0a040'].map(hex);

function rect(img: Image, x: number, y: number, w: number, h: number, c: RGB): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) setPx(img, i, j, [...c, 255]);
}

/** A blank card face: ink outline with cut corners, cream face, a corner pip block and a centre block. */
export function placeholderCard(seed: number): Image {
  const r = rng(seed);
  const accent = ACCENTS[Math.floor(r() * ACCENTS.length)]!;
  const img = createImage(CARD.w, CARD.h);
  rect(img, 0, 0, CARD.w, CARD.h, INK);
  rect(img, 1, 1, CARD.w - 2, CARD.h - 2, FACE);
  for (const [x, y] of [[0, 0], [CARD.w - 1, 0], [0, CARD.h - 1], [CARD.w - 1, CARD.h - 1]] as const) {
    setPx(img, x, y, [0, 0, 0, 0]);
  }
  rect(img, 4, 4, 9, 9, accent);
  rect(img, CARD.w - 13, CARD.h - 13, 9, 9, accent);
  const cx = 18 + Math.floor(r() * 3);
  const cy = 28 + Math.floor(r() * 3);
  rect(img, cx, cy, 15, 15, accent);
  rect(img, cx + 5, cy + 5, 5, 5, INK);
  return img;
}
