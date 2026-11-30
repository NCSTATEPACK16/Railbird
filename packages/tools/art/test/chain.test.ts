// End-to-end: procedural placeholder cards → fake Gemini renders → ingest → pack → check.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { blit, createImage, crop, readImage, writePng } from '../lib/image.ts';
import { builtinEngine } from '../lib/grid.ts';
import { ingestAll } from '../lib/ingest.ts';
import { packAll } from '../lib/pack.ts';
import { checkPublic } from '../lib/check.ts';
import { loadPalette } from '../lib/palette.ts';
import type { Manifest } from '../lib/manifest.ts';
import { FIXTURE_PALETTE, imagesEqual, tempDir, upscale } from './helpers.ts';
import { CARD, placeholderCard } from './placeholder.ts';

describe('art chain on procedural cards', () => {
  it('ingest → pack → check is green and every packed frame equals its source card', () => {
    const root = tempDir('rb-chain-');
    const art = join(root, 'art');
    const palette = loadPalette(FIXTURE_PALETTE);
    const green: [number, number, number, number] = [0, 255, 0, 255];
    const cards = [21, 22, 23, 24].map(placeholderCard);

    // Two single-card drafts and one 2-cell sheet, each a noisy, off-grid ×4 render.
    const render = (img: ReturnType<typeof createImage>, seed: number) =>
      upscale(img, 4, { background: green, pad: 5, offsetX: seed % 4, offsetY: (seed * 3) % 4, noise: 8, seed });
    writePng(join(art, 'raw', 'cards', 'a.png'), render(cards[0]!, 1));
    writePng(join(art, 'raw', 'cards', 'b.png'), render(cards[1]!, 2));
    const sheet = createImage(CARD.w * 2 + 8, CARD.h);
    blit(sheet, cards[2]!, 0, 0);
    blit(sheet, cards[3]!, CARD.w + 8, 0);
    writePng(join(art, 'raw', 'cards', 'c.png'), render(sheet, 3));

    const manifest: Manifest = {
      assets: {
        'packages/game/public/assets/cards.png': {
          source: 'procedural placeholder', license: 'LicenseRef-Railbird-ARR', ai_generated: false, native: CARD, frames: 4,
        },
        'packages/game/public/assets/cards.json': {
          source: 'art:pack', license: 'LicenseRef-Railbird-ARR', ai_generated: false, kind: 'data',
        },
      },
    };

    const ingested = ingestAll({ rawDir: join(art, 'raw'), cleanDir: join(art, 'clean'), manifest, palette, engine: builtinEngine });
    expect(ingested[0]).toMatchObject({ asset: 'cards', files: 3, frames: 4, warnings: [] });

    const outDir = join(root, 'packages', 'game', 'public', 'assets');
    const packed = packAll({ artDir: art, outDir, aseprite: null });
    expect(packed[0]).toMatchObject({ asset: 'cards', status: 'packed', frames: 4 });

    expect(checkPublic({ repoRoot: root, manifest, palette })).toEqual([]);

    const atlas = readImage(join(outDir, 'cards.png'));
    const json = JSON.parse(readFileSync(join(outDir, 'cards.json'), 'utf8'));
    const expected: Record<string, ReturnType<typeof createImage>> = { a: cards[0]!, b: cards[1]!, c_01: cards[2]!, c_02: cards[3]! };
    expect(Object.keys(json.frames).sort()).toEqual(Object.keys(expected));
    for (const [name, card] of Object.entries(expected)) {
      const f = json.frames[name].frame;
      expect(imagesEqual(crop(atlas, f.x, f.y, f.w, f.h), card), name).toBe(true);
    }
  });
});
