// Built-in grid engine: finds the art-pixel grid of an upscaled pixel-art render and samples it back to 1×.
// Clean-room implementation (Fourier-phase grid fit + dominant-colour vote); not derived from unfake's source.
import { createImage, type Image } from './image.ts';

export type Detection = { scale: number; offsetX: number; offsetY: number; confidence: number };

/** Channel steps at or below this are treated as noise (JPEG ringing, model dither), not edges. */
const EDGE_NOISE = 24;
const MIN_SCALE = 2;
const MAX_SCALE = 32;
/** Below this periodicity the image has no usable grid (already 1×, or not pixel art). */
const MIN_CONFIDENCE = 0.3;
/** Peaks within this fraction of the best are treated as equally good; the largest period wins. */
const PEAK_TIE = 0.85;

type Edges = { pos: Float64Array; w: Float64Array; total: number };

/** Edge strength at each boundary along one axis, summed over the other axis. Position k = boundary between k-1 and k. */
function edgeProfile(img: Image, axis: 'x' | 'y'): Edges {
  const { width: W, height: H, data: d } = img;
  const len = axis === 'x' ? W : H;
  const prof = new Float64Array(len);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (axis === 'x' ? x === 0 : y === 0) continue;
      const i = (y * W + x) * 4;
      const j = axis === 'x' ? i - 4 : i - W * 4;
      const diff = Math.max(
        Math.abs(d[i]! - d[j]!), Math.abs(d[i + 1]! - d[j + 1]!),
        Math.abs(d[i + 2]! - d[j + 2]!), Math.abs(d[i + 3]! - d[j + 3]!),
      );
      if (diff > EDGE_NOISE) prof[axis === 'x' ? x : y]! += diff;
    }
  }
  const pos: number[] = [];
  const w: number[] = [];
  let total = 0;
  prof.forEach((v, k) => { if (v > 0) { pos.push(k); w.push(v); total += v; } });
  return { pos: Float64Array.from(pos), w: Float64Array.from(w), total };
}

/** Resultant vector of edge phases for period s: magnitude = how well edges sit on a lattice of period s. */
function phasor(e: Edges, s: number): { re: number; im: number } {
  let re = 0, im = 0;
  const k = (2 * Math.PI) / s;
  for (let i = 0; i < e.pos.length; i++) {
    const a = k * e.pos[i]!;
    re += e.w[i]! * Math.cos(a);
    im += e.w[i]! * Math.sin(a);
  }
  return { re, im };
}

function score(ex: Edges, ey: Edges, s: number): number {
  const total = ex.total + ey.total;
  if (total === 0) return 0;
  const px = phasor(ex, s), py = phasor(ey, s);
  return (Math.hypot(px.re, px.im) + Math.hypot(py.re, py.im)) / total;
}

function offsetFor(e: Edges, s: number): number {
  const p = phasor(e, s);
  if (p.re === 0 && p.im === 0) return 0;
  let off = ((Math.atan2(p.im, p.re) / (2 * Math.PI)) * s) % s;
  if (off < 0) off += s;
  // A boundary just below a multiple of s means the first full cell starts near 0.
  if (off > s - 0.5) off -= s;
  return off;
}

