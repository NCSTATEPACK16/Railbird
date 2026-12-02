// art:ingest — raw Gemini draft → clean, native-size, palette-locked frames in art/clean/<asset>/.
// Order: grid engine (detect, snap, downscale) → key chroma → binarize alpha → split cells → fit native → quantize.
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { blit, cloneImage, createImage, crop, readImage, writePng, type Image } from './image.ts';
import { nearestIndex, type RGB } from './palette.ts';
import { downscaleDominant, type GridEngine } from './grid.ts';
import { assetPath, entryForAsset, type Chroma, type Manifest } from './manifest.ts';
import { ingestRailSheet } from './bust.ts';

export type Native = { w: number; h: number };
export type Align = 'center' | 'bottom';

export const DEFAULT_CHROMA: Chroma = '#00FF00';
/** Euclidean RGB distance; flat #00FF00 plus JPEG noise sits well inside it, felt green #1f6b45 (≈ 156) doesn't. */
export const DEFAULT_CHROMA_TOLERANCE = 100;
/**
 * Blended halos (subject colour mixed into the key) fall outside the distance but stay strongly key-dominant:
 * for #00FF00, green exceeds both red and blue by this much and is bright. Felt green #1f6b45 is +38, so it stays.
 */
const KEY_DOMINANCE = 100;
const KEY_MIN_LEVEL = 150;
const RAW_EXT = new Set(['.png', '.jpg', '.jpeg']);

export function keyChroma(img: Image, chroma: Chroma, tolerance = DEFAULT_CHROMA_TOLERANCE): Image {
  const n = parseInt(chroma.slice(1), 16);
  const kr = (n >> 16) & 255, kg = (n >> 8) & 255, kb = n & 255;
  const out = cloneImage(img);
  const d = out.data;
  const t2 = tolerance * tolerance;
  const cyan = chroma === '#00FFFF';
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
    const dr = r - kr, dg = g - kg, db = b - kb;
    // Key channel level vs the strongest other channel: G vs max(R,B) for green; min(G,B) vs R for cyan.
    const level = cyan ? Math.min(g, b) : g;
    const other = cyan ? r : Math.max(r, b);
    const dominant = level >= KEY_MIN_LEVEL && level - other >= KEY_DOMINANCE;
    if (dr * dr + dg * dg + db * db <= t2 || dominant) d.set([0, 0, 0, 0], i);
  }
  return out;
}

export function binarizeAlpha(img: Image, threshold = 128): Image {
  const out = cloneImage(img);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! >= threshold) d[i + 3] = 255;
    else d.set([0, 0, 0, 0], i);
  }
  return out;
}

/** Maps every opaque pixel to its nearest palette colour (cached per input colour). */
export function quantize(img: Image, palette: readonly RGB[]): Image {
  const out = cloneImage(img);
  const d = out.data;
  const cache = new Map<number, RGB>();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const key = (d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!;
    let c = cache.get(key);
    if (!c) {
      c = palette[nearestIndex(palette, d[i]!, d[i + 1]!, d[i + 2]!)]!;
      cache.set(key, c);
    }
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
  }
  return out;
}

type Span = [start: number, end: number]; // inclusive

/**
 * Runs of indices where `filled(i)` is true, grouped into cells. If everything fits in `max` it is one cell.
 * Otherwise the widest gaps separate cells and only narrower gaps are bridged (a cane drawn apart from the body),
 * and only while the merged piece still fits `max`. Evenly spaced cells (equal gaps) are never merged.
 */
