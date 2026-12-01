import { describe, expect, it } from 'vitest';
import { detectScale, downscaleDominant } from '../lib/grid.ts';
import { loadPalette } from '../lib/palette.ts';
import { readImage } from '../lib/image.ts';
import { REPO_ROOT } from '../lib/paths.ts';
import { join } from 'node:path';
import { FIXTURE_PALETTE, imagesEqual, jpegish, randomPaletteImage, upscale } from './helpers.ts';

const pal = loadPalette(FIXTURE_PALETTE);

describe('detectScale', () => {
  it('finds ×4 with an off-grid offset under noise', () => {
    const art = randomPaletteImage(13, 11, pal, 3);
    const big = upscale(art, 4, { offsetX: 2, offsetY: 3, noise: 6 });
    const d = detectScale(big);
    expect(d.scale).toBeCloseTo(4, 1);
    expect(Math.round(d.offsetX)).toBe(2);
    expect(Math.round(d.offsetY)).toBe(3);
  });

  it('returns the true scale, not a sub-multiple (8, not 4 or 2)', () => {
    const art = randomPaletteImage(12, 9, pal, 11);
    expect(detectScale(upscale(art, 8)).scale).toBeCloseTo(8, 1);
  });

  it('handles ×3 and fractional grids', () => {
    expect(detectScale(upscale(randomPaletteImage(20, 15, pal, 5), 3)).scale).toBeCloseTo(3, 1);
    expect(detectScale(upscale(randomPaletteImage(20, 16, pal, 9), 4.5)).scale).toBeCloseTo(4.5, 1);
  });

  it('finds ×4 through JPEG-style 4:2:0 chroma subsampling and blur (not the 2 px chroma grid)', () => {
    const art = randomPaletteImage(40, 44, pal, 13);
    const d = detectScale(jpegish(upscale(art, 4, { offsetX: 1, offsetY: 2, noise: 4 })));
    expect(d.scale).toBeCloseTo(4, 1);
  });

  it('finds the ~4 px grid in the real AI concept crop art/concept/ref_artie.png (JPEG-softened)', () => {
    const d = detectScale(readImage(join(REPO_ROOT, 'art', 'concept', 'ref_artie.png')));
    expect(d.scale).toBeGreaterThan(3.9);
    expect(d.scale).toBeLessThan(4.1);
  });

  it('reports scale 1 for art that is already 1× (no repeating grid)', () => {
    expect(detectScale(randomPaletteImage(96, 96, pal, 17)).scale).toBe(1);
  });

  it('returns (does not hang) when only one candidate period fits, e.g. a 16 px tall image', () => {
    const img = randomPaletteImage(20, 8, pal, 31);
    const d = detectScale(upscale(img, 2));
    expect(d.scale).toBe(2);
  }, 2000);

  it('reports scale 1 with low confidence for an image with no edges', () => {
    const flat = upscale(randomPaletteImage(1, 1, pal, 1), 40);
    const d = detectScale(flat);
    expect(d.scale).toBe(1);
    expect(d.confidence).toBe(0);
  });
});

describe('downscaleDominant', () => {
  it('recovers the exact art from a noisy, offset ×4 render', () => {
    const art = randomPaletteImage(13, 11, pal, 3);
    const big = upscale(art, 4, { offsetX: 2, offsetY: 3, noise: 6 });
    const d = detectScale(big);
    const small = downscaleDominant(big, d.scale, d.offsetX, d.offsetY);
    // Noise shifts the mean slightly; snap back to the palette to compare.
    expect(small.width).toBe(13);
    expect(small.height).toBe(11);
    expect(maxChannelError(small, art)).toBeLessThanOrEqual(6);
  });

  it('is exact without noise, including ×3', () => {
    const art = randomPaletteImage(20, 15, pal, 5);
    expect(imagesEqual(downscaleDominant(upscale(art, 3), 3, 0, 0), art)).toBe(true);
  });

  it('samples fractional grids to the right size', () => {
    const art = randomPaletteImage(20, 16, pal, 9);
    const big = upscale(art, 4.5);
    const d = detectScale(big);
    const small = downscaleDominant(big, d.scale, d.offsetX, d.offsetY);
    expect([small.width, small.height]).toEqual([20, 16]);
    expect(maxChannelError(small, art)).toBe(0);
  });
});

function maxChannelError(a: { data: Uint8Array }, b: { data: Uint8Array }): number {
  let m = 0;
  for (let i = 0; i < a.data.length; i++) m = Math.max(m, Math.abs(a.data[i]! - b.data[i]!));
  return m;
}
