// "rail" sheets: Gemini draws every character cell standing behind a felt panel (a wooden rail with felt
// below it). The game draws its own table, so each cell is cropped at the top of its rail and fitted to the
// native bust with one scale and one anchor (rail line, panel centre) for the whole sheet.
import { describe, expect, it } from 'vitest';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { blit, createImage, getPx, readImage, setPx, writePng, type Image } from '../lib/image.ts';
import { ingestAll } from '../lib/ingest.ts';
import type { GridEngine } from '../lib/grid.ts';
import { loadPalette, paletteKey } from '../lib/palette.ts';
import { findRailCells, ingestRailSheet } from '../lib/bust.ts';
import { FIXTURE_PALETTE, imagesEqual, jpegish, tempDir, upscale } from './helpers.ts';

const palette = loadPalette(FIXTURE_PALETTE);
const INK: [number, number, number, number] = [0x1a, 0x16, 0x26, 255];
const SKIN: [number, number, number, number] = [0xe8, 0xe4, 0xee, 255];
const SHIRT: [number, number, number, number] = [0x4a, 0x6a, 0x9c, 255];
const RAIL: [number, number, number, number] = [0x5a, 0x38, 0x25, 255];
const FELT: [number, number, number, number] = [0x1f, 0x6b, 0x45, 255];
const GREEN: [number, number, number, number] = [0, 255, 0, 255];
const NATIVE = { w: 24, h: 24 };
const PANEL_W = 22;

/** A 16-wide figure: an ink-outlined head on a shirt, `h` tall, with an optional raised arm on the left. */
function figure(h: number, armUp = 0): Image {
  const w = 16;
  const img = createImage(w, h + armUp);
  const fill = (x0: number, y0: number, fw: number, fh: number, c: readonly number[]) => {
    for (let y = y0; y < y0 + fh; y++) for (let x = x0; x < x0 + fw; x++) setPx(img, x, y, c);
  };
  const top = armUp;
  fill(4, top, 8, 8, INK);
  fill(5, top + 1, 6, 6, SKIN);
  setPx(img, 6, top + 3, INK);
  setPx(img, 9, top + 3, INK);
  fill(0, top + 8, 16, h - 8, INK);
  fill(1, top + 9, 14, h - 9, SHIRT);
  if (armUp) fill(0, 0, 2, top + 8, INK);
  return img;
}

/** One sheet at art scale: a felt panel per cell (rail on top), figures standing on the rail, chroma around. */
function railSheet(figs: Image[], opts: { shift?: number[]; extras?: [cell: number, art: Image, x: number, y: number][] } = {}): Image {
  const gap = 6, railH = 3, feltH = 10;
  const tallest = Math.max(...figs.map((f) => f.height));
  const railY = tallest + 4;
  const sheet = createImage(gap + figs.length * (PANEL_W + gap), railY + railH + feltH + 4, GREEN);
  figs.forEach((f, i) => {
    const x0 = gap + i * (PANEL_W + gap);
    for (let y = railY; y < railY + railH + feltH; y++) {
      for (let x = x0; x < x0 + PANEL_W; x++) setPx(sheet, x, y, y < railY + railH ? RAIL : FELT);
    }
    blit(sheet, f, x0 + Math.floor((PANEL_W - f.width) / 2) + (opts.shift?.[i] ?? 0), railY - f.height);
  });
  // Extras sit relative to a cell's panel (x) and rail (y).
  for (const [i, art, x, y] of opts.extras ?? []) blit(sheet, art, gap + i * (PANEL_W + gap) + x, railY + y);
  return sheet;
}

const S = 4;
const render = (art: Image) => upscale(art, S, { background: GREEN, offsetX: 3, offsetY: 2, noise: 6 });
/** The figure as the game should get it: bottom on the last row, centred on the panel. */
function expected(f: Image, dx = 0): Image {
  const out = createImage(NATIVE.w, NATIVE.h);
  blit(out, f, Math.floor((PANEL_W - f.width) / 2) + 1 + dx, NATIVE.h - f.height);
  return out;
}

