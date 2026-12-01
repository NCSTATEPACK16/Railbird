// Judging copies for style probes: the art as it would sit in the game's widest view.
// PLAN §3: a 640×360 core that widens to 960×360, letterboxed in ink.
import { createImage, crop, getPx, setPx, type Image } from './image.ts';

export const GAME_FRAME = { w: 960, h: 360 } as const;
export const CORE = { w: 640, h: 360 } as const;
export const INK = [0x1a, 0x16, 0x26] as const;
const MARK = [0xff, 0xcf, 0x7a, 255] as const; // warm light
const MARK_LEN = 4;

/**
 * Centres `art` (at 1×) in a 960×360 ink frame. Art bigger than the frame is centre-cropped.
 * The edges of the 640-wide core get short warm ticks at the top and bottom, only where no art covers them.
 */
export function judgeFrame(art: Image): { image: Image; cropped: boolean } {
  const { w, h } = GAME_FRAME;
  const cropped = art.width > w || art.height > h;
  const src = cropped
    ? crop(art, Math.max(0, (art.width - w) >> 1), Math.max(0, (art.height - h) >> 1), Math.min(w, art.width), Math.min(h, art.height))
    : art;
  const image = createImage(w, h, [...INK, 255]);
  const ax = (w - src.width) >> 1;
  const ay = (h - src.height) >> 1;
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const px = getPx(src, x, y);
      if (px[3] >= 128) setPx(image, ax + x, ay + y, [px[0], px[1], px[2], 255]); // transparent shows the ink
    }
  }
  const covered = (x: number, y: number) => x >= ax && x < ax + src.width && y >= ay && y < ay + src.height;
  const left = (w - CORE.w) / 2;
  for (const x of [left, left + CORE.w - 1]) {
    for (let i = 0; i < MARK_LEN; i++) {
      for (const y of [i, h - 1 - i]) if (!covered(x, y)) setPx(image, x, y, MARK);
    }
  }
  return { image, cropped };
}
