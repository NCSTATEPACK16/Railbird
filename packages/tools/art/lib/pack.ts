// art:pack — builds packages/game/public/assets/<asset>.png + .json (Phaser JSON-hash atlas) from art sources.
// Static frames: maxrects-packer (MIT). Animated .aseprite masters: the Aseprite CLI, when it is on PATH.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { basename, extname, join } from 'node:path';
import { MaxRectsPacker } from 'maxrects-packer';
import { blit, createImage, readImage, writePng, type Image } from './image.ts';

type Rect = { x: number; y: number; w: number; h: number };
export type AtlasFrame = {
  frame: Rect;
  rotated: false;
  trimmed: false;
  spriteSourceSize: Rect;
  sourceSize: { w: number; h: number };
};
export type PhaserAtlasJson = {
  frames: Record<string, AtlasFrame>;
  meta: { app: string; version: string; image: string; format: 'RGBA8888'; size: { w: number; h: number }; scale: '1' };
};

export type PackOptions = { imageName: string; padding?: number; maxSize?: number };

export function packFrames(
  frames: { name: string; image: Image }[],
  opts: PackOptions,
): { image: Image; json: PhaserAtlasJson } {
  const { padding = 2, maxSize = 2048 } = opts;
  const sorted = [...frames].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  sorted.forEach((f, i) => {
    if (i > 0 && sorted[i - 1]!.name === f.name) throw new Error(`duplicate frame "${f.name}"`);
  });

  const packer = new MaxRectsPacker(maxSize, maxSize, padding, { smart: true, pot: false, square: false, allowRotation: false });
  for (const f of sorted) packer.add(f.image.width, f.image.height, f);
  if (packer.bins.length !== 1 || packer.bins[0]!.rects.some((r) => r.oversized)) {
    throw new Error(`${sorted.length} frames do not fit one ${maxSize}×${maxSize} atlas; split the asset`);
  }
  const bin = packer.bins[0]!;
  const atlas = createImage(bin.width, bin.height);
  const placed = new Map<string, Rect>();
  for (const r of bin.rects) {
    const f = r.data as { name: string; image: Image };
    blit(atlas, f.image, r.x, r.y);
    placed.set(f.name, { x: r.x, y: r.y, w: r.width, h: r.height });
  }

  const json: PhaserAtlasJson = {
    frames: {},
    meta: { app: 'railbird art:pack', version: '1', image: opts.imageName, format: 'RGBA8888', size: { w: atlas.width, h: atlas.height }, scale: '1' },
  };
  for (const f of sorted) {
    const frame = placed.get(f.name)!;
    json.frames[f.name] = {
      frame,
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: frame.w, h: frame.h },
      sourceSize: { w: frame.w, h: frame.h },
    };
  }
  return { image: atlas, json };
}

/**
 * Aseprite CLI export that Phaser 4's `load.aseprite` + `anims.createFromAseprite` read directly:
 * createFromAseprite looks frames up by String(index), hence `{frame}` names, and reads meta.frameTags.
 */
export function asepriteArgs(src: string, outPng: string, outJson: string): string[] {
  return [
    '-b', src, '--sheet', outPng, '--data', outJson, '--format', 'json-hash',
    '--filename-format', '{frame}', '--list-tags', '--sheet-pack', '--shape-padding', '1',
  ];
}

export type PackReport = {
  asset: string;
  source: 'aseprite' | 'src' | 'clean';
  status: 'packed' | 'skipped';
  frames?: number;
  message?: string;
  warnings: string[];
};

export type PackAllOptions = { artDir: string; outDir: string; aseprite: string | null; only?: string[] };

const ASE_EXT = new Set(['.aseprite', '.ase']);
const isDir = (p: string) => existsSync(p) && statSync(p).isDirectory();
const pngsIn = (dir: string) => readdirSync(dir).filter((f) => extname(f).toLowerCase() === '.png').sort();

export function packAll(opts: PackAllOptions): PackReport[] {
  const srcDir = join(opts.artDir, 'src');
  const cleanDir = join(opts.artDir, 'clean');
  const masters = new Map<string, string>(); // asset → .aseprite path
  const names = new Set<string>();
  if (isDir(srcDir)) {
    for (const f of readdirSync(srcDir)) {
      if (f.startsWith('.')) continue;
      const p = join(srcDir, f);
      if (ASE_EXT.has(extname(f).toLowerCase())) { masters.set(basename(f, extname(f)), p); names.add(basename(f, extname(f))); }
      else if (isDir(p)) names.add(f);
    }
  }
  if (isDir(cleanDir)) for (const f of readdirSync(cleanDir)) if (!f.startsWith('.') && isDir(join(cleanDir, f))) names.add(f);

  const assets = [...names].filter((n) => !opts.only?.length || opts.only.includes(n)).sort();
  if (opts.only?.length) {
    const missing = opts.only.filter((n) => !names.has(n));
    if (missing.length) throw new Error(`no art source for: ${missing.join(', ')} (looked in ${srcDir} and ${cleanDir})`);
  }
  mkdirSync(opts.outDir, { recursive: true });

  return assets.map((asset): PackReport => {
    const outPng = join(opts.outDir, `${asset}.png`);
    const outJson = join(opts.outDir, `${asset}.json`);
    const master = masters.get(asset);
    if (master) {
      if (!opts.aseprite) {
        const stale = [outPng, outJson].filter(existsSync).map((p) => basename(p));
        return {
          asset, source: 'aseprite', status: 'skipped',
          warnings: stale.length ? [`${stale.join(' and ')} from an earlier pack ${stale.length > 1 ? 'are' : 'is'} now stale and still ships`] : [],
          message: `Aseprite CLI not found on PATH — skipped ${basename(master)} ` +
            '(install Aseprite and add /Applications/Aseprite.app/Contents/MacOS to PATH)',
        };
      }
      const r = spawnSync(opts.aseprite, asepriteArgs(master, outPng, outJson), { encoding: 'utf8' });
      if (r.error || r.status !== 0) {
        throw new Error(`aseprite failed on ${basename(master)}: ${r.error?.message ?? (r.stderr ?? '').trim().slice(0, 300)}`);
      }
      const json = JSON.parse(readFileSync(outJson, 'utf8')) as { frames: Record<string, unknown> | unknown[] };
      return { asset, source: 'aseprite', status: 'packed', frames: Object.keys(json.frames).length, warnings: [] };
    }

    const handFixed = isDir(join(srcDir, asset)) && pngsIn(join(srcDir, asset)).length > 0;
    const dir = handFixed ? join(srcDir, asset) : join(cleanDir, asset);
    const files = isDir(dir) ? pngsIn(dir) : [];
    if (files.length === 0) {
      return { asset, source: handFixed ? 'src' : 'clean', status: 'skipped', message: `no PNG frames in ${dir}`, warnings: [] };
    }
    const frames = files.map((f) => ({ name: basename(f, '.png'), image: readImage(join(dir, f)) }));
    const { image, json } = packFrames(frames, { imageName: `${asset}.png` });
    writePng(outPng, image);
    writeFileSync(outJson, JSON.stringify(json, null, 2) + '\n');
    return {
      asset, source: handFixed ? 'src' : 'clean', status: 'packed', frames: frames.length,
      warnings: handFixed ? [] : [`packed from art/clean/${asset}: not hand-fixed yet (PLAN §5.2 step 3)`],
    };
  });
}