describe('findRailCells', () => {
  it('finds each felt panel and the top of its rail', () => {
    const sheet = render(railSheet([figure(20), figure(20), figure(20)]));
    const cells = findRailCells(sheet, '#00FF00');
    expect(cells).toHaveLength(3);
    cells.forEach((c, i) => {
      expect(c.x0).toBe(3 + (6 + i * 28) * S);
      expect(c.x1).toBe(3 + (6 + i * 28 + PANEL_W) * S - 1);
      expect(c.railTop).toBe(2 + 24 * S);
    });
    // Each cell may sample out to halfway across the gaps on either side.
    expect(cells[1]!.srcX0).toBe((cells[0]!.x1 + cells[1]!.x0 + 1) >> 1);
  });

  it('keys with the chroma tolerance it is given (the same one the ingest samples with)', () => {
    const sheet = render(railSheet([figure(20), figure(20), figure(20)]));
    expect(findRailCells(sheet, '#00FF00', 100)).toHaveLength(3);
    // A tolerance wide enough to key the felt too leaves nothing to stand on.
    expect(() => findRailCells(sheet, '#00FF00', 450)).toThrow(/felt panel/);
    expect(() => ingestRailSheet(sheet, { native: NATIVE, chroma: '#00FF00', palette, chromaTolerance: 450 })).toThrow(/felt panel/);
  });

  it('says so plainly when the felt band has no panel wide enough', () => {
    const W = 120, H = 60;
    const img = createImage(W, H, GREEN);
    // A band of thin 3-px slivers: mostly opaque rows, but nothing panel-sized.
    for (let y = 40; y < 56; y++) for (let x = 0; x < W; x++) if (x % 4 !== 3) setPx(img, x, y, FELT);
    expect(() => findRailCells(img, '#00FF00')).toThrow(/no felt panel/);
  });

  it('throws when there is no felt band to stand on', () => {
    const plain = upscale(figure(20), S, { background: GREEN, pad: 10 });
    expect(() => findRailCells(plain, '#00FF00')).toThrow(/felt panel/);
  });
});

describe('ingestRailSheet', () => {
  const opts = { native: NATIVE, chroma: '#00FF00' as const, palette };

  it('round-trips figures that already fit: cropped at the rail, bottom-anchored, centred', () => {
    const figs = [figure(20), figure(18), figure(22)];
    const r = ingestRailSheet(render(railSheet(figs)), opts);
    expect(r.scale).toBe(S);
    expect(r.frames).toHaveLength(3);
    r.frames.forEach((f, i) => expect(imagesEqual(f, expected(figs[i]!)), `frame ${i}`).toBe(true));
  });

  it('keeps no rail or felt colour', () => {
    const r = ingestRailSheet(render(railSheet([figure(20)])), opts);
    const d = r.frames[0]!.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      expect([paletteKey(d[i]!, d[i + 1]!, d[i + 2]!)]).not.toContain(paletteKey(RAIL[0], RAIL[1], RAIL[2]));
      expect(paletteKey(d[i]!, d[i + 1]!, d[i + 2]!)).not.toBe(paletteKey(FELT[0], FELT[1], FELT[2]));
    }
  });

  it('one anchor: a figure drawn 2 art px to the right lands 2 px to the right', () => {
    const r = ingestRailSheet(render(railSheet([figure(20), figure(20)], { shift: [0, 2] })), opts);
    expect(imagesEqual(r.frames[1]!, expected(figure(20), 2))).toBe(true);
  });

  it('scales the whole sheet so the first (idle) figure fits; later poses are clipped, not shrunk', () => {
    const tall = figure(30); // 30 art px over a 24-px bust: scale 30·4/24 = 5 source px per bust px
    const r = ingestRailSheet(render(railSheet([tall, figure(30, 8)])), opts);
    expect(r.scale).toBe(5);
    const [a, b] = r.frames as [Image, Image];
    // The idle figure's head touches the top row; the second figure's head sits at the same height,
    // and its raised arm is clipped at the top edge with a warning.
    const firstOpaqueRow = (img: Image, x: number) => {
      for (let y = 0; y < img.height; y++) if (getPx(img, x, y)[3]) return y;
      return -1;
    };
    expect(firstOpaqueRow(a, 12)).toBe(0);
    expect(firstOpaqueRow(b, 12)).toBe(firstOpaqueRow(a, 12));
    expect(firstOpaqueRow(b, 6)).toBe(0); // the raised arm
    expect(r.warnings.join('\n')).toMatch(/cell 2: .*clipped/);
  });

  it('a pose that reaches into the next cell stays with its own figure, sparkles and all', () => {
    const arm = createImage(14, 2, INK); // from cell 2's figure out across the gap, past halfway into cell 1
    const sparkle = createImage(2, 2, SKIN); // detached, beside cell 2's head
    const figs = [figure(20), figure(20)];
    const r = ingestRailSheet(render(railSheet(figs, { extras: [[1, arm, -8, -12], [1, sparkle, 18, -18]] })), opts);
    expect(imagesEqual(r.frames[0]!, expected(figs[0]!))).toBe(true);
    const withExtras = expected(figs[1]!);
    blit(withExtras, createImage(7, 2, INK), 0, NATIVE.h - 12); // the arm's part inside the box (x -7..6)
    blit(withExtras, sparkle, 18 + 1, NATIVE.h - 18);
    expect(imagesEqual(r.frames[1]!, withExtras)).toBe(true);
  });

  it('a JPEG-like render keeps no chroma fringe and only palette colours', () => {
    // A sheet of several cells, as Gemini sends: a single small cell is too little to find the grid in.
    const r = ingestRailSheet(jpegish(render(railSheet([figure(20), figure(20), figure(20), figure(20)]))), opts);
    expect(r.scale).toBeCloseTo(S, 1);
    const keys = new Set(palette.map(([a, b, c]) => paletteKey(a, b, c)));
    const d = r.frames[0]!.data;
    let opaque = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      expect(d[i + 3]).toBe(255);
      opaque++;
      const k = paletteKey(d[i]!, d[i + 1]!, d[i + 2]!);
      expect(keys.has(k)).toBe(true);
      expect(d[i + 1]! > d[i]! + 60 && d[i + 1]! > d[i + 2]! + 60, 'greenish fringe pixel').toBe(false);
    }
    // Same silhouette as the clean figure, give or take an edge pixel.
    const clean = expected(figure(20));
    let cleanOpaque = 0;
    for (let i = 3; i < clean.data.length; i += 4) if (clean.data[i]) cleanOpaque++;
    expect(Math.abs(opaque - cleanOpaque)).toBeLessThanOrEqual(NATIVE.w);
  });
});

