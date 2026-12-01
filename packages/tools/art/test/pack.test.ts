import { describe, expect, it } from 'vitest';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crop, readImage, writePng } from '../lib/image.ts';
import { asepriteArgs, packAll, packFrames } from '../lib/pack.ts';
import { imagesEqual, tempDir } from './helpers.ts';
import { CARD, placeholderCard } from './placeholder.ts';

const frames = [
  { name: 'c_king', image: placeholderCard(12) },
  { name: 'a_ace', image: placeholderCard(10) },
  { name: 'b_queen', image: placeholderCard(11) },
];

describe('packFrames', () => {
  it('packs frames without overlap, copies pixels exactly and writes Phaser JSON-hash', () => {
    const { image, json } = packFrames(frames, { imageName: 'cards.png' });
    expect(Object.keys(json.frames)).toEqual(['a_ace', 'b_queen', 'c_king']);
    expect(json.meta).toMatchObject({ app: 'railbird art:pack', image: 'cards.png', size: { w: image.width, h: image.height } });
    const rects = Object.values(json.frames).map((f) => f.frame);
    for (const [i, a] of rects.entries()) {
      for (const b of rects.slice(i + 1)) {
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap).toBe(false);
      }
    }
    for (const f of frames) {
      const e = json.frames[f.name]!;
      expect(e).toMatchObject({ rotated: false, trimmed: false, sourceSize: { w: CARD.w, h: CARD.h } });
      expect(imagesEqual(crop(image, e.frame.x, e.frame.y, e.frame.w, e.frame.h), f.image)).toBe(true);
    }
  });

  it('throws when the frames do not fit one atlas', () => {
    expect(() => packFrames(frames, { imageName: 'x.png', maxSize: 100 })).toThrow(/do not fit one 100×100 atlas/);
  });

  it('rejects duplicate frame names', () => {
    expect(() => packFrames([frames[0]!, frames[0]!], { imageName: 'x.png' })).toThrow(/duplicate frame "c_king"/);
  });
});

describe('asepriteArgs', () => {
  it('exports a JSON-hash sheet with {frame} names and tags, as Phaser 4 createFromAseprite expects', () => {
    expect(asepriteArgs('in.aseprite', 'out.png', 'out.json')).toEqual([
      '-b', 'in.aseprite', '--sheet', 'out.png', '--data', 'out.json', '--format', 'json-hash',
      '--filename-format', '{frame}', '--list-tags', '--sheet-pack', '--shape-padding', '1',
    ]);
  });
});

describe('packAll', () => {
  function artTree(): { artDir: string; outDir: string } {
    const root = tempDir();
    const artDir = join(root, 'art');
    frames.forEach((f) => writePng(join(artDir, 'clean', 'cards', `${f.name}.png`), f.image));
    return { artDir, outDir: join(root, 'public', 'assets') };
  }

  it('packs art/clean/<asset> with a hand-fix warning, writing <asset>.png + <asset>.json', () => {
    const { artDir, outDir } = artTree();
    const [r] = packAll({ artDir, outDir, aseprite: null });
    expect(r).toMatchObject({ asset: 'cards', source: 'clean', status: 'packed', frames: 3 });
    expect(r!.warnings.join()).toMatch(/not hand-fixed/);
    const json = JSON.parse(readFileSync(join(outDir, 'cards.json'), 'utf8'));
    expect(Object.keys(json.frames)).toHaveLength(3);
    expect(readImage(join(outDir, 'cards.png')).width).toBe(json.meta.size.w);
  });

  it('prefers hand-fixed PNGs in art/src/<asset>/ over art/clean', () => {
    const { artDir, outDir } = artTree();
    writePng(join(artDir, 'src', 'cards', 'only.png'), placeholderCard(20));
    const [r] = packAll({ artDir, outDir, aseprite: null });
    expect(r).toMatchObject({ source: 'src', frames: 1, warnings: [] });
  });

  it('skips an .aseprite master with a clear message when Aseprite is not on PATH', () => {
    const { artDir, outDir } = artTree();
    mkdirSync(join(artDir, 'src'), { recursive: true });
    writeFileSync(join(artDir, 'src', 'cards.aseprite'), 'x');
    const [r] = packAll({ artDir, outDir, aseprite: null });
    expect(r).toMatchObject({ asset: 'cards', source: 'aseprite', status: 'skipped' });
    expect(r!.message).toMatch(/Aseprite CLI not found on PATH — skipped cards\.aseprite/);
    expect(existsSync(join(outDir, 'cards.png'))).toBe(false);
  });

  it('warns that an earlier atlas is now stale when an .aseprite master is skipped', () => {
    const { artDir, outDir } = artTree();
    packAll({ artDir, outDir, aseprite: null });
    mkdirSync(join(artDir, 'src'), { recursive: true });
    writeFileSync(join(artDir, 'src', 'cards.aseprite'), 'x');
    const [r] = packAll({ artDir, outDir, aseprite: null });
    expect(r).toMatchObject({ status: 'skipped' });
    expect(r!.warnings.join()).toMatch(/cards\.png.*stale/);
  });

  it('runs the Aseprite CLI for an .aseprite master', () => {
    const { artDir, outDir } = artTree();
    mkdirSync(join(artDir, 'src'), { recursive: true });
    writeFileSync(join(artDir, 'src', 'artie.aseprite'), 'x');
    const bin = tempDir('rb-fakebin-');
    const log = join(bin, 'args.log');
    const fake = join(bin, 'aseprite');
    writeFileSync(fake, `#!/bin/sh
echo "$@" > "${log}"
while [ $# -gt 0 ]; do
  case "$1" in --data) echo '{"frames":{"0":{},"1":{}},"meta":{"frameTags":[]}}' > "$2" ;; --sheet) : > "$2" ;; esac
  shift
done
`);
    chmodSync(fake, 0o755);
    const reports = packAll({ artDir, outDir, aseprite: fake, only: ['artie'] });
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ asset: 'artie', source: 'aseprite', status: 'packed', frames: 2 });
    expect(readFileSync(log, 'utf8')).toMatch(/^-b \S+artie\.aseprite --sheet \S+artie\.png --data \S+artie\.json --format json-hash/);
  });
});
