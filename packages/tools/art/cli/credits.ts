#!/usr/bin/env node
// pnpm art:credits [--check] [--manifest f]   (--check exits 1 when CREDITS.md is out of date)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { main, parseArgs } from '../lib/args.ts';
import { renderAssetsTable, replaceAssetsTable } from '../lib/credits.ts';
import { DEFAULT_MANIFEST, loadManifest } from '../lib/manifest.ts';
import { REPO_ROOT } from '../lib/paths.ts';

main('art:credits', () => {
  const { opts, flags } = parseArgs(process.argv.slice(2), { options: ['manifest'], flags: ['check'] });
  const path = join(REPO_ROOT, 'CREDITS.md');
  const current = readFileSync(path, 'utf8');
  const manifest = loadManifest(opts.manifest ?? DEFAULT_MANIFEST);
  const next = replaceAssetsTable(current, renderAssetsTable(manifest));
  const n = Object.keys(manifest.assets).length;
  if (flags.has('check')) {
    if (next !== current) {
      console.error('art:credits: CREDITS.md is out of date; run pnpm art:credits');
      return 1;
    }
    console.log('art:credits: CREDITS.md is up to date');
    return 0;
  }
  if (next !== current) writeFileSync(path, next);
  console.log(`art:credits: ${n} asset row(s) ${next === current ? 'already up to date' : 'written'} in CREDITS.md`);
  return 0;
});
