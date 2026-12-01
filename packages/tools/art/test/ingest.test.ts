import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { blit, createImage, readImage, writePng, type Image } from '../lib/image.ts';
import { loadPalette } from '../lib/palette.ts';
import { builtinEngine } from '../lib/grid.ts';
import { fitToNative, ingestAll, ingestImage, keyChroma, splitFrames } from '../lib/ingest.ts';
import type { Manifest } from '../lib/manifest.ts';
import { FIXTURE_PALETTE, imagesEqual, randomPaletteImage, tempDir, upscale } from './helpers.ts';
import { CARD, placeholderCard } from './placeholder.ts';

const palette = loadPalette(FIXTURE_PALETTE);
const GREEN: [number, number, number, number] = [0, 255, 0, 255];
const CYAN: [number, number, number, number] = [0, 255, 255, 255];
const base = { native: CARD, chroma: '#00FF00' as const, palette, engine: builtinEngine, workDir: tempDir() };

/** What Gemini would hand back: art on a flat chroma field, ×4 blocks, off-grid, noisy. */
const render = (art: Image, bg = GREEN) => upscale(art, 4, { background: bg, pad: 6, offsetX: 2, offsetY: 1, noise: 8 });

describe('ingestImage', () => {
  it('round-trips a placeholder card exactly through a noisy ×4 chroma render', () => {
    const card = placeholderCard(1);
    const r = ingestImage(render(card), base);
    expect(r.scale).toBe(4);
    expect(r.frames).toHaveLength(1);
    expect(imagesEqual(r.frames[0]!, card)).toBe(true);
    expect(r.warnings).toEqual([]);
  });

  it('keys #00FFFF when the manifest asks for it', () => {
    const card = placeholderCard(2);
    const r = ingestImage(render(card, CYAN), { ...base, chroma: '#00FFFF' });
    expect(imagesEqual(r.frames[0]!, card)).toBe(true);
  });

  it('splits a sheet of cells on chroma gaps, in reading order', () => {
    const cards = [placeholderCard(3), placeholderCard(4), placeholderCard(5)];
    const sheet = createImage(CARD.w * 2 + 6, CARD.h * 2 + 6);
    blit(sheet, cards[0]!, 0, 0);
    blit(sheet, cards[1]!, CARD.w + 6, 0);
    blit(sheet, cards[2]!, 0, CARD.h + 6);
    const r = ingestImage(render(sheet), base);
    expect(r.frames).toHaveLength(3);
    r.frames.forEach((f, i) => expect(imagesEqual(f, cards[i]!), `frame ${i}`).toBe(true));
  });

  it('resamples content larger than native to fit, with a warning', () => {
    const big = randomPaletteImage(70, 90, palette, 21);
    const r = ingestImage(render(big), base);
    expect(r.frames).toHaveLength(1);
    expect([r.frames[0]!.width, r.frames[0]!.height]).toEqual([CARD.w, CARD.h]);
    expect(r.warnings.join('\n')).toMatch(/larger than native 52×72/);
  });

  it('every output pixel is fully opaque or fully transparent, in palette', () => {
    const r = ingestImage(render(placeholderCard(6)), base);
    const keys = new Set(palette.map(([a, b, c]) => (a << 16) | (b << 8) | c));
    const d = r.frames[0]!.data;
    for (let i = 0; i < d.length; i += 4) {
      expect([0, 255]).toContain(d[i + 3]);
      if (d[i + 3] === 255) expect(keys.has((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!)).toBe(true);
    }
  });
});

describe('frame helpers', () => {
  it('keyChroma removes near-chroma pixels but keeps felt green', () => {
    const img = createImage(3, 1);
    img.data.set([10, 240, 20, 255, 0x1f, 0x6b, 0x45, 255, 255, 255, 255, 255]);
    const k = keyChroma(img, '#00FF00');
    expect([k.data[3], k.data[7], k.data[11]]).toEqual([0, 255, 255]);
  });

  it('keyChroma also removes a blended chroma halo just outside the distance tolerance', () => {
    const img = createImage(3, 1);
    img.data.set([60, 200, 60, 255, 0x1f, 0x6b, 0x45, 255, 0xff, 0xcf, 0x7a, 255]);
    const k = keyChroma(img, '#00FF00');
    expect([k.data[3], k.data[7], k.data[11]]).toEqual([0, 255, 255]);
    const c = createImage(2, 1);
    c.data.set([60, 200, 210, 255, 0x2c, 0x3a, 0x66, 255]);
    const kc = keyChroma(c, '#00FFFF');
    expect([kc.data[3], kc.data[7]]).toEqual([0, 255]);
  });

  it('splitFrames keeps evenly spaced narrow cells apart (edge-on chip spin frames)', () => {
    const img = createImage(36, 20);
    for (const x of [0, 10, 20, 30]) blit(img, createImage(6, 20, [26, 22, 38, 255]), x, 0);
    expect(splitFrames(img, { w: 20, h: 20 })).toHaveLength(4);
  });

  it('splitFrames bridges a small in-cell gap but not the wider gap between cells', () => {
    const img = createImage(52 + 6 + 52, 72);
    for (const x0 of [0, 58]) {
      blit(img, createImage(40, 72, [26, 22, 38, 255]), x0, 0);
      blit(img, createImage(4, 30, [90, 56, 37, 255]), x0 + 43, 40);
    }
    expect(splitFrames(img, CARD)).toHaveLength(2);
  });

  it('splitFrames keeps a detached prop (a cane) with its cell', () => {
    const img = createImage(60, 72);
    blit(img, createImage(40, 72, [26, 22, 38, 255]), 0, 0);
    blit(img, createImage(4, 30, [90, 56, 37, 255]), 44, 40);
    expect(splitFrames(img, CARD)).toHaveLength(1);
  });

  it('fitToNative centres horizontally and can bottom-align', () => {
    const small = createImage(10, 10, [26, 22, 38, 255]);
    const c = fitToNative(small, { w: 20, h: 20 }, 'center').image;
    const b = fitToNative(small, { w: 20, h: 20 }, 'bottom').image;
    expect(c.data[(5 * 20 + 5) * 4 + 3]).toBe(255);
    expect(c.data[(4 * 20 + 5) * 4 + 3]).toBe(0);
    expect(b.data[(19 * 20 + 5) * 4 + 3]).toBe(255);
    expect(b.data[(9 * 20 + 5) * 4 + 3]).toBe(0);
  });
});

describe('ingestAll', () => {
  const manifestFor = (native = CARD): Manifest => ({
    assets: {
      'packages/game/public/assets/cards.png': {
        source: 'procedural', license: 'LicenseRef-Railbird-ARR', ai_generated: false, native, frames: 2,
      },
    },
  });

  function setup(): { rawDir: string; cleanDir: string } {
    const root = tempDir();
    const rawDir = join(root, 'raw');
    mkdirSync(join(rawDir, 'cards'), { recursive: true });
    writePng(join(rawDir, 'cards', 'ace.png'), render(placeholderCard(7)));
    writePng(join(rawDir, 'cards', 'king.png'), render(placeholderCard(8)));
    writeFileSync(join(rawDir, 'cards', 'prompt.txt'), 'G2 prompt');
    return { rawDir, cleanDir: join(root, 'clean') };
  }

  it('writes one clean PNG per raw image and skips prompt.txt', () => {
    const { rawDir, cleanDir } = setup();
    const reports = ingestAll({ rawDir, cleanDir, manifest: manifestFor(), palette, engine: builtinEngine });
    expect(readdirSync(join(cleanDir, 'cards')).sort()).toEqual(['ace.png', 'king.png']);
    expect(imagesEqual(readImage(join(cleanDir, 'cards', 'ace.png')), placeholderCard(7))).toBe(true);
    expect(reports[0]).toMatchObject({ asset: 'cards', frames: 2, warnings: [] });
  });

  it('fails with the expected manifest key when a named asset has no entry', () => {
    const { rawDir, cleanDir } = setup();
    expect(() => ingestAll({ rawDir, cleanDir, manifest: { assets: {} }, palette, engine: builtinEngine, only: ['cards'] })).toThrow(
      /packages\/game\/public\/assets\/cards\.png/,
    );
  });

  it('skips raw folders with no manifest entry (style probes like g0-*) when ingesting everything', () => {
    const { rawDir, cleanDir } = setup();
    mkdirSync(join(rawDir, 'g0-warm'));
    writePng(join(rawDir, 'g0-warm', 'sheet.png'), render(placeholderCard(3)));
    const reports = ingestAll({ rawDir, cleanDir, manifest: manifestFor(), palette, engine: builtinEngine });
    expect(reports.map((r) => [r.asset, r.skipped ?? false])).toEqual([['cards', false], ['g0-warm', true]]);
    expect(reports[1]!.warnings.join()).toMatch(/no manifest entry.*not a shipped asset/);
    expect(existsSync(join(cleanDir, 'g0-warm'))).toBe(false);
  });

  it('fails when the entry has no native size', () => {
    const { rawDir, cleanDir } = setup();
    const m = manifestFor();
    delete m.assets['packages/game/public/assets/cards.png']!.native;
    expect(() => ingestAll({ rawDir, cleanDir, manifest: m, palette, engine: builtinEngine })).toThrow(/native/);
  });

  it('keeps engine scratch files out of the clean folder when no workDir is given', () => {
    const { rawDir, cleanDir } = setup();
    const scratchy: typeof builtinEngine = (img, workDir) => {
      writeFileSync(join(workDir, 'engine-scratch.png'), 'x');
      return builtinEngine(img, workDir);
    };
    ingestAll({ rawDir, cleanDir, manifest: manifestFor(), palette, engine: scratchy });
    expect(readdirSync(join(cleanDir, 'cards')).sort()).toEqual(['ace.png', 'king.png']);
    expect(existsSync(join(cleanDir, 'engine-scratch.png'))).toBe(false);
  });

  it('removes stale frames from an earlier run of the same raw file, and warns about orphans', () => {
    const { rawDir, cleanDir } = setup();
    writePng(join(cleanDir, 'cards', 'ace_01.png'), placeholderCard(1));
    writePng(join(cleanDir, 'cards', 'ace_02.png'), placeholderCard(1));
    writePng(join(cleanDir, 'cards', 'gone.png'), placeholderCard(1));
    const [r] = ingestAll({ rawDir, cleanDir, manifest: manifestFor(), palette, engine: builtinEngine });
    expect(readdirSync(join(cleanDir, 'cards')).sort()).toEqual(['ace.png', 'gone.png', 'king.png']);
    expect(r!.warnings.join('\n')).toMatch(/gone\.png has no raw source/);
  });

  it('only processes the named assets', () => {
    const { rawDir, cleanDir } = setup();
    mkdirSync(join(rawDir, 'chips'));
    const reports = ingestAll({ rawDir, cleanDir, manifest: manifestFor(), palette, engine: builtinEngine, only: ['cards'] });
    expect(reports.map((r) => r.asset)).toEqual(['cards']);
    expect(existsSync(join(cleanDir, 'chips'))).toBe(false);
  });
});

describe('art:ingest CLI', () => {
  const cli = fileURLToPath(new URL('../cli/ingest.ts', import.meta.url));

  it('exits 1 with the palette message when the palette is missing', () => {
    const d = tempDir();
    const r = spawnSync(process.execPath, [cli, '--raw', d, '--clean', d, '--palette', join(d, 'railbird.hex')], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/art\/palette\/railbird\.hex/);
  });

  it('cleans a raw folder end to end', () => {
    const root = tempDir();
    mkdirSync(join(root, 'raw', 'cards'), { recursive: true });
    writePng(join(root, 'raw', 'cards', 'a.png'), render(placeholderCard(9)));
    writeFileSync(join(root, 'manifest.json'), JSON.stringify({
      assets: { 'packages/game/public/assets/cards.png': { source: 'p', license: 'MIT', ai_generated: false, native: CARD } },
    }));
    const r = spawnSync(process.execPath, [
      cli, '--raw', join(root, 'raw'), '--clean', join(root, 'clean'), '--manifest', join(root, 'manifest.json'),
      '--palette', FIXTURE_PALETTE, '--engine', 'builtin',
    ], { encoding: 'utf8' });
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/cards: 1 file → 1 frame \(builtin, scale 4\)/);
    expect(imagesEqual(readImage(join(root, 'clean', 'cards', 'a.png')), placeholderCard(9))).toBe(true);
  });
});