export function detectScale(img: Image): Detection {
  const ex = edgeProfile(img, 'x');
  const ey = edgeProfile(img, 'y');
  const L = Math.max(img.width, img.height);
  const maxS = Math.min(MAX_SCALE, Math.min(img.width, img.height) / 2);
  if (ex.total + ey.total === 0 || maxS < MIN_SCALE) return { scale: 1, offsetX: 0, offsetY: 0, confidence: 0 };

  // Peak width in s is about s²/L, so step finely enough to never jump over a peak.
  const ss: number[] = [];
  const rs: number[] = [];
  for (let s = MIN_SCALE; s <= maxS; s += Math.max(0.0005, (s * s) / (6 * L))) {
    ss.push(s);
    rs.push(score(ex, ey, s));
  }
  const best = Math.max(...rs);
  if (best < MIN_CONFIDENCE) return { scale: 1, offsetX: 0, offsetY: 0, confidence: best };

  // A lattice of period p also fits p/2, p/3… so take the largest-period peak that is nearly as good.
  let pick = rs.indexOf(best);
  for (let i = 1; i < rs.length - 1; i++) {
    const isPeak = rs[i]! >= rs[i - 1]! && rs[i]! >= rs[i + 1]!;
    if (isPeak && rs[i]! >= PEAK_TIE * best && ss[i]! > ss[pick]!) pick = i;
  }

  // Refine around the chosen peak, then snap to an integer when one fits as well.
  const lo = ss[Math.max(0, pick - 1)]!, hi = ss[Math.min(ss.length - 1, pick + 1)]!;
  let s = ss[pick]!, r = rs[pick]!;
  for (let t = lo; t <= hi; t += (hi - lo) / 200) {
    const v = score(ex, ey, t);
    if (v > r) { r = v; s = t; }
  }
  const rounded = Math.round(s);
  if (Math.abs(s - rounded) < 0.05) {
    const v = score(ex, ey, rounded);
    if (v >= r * 0.995) { s = rounded; r = v; }
  }
  return { scale: s, offsetX: offsetFor(ex, s), offsetY: offsetFor(ey, s), confidence: r };
}

/**
 * Samples one colour per grid cell. Each cell's inner half is binned (4 bits/channel + opaque flag) and the
 * most populous bin's mean wins, so anti-aliased edges and noise don't leak in and no new colours are mixed.
 */
export function downscaleDominant(img: Image, scale: number, offsetX: number, offsetY: number): Image {
  // A trailing cell counts when at least 3/4 of it is inside the image (fractional grids drift by < 1 px).
  const cellsX = Math.max(1, Math.floor((img.width - offsetX) / scale + 0.25));
  const cellsY = Math.max(1, Math.floor((img.height - offsetY) / scale + 0.25));
  const out = createImage(cellsX, cellsY);
  const d = img.data;
  const clampX = (v: number) => Math.min(img.width - 1, Math.max(0, v));
  const clampY = (v: number) => Math.min(img.height - 1, Math.max(0, v));
  const bins = new Map<number, number[]>(); // key → [count, r, g, b, a]

  for (let cy = 0; cy < cellsY; cy++) {
    const y0 = offsetY + cy * scale;
    const ys = clampY(Math.floor(y0 + scale * 0.25));
    const ye = Math.max(ys, clampY(Math.ceil(y0 + scale * 0.75) - 1));
    for (let cx = 0; cx < cellsX; cx++) {
      const x0 = offsetX + cx * scale;
      const xs = clampX(Math.floor(x0 + scale * 0.25));
      const xe = Math.max(xs, clampX(Math.ceil(x0 + scale * 0.75) - 1));
      bins.clear();
      let top: number[] | undefined;
      for (let y = ys; y <= ye; y++) {
        for (let x = xs; x <= xe; x++) {
          const i = (y * img.width + x) * 4;
          const a = d[i + 3]!;
          const key = a < 128 ? -1 : ((d[i]! >> 4) << 8) | ((d[i + 1]! >> 4) << 4) | (d[i + 2]! >> 4);
          let b = bins.get(key);
          if (!b) { b = [0, 0, 0, 0, 0]; bins.set(key, b); }
          b[0]!++; b[1]! += d[i]!; b[2]! += d[i + 1]!; b[3]! += d[i + 2]!; b[4]! += a;
          if (!top || b[0]! > top[0]!) top = b;
        }
      }
      const n = top![0]!;
      const o = (cy * cellsX + cx) * 4;
      out.data[o] = Math.round(top![1]! / n);
      out.data[o + 1] = Math.round(top![2]! / n);
      out.data[o + 2] = Math.round(top![3]! / n);
      out.data[o + 3] = Math.round(top![4]! / n);
    }
  }
  return out;
}

export type GridResult = { image: Image; scale: number; engine: 'builtin' | 'unfake'; confidence?: number };
export type GridEngine = (img: Image, workDir: string) => GridResult;

export const builtinEngine: GridEngine = (img) => {
  const det = detectScale(img);
  if (det.scale === 1) return { image: img, scale: 1, engine: 'builtin', confidence: det.confidence };
  return { image: downscaleDominant(img, det.scale, det.offsetX, det.offsetY), scale: det.scale, engine: 'builtin', confidence: det.confidence };
};
