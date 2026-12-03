// art:ingest for "rail" sheets (manifest `"crop": "rail"`). Gemini draws every character cell standing
// behind a felt panel: a wooden rail with felt below it. The game draws its own table, so each cell is cut
// at the top of its rail and fitted to the native bust with ONE scale and ONE anchor for the whole sheet:
// the bottom of the bust is the rail line and its centre is the panel's centre, so frames line up.
//
// The scale comes from the first (idle) cell: its whole figure fits the native box. Later poses share it,
// and anything outside the box (a raised arm, a sparkle) is clipped, with a warning. Each connected blob
// above the rails belongs to the panel nearest its middle, so arms flung into the next cell stay home. The raw image is
// sampled directly, block by block, by vote over palette colours (the outline ink counts extra so 1-px
// outlines survive a non-integer downscale), which also averages out JPEG noise.
import { createImage, type Image } from './image.ts';
import { detectScale } from './grid.ts';
import { binarizeAlpha, fmt, keyChroma, quantize, type Native } from './ingest.ts';
import type { RGB } from './palette.ts';
import type { Chroma } from './manifest.ts';

export type RailCell = {
  /** The felt panel's columns, inclusive. */
  x0: number;
  x1: number;
  /** First row of the rail: everything from here down is table and is dropped. */
  railTop: number;
  /** Columns halfway across the gaps to its neighbours (its share of the sheet). */
  srcX0: number;
  srcX1: number;
};

/** A row counts as part of the felt band when at least this share of it is opaque. */
const BAND_FILL = 0.6;
/** Where along the panel's width to probe for the rail top (both edges, clear of the figure). */
const PROBES = [0.03, 0.05, 0.07, 0.93, 0.95, 0.97];
/** Outline ink's vote weight against other colours inside one sampling block. */
const INK_WEIGHT = 1.6;
/** Fringe: opaque pixels this close to the key whose colour still leans this far toward it. */
const FRINGE_RADIUS = 2;
const FRINGE_LEAN = 30;

/**
 * Which cell owns each opaque pixel above the rails: 8-connected blobs go to the panel whose centre is
 * nearest the blob's middle. -1 for transparent pixels and for anything at or below the blob's rail.
 */
export function ownership(img: Image, cells: readonly RailCell[]): Int16Array {
  const { width: W, height: H, data: d } = img;
  const owner = new Int16Array(W * H).fill(-1);
  const seen = new Uint8Array(W * H);
  const bottom = Math.max(...cells.map((c) => c.railTop));
  const stack: number[] = [];
  const blob: number[] = [];
  for (let start = 0; start < W * bottom; start++) {
    if (seen[start] || d[start * 4 + 3] === 0) continue;
    blob.length = 0;
    stack.push(start);
    seen[start] = 1;
    let minX = W, maxX = 0;
    while (stack.length) {
      const p = stack.pop()!;
      blob.push(p);
      const x = p % W, y = (p - x) / W;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= bottom) continue;
          const q = yy * W + xx;
          if (seen[q] || d[q * 4 + 3] === 0) continue;
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    const mid = (minX + maxX) / 2;
    let best = 0;
    cells.forEach((c, i) => {
      if (Math.abs((c.x0 + c.x1) / 2 - mid) < Math.abs((cells[best]!.x0 + cells[best]!.x1) / 2 - mid)) best = i;
    });
    const rail = cells[best]!.railTop;
    for (const p of blob) if (p < rail * W) owner[p] = best;
  }
  return owner;
}

const median = (v: number[]): number => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;

/** Finds each felt panel along the bottom of a keyed sheet and the top of its rail, left to right. */
export function findRailCells(img: Image, chroma: Chroma, chromaTolerance?: number): RailCell[] {
  const keyed = binarizeAlpha(keyChroma(img, chroma, chromaTolerance));
  const { width: W, height: H } = keyed;
  const op = (x: number, y: number) => keyed.data[(y * W + x) * 4 + 3]! > 0;
  const fill = (y: number) => {
    let n = 0;
    for (let x = 0; x < W; x++) if (op(x, y)) n++;
    return n / W;
  };

  // The lowest band of mostly-opaque rows is the felt.
  let bBot = H - 1;
  while (bBot >= 0 && fill(bBot) < BAND_FILL) bBot--;
  let bTop = bBot;
  while (bTop > 0 && fill(bTop - 1) >= BAND_FILL) bTop--;
  if (bBot < 0 || bBot - bTop < 2) throw new Error('no felt panel found along the bottom of the sheet (is this a "rail" sheet?)');
  const scanRow = bBot - Math.max(1, Math.floor((bBot - bTop) * 0.1));

  const runs: [number, number][] = [];
  for (let x = 0, s = -1; x <= W; x++) {
    const o = x < W && op(x, scanRow);
    if (o && s < 0) s = x;
    if (!o && s >= 0) { runs.push([s, x - 1]); s = -1; }
  }
  const widest = Math.max(0, ...runs.map(([a, b]) => b - a + 1));
  const panels = runs.filter(([a, b]) => b - a + 1 >= Math.max(8, widest * 0.4));
  if (panels.length === 0) throw new Error('no felt panel wide enough along the bottom of the sheet (is this a "rail" sheet?)');

  const gaps = panels.slice(1).map(([a], i) => a - panels[i]![1] - 1);
  const halfGap = gaps.length ? Math.floor(median(gaps) / 2) : 0;
  return panels.map(([x0, x1], i) => {
    const tops = PROBES.map((f) => {
      const x = Math.round(x0 + (x1 - x0) * f);
      let y = scanRow;
      while (y > 0 && op(x, y - 1)) y--;
      return y;
    });
    const prev = panels[i - 1], next = panels[i + 1];
    return {
      x0, x1,
      railTop: median(tops),
      srcX0: prev ? (prev[1] + x0 + 1) >> 1 : Math.max(0, x0 - halfGap),
      srcX1: next ? ((x1 + next[0] + 1) >> 1) - 1 : Math.min(W - 1, x1 + halfGap),
    };
  });
}

