// The pixel-art button face, drawn in code. Pure (no Phaser), so its colours are unit-tested.
import { drawText, textWidth } from '../cards/glyphs';
import { createImage, fillRect, PALETTE, type PixelImage } from '../cards/pixels';

export type ButtonState = 'up' | 'hover' | 'down';

/** A w×h button plus a 2-px drop edge. Primary is magenta; ASK ARTIE is brushed brass; secondary is dark velvet. */
export function drawButton(w: number, h: number, label: string, primary: boolean, state: ButtonState): PixelImage {
  const img = createImage(w, h + 2);
  const brass = !primary && label === 'ASK ARTIE';
  const fill = primary
    ? state === 'down' ? PALETTE.accentDark : PALETTE.accent
    : brass
      ? state === 'down' ? PALETTE.goldDark : state === 'hover' ? PALETTE.warm : PALETTE.gold
      : state === 'up' ? PALETTE.panel : state === 'hover' ? PALETTE.panelHi : PALETTE.ink;
  const border = primary
    ? state === 'hover' ? PALETTE.white : PALETTE.warm
    : brass
      ? state === 'hover' ? PALETTE.white : PALETTE.goldPale
      : state === 'hover' ? PALETTE.warm : PALETTE.gold;
  const bevel = primary ? PALETTE.peach : brass ? PALETTE.goldPale : PALETTE.panelHi;
  const dy = state === 'down' ? 1 : 0;
  fillRect(img, 2, h, w - 4, 2, PALETTE.ink); // drop edge
  fillRect(img, 1, dy, w - 2, h, PALETTE.ink);
  fillRect(img, 0, dy + 1, w, h - 2, PALETTE.ink);
  fillRect(img, 2, dy + 1, w - 4, h - 2, border);
  fillRect(img, 1, dy + 2, w - 2, h - 4, border);
  fillRect(img, 2, dy + 2, w - 4, h - 4, fill);
  if (state !== 'down') fillRect(img, 3, dy + 3, w - 6, 1, bevel);
  const tx = Math.floor((w - textWidth(label)) / 2);
  const ty = dy + Math.floor((h - 7) / 2);
  if (brass) {
    drawText(img, label, tx, ty, PALETTE.ink);
  } else {
    drawText(img, label, tx + 1, ty + 1, PALETTE.ink);
    drawText(img, label, tx, ty, primary ? PALETTE.cream : PALETTE.warm);
  }
  return img;
}
