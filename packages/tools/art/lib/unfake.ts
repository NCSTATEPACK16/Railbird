// Adapter for the `unfake` CLI (jenissimo/unfake.js, crates/unfake-cli). It is an external tool, run as a
// separate process like Blender or Aseprite: nothing from it is vendored or shipped. Note: the binary links
// libimagequant (GPL-3.0-or-later), so it must never be bundled into the game or this repo.
import { accessSync, constants } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { delimiter, join } from 'node:path';
import { readImage, writePng, type Image } from './image.ts';
import type { GridEngine } from './grid.ts';

export function findOnPath(bin: string): string | null {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!dir) continue;
    const p = join(dir, bin);
    try {
      accessSync(p, constants.X_OK);
      return p;
    } catch {
      // keep looking
    }
  }
  return null;
}

function run(bin: string, args: string[]): string {
  const r = spawnSync(bin, args, { encoding: 'utf8' });
  if (r.error) throw new Error(`could not run ${bin}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${bin} ${args[0]} exited ${r.status}: ${(r.stderr ?? '').trim().slice(0, 300)}`);
  return r.stdout ?? '';
}

let seq = 0;

/** `unfake detect` (prints the scale, possibly fractional) then `unfake downscale -m dominant`. */
export function unfakeEngine(bin = 'unfake'): GridEngine {
  return (img: Image, workDir: string) => {
    const n = `${process.pid}-${seq++}`;
    const input = join(workDir, `unfake-in-${n}.png`);
    const output = join(workDir, `unfake-out-${n}.png`);
    writePng(input, img);
    const printed = run(bin, ['detect', input]).trim().split('\n')[0] ?? '';
    const scale = Number(printed);
    if (!Number.isFinite(scale) || scale < 1) {
      throw new Error(`unfake detect printed "${printed}", expected a scale number`);
    }
    if (scale === 1) return { image: img, scale: 1, engine: 'unfake' };
    run(bin, ['downscale', input, '-s', String(scale), '-m', 'dominant', '-o', output]);
    return { image: readImage(output), scale, engine: 'unfake' };
  };
}
