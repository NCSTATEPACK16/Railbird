#!/usr/bin/env node
// pnpm art:palette <image> [--max 32] [--out art/palette/railbird.hex] [--preview art/clean/palette-preview.png]
//                  [--chroma #00FF00|#00FFFF] [--merge 6] [--force]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { main, parseArgs } from '../lib/args.ts';
import { readImage, writePng } from '../lib/image.ts';
import type { Chroma } from '../lib/manifest.ts';
import { DEFAULT_PALETTE } from '../lib/palette.ts';
import { extractPalette, formatHexPalette, renderPreview } from '../lib/palette-extract.ts';
import { REPO_ROOT } from '../lib/paths.ts';
import { fmt } from '../lib/ingest.ts';

main('art:palette', () => {
  const { opts, flags, positional } = parseArgs(process.argv.slice(2), {
    options: ['max', 'out', 'preview', 'chroma', 'merge'],
    flags: ['force'],
  });
  const [image] = positional;
  if (!image || positional.length > 1) {
    throw new Error('usage: pnpm art:palette <image> [--max 32] [--out file] [--preview file] [--chroma #00FF00|#00FFFF] [--force]');
  }
  const out = resolve(opts.out ?? DEFAULT_PALETTE);
  const preview = resolve(opts.preview ?? join(REPO_ROOT, 'art', 'clean', 'palette-preview.png'));
  const chroma = (opts.chroma ?? '#00FF00').toUpperCase();
  if (chroma !== '#00FF00' && chroma !== '#00FFFF') throw new Error('--chroma must be #00FF00 or #00FFFF');
  if (existsSync(out) && !flags.has('force')) {
    throw new Error(`${out} already exists; the locked palette is hand-edited, so pass --force to replace it`);
  }

  const { palette, scale, sourceColours } = extractPalette(readImage(resolve(image)), {
    max: opts.max === undefined ? 32 : Number(opts.max),
    chroma: chroma as Chroma,
    ...(opts.merge === undefined ? {} : { merge: Number(opts.merge) }),
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, formatHexPalette(palette));
  writePng(preview, renderPreview(palette));
  const rel = (p: string) => relative(process.cwd(), p) || p;
  console.log(
    `art:palette: ${palette.length} colours from ${sourceColours} source colours ` +
      `(grid scale ${fmt(scale)}) → ${rel(out)}; preview → ${rel(preview)}`,
  );
});
