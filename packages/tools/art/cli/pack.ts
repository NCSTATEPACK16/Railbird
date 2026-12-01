#!/usr/bin/env node
// pnpm art:pack [asset …] [--art dir] [--out dir]
import { join } from 'node:path';
import { main, parseArgs } from '../lib/args.ts';
import { packAll } from '../lib/pack.ts';
import { REPO_ROOT } from '../lib/paths.ts';
import { findOnPath } from '../lib/unfake.ts';

main('art:pack', () => {
  const { opts, positional } = parseArgs(process.argv.slice(2), { options: ['art', 'out'] });
  const reports = packAll({
    artDir: opts.art ?? join(REPO_ROOT, 'art'),
    outDir: opts.out ?? join(REPO_ROOT, 'packages', 'game', 'public', 'assets'),
    aseprite: findOnPath('aseprite'),
    only: positional,
  });
  if (reports.length === 0) console.log('art:pack: nothing to pack (no art/src or art/clean assets)');
  for (const r of reports) {
    if (r.status === 'packed') console.log(`${r.asset}: packed ${r.frames} frame(s) from ${r.source}`);
    else console.log(`${r.asset}: skipped — ${r.message}`);
    for (const w of r.warnings) console.log(`  ⚠ ${w}`);
  }
  if (reports.some((r) => r.status === 'packed')) console.log('Next: add manifest entries for any new files, then run pnpm art:check.');
});
