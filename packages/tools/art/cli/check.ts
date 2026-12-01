#!/usr/bin/env node
// pnpm art:check [--palette f] [--manifest f] [--root dir]   (--root: the repo whose packages/game/public is checked)
import { resolve } from 'node:path';
import { main, parseArgs } from '../lib/args.ts';
import { checkPublic } from '../lib/check.ts';
import { DEFAULT_MANIFEST, loadManifest } from '../lib/manifest.ts';
import { DEFAULT_PALETTE, loadPalette } from '../lib/palette.ts';
import { REPO_ROOT } from '../lib/paths.ts';

main('art:check', () => {
  const { opts } = parseArgs(process.argv.slice(2), { options: ['palette', 'manifest', 'root'] });
  const palette = loadPalette(opts.palette ?? DEFAULT_PALETTE);
  const manifest = loadManifest(opts.manifest ?? DEFAULT_MANIFEST);
  const problems = checkPublic({ repoRoot: opts.root ? resolve(opts.root) : REPO_ROOT, manifest, palette });
  for (const p of problems) console.error(`✖ ${p.where} — ${p.detail}`);
  if (problems.length) {
    console.error(`art:check: ${problems.length} problem(s)`);
    return 1;
  }
  console.log('art:check: OK');
  return 0;
});