/** Clears opaque pixels next to the key that still lean toward the key colour (JPEG and resampling halos). */
export function defringe(img: Image, chroma: Chroma, radius = FRINGE_RADIUS, lean = FRINGE_LEAN): Image {
  const { width: W, height: H, data: d } = img;
  const out = createImage(W, H);
  out.data.set(d);
  const cyan = chroma === '#00FFFF';
  const nearKey = (x: number, y: number) => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H || d[(yy * W + xx) * 4 + 3] === 0) return true;
      }
    }
    return false;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (d[i + 3] === 0) continue;
      const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
      const leans = cyan ? Math.min(g, b) - r >= lean : g - Math.max(r, b) >= lean;
      if (leans && nearKey(x, y)) out.data.set([0, 0, 0, 0], i);
    }
  }
  return out;
}

export type RailSheetOptions = {
  native: Native;
  chroma: Chroma;
  palette: readonly RGB[];
  chromaTolerance?: number;
};

export type RailSheetResult = { frames: Image[]; scale: number; cells: RailCell[]; warnings: string[] };

export function ingestRailSheet(raw: Image, opts: RailSheetOptions): RailSheetResult {
  const { native } = opts;
  const warnings: string[] = [];
  const cells = findRailCells(raw, opts.chroma, opts.chromaTolerance);
  const keyed = defringe(binarizeAlpha(keyChroma(raw, opts.chroma, opts.chromaTolerance)), opts.chroma);
  const q = quantize(keyed, opts.palette);
  const W = q.width;
  const owner = ownership(q, cells);
  const mine = (n: number, x: number, y: number) => x >= 0 && x < W && y >= 0 && owner[y * W + x] === n;

  // Scale: the idle figure fits whole, and never finer than the sheet's own pixel grid.
  const idle = cells[0]!;
  let top = idle.railTop, left = W, right = 0;
  for (let y = 0; y < idle.railTop; y++) {
    for (let x = 0; x < W; x++) {
      if (!mine(0, x, y)) continue;
      top = Math.min(top, y); left = Math.min(left, x); right = Math.max(right, x);
    }
  }
  if (top === idle.railTop) throw new Error('the first cell has nothing above its rail');
  const fit = Math.max((idle.railTop - top) / native.h, (right - left + 1) / native.w);
  const grid = detectScale(raw).scale;
  const scale = grid > 1 ? Math.max(grid, fit) : fit;

  // The ink is the darkest palette colour; it wins ties so outlines survive.
  const lum = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const ink = opts.palette.reduce((a, c) => (lum(c) < lum(a) ? c : a));
  const inkKey = (ink[0] << 16) | (ink[1] << 8) | ink[2];

  const frames = cells.map((cell, n) => {
    const cx = (cell.x0 + cell.x1 + 1) / 2;
    const left0 = cx - (native.w / 2) * scale;
    const top0 = cell.railTop - native.h * scale;
    const out = createImage(native.w, native.h);
    const votes = new Map<number, number>();
    for (let oy = 0; oy < native.h; oy++) {
      const ya = top0 + oy * scale;
      for (let ox = 0; ox < native.w; ox++) {
        const xa = left0 + ox * scale;
        votes.clear();
        let total = 0, clear = 0;
        // A source pixel belongs to the block its centre falls in.
        for (let y = Math.ceil(ya - 0.5); y + 0.5 < ya + scale; y++) {
          for (let x = Math.ceil(xa - 0.5); x + 0.5 < xa + scale; x++) {
            total++;
            if (!mine(n, x, y)) { clear++; continue; }
            const i = (y * W + x) * 4;
            const k = (q.data[i]! << 16) | (q.data[i + 1]! << 8) | q.data[i + 2]!;
            votes.set(k, (votes.get(k) ?? 0) + (k === inkKey ? INK_WEIGHT : 1));
          }
        }
        if (total === 0 || clear * 2 > total) continue;
        let best = -1, bestVotes = -1;
        for (const [k, v] of votes) if (v > bestVotes) { best = k; bestVotes = v; }
        out.data.set([(best >> 16) & 255, (best >> 8) & 255, best & 255, 255], (oy * native.w + ox) * 4);
      }
    }

    // How much of this cell's figure fell outside the box.
    let inside = 0, outside = 0;
    for (let y = 0; y < cell.railTop; y++) {
      for (let x = 0; x < W; x++) {
        if (!mine(n, x, y)) continue;
        if (y + 0.5 >= top0 && x + 0.5 >= left0 && x + 0.5 < left0 + native.w * scale) inside++;
        else outside++;
      }
    }
    const share = outside / Math.max(1, inside + outside);
    if (share > 0.005) {
      warnings.push(`cell ${n + 1}: ${Math.round(share * 100) || '<1'}% of the figure is outside ${native.w}×${native.h} and clipped`);
    }
    return out;
  });
  if (cells.length && grid > 1 && scale > grid * 1.01) {
    warnings.push(`scale ${fmt(scale)} source px per bust px (grid ${fmt(grid)}): the idle figure is larger than native and was resampled`);
  }
  return { frames, scale, cells, warnings };
}
