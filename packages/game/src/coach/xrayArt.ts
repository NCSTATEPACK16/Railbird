// X-Ray Felt tint, drawn in code: a 2-px ring on each betting spot plus a sparse checker fill, in palette
// colours only. Pure (PixelImage). The Play spot carries the bet's tone; Ante and Blind carry the other
// choice's (a check rides on them, a fold gives them up).
import { createImage, PALETTE, setPixel, type Colour, type PixelImage } from '../cards/pixels';
import type { Ellipse, Rect, Spots } from '../view/spots';
import type { Tone, XRay } from './xray';

export const TONE_COLOURS: Readonly<Record<Tone, Colour>> = {
  best: PALETTE.warm,
  worse: PALETTE.accent,
  even: PALETTE.teal,
};

/** The box the tint image covers: the Ante, Blind and Play spots with a pixel to spare. */
export function xrayBox(s: Spots): Rect {
  const es = [s.spots.ante, s.spots.blind, s.spots.play];
  const x = Math.floor(Math.min(...es.map((e) => e.cx - e.rx))) - 1;
  const y = Math.floor(Math.min(...es.map((e) => e.cy - e.ry))) - 1;
  const r = Math.ceil(Math.max(...es.map((e) => e.cx + e.rx))) + 1;
  const b = Math.ceil(Math.max(...es.map((e) => e.cy + e.ry))) + 1;
  return { x, y, w: r - x, h: b - y };
}

function tintSpot(img: PixelImage, box: Rect, e: Ellipse, c: Colour): void {
  for (let py = 0; py < img.h; py++) {
    for (let px = 0; px < img.w; px++) {
      // Pixel centres in world space.
      const wx = box.x + px + 0.5;
      const wy = box.y + py + 0.5;
      const outer = ((wx - e.cx) / e.rx) ** 2 + ((wy - e.cy) / e.ry) ** 2;
      if (outer > 1) continue;
      const inner = ((wx - e.cx) / (e.rx - 2)) ** 2 + ((wy - e.cy) / (e.ry - 2)) ** 2;
      if (inner > 1 || (px + py) % 2 === 0 && py % 2 === 0) setPixel(img, px, py, c);
    }
  }
}

/** The tint for a ready X-Ray (transparent elsewhere), sized to xrayBox. */
export function drawXrayTint(x: Extract<XRay, { state: 'ready' }>, s: Spots): PixelImage {
  const box = xrayBox(s);
  const img = createImage(box.w, box.h);
  tintSpot(img, box, s.spots.play, TONE_COLOURS[x.bet.tone]);
  tintSpot(img, box, s.spots.ante, TONE_COLOURS[x.other.tone]);
  tintSpot(img, box, s.spots.blind, TONE_COLOURS[x.other.tone]);
  return img;
}
