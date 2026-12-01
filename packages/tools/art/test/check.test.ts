import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { blit, cloneImage, createImage, setPx, writePng } from '../lib/image.ts';
import { checkPng, checkPublic } from '../lib/check.ts';
import { packFrames } from '../lib/pack.ts';
import { loadPalette } from '../lib/palette.ts';
import type { AssetEntry } from '../lib/manifest.ts';
import { FIXTURE_PALETTE, tempDir } from './helpers.ts';
import { CARD, placeholderCard } from './placeholder.ts';

const palette = loadPalette(FIXTURE_PALETTE);
const PATH = 'packages/game/public/assets/cards.png';
const entry = (over: Partial<AssetEntry> = {}): AssetEntry => ({
  source: 'procedural', license: 'LicenseRef-Railbird-ARR', ai_generated: false, native: CARD, frames: 3, ...over,
});
const atlas = () => packFrames([1, 2, 3].map((s) => ({ name: `c${s}`, image: placeholderCard(s) })), { imageName: 'cards.png' });

describe('checkPng', () => {
  it('passes a packed 3-card atlas that matches its manifest entry', () => {
    const { image, json } = atlas();
    expect(checkPng(PATH, image, json, entry(), palette)).toEqual([]);
  });

  it('flags an off-palette colour with its position and count', () => {
    const { image, json } = atlas();
    const bad = cloneImage(image);
    const f = json.frames.c1!.frame;
    setPx(bad, f.x + 5, f.y + 6, [1, 2, 3, 255]);
    const p = checkPng(PATH, bad, json, entry(), palette);
    expect(p).toHaveLength(1);
    expect(p[0]!.detail).toMatch(new RegExp(`1 pixel.*#010203 at \\(${f.x + 5}, ${f.y + 6}\\)`));
  });

  it('flags partial alpha', () => {
    const { image, json } = atlas();
    const bad = cloneImage(image);
    const f = json.frames.c2!.frame;
    setPx(bad, f.x + 10, f.y + 10, [0x1a, 0x16, 0x26, 100]);
    expect(checkPng(PATH, bad, json, entry(), palette).map((x) => x.detail).join()).toMatch(/partial alpha/);
  });

  it('flags a frame-count mismatch', () => {
    const { image, json } = atlas();
    expect(checkPng(PATH, image, json, entry({ frames: 2 }), palette)[0]!.detail).toMatch(/3 frames.*manifest says 2/);
  });

  it('flags frames that are not the native size', () => {
    const { image, json } = atlas();
    expect(checkPng(PATH, image, json, entry({ native: { w: 52, h: 70 } }), palette)[0]!.detail).toMatch(
      /frame "c1" is 52×72.*native is 52×70/,
    );
  });

  it('flags a missing entry or a missing native size', () => {
    const { image, json } = atlas();
    expect(checkPng(PATH, image, json, undefined, palette)[0]!.detail).toMatch(/no entry/);
    const { native: _n, ...noNative } = entry();
    expect(checkPng(PATH, image, json, noNative, palette)[0]!.detail).toMatch(/no "native"/);
  });

  it('without atlas JSON, accepts one native frame or a horizontal strip of frames', () => {
    const strip = createImage(CARD.w * 2, CARD.h);
    blit(strip, placeholderCard(1), 0, 0);
    blit(strip, placeholderCard(2), CARD.w, 0);
    expect(checkPng(PATH, strip, null, entry({ frames: 2 }), palette)).toEqual([]);
    expect(checkPng(PATH, placeholderCard(1), null, entry({ frames: 1 }), palette)).toEqual([]);
    expect(checkPng(PATH, strip, null, entry({ frames: 1 }), palette)[0]!.detail).toMatch(/104×72.*expected 52×72/);
  });
});

describe('checkPublic', () => {
  it('walks every PNG under public/ and reports repo-relative paths', () => {
    const root = tempDir();
    const dir = join(root, 'packages', 'game', 'public', 'assets');
    const { image, json } = atlas();
    writePng(join(dir, 'cards.png'), image);
    writeFileSync(join(dir, 'cards.json'), JSON.stringify(json));
    writePng(join(dir, 'stray.png'), placeholderCard(1));
    const problems = checkPublic({ repoRoot: root, manifest: { assets: { [PATH]: entry() } }, palette });
    expect(problems).toEqual([{ where: 'packages/game/public/assets/stray.png', detail: 'no entry in art/manifest.json' }]);
  });
});

describe('art:check CLI', () => {
  const cli = fileURLToPath(new URL('../cli/check.ts', import.meta.url));
  it('exits 1 with the palette message when the palette is missing', () => {
    const d = tempDir();
    const r = spawnSync(process.execPath, [cli, '--palette', join(d, 'railbird.hex')], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/art\/palette\/railbird\.hex/);
  });
});
