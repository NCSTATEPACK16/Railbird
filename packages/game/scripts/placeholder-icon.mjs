// Draws the placeholder web-app icons (PLAN §3 G16 replaces them): a cream card with an "R" on the felt,
// on a 32-px pixel grid, scaled by whole pixels. Writes public/icons/*.png. No dependencies.
//   node packages/game/scripts/placeholder-icon.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const OUT = new URL('../public/icons/', import.meta.url);
// Palette: art/palette/railbird.hex, by the roles in src/art/palette.ts (ink, felt, feltLight, cream, creamShade,
// accent, wood). `pnpm art:check` fails on any colour outside the palette.
const C = { ink: '#191526', felt: '#1e6e49', lit: '#197645', cream: '#ede9dd', shade: '#e9d1ba', accent: '#c62570', wood: '#563226' };
const R = ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'];

function design(pad) {
  const n = 32 + 2 * pad;
  const px = Array.from({ length: n * n }, () => C.felt);
  const set = (x, y, c) => (x >= 0 && y >= 0 && x < n && y < n ? (px[y * n + x] = c) : 0);
  const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c); };
  // Lamp pool.
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (((x - n / 2) / 13) ** 2 + ((y - n / 2 + 3) / 12) ** 2 < 1) set(x, y, C.lit);
  const o = pad;
  // Card: shadow, ink edge, cream face with a shaded right edge.
  rect(o + 10, o + 7, 15, 21, C.ink);
  rect(o + 8, o + 5, 15, 21, C.ink);
  rect(o + 9, o + 6, 13, 19, C.cream);
  rect(o + 21, o + 7, 1, 17, C.shade);
  // The R at 2x.
  R.forEach((row, j) => [...row].forEach((ch, i) => ch === '#' && rect(o + 10 + i * 2, o + 8 + j * 2, 2, 2, C.accent)));
  return { n, px };
}

const crcTable = Array.from({ length: 256 }, (_, k) => { let c = k; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png({ n, px }, scale) {
  const size = n * scale;
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    for (let x = 0; x < size; x++) {
      const h = px[Math.floor(y / scale) * n + Math.floor(x / scale)];
      raw.writeUIntBE(parseInt(h.slice(1), 16), row + 1 + x * 3, 3);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB, no alpha (App Store icons can't be transparent)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(OUT, { recursive: true });
writeFileSync(new URL('icon-192.png', OUT), png(design(0), 6));
writeFileSync(new URL('icon-512.png', OUT), png(design(0), 16));
writeFileSync(new URL('apple-touch-icon.png', OUT), png(design(2), 5)); // 36 × 5 = 180
console.log('wrote public/icons/icon-192.png, icon-512.png, apple-touch-icon.png');
