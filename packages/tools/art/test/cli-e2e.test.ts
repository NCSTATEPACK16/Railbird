// End-to-end through the five CLIs, as John would run them, in a throwaway repo:
// art:palette (style sheet → hex) → art:ingest → art:pack → art:check → art:credits.
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blit, createImage, writePng, type Image } from '../lib/image.ts';
import { tempDir, upscale } from './helpers.ts';
import { CARD, placeholderCard } from './placeholder.ts';

const cli = (name: string) => fileURLToPath(new URL(`../cli/${name}.ts`, import.meta.url));
const run = (name: string, args: string[]) => {
  const r = spawnSync(process.execPath, [cli(name), ...args], { encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};

const GREEN: [number, number, number, number] = [0, 255, 0, 255];
const draft = (img: Image, seed: number) =>
  upscale(img, 4, { background: GREEN, pad: 5, offsetX: seed % 4, offsetY: (seed * 3) % 4, noise: 6, seed });

const CREDITS = `# Credits

## Assets

| Item | Source | License | AI-generated | Prompt |
|---|---|---|---|---|
`;

describe('art:* CLIs end to end', () => {
  it('palette → ingest → pack → check → credits on a sample, with a g0 probe left alone', () => {
    const root = tempDir('rb-e2e-');
    const art = join(root, 'art');
    const cards = [31, 32, 33].map(placeholderCard);

    // A style sheet made of the same cards, so the extracted palette covers them.
    const sheet = createImage(CARD.w * 3 + 16, CARD.h);
    cards.forEach((c, i) => blit(sheet, c, i * (CARD.w + 8), 0));
    writePng(join(art, 'style', 'style_sheet.png'), draft(sheet, 7));
    writePng(join(art, 'raw', 'cards', 'a.png'), draft(cards[0]!, 1));
    writePng(join(art, 'raw', 'cards', 'b.png'), draft(cards[1]!, 2));
    writePng(join(art, 'raw', 'cards', 'c.png'), draft(cards[2]!, 3));
    writePng(join(art, 'raw', 'g0-warm', 'sheet.png'), draft(sheet, 5));

    const manifest = join(art, 'manifest.json');
    writeFileSync(manifest, JSON.stringify({
      assets: {
        'packages/game/public/assets/cards.png': {
          source: 'procedural placeholder', license: 'LicenseRef-Railbird-ARR', ai_generated: false, native: CARD, frames: 3,
        },
        'packages/game/public/assets/cards.json': {
          source: 'art:pack', license: 'LicenseRef-Railbird-ARR', ai_generated: false, kind: 'data',
        },
      },
    }));
    const credits = join(root, 'CREDITS.md');
    writeFileSync(credits, CREDITS);
    const palette = join(art, 'palette', 'railbird.hex');

    const p = run('palette', [join(art, 'style', 'style_sheet.png'), '--out', palette, '--preview', join(art, 'clean', 'palette-preview.png')]);
    expect(p.status, p.out).toBe(0);
    expect(p.out).toMatch(/grid scale 4/);

    const i = run('ingest', ['--raw', join(art, 'raw'), '--clean', join(art, 'clean'), '--manifest', manifest, '--palette', palette, '--engine', 'builtin']);
    expect(i.status, i.out).toBe(0);
    expect(i.out).toMatch(/g0-warm: skipped/);

    const k = run('pack', ['--art', art, '--out', join(root, 'packages', 'game', 'public', 'assets')]);
    expect(k.status, k.out).toBe(0);
    expect(k.out).toMatch(/cards: packed 3 frame/);

    const c = run('check', ['--root', root, '--manifest', manifest, '--palette', palette]);
    expect(c.status, c.out).toBe(0);
    expect(c.out).toMatch(/art:check: OK/);

    expect(run('credits', ['--check', '--credits', credits, '--manifest', manifest]).status).toBe(1);
    const w = run('credits', ['--credits', credits, '--manifest', manifest]);
    expect(w.status, w.out).toBe(0);
    expect(readFileSync(credits, 'utf8')).toMatch(/^\| `[^`]*cards\.png` \| procedural placeholder \|/m);
    expect(run('credits', ['--check', '--credits', credits, '--manifest', manifest]).status).toBe(0);
  });

  it('art:check fails on a shipped PNG with an off-palette pixel', () => {
    const root = tempDir('rb-e2e-');
    const manifest = join(root, 'manifest.json');
    writeFileSync(manifest, JSON.stringify({
      assets: {
        'packages/game/public/assets/dot.png': {
          source: 'test', license: 'LicenseRef-Railbird-ARR', ai_generated: false, native: { w: 4, h: 4 }, frames: 1,
        },
      },
    }));
    const dot = createImage(4, 4);
    dot.data.set([1, 2, 3, 255], 0);
    writePng(join(root, 'packages', 'game', 'public', 'assets', 'dot.png'), dot);
    writeFileSync(join(root, 'p.hex'), '1a1626\n');
    const c = run('check', ['--root', root, '--manifest', manifest, '--palette', join(root, 'p.hex')]);
    expect(c.status).toBe(1);
    expect(c.out).toMatch(/off-palette|palette/);
  });
});
