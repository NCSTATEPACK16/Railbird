// Pilot C: palette-lock the 3D Artie trial frames with the art pipeline's own steps.
//   node art/blender/clean_trial.ts            (art/raw/g3d-artie → art/clean/g3d-artie)
// art:ingest would crop and re-centre each frame on its own content, which makes an animation
// jitter, so this keeps the full 96×96 frame: grid snap (builtin engine), binary alpha, quantize.
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { builtinEngine } from '../../packages/tools/art/lib/grid.ts';
import { readImage, writePng } from '../../packages/tools/art/lib/image.ts';
import { binarizeAlpha, quantize } from '../../packages/tools/art/lib/ingest.ts';
import { loadPalette } from '../../packages/tools/art/lib/palette.ts';

const root = join(import.meta.dirname, '..', '..');
const raw = join(root, 'art', 'raw', 'g3d-artie');
const clean = join(root, 'art', 'clean', 'g3d-artie');
const palette = loadPalette(join(root, 'art', 'palette', 'railbird.hex'));
// Start clean so frames dropped from render_artie.py don't linger.
rmSync(clean, { recursive: true, force: true });
mkdirSync(clean, { recursive: true });
for (const f of readdirSync(raw).filter((n) => n.endsWith('.png')).sort()) {
  const grid = builtinEngine(readImage(join(raw, f)), '');
  const out = quantize(binarizeAlpha(grid.image), palette);
  writePng(join(clean, f), out);
  console.log(`${f}: scale ${grid.scale} → ${out.width}×${out.height}`);
}
