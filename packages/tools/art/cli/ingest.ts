#!/usr/bin/env node
// pnpm art:ingest [asset …] [--engine auto|unfake|builtin] [--palette f] [--manifest f] [--raw d] [--clean d]
//                 [--chroma-tolerance n] [--align center|bottom]
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main, parseArgs } from '../lib/args.ts';
import { resolveEngine } from '../lib/engine.ts';
import { fmt, ingestAll, type Align } from '../lib/ingest.ts';
import { DEFAULT_MANIFEST, loadManifest } from '../lib/manifest.ts';
import { DEFAULT_PALETTE, loadPalette } from '../lib/palette.ts';
import { REPO_ROOT } from '../lib/paths.ts';

main('art:ingest', () => {
  const { opts, positional } = parseArgs(process.argv.slice(2), {
    options: ['engine', 'palette', 'manifest', 'raw', 'clean', 'chroma-tolerance', 'align'],
  });
  const palette = loadPalette(opts.palette ?? DEFAULT_PALETTE);
  const manifest = loadManifest(opts.manifest ?? DEFAULT_MANIFEST);
  const engine = resolveEngine(opts.engine ?? 'auto', (m) => console.log(m));
  const align = (opts.align ?? 'center') as Align;
  if (align !== 'center' && align !== 'bottom') throw new Error('--align must be center or bottom');
  const tol = opts['chroma-tolerance'] === undefined ? undefined : Number(opts['chroma-tolerance']);
  if (tol !== undefined && !(tol >= 0)) throw new Error('--chroma-tolerance must be a number ≥ 0');

  const workDir = mkdtempSync(join(tmpdir(), 'rb-ingest-'));
  try {
    const reports = ingestAll({
      rawDir: opts.raw ?? join(REPO_ROOT, 'art', 'raw'),
      cleanDir: opts.clean ?? join(REPO_ROOT, 'art', 'clean'),
      manifest, palette, engine, workDir, align, only: positional,
      ...(tol !== undefined ? { chromaTolerance: tol } : {}),
    });
    if (reports.length === 0) console.log('art:ingest: no raw asset folders found');
    for (const r of reports) {
      const how = [...new Set(r.details.map((d) => `${d.engine}, scale ${fmt(d.scale)}`))].join('; ');
      const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
      console.log(`${r.asset}: ${plural(r.files, 'file')} → ${plural(r.frames, 'frame')}${how ? ` (${how})` : ''}`);
      for (const w of r.warnings) console.log(`  ⚠ ${w}`);
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
});
