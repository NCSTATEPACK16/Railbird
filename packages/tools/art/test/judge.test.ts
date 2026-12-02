import { describe, expect, it } from 'vitest';
import { createImage, getPx } from '../lib/image.ts';
import { CORE, GAME_FRAME, INK, judgeFrame } from '../lib/judge.ts';

describe('judgeFrame', () => {
  it('centres the art in a 960×360 ink frame and marks the 640-wide core outside the art', () => {
    const art = createImage(480, 270, [200, 10, 10, 255]);
    const { image, cropped } = judgeFrame(art);
    expect(cropped).toBe(false);
    expect([image.width, image.height]).toEqual([GAME_FRAME.w, GAME_FRAME.h]);
    expect(getPx(image, 0, 0)).toEqual([...INK, 255]);
    expect(getPx(image, 240, 45)).toEqual([200, 10, 10, 255]);
    const left = (GAME_FRAME.w - CORE.w) / 2;
    expect(getPx(image, left, 0)).not.toEqual([...INK, 255]);
    expect(getPx(image, left + CORE.w - 1, GAME_FRAME.h - 1)).not.toEqual([...INK, 255]);
  });

  it('never draws core marks over the art', () => {
    const art = createImage(840, 360, [200, 10, 10, 255]);
    const { image } = judgeFrame(art);
    expect(getPx(image, 160, 0)).toEqual([200, 10, 10, 255]);
  });

  it('centre-crops art bigger than the frame and says so', () => {
    const art = createImage(1000, 400, [0, 0, 255, 255]);
    art.data.set([255, 255, 255, 255], (20 * 1000 + 20) * 4); // (20,20) lands at (0,0)
    const { image, cropped } = judgeFrame(art);
    expect(cropped).toBe(true);
    expect([image.width, image.height]).toEqual([960, 360]);
    expect(getPx(image, 0, 0)).toEqual([255, 255, 255, 255]);
  });
});
