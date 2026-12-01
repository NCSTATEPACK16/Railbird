// In-memory RGBA images plus PNG/JPEG I/O. Everything else in the pipeline is pure functions over `Image`.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

/** RGBA, row-major, 4 bytes per pixel. */
export type Image = { width: number; height: number; data: Uint8Array };
export type RGBA = [number, number, number, number];

export function createImage(width: number, height: number, fill: RGBA = [0, 0, 0, 0]): Image {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(fill, i);
  return { width, height, data };
}

export function getPx(img: Image, x: number, y: number): RGBA {
  const i = (y * img.width + x) * 4;
  const d = img.data;
  return [d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!];
}

export function setPx(img: Image, x: number, y: number, c: readonly number[]): void {
  const i = (y * img.width + x) * 4;
  img.data[i] = c[0]!;
  img.data[i + 1] = c[1]!;
  img.data[i + 2] = c[2]!;
  img.data[i + 3] = c[3]!;
}

export function cloneImage(img: Image): Image {
  return { width: img.width, height: img.height, data: new Uint8Array(img.data) };
}

/** Copies the rectangle (x, y, w, h) of `src` into a new image. */
export function crop(src: Image, x: number, y: number, w: number, h: number): Image {
  const out = createImage(w, h);
  for (let row = 0; row < h; row++) {
    const s = ((y + row) * src.width + x) * 4;
    out.data.set(src.data.subarray(s, s + w * 4), row * w * 4);
  }
  return out;
}

/** Copies all of `src` into `dst` at (x, y), alpha included (no blending). */
export function blit(dst: Image, src: Image, x: number, y: number): void {
  for (let row = 0; row < src.height; row++) {
    const s = row * src.width * 4;
    dst.data.set(src.data.subarray(s, s + src.width * 4), ((y + row) * dst.width + x) * 4);
  }
}

/** Integer nearest-neighbour upscale (k× each side), e.g. 3× to view art at iPhone scale. */
export function scaleNearest(src: Image, k: number): Image {
  const out = createImage(src.width * k, src.height * k);
  for (let y = 0; y < out.height; y++) {
    const sy = Math.floor(y / k);
    for (let x = 0; x < out.width; x++) {
      const si = (sy * src.width + Math.floor(x / k)) * 4;
      out.data.set(src.data.subarray(si, si + 4), (y * out.width + x) * 4);
    }
  }
  return out;
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const startsWith = (buf: Uint8Array, magic: number[]) => magic.every((b, i) => buf[i] === b);

/** Reads a PNG or JPEG (detected by magic bytes, not extension) as RGBA. */
export function readImage(path: string): Image {
  const buf = readFileSync(path);
  if (startsWith(buf, PNG_MAGIC)) {
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height, data: new Uint8Array(png.data) };
  }
  if (startsWith(buf, JPEG_MAGIC)) {
    const j = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
    return { width: j.width, height: j.height, data: new Uint8Array(j.data) };
  }
  throw new Error(`${path}: not a PNG or JPEG file`);
}

export function encodePng(img: Image): Buffer {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data);
  return PNG.sync.write(png, { colorType: 6 });
}

export function writePng(path: string, img: Image): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, encodePng(img));
}
