import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { createImage, getPx, setPx, readImage, writePng } from '../lib/image.ts';
import { tempDir } from './helpers.ts';

describe('image I/O', () => {
  it('round-trips a PNG byte-for-byte', () => {
    const img = createImage(3, 2, [10, 20, 30, 255]);
    setPx(img, 1, 1, [0, 0, 0, 0]);
    setPx(img, 2, 0, [255, 1, 2, 255]);
    const p = join(tempDir(), 'a.png');
    writePng(p, img);
    const back = readImage(p);
    expect(back.width).toBe(3);
    expect(back.height).toBe(2);
    expect(Buffer.from(back.data).equals(Buffer.from(img.data))).toBe(true);
  });

  it('decodes a JPEG by its magic bytes', () => {
    const w = 16, h = 8;
    const data = Buffer.alloc(w * h * 4, 128);
    const p = join(tempDir(), 'draft.png'); // wrong extension on purpose: magic bytes win
    writeFileSync(p, jpeg.encode({ data, width: w, height: h }, 90).data);
    const img = readImage(p);
    expect([img.width, img.height]).toEqual([w, h]);
    expect(getPx(img, 3, 3)[3]).toBe(255);
  });

  it('rejects files that are neither PNG nor JPEG', () => {
    const p = join(tempDir(), 'x.png');
    writeFileSync(p, 'GIF89a');
    expect(() => readImage(p)).toThrow(/PNG or JPEG/);
  });
});
