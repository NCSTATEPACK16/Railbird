import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { blit, createImage, crop, readImage, writePng, type Image } from '../lib/image.ts';
import { parsePalette, type RGB } from '../lib/palette.ts';
import { deltaE, extractPalette, formatHexPalette, renderPreview, sortPalette } from '../lib/palette-extract.ts';
import { imagesEqual, tempDir, upscale } from './helpers.ts';

const hex = (h: string): RGB => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
/** The style block's anchor colours plus neutrals: what a G0 sheet's swatch row should contain. */
const KNOWN = ['1a1626', '1f6b45', '5a3825', 'ffcf7a', 'd6337a', '1b2340', '6e2030', 'e8e4ee', '7a7488', 'f4c8a0'].map(hex);

/**
 * A fake G0 style sheet: big areas of a few colours, a swatch row with every colour (the magenta accent is
 * tiny), on a #00FF00 field, drawn on a ×4 grid with JPEG-ish noise.
 */
function styleSheet(colors: RGB[] = KNOWN, noise = 6): Image {
  const art = createImage(121, 67, [0, 255, 0, 255]);
  const fill = (c: RGB, x: number, y: number, w: number, h: number) => blit(art, createImage(w, h, [...c, 255]), x, y);
  // Odd sizes and positions, as in real art, so no coarser grid than ×4 also fits.
  colors.forEach((c, i) => fill(c, 3 + i * 9, 3, 7, 5)); // swatch row
  fill(hex('1f6b45'), 3, 11, 59, 31); // felt
  fill(hex('5a3825'), 3, 45, 59, 9); // rail
  fill(hex('1b2340'), 65, 13, 51, 49); // carpet
  fill(hex('ffcf7a'), 81, 21, 13, 7); // lamp
  return upscale(art, 4, { offsetX: 1, offsetY: 3, noise, seed: 4 });
}

describe('extractPalette', () => {
  it('recovers every known colour (ΔE < 3), including a tiny accent, and drops the chroma key', () => {
    const { palette, scale } = extractPalette(styleSheet(), { max: 32 });
    expect(scale).toBe(4);
    expect(palette).toHaveLength(KNOWN.length);
    for (const k of KNOWN) expect(Math.min(...palette.map((p) => deltaE(p, k))), k.join()).toBeLessThan(3);
    expect(palette.some((p) => deltaE(p, [0, 255, 0]) < 20)).toBe(false);
  });

  it('never returns more than max colours', () => {
    expect(extractPalette(styleSheet(), { max: 6 }).palette.length).toBeLessThanOrEqual(6);
  });

  it('merges near-duplicates', () => {
    const { palette } = extractPalette(styleSheet([...KNOWN, [0x1b, 0x6c, 0x46]]), { max: 32 });
    expect(palette).toHaveLength(KNOWN.length);
  });

  it('keys #00FFFF when asked', () => {
    const sheet = styleSheet();
    for (let i = 0; i < sheet.data.length; i += 4) {
      if (sheet.data[i + 1]! > 200 && sheet.data[i]! < 60 && sheet.data[i + 2]! < 60) sheet.data[i + 2] = 255 - (sheet.data[i]! & 3);
    }
    const { palette } = extractPalette(sheet, { max: 32, chroma: '#00FFFF' });
    expect(palette.some((p) => deltaE(p, [0, 255, 255]) < 20)).toBe(false);
    expect(palette).toHaveLength(KNOWN.length);
  });

  it('is deterministic for the same input', () => {
    const a = formatHexPalette(extractPalette(styleSheet(), { max: 32 }).palette);
    const b = formatHexPalette(extractPalette(styleSheet(), { max: 32 }).palette);
    expect(a).toBe(b);
  });

  it('rejects max outside 1..32', () => {
    expect(() => extractPalette(styleSheet(), { max: 33 })).toThrow(/1 and 32/);
    expect(() => extractPalette(styleSheet(), { max: 0 })).toThrow(/1 and 32/);
  });

  it('fails clearly when nothing is left after keying', () => {
    expect(() => extractPalette(createImage(64, 64, [0, 255, 0, 255]), { max: 32 })).toThrow(/no colours left/);
  });
});

describe('sortPalette and formatHexPalette', () => {
  it('puts neutrals first dark→light, then hue groups from red, each dark→light', () => {
    const sorted = sortPalette(['ffffff', 'd6337a', '1a1a1a', '6e2030', '1f6b45', '808080', '5cb878'].map(hex));
    expect(formatHexPalette(sorted)).toBe(['1a1a1a', '808080', 'ffffff', '6e2030', 'd6337a', '1f6b45', '5cb878'].join('\n') + '\n');
  });

  it('writes plain lowercase hex lines that parsePalette reads back', () => {
    const text = formatHexPalette(KNOWN);
    expect(text).toMatch(/^([0-9a-f]{6}\n)+$/);
    expect(parsePalette(text)).toEqual(KNOWN);
  });
});

describe('renderPreview', () => {
  it('draws one 16×16 swatch per colour on an ink background', () => {
    const img = renderPreview(KNOWN);
    expect(img.width).toBeGreaterThanOrEqual(16);
    const seen = new Set<string>();
    for (let i = 0; i < img.data.length; i += 4) seen.add(Array.from(img.data.slice(i, i + 3)).join());
    for (const k of KNOWN) expect(seen.has(k.join())).toBe(true);
  });
});

describe('art:palette CLI', () => {
  const cli = fileURLToPath(new URL('../cli/palette.ts', import.meta.url));
  const run = (args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

  it('writes the palette and the preview, then refuses to overwrite without --force', () => {
    const d = tempDir();
    const src = join(d, 'g0.png');
    writePng(src, styleSheet());
    const out = join(d, 'railbird.hex');
    const preview = join(d, 'preview.png');
    const r = run([src, '--out', out, '--preview', preview]);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/10 colours/);
    expect(parsePalette(readFileSync(out, 'utf8'))).toHaveLength(10);
    expect(readImage(preview).width).toBeGreaterThan(0);

    writeFileSync(out, 'ffffff\n');
    const again = run([src, '--out', out, '--preview', preview]);
    expect(again.status).toBe(1);
    expect(again.stderr).toMatch(/already exists.*--force/);
    expect(readFileSync(out, 'utf8')).toBe('ffffff\n');
    expect(run([src, '--out', out, '--preview', preview, '--force']).status).toBe(0);
  });

  it('--judge writes the snapped sheet at 1× and the sheet placed in the 960×360 game frame, at 1× and 3×', () => {
    const d = tempDir();
    const src = join(d, 'g0-warm.png');
    writePng(src, styleSheet());
    const r = run([src, '--out', join(d, 'p.hex'), '--preview', join(d, 'pv.png'), '--judge', join(d, 'judge')]);
    expect(r.status, r.stderr).toBe(0);
    const one = readImage(join(d, 'judge', 'g0-warm-1x.png'));
    expect([one.width, one.height]).toEqual([121, 67]);
    const frame = readImage(join(d, 'judge', 'g0-warm-frame.png'));
    expect([frame.width, frame.height]).toEqual([960, 360]);
    expect(imagesEqual(crop(frame, 419, 146, 121, 67), one)).toBe(true);
    const three = readImage(join(d, 'judge', 'g0-warm-frame-3x.png'));
    expect([three.width, three.height]).toEqual([2880, 1080]);
  });

  it('exits 1 with usage when the image is missing', () => {
    const r = run([]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/usage: pnpm art:palette <image>/);
    expect(existsSync('/nonexistent')).toBe(false);
  });
});
