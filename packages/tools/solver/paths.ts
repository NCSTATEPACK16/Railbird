import { join } from 'node:path';

export interface OutputPaths {
  /** Where preflop.json goes (core's data folder for a full solve). */
  readonly preflop: string;
  /** Where close-calls.json and summary.json go. */
  readonly dir: string;
}

/**
 * Output locations. A smoke run (--prefixes) must name --out, so a partial
 * solve can never overwrite the committed preflop.json or solver/out.
 */
export function outputPaths(o: { smoke: boolean; outDir?: string | undefined; repo: string; here: string }): OutputPaths {
  if (o.outDir) return { preflop: join(o.outDir, 'preflop.json'), dir: o.outDir };
  if (o.smoke) throw new Error('A smoke run (--prefixes) needs --out DIR; it would overwrite the committed outputs.');
  return { preflop: join(o.repo, 'packages/core/src/data/preflop.json'), dir: join(o.here, 'out') };
}
