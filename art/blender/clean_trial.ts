// Palette-lock 3D-rendered bust frames with the art pipeline's own steps.
//   node art/blender/clean_trial.ts [folder] [--as <asset>]
// Reads art/raw/<folder> (default g3d-artie). Writes art/clean/<folder>, or with --as, the shipped
// asset's clean folder art/clean/<asset>/<asset>_01.png… in file-name order (what art:pack packs).
// art:ingest would crop and re-centre each frame on its own content, which makes an animation
// jitter, so this keeps the full 96×96 frame: grid snap (builtin engine), binary alpha, quantize.
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { builtinEngine } from '../../packages/tools/art/lib/grid.ts';
import { readImage, writePng } from '../../packages/tools/art/lib/image.ts';
import { binarizeAlpha, quantize } from '../../packages/tools/art/lib/ingest.ts';
import { loadPalette } from '../../packages/tools/art/lib/palette.ts';

const args = process.argv.slice(2);
const asIdx = args.indexOf('--as');
const asset = asIdx >= 0 ? args[asIdx + 1] : undefined;
const folder = args.find((a, i) => !a.startsWith('--') && (asIdx < 0 || i !== asIdx + 1)) ?? 'g3d-artie';
if (!/^g3d-[a-z0-9-]+$/.test(folder)) throw new Error(`expected a g3d-* trial folder, got ${folder}`);
if (asIdx >= 0 && !/^[a-z][a-z0-9_]*$/.test(asset ?? '')) throw new Error(`--as needs an asset name, got ${asset}`);

const root = join(import.meta.dirname, '..', '..');
const raw = join(root, 'art', 'raw', folder);
const clean = join(root, 'art', 'clean', asset ?? folder);
const palette = loadPalette(join(root, 'art', 'palette', 'railbird.hex'));
// Start clean so frames dropped from the render script don't linger.
rmSync(clean, { recursive: true, force: true });
mkdirSync(clean, { recursive: true });
const files = readdirSync(raw).filter((n) => n.endsWith('.png')).sort();
files.forEach((f, i) => {
  const grid = builtinEngine(readImage(join(raw, f)), '');
  const out = quantize(binarizeAlpha(grid.image), palette);
  const name = asset ? `${asset}_${String(i + 1).padStart(2, '0')}.png` : f;
  writePng(join(clean, name), out);
  console.log(`${f} → ${name}: scale ${grid.scale}, ${out.width}×${out.height}`);
});
