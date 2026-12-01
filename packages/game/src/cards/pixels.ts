// A minimal RGBA pixel buffer for drawing placeholder art in code. Pure: no DOM, so it is
// unit-testable and the Phaser layer only copies the bytes into a canvas texture.

export interface PixelImage {
  w: number;
  h: number;
  /** RGBA, row-major, 4 bytes per pixel. */
  data: Uint8ClampedArray;
}

/** Brief §7 palette plus the card colours from the approved Coach Table prototype. */
export const PALETTE = {
  ink: '#1a1626',
  felt: '#1f6b45',
  feltDark: '#18543a',
  feltLight: '#25784d',
  wood: '#5a3825',
  woodDark: '#3b2418',
  woodLight: '#8a5a36',
  warm: '#ffcf7a',
  accent: '#d6337a',
  accentDark: '#a3245c',
  accentLight: '#f06a9e',
  cream: '#f4ecd8',
  creamShade: '#d9ccb0',
  red: '#c8323c',
  gold: '#e3b65a',
  goldDark: '#b08a3a',
  goldPale: '#f0d890',
  burgundy: '#6e2030',
  burgundyDark: '#4a1420',
  navy: '#1b2340',
  panel: '#2a2238',
  panelHi: '#3a3050',
  mute: '#8d84a0',
} as const;

export type Colour = string;

export function createImage(w: number, h: number): PixelImage {
  return { w, h, data: new Uint8ClampedArray(w * h * 4) };
}

function parse(c: Colour): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function setPixel(img: PixelImage, x: number, y: number, c: Colour): void {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const i = ((y | 0) * img.w + (x | 0)) * 4;
  const [r, g, b] = parse(c);
  img.data[i] = r;
  img.data[i + 1] = g;
  img.data[i + 2] = b;
  img.data[i + 3] = 255;
}

export function getPixel(img: PixelImage, x: number, y: number): [number, number, number, number] {
  const i = (y * img.w + x) * 4;
  return [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!, img.data[i + 3]!];
}

/** '#rrggbb' of an opaque pixel, or 'transparent'. */
export function hex(p: readonly number[]): string {
  if (p[3] === 0) return 'transparent';
  return '#' + [p[0]!, p[1]!, p[2]!].map((v) => v.toString(16).padStart(2, '0')).join('');
}

export function fillRect(img: PixelImage, x: number, y: number, w: number, h: number, c: Colour): void {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) setPixel(img, xx, yy, c);
}

/** Draw a '#'-mask (array of strings) at (x, y), each mask pixel as a scale×scale block. */
export function blitMask(img: PixelImage, mask: readonly string[], x: number, y: number, c: Colour, scale = 1): void {
  mask.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      if (row[rx] === '#') fillRect(img, x + rx * scale, y + ry * scale, scale, scale, c);
    }
  });
}

/** Copy `src` into `dst` at (x, y), skipping transparent pixels. Optionally rotated 180°. */
export function blit(dst: PixelImage, src: PixelImage, x: number, y: number, rotate180 = false): void {
  for (let sy = 0; sy < src.h; sy++) {
    for (let sx = 0; sx < src.w; sx++) {
      const p = getPixel(src, sx, sy);
      if (p[3] === 0) continue;
      const dx = rotate180 ? x + src.w - 1 - sx : x + sx;
      const dy = rotate180 ? y + src.h - 1 - sy : y + sy;
      if (dx < 0 || dy < 0 || dx >= dst.w || dy >= dst.h) continue;
      const i = (dy * dst.w + dx) * 4;
      dst.data.set(p, i);
    }
  }
}