function runs(len: number, filled: (i: number) => boolean, max: number): Span[] {
  const raw: Span[] = [];
  for (let i = 0; i < len; i++) {
    if (!filled(i)) continue;
    const last = raw[raw.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else raw.push([i, i]);
  }
  if (raw.length === 0) return raw;
  if (raw[raw.length - 1]![1] - raw[0]![0] + 1 <= max) return [[raw[0]![0], raw[raw.length - 1]![1]]];
  const gaps = raw.slice(1).map((r, i) => r[0] - raw[i]![1] - 1);
  const widest = Math.max(...gaps);
  const merged: Span[] = [[raw[0]![0], raw[0]![1]]];
  raw.slice(1).forEach((r, i) => {
    const cur = merged[merged.length - 1]!;
    if (gaps[i]! < widest && r[1] - cur[0] + 1 <= max) cur[1] = r[1];
    else merged.push([r[0], r[1]]);
  });
  return merged;
}

/**
 * Cuts a sheet into cells separated by fully transparent gaps, in reading order, each cropped to its content.
 * Gaps inside a cell (a cane drawn apart from the body) are bridged as long as the piece still fits `native`.
 */
export function splitFrames(img: Image, native: Native): Image[] {
  const op = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3]! > 0;
  const frames: Image[] = [];
  const rowBands = runs(img.height, (y) => { for (let x = 0; x < img.width; x++) if (op(x, y)) return true; return false; }, native.h);
  for (const [y0, y1] of rowBands) {
    const colBands = runs(img.width, (x) => { for (let y = y0; y <= y1; y++) if (op(x, y)) return true; return false; }, native.w);
    for (const [x0, x1] of colBands) {
      let top = y1, bottom = y0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (op(x, y)) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
      frames.push(crop(img, x0, top, x1 - x0 + 1, bottom - top + 1));
    }
  }
  return frames;
}

/** Places content on a native-size canvas: centred horizontally; vertically centred or bottom-aligned (busts on the rail). */
export function fitToNative(content: Image, native: Native, align: Align = 'center'): { image: Image; resampled: boolean } {
  let src = content;
  let resampled = false;
  if (src.width > native.w || src.height > native.h) {
    const f = Math.max(src.width / native.w, src.height / native.h);
    src = binarizeAlpha(downscaleDominant(src, f, 0, 0));
    if (src.width > native.w || src.height > native.h) {
      const w = Math.min(src.width, native.w), h = Math.min(src.height, native.h);
      src = crop(src, Math.floor((src.width - w) / 2), Math.floor((src.height - h) / 2), w, h);
    }
    resampled = true;
  }
  const out = createImage(native.w, native.h);
  const x = Math.floor((native.w - src.width) / 2);
  const y = align === 'bottom' ? native.h - src.height : Math.floor((native.h - src.height) / 2);
  blit(out, src, x, y);
  return { image: out, resampled };
}

export type IngestOptions = {
  native: Native;
  chroma: Chroma;
  palette: readonly RGB[];
  engine: GridEngine;
  workDir: string;
  chromaTolerance?: number;
  align?: Align;
};

export type IngestResult = { frames: Image[]; scale: number; engine: string; warnings: string[] };

export function ingestImage(img: Image, opts: IngestOptions): IngestResult {
  const warnings: string[] = [];
  const grid = opts.engine(img, opts.workDir);
  if (grid.scale === 1) warnings.push('no pixel grid detected; treating the image as 1× (is it already native, or not pixel art?)');
  const keyed = binarizeAlpha(keyChroma(grid.image, opts.chroma, opts.chromaTolerance));
  const cells = splitFrames(keyed, opts.native);
  if (cells.length === 0) warnings.push(`nothing left after keying ${opts.chroma}; wrong chroma colour?`);
  const frames = cells.map((cell, i) => {
    const fit = fitToNative(cell, opts.native, opts.align);
    if (fit.resampled) {
      warnings.push(
        `${cells.length > 1 ? `cell ${i + 1}: ` : ''}content ${cell.width}×${cell.height} at scale ${fmt(grid.scale)} is larger than ` +
          `native ${opts.native.w}×${opts.native.h}; resampled to fit — check the grid or redraw at native size`,
      );
    }
    return quantize(fit.image, opts.palette);
  });
  return { frames, scale: grid.scale, engine: grid.engine, warnings };
}

export const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export type IngestReport = {
  asset: string;
  files: number;
  frames: number;
  expectedFrames: number;
  details: { file: string; scale: number; engine: string; frames: number }[];
  warnings: string[];
  /** True for a raw folder with no manifest entry (a style probe, not a shipped asset). */
  skipped?: boolean;
};

export type IngestAllOptions = {
  rawDir: string;
  cleanDir: string;
  manifest: Manifest;
  palette: readonly RGB[];
  engine: GridEngine;
  workDir?: string;
  only?: string[];
  chromaTolerance?: number;
  align?: Align;
};