describe('art:ingest with "crop": "rail"', () => {
  it('uses the rail crop instead of the grid engine and writes one clean frame per cell', () => {
    const root = tempDir();
    const rawDir = join(root, 'raw'), cleanDir = join(root, 'clean');
    mkdirSync(join(rawDir, 'dolly'), { recursive: true });
    const figs = [figure(20), figure(18), figure(22)];
    writePng(join(rawDir, 'dolly', 'dolly.png'), render(railSheet(figs)));
    const noEngine: GridEngine = () => { throw new Error('the grid engine must not run on a rail sheet'); };
    const [report] = ingestAll({
      rawDir, cleanDir, palette, engine: noEngine,
      manifest: {
        assets: {
          'packages/game/public/assets/dolly.png': {
            source: 'test', license: 'LicenseRef-Railbird-ARR', ai_generated: true, native: NATIVE, frames: 3, crop: 'rail',
          },
        },
      },
    });
    expect(readdirSync(join(cleanDir, 'dolly')).sort()).toEqual(['dolly_01.png', 'dolly_02.png', 'dolly_03.png']);
    figs.forEach((f, i) => expect(imagesEqual(readImage(join(cleanDir, 'dolly', `dolly_0${i + 1}.png`)), expected(f))).toBe(true));
    expect(report).toMatchObject({ asset: 'dolly', frames: 3, warnings: [] });
    expect(report!.details[0]).toMatchObject({ engine: 'rail', scale: S, frames: 3 });
  });

  it('warns that --align does nothing on a rail sheet (it is always anchored on the rail)', () => {
    const root = tempDir();
    const rawDir = join(root, 'raw'), cleanDir = join(root, 'clean');
    mkdirSync(join(rawDir, 'dolly'), { recursive: true });
    writePng(join(rawDir, 'dolly', 'dolly.png'), render(railSheet([figure(20)])));
    const [report] = ingestAll({
      rawDir, cleanDir, palette, align: 'center', engine: () => { throw new Error('no grid engine on a rail sheet'); },
      manifest: {
        assets: {
          'packages/game/public/assets/dolly.png': {
            source: 'test', license: 'LicenseRef-Railbird-ARR', ai_generated: true, native: NATIVE, frames: 1, crop: 'rail',
          },
        },
      },
    });
    expect(report!.warnings.join('\n')).toMatch(/--align .*ignored/);
  });
});
