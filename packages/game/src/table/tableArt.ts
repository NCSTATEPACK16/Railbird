// Placeholder 960×360 table drawn in code from spots.json, so CardLab shows cards in context
// before the S3b renders are painted over. Back wall, felt half-moon, rail, betting rings,
// card landing marks and the shoe. Nothing here is final art.
import { cardRect, cardRestPositions, shoePoint, type Spots } from '../view/spots';
import { createImage, fillRect, PALETTE, setPixel, type PixelImage } from '../cards/pixels';

const WALL_BOTTOM = 58;
const PANEL_BOTTOM = 86;
const CX = 480;

export function feltEdgeY(x: number): number {
  const u = (x - CX) / 600;
  return 92 + 262 * Math.sqrt(Math.max(0, 1 - u * u));
}

export function railEdgeY(x: number): number {
  const u = (x - CX) / 640;
  return 92 + 296 * Math.sqrt(Math.max(0, 1 - u * u));
}

function onRing(s: Spots, x: number, y: number): boolean {
  for (const e of Object.values(s.spots)) {
    const dx = (x + 0.5 - e.cx) / e.rx;
    const dy = (y + 0.5 - e.cy) / e.ry;
    const ix = (x + 0.5 - e.cx) / (e.rx - 1.4);
    const iy = (y + 0.5 - e.cy) / (e.ry - 1.4);
    if (dx * dx + dy * dy <= 1 && ix * ix + iy * iy > 1) return true;
  }
  return false;
}

export function drawTable(s: Spots, opts?: { debugTicks?: boolean }): PixelImage {
  const img = createImage(s.canvas.w, s.canvas.h);
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      let c: string;
      if (y < WALL_BOTTOM) {
        c = x % 6 < 3 ? PALETTE.burgundy : PALETTE.burgundyDark;
        if (y < 8 && (x + y) & 1) c = PALETTE.burgundyDark;
      } else if (y < PANEL_BOTTOM) {
        c = y === WALL_BOTTOM ? PALETTE.woodLight : x % 40 === 0 || y === PANEL_BOTTOM - 1 ? PALETTE.woodDark : PALETTE.wood;
      } else if (y < feltEdgeY(x)) {
        const d = Math.hypot((x - CX) / 380, (y - 215) / 160);
        const level = d + ((x + y) & 1 ? 0.06 : -0.06);
        c = level < 0.3 ? PALETTE.feltLit : level < 0.55 ? PALETTE.feltLight : level < 1.05 ? PALETTE.felt : PALETTE.feltDark;
        if (onRing(s, x, y)) c = PALETTE.gold;
      } else if (y < railEdgeY(x)) {
        const t = (y - feltEdgeY(x)) / Math.max(1, railEdgeY(x) - feltEdgeY(x));
        c = t < 0.15 ? PALETTE.woodLight : t < 0.75 ? PALETTE.wood : PALETTE.woodDark;
      } else {
        c = (x + y) % 16 === 0 || (x - y + 1600) % 16 === 0 ? PALETTE.panel : PALETTE.navy;
      }
      setPixel(img, x, y, c);
    }
  }

  drawCardMarks(img, s);

  // Shoe placeholder, centred on its anchor.
  const shoe = shoePoint(s);
  const sw = 44, sh = 28;
  const sx = shoe.x - sw / 2, sy = shoe.y - sh / 2;
  fillRect(img, sx, sy, sw, sh, PALETTE.ink);
  fillRect(img, sx + 1, sy + 1, sw - 2, sh - 2, PALETTE.burgundy);
  fillRect(img, sx + 1, sy + sh - 8, sw - 2, 7, PALETTE.creamShade);
  fillRect(img, sx + 1, sy + 1, sw - 2, 1, PALETTE.accent);

  // Core corner ticks (x 160 and 799) are debug-only (CardLab), never shown on live tables.
  if (opts?.debugTicks) {
    for (const x of [s.core.x, s.core.x + s.core.w - 1]) {
      fillRect(img, x, 0, 1, 6, PALETTE.gold);
      fillRect(img, x, s.core.h - 6, 1, 6, PALETTE.gold);
    }
  }
  return img;
}

/** Draws crisp 1-px brass betting rings at exact spots.json centers. */
export function drawBettingRings(img: PixelImage, s: Spots): void {
  for (const e of Object.values(s.spots)) {
    const x0 = Math.max(0, Math.floor(e.cx - e.rx - 2));
    const x1 = Math.min(img.w - 1, Math.ceil(e.cx + e.rx + 2));
    const y0 = Math.max(0, Math.floor(e.cy - e.ry - 2));
    const y1 = Math.min(img.h - 1, Math.ceil(e.cy + e.ry + 2));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - e.cx) / e.rx;
        const dy = (y + 0.5 - e.cy) / e.ry;
        const ix = (x + 0.5 - e.cx) / (e.rx - 1.5);
        const iy = (y + 0.5 - e.cy) / (e.ry - 1.5);
        if (dx * dx + dy * dy <= 1 && ix * ix + iy * iy > 1) {
          setPixel(img, x, y, y < e.cy ? PALETTE.goldPale : PALETTE.gold);
        }
      }
    }
  }
}

/** Draws subtle 1-px dashed landing frames where each card rests. */
export function drawCardMarks(img: PixelImage, s: Spots): void {
  const rest = cardRestPositions(s);
  for (const p of [...rest.dealer, ...rest.board, ...rest.player]) {
    const r = cardRect(p, s.card);
    for (let x = r.x + 2; x < r.x + r.w - 2; x += 2) {
      setPixel(img, x, r.y, PALETTE.feltDark);
      setPixel(img, x, r.y + r.h - 1, PALETTE.feltDark);
    }
    for (let y = r.y + 2; y < r.y + r.h - 2; y += 2) {
      setPixel(img, r.x, y, PALETTE.feltDark);
      setPixel(img, r.x + r.w - 1, y, PALETTE.feltDark);
    }
  }
}
