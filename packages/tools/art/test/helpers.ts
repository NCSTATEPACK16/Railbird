import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createImage, getPx, setPx, type Image } from '../lib/image.ts';

export const FIXTURE_PALETTE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'test-palette.hex');

export function tempDir(prefix = 'rb-art-'): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

/** Small deterministic PRNG (mulberry32) so test images are reproducible. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type UpscaleOpts = {
  /** Extra px of background before the first cell (simulates an off-grid crop). */
  offsetX?: number;
  offsetY?: number;
  /** Padding colour for the offset band and the `pad` border; defaults to the image's top-left pixel. */
  background?: [number, number, number, number];
  /** Extra cells of background on every side. */
  pad?: number;
  /** ± per-channel noise, like JPEG or model resampling noise. */
  noise?: number;
  seed?: number;
};

/** Simulates a Gemini render of true pixel art: nearest upscale by `s`, off-grid offset, noise. */
export function upscale(img: Image, s: number, opts: UpscaleOpts = {}): Image {
  const { offsetX = 0, offsetY = 0, pad = 0, noise = 0, seed = 1 } = opts;
  const bg = opts.background ?? getPx(img, 0, 0);
  const W = Math.round((img.width + 2 * pad) * s) + offsetX;
  const H = Math.round((img.height + 2 * pad) * s) + offsetY;
  const out = createImage(W, H, bg);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const cx = Math.floor((x - offsetX) / s) - pad;
      const cy = Math.floor((y - offsetY) / s) - pad;
      if (cx >= 0 && cy >= 0 && cx < img.width && cy < img.height) {
        const c = getPx(img, cx, cy);
        if (c[3] > 0) setPx(out, x, y, c); // transparent art pixels show the background, as in a real render
      }
    }
  }
  if (noise > 0) {
    const r = rng(seed);
    for (let i = 0; i < out.data.length; i++) {
      if (i % 4 === 3) continue;
      const v = out.data[i]! + Math.round((r() * 2 - 1) * noise);
      out.data[i] = Math.max(0, Math.min(255, v));
    }
  }
  return out;
}

/** Random image whose pixels are drawn from `colors`, in runs so it has real edges. */
export function randomPaletteImage(w: number, h: number, colors: [number, number, number][], seed = 7): Image {
  const r = rng(seed);
  const img = createImage(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = colors[Math.floor(r() * colors.length)]!;
      setPx(img, x, y, [c[0], c[1], c[2], 255]);
    }
  }
  return img;
}

export function imagesEqual(a: Image, b: Image): boolean {
  return a.width === b.width && a.height === b.height && Buffer.from(a.data).equals(Buffer.from(b.data));
}
