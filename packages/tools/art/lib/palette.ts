// The locked game palette: art/palette/railbird.hex, one `rrggbb` per line (Lospec .hex format), ≤ 32 colours.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './paths.ts';

export type RGB = [number, number, number];

export const MAX_COLORS = 32;
export const DEFAULT_PALETTE = join(REPO_ROOT, 'art', 'palette', 'railbird.hex');

export class PaletteError extends Error {}

export function parsePalette(text: string, source = 'palette'): RGB[] {
  const out: RGB[] = [];
  const seen = new Set<number>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('//')) return;
    const m = /^#?([0-9a-fA-F]{6})$/.exec(line);
    if (!m) throw new PaletteError(`${source} line ${i + 1}: "${line}" is not a 6-digit hex colour`);
    const n = parseInt(m[1]!, 16);
    if (seen.has(n)) throw new PaletteError(`${source} line ${i + 1}: duplicate colour #${m[1]!.toLowerCase()}`);
    seen.add(n);
    out.push([(n >> 16) & 255, (n >> 8) & 255, n & 255]);
  });
  if (out.length === 0) throw new PaletteError(`${source}: no colours found`);
  if (out.length > MAX_COLORS) throw new PaletteError(`${source}: ${out.length} colours; the limit is ${MAX_COLORS}`);
  return out;
}

/** Loads the palette, failing with a message that says what to do when the real palette isn't locked yet. */
export function loadPalette(path: string = DEFAULT_PALETTE): RGB[] {
  if (!existsSync(path)) {
    throw new PaletteError(
      `Palette not found: ${path}\n` +
        `The game palette art/palette/railbird.hex doesn't exist yet (John locks it at the P1 style gate).\n` +
        `Add it (one rrggbb per line, ≤ ${MAX_COLORS} colours), or pass --palette <file> to use another palette.`,
    );
  }
  return parsePalette(readFileSync(path, 'utf8'), path);
}

export const paletteKey = (r: number, g: number, b: number): number => (r << 16) | (g << 8) | b;

export const toHex = (c: readonly number[]): string =>
  '#' + c.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');

/** Index of the closest palette colour by "redmean" weighted RGB distance (cheap, perceptually decent). */
export function nearestIndex(palette: readonly RGB[], r: number, g: number, b: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i]!;
    const rm = (r + p[0]) / 2;
    const dr = r - p[0], dg = g - p[1], db = b - p[2];
    const d = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}
