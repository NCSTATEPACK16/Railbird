#!/usr/bin/env node
// pnpm art:palette <image> [--max 32] [--out art/palette/railbird.hex] [--preview art/clean/palette-preview.png]
//                  [--chroma #00FF00|#00FFFF] [--merge 6] [--judge dir] [--force]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { main, parseArgs } from '../lib/args.ts';
import { readImage, scaleNearest, writePng } from '../lib/image.ts';
import type { Chroma } from '../lib/manifest.ts';
import { DEFAULT_PALETTE } from '../lib/palette.ts';
import { extractPalette, formatHexPalette, renderPreview } from '../lib/palette-extract.ts';
import { REPO_ROOT } from '../lib/paths.ts';
import { fmt } from '../lib/ingest.ts';

main('art:palette', () => {
  const { opts, flags, positional } = parseArgs(process.argv.slice(2), {
    options: ['max', 'out', 'preview', 'chroma', 'merge', 'judge'],
    flags: ['force'],
  });
  const [image] = positional;
  if (!image || positional.length > 1) {
    throw new Error('usage: pnpm art:palette <image> [--max 32] [--out file] [--preview file] [--chroma #00FF00|#00FFFF] [--merge 6] [--judge dir] [--force]');
  }
  const out = resolve(opts.out ?? DEFAULT_PALETTE);
  const preview = resolve(opts.preview ?? join(REPO_ROOT, 'art', 'clean', 'palette-preview.png'));
  const chroma = (opts.chroma ?? '#00FF00').toUpperCase();
  if (chroma !== '#00FF00' && chroma !== '#00FFFF') throw new Error('--chroma must be #00FF00 or #00FFFF');
  if (existsSync(out) && !flags.has('force')) {
    throw new Error(`${out} already exists; the locked palette is hand-edited, so pass --force to replace it`);
  }

  const { palette, scale, sourceColours, onex } = extractPalette(readImage(resolve(image)), {
    max: opts.max === undefined ? 32 : Number(opts.max),
    chroma: chroma as Chroma,
    ...(opts.merge === undefined ? {} : { merge: Number(opts.merge) }),
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, formatHexPalette(palette));
  writePng(preview, renderPreview(palette));
  const rel = (p: string) => relative(process.cwd(), p) || p;
  if (opts.judge) {
    // 1× is the art as the game stores it; 3× is how it looks on an iPhone (k = 3, 1 art px = 1 pt).
    const stem = basename(image, extname(image));
    const dir = resolve(opts.judge);
    writePng(join(dir, `${stem}-1x.png`), onex);
    writePng(join(dir, `${stem}-3x.png`), scaleNearest(onex, 3));
    console.log(`art:palette: judging copies → ${rel(join(dir, `${stem}-1x.png`))} and ${stem}-3x.png`);
  }
  console.log(
    `art:palette: ${palette.length} colours from ${sourceColours} source colours ` +
      `(grid scale ${fmt(scale)}) → ${rel(out)}; preview → ${rel(preview)}`,
  );
});
