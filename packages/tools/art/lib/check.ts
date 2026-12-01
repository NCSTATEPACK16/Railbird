// art:check — gate for what ships: every PNG under packages/game/public/ must be palette-only, binary alpha,
// and match its manifest entry's native size and frame count.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { readImage, type Image } from './image.ts';
import { paletteKey, toHex, type RGB } from './palette.ts';
import type { AssetEntry, Manifest } from './manifest.ts';

export type Problem = { where: string; detail: string };
type FrameData = { sourceSize?: { w: number; h: number }; frame?: { w: number; h: number } };
export type AtlasData = { frames: Record<string, FrameData> | (FrameData & { filename?: string })[] };

function atlasFrames(json: AtlasData): [string, FrameData][] {
  return Array.isArray(json.frames)
    ? json.frames.map((f, i) => [f.filename ?? String(i), f] as [string, FrameData])
    : Object.entries(json.frames);
}

export function checkPng(
  relPath: string,
  img: Image,
  atlas: AtlasData | null,
  entry: AssetEntry | undefined,
  palette: readonly RGB[],
): Problem[] {
  const out: Problem[] = [];
  const bad = (detail: string) => out.push({ where: relPath, detail });

  // Pixels: binary alpha, opaque pixels in palette.
  const allowed = new Set(palette.map(([r, g, b]) => paletteKey(r, g, b)));
  let offCount = 0, partial = 0;
  let firstOff: string | undefined, firstPartial: string | undefined;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]!;
    if (a === 0) continue;
    const x = (i / 4) % img.width, y = Math.floor(i / 4 / img.width);
    if (a !== 255) { partial++; firstPartial ??= `(${x}, ${y})`; }
    if (!allowed.has(paletteKey(d[i]!, d[i + 1]!, d[i + 2]!))) {
      offCount++;
      firstOff ??= `${toHex([d[i]!, d[i + 1]!, d[i + 2]!])} at (${x}, ${y})`;
    }
  }
  if (offCount) bad(`${offCount} pixel${offCount === 1 ? '' : 's'} outside the palette (first: ${firstOff})`);
  if (partial) bad(`${partial} pixel${partial === 1 ? '' : 's'} with partial alpha (first at ${firstPartial}); alpha must be 0 or 255`);

  // Size and frames.
  if (!entry) { bad('no entry in art/manifest.json'); return out; }
  if (entry.kind && entry.kind !== 'image') return out; // fonts etc.: glyph atlases have no single native size
  if (!entry.native) { bad('manifest entry has no "native" size'); return out; }
  const { w, h } = entry.native;
  const expected = entry.frames ?? 1;
  if (atlas) {
    const frames = atlasFrames(atlas);
    if (frames.length !== expected) bad(`atlas has ${frames.length} frames; the manifest says ${expected}`);
    for (const [name, f] of frames) {
      const size = f.sourceSize ?? f.frame;
      if (!size) bad(`frame "${name}" has no size`);
      else if (size.w !== w || size.h !== h) bad(`frame "${name}" is ${size.w}×${size.h}; native is ${w}×${h}`);
    }
  } else if (img.width !== w * expected || img.height !== h) {
    const what = expected === 1 ? `${w}×${h}` : `${w * expected}×${h} (${expected} frames of ${w}×${h} in a row)`;
    bad(`image is ${img.width}×${img.height}; expected ${what}`);
  }
  return out;
}

function walkPngs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).sort().flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return walkPngs(p);
    return n.toLowerCase().endsWith('.png') ? [p] : [];
  });
}

export function checkPublic(opts: { repoRoot: string; manifest: Manifest; palette: readonly RGB[] }): Problem[] {
  const pub = join(opts.repoRoot, 'packages', 'game', 'public');
  return walkPngs(pub).flatMap((abs) => {
    const rel = relative(opts.repoRoot, abs).split(sep).join('/');
    const jsonPath = abs.replace(/\.png$/i, '.json');
    let atlas: AtlasData | null = null;
    if (existsSync(jsonPath)) {
      try {
        atlas = JSON.parse(readFileSync(jsonPath, 'utf8')) as AtlasData;
      } catch (e) {
        return [{ where: rel, detail: `atlas JSON is invalid: ${(e as Error).message}` }];
      }
      if (!atlas || typeof atlas.frames !== 'object') atlas = null;
    }
    return checkPng(rel, readImage(abs), atlas, opts.manifest.assets[rel], opts.palette);
  });
}
