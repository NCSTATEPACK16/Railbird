// Menu-screen text: the 5×7 pixel font plus the few glyphs menus need that cards don't ('%').
// Pure: draws into a PixelImage.
import { FONT5 } from '../cards/glyphs';
import { blitMask, createImage, type Colour, type PixelImage } from '../cards/pixels';

const EXTRA: Record<string, readonly string[]> = {
  '%': ['##..#', '##..#', '...#.', '..#..', '.#...', '#..##', '#..##'],
};

const glyph = (ch: string): readonly string[] | undefined => EXTRA[ch] ?? FONT5[ch]?.rows;

export const LINE_GAP = 2;

export function uiTextWidth(text: string, scale = 1): number {
  let w = 0;
  for (const ch of text) {
    const g = glyph(ch);
    if (g) w += (g[0]!.length + 1) * scale;
  }
  return Math.max(0, w - scale);
}

export function drawUiText(img: PixelImage, text: string, x: number, y: number, c: Colour, scale = 1): void {
  let cx = x;
  for (const ch of text) {
    const g = glyph(ch);
    if (!g) continue;
    blitMask(img, g, cx, y, c, scale);
    cx += (g[0]!.length + 1) * scale;
  }
}

/** Lines of text in one image, with an optional 1-px drop shadow. */
export function textImage(lines: readonly string[], c: Colour, scale = 1, shadow?: Colour): PixelImage {
  const lh = (7 + LINE_GAP) * scale;
  const w = Math.max(1, ...lines.map((l) => uiTextWidth(l, scale))) + (shadow ? scale : 0);
  const h = Math.max(1, lines.length * lh - LINE_GAP * scale) + (shadow ? scale : 0);
  const img = createImage(w, h);
  lines.forEach((l, i) => {
    if (shadow) drawUiText(img, l, scale, i * lh + scale, shadow, scale);
    drawUiText(img, l, 0, i * lh, c, scale);
  });
  return img;
}
