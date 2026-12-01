import { builtinEngine, type GridEngine } from './grid.ts';
import { findOnPath, unfakeEngine } from './unfake.ts';

export type EngineName = 'auto' | 'unfake' | 'builtin';

/** auto → the `unfake` CLI when it is on PATH, otherwise the built-in engine. */
export function resolveEngine(name: string, log: (msg: string) => void = () => {}): GridEngine {
  if (name === 'builtin') return builtinEngine;
  if (name !== 'auto' && name !== 'unfake') throw new Error(`--engine must be auto, unfake or builtin (got "${name}")`);
  const bin = findOnPath('unfake');
  if (bin) return unfakeEngine(bin);
  if (name === 'unfake') {
    throw new Error('--engine unfake: the `unfake` CLI is not on PATH (build it from jenissimo/unfake.js crates/unfake-cli)');
  }
  log('unfake CLI not on PATH; using the built-in grid engine');
  return builtinEngine;
}