export function ingestAll(opts: IngestAllOptions): IngestReport[] {
  if (!existsSync(opts.rawDir)) throw new Error(`raw folder not found: ${opts.rawDir}`);
  const assets = readdirSync(opts.rawDir)
    .filter((n) => !n.startsWith('.') && statSync(join(opts.rawDir, n)).isDirectory())
    .filter((n) => !opts.only?.length || opts.only.includes(n))
    .sort();
  if (opts.only?.length) {
    const missing = opts.only.filter((n) => !assets.includes(n));
    if (missing.length) throw new Error(`no raw folder for: ${missing.join(', ')} (looked in ${opts.rawDir})`);
  }

  // Engines may write scratch files; keep them in a private temp folder, never in clean/.
  const workDir = opts.workDir ?? mkdtempSync(join(tmpdir(), 'rb-ingest-'));
  try {
    return assets.map((asset) => ingestAsset(asset, opts, workDir));
  } finally {
    if (!opts.workDir) rmSync(workDir, { recursive: true, force: true });
  }
}

function ingestAsset(asset: string, opts: IngestAllOptions, workDir: string): IngestReport {
  const entry = entryForAsset(opts.manifest, asset);
  if (!entry) {
    const why = `no manifest entry "${assetPath(asset)}"`;
    // Named explicitly: the user expects it to ship, so stop. Otherwise it is a style probe (g0-*, g1-*): skip it.
    if (opts.only?.length) throw new Error(`raw/${asset}/: ${why} (add one with "native" and "frames")`);
    return {
      asset, files: 0, frames: 0, expectedFrames: 0, details: [], skipped: true,
      warnings: [`${why}: not a shipped asset (style probe?), skipped`],
    };
  }
  if (!entry.native) throw new Error(`"${assetPath(asset)}" has no "native" size in the manifest`);
  const files = readdirSync(join(opts.rawDir, asset))
    .filter((f) => RAW_EXT.has(extname(f).toLowerCase()))
    .sort();
  const report: IngestReport = {
    asset, files: files.length, frames: 0, expectedFrames: entry.frames ?? 1, details: [], warnings: [],
  };
  if (files.length === 0) report.warnings.push('no PNG or JPEG files');
  for (const file of files) {
    const img = readImage(join(opts.rawDir, asset, file));
    const tolerance = opts.chromaTolerance !== undefined ? { chromaTolerance: opts.chromaTolerance } : {};
    const chroma = entry.chroma ?? DEFAULT_CHROMA;
    if (entry.crop === 'rail' && opts.align) {
      report.warnings.push(`${file}: --align ${opts.align} ignored: a rail sheet is always anchored on its rail`);
    }
    const r: IngestResult = entry.crop === 'rail'
      ? { ...ingestRailSheet(img, { native: entry.native, chroma, palette: opts.palette, ...tolerance }), engine: 'rail' }
      : ingestImage(img, {
          native: entry.native, chroma, palette: opts.palette, engine: opts.engine, workDir,
          ...tolerance, ...(opts.align ? { align: opts.align } : {}),
        });
    const stem = basename(file, extname(file));
    removeOutputsOf(join(opts.cleanDir, asset), stem);
    r.frames.forEach((f, i) => {
      const name = r.frames.length === 1 ? `${stem}.png` : `${stem}_${String(i + 1).padStart(2, '0')}.png`;
      writePng(join(opts.cleanDir, asset, name), f);
    });
    report.frames += r.frames.length;
    report.details.push({ file, scale: r.scale, engine: r.engine, frames: r.frames.length });
    report.warnings.push(...r.warnings.map((w) => `${file}: ${w}`));
  }
  const stems = new Set(files.map((f) => basename(f, extname(f))));
  for (const f of listPngs(join(opts.cleanDir, asset))) {
    if (!stems.has(outputStem(f))) report.warnings.push(`clean/${asset}/${f} has no raw source (renamed or removed?); delete it if it is stale`);
  }
  if (report.files > 0 && report.frames !== report.expectedFrames) {
    report.warnings.push(`made ${report.frames} frame(s); the manifest says ${report.expectedFrames}`);
  }
  return report;
}

const listPngs = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.png')).sort() : [];

/** `ace.png` → `ace`, `sheet_03.png` → `sheet`: the raw stem an ingest output came from. */
const outputStem = (file: string): string => file.replace(/\.png$/i, '').replace(/_\d{2,}$/, '');

/** Deletes earlier ingest outputs of one raw file, so a re-ingest that makes fewer cells leaves no stale frames. */
function removeOutputsOf(dir: string, stem: string): void {
  for (const f of listPngs(dir)) if (outputStem(f) === stem) unlinkSync(join(dir, f));
}
