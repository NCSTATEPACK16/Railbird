// art:palette — extracts a ≤ 32-colour palette from a chosen style sheet (the G0 winner).
// Clean-room: grid downscale (so JPEG noise doesn't become colours), chroma key, weighted median cut in CIELAB,
// a few deterministic k-means passes, near-duplicate merge, then a hand-editable sort.
import { createImage, blit, type Image } from './image.ts';
import { builtinEngine } from './grid.ts';
import { binarizeAlpha, keyChroma } from './ingest.ts';
import type { Chroma } from './manifest.ts';
import { MAX_COLORS, type RGB } from './palette.ts';

export type Lab = [number, number, number];

// ---------------------------------------------------------------- colour maths (sRGB D65 → CIELAB)

const lin = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116);

export function toLab([r, g, b]: readonly number[]): Lab {
  const R = lin(r!), G = lin(g!), B = lin(b!);
  const x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B;
  const z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

const dist = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** CIE76 ΔE between two sRGB colours. */
export const deltaE = (a: readonly number[], b: readonly number[]): number => dist(toLab(a), toLab(b));

// ---------------------------------------------------------------- extraction

type Entry = { rgb: RGB; key: number; lab: Lab; w: number };
type Cluster = { members: Entry[]; centre: Lab; w: number };

export type ExtractOptions = {
  max?: number;
  chroma?: Chroma;
  /**
   * Colours closer than this (ΔE76) are merged. AI renders carry enough noise that one flat swatch spreads over
   * a few ΔE, so the default is 6; lower it (e.g. 3) when the sheet has deliberately tight ramps.
   */
  merge?: number;
};

export type ExtractResult = {
  palette: RGB[];
  scale: number;
  sourceColours: number;
  /** The sheet snapped and downscaled to its art-pixel grid (1×), before keying: for judging on the phone. */
  onex: Image;
};

export const DEFAULT_MERGE = 6;
const KMEANS_PASSES = 6;
/** Valley test for merging: density is measured within this ΔE of a point… */
const DENSITY_RADIUS = 3;
/** …a pair farther apart than this many merge radii is never one colour… */
const VALLEY_REACH = 1.5;
/** …and a dip below this fraction of the thinner end's density means two separate colours. */
const VALLEY_RATIO = 0.3;
/** Colours covering less than this share of the (downscaled) image are noise, not palette. */
const MIN_SHARE = 1 / 20000;

export function extractPalette(img: Image, opts: ExtractOptions = {}): ExtractResult {
  const max = opts.max ?? MAX_COLORS;
  const merge = opts.merge ?? DEFAULT_MERGE;
  if (!(merge >= 0)) throw new Error('--merge must be a number ≥ 0');
  if (!Number.isInteger(max) || max < 1 || max > MAX_COLORS) throw new Error(`--max must be an integer between 1 and ${MAX_COLORS}`);
  const chroma = opts.chroma ?? '#00FF00';

  const grid = builtinEngine(img, '');
  const keyed = binarizeAlpha(keyChroma(grid.image, chroma));
  // Pool near-identical colours (6 bits per channel) so JPEG noise adds up instead of scattering one colour over
  // thousands of single-pixel variants that the noise filter would then throw away. Each bin keeps its mean.
  const bins = new Map<number, [number, number, number, number]>(); // key → [count, Σr, Σg, Σb]
  const d = keyed.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const k = ((d[i]! >> 2) << 12) | ((d[i + 1]! >> 2) << 6) | (d[i + 2]! >> 2);
    const b = bins.get(k) ?? [0, 0, 0, 0];
    b[0]++; b[1] += d[i]!; b[2] += d[i + 1]!; b[3] += d[i + 2]!;
    bins.set(k, b);
  }
  const total = [...bins.values()].reduce((a, b) => a + b[0], 0);
  if (total === 0) throw new Error(`no colours left after keying ${chroma}; is this the right image or chroma colour?`);
  const minCount = Math.max(1, total * MIN_SHARE);
  const entries: Entry[] = [...bins.entries()]
    .filter(([, b]) => b[0] >= minCount)
    .sort((a, b) => a[0] - b[0]) // deterministic order
    .map(([key, [w, r, g, bl]]) => {
      const rgb: RGB = [Math.round(r / w), Math.round(g / w), Math.round(bl / w)];
      return { rgb, key, lab: toLab(rgb), w };
    });

  // 1. Variance-driven median cut in Lab (Wu-style): each step makes the single split, on any axis and at any
  //    cut position, that most reduces the total weighted squared error. A small but distinct accent next to a
  //    big noisy area of a similar colour gets its own box once the big area's noise has been halved a few times.
  let boxes: Entry[][] = [entries];
  const splits = new Map<Entry[], Split | null>();
  const splitOf = (box: Entry[]) => {
    if (!splits.has(box)) splits.set(box, bestSplit(box));
    return splits.get(box)!;
  };
  while (boxes.length < max) {
    let bi = -1;
    let gain = 1e-9;
    boxes.forEach((box, i) => { const sp = splitOf(box); if (sp && sp.gain > gain) { gain = sp.gain; bi = i; } });
    if (bi < 0) break;
    const sp = splitOf(boxes[bi]!)!;
    boxes = [...boxes.slice(0, bi), sp.left, sp.right, ...boxes.slice(bi + 1)];
  }

  // 2. A few k-means passes from the box centres (deterministic: fixed order, no random init).
  let clusters: Cluster[] = boxes.map((members) => cluster(members));
  for (let pass = 0; pass < KMEANS_PASSES; pass++) {
    const groups: Entry[][] = clusters.map(() => []);
    for (const e of entries) {
      let bi = 0, bd = Infinity;
      clusters.forEach((c, i) => { const dd = dist(e.lab, c.centre); if (dd < bd) { bd = dd; bi = i; } });
      groups[bi]!.push(e);
    }
    clusters = groups.filter((g) => g.length > 0).map((g) => cluster(g));
  }

  // 3. Merge clusters that are one colour. Two clusters are the same colour when their centres are within
  //    `merge`, or when they are fairly close and the colour density never dips between them (one noisy mode
  //    that k-means cut in pieces). A real accent next to a big similar area sits across an empty valley.
  clusters.sort((a, b) => b.w - a.w || a.centre[0] - b.centre[0]);
  const density = (p: Lab) => {
    let s = 0;
    for (const e of entries) if (dist(e.lab, p) <= DENSITY_RADIUS) s += e.w;
    return s;
  };
  const sameMode = (a: Cluster, b: Cluster) => {
    const d = dist(a.centre, b.centre);
    if (d < merge) return true;
    if (d >= VALLEY_REACH * merge) return false;
    const ends = Math.min(density(a.centre), density(b.centre));
    if (ends <= 0) return false;
    for (const t of [0.25, 0.5, 0.75]) {
      const p: Lab = [0, 1, 2].map((i) => a.centre[i]! + (b.centre[i]! - a.centre[i]!) * t) as Lab;
      if (density(p) < VALLEY_RATIO * ends) return false;
    }
    return true;
  };
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        if (sameMode(clusters[i]!, clusters[j]!)) {
          clusters[i] = cluster([...clusters[i]!.members, ...clusters[j]!.members]);
          clusters.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
  }
  const kept = clusters;

  // 4. Represent each cluster by a real image colour: the heaviest member within ΔE 2 of the centre,
  //    else the member nearest the centre. Swatches drawn as flat colour come back exactly.
  const palette = kept.map((c) => {
    const near = c.members.filter((m) => dist(m.lab, c.centre) <= 2).sort((a, b) => b.w - a.w || a.key - b.key);
    if (near.length) return near[0]!.rgb;
    return [...c.members].sort((a, b) => dist(a.lab, c.centre) - dist(b.lab, c.centre) || a.key - b.key)[0]!.rgb;
  });
  return { palette: sortPalette(palette), scale: grid.scale, sourceColours: entries.length, onex: grid.image };
}

type Split = { gain: number; left: Entry[]; right: Entry[] };

/** Weighted squared error of a set around its mean, from running sums. */
const sse = (w: number, sx: number[], sq: number) => (w > 0 ? sq - (sx[0]! ** 2 + sx[1]! ** 2 + sx[2]! ** 2) / w : 0);

/** The single axis-aligned cut that most reduces weighted squared error, or null for a one-colour box. */
function bestSplit(box: Entry[]): Split | null {
  if (box.length < 2) return null;
  let W = 0, SQ = 0;
  const SX = [0, 0, 0];
  for (const e of box) {
    W += e.w;
    SQ += e.w * (e.lab[0] ** 2 + e.lab[1] ** 2 + e.lab[2] ** 2);
    for (let a = 0; a < 3; a++) SX[a]! += e.w * e.lab[a]!;
  }
  const whole = sse(W, SX, SQ);
  let best: { gain: number; axis: number; cut: number } | null = null;
  const sorted: Entry[][] = [];
  for (let axis = 0; axis < 3; axis++) {
    const order = [...box].sort((x, y) => x.lab[axis]! - y.lab[axis]! || x.key - y.key);
    sorted[axis] = order;
    let w = 0, sq = 0;
    const sx = [0, 0, 0];
    for (let i = 0; i < order.length - 1; i++) {
      const e = order[i]!;
      w += e.w;
      sq += e.w * (e.lab[0] ** 2 + e.lab[1] ** 2 + e.lab[2] ** 2);
      for (let a = 0; a < 3; a++) sx[a]! += e.w * e.lab[a]!;
      if (order[i + 1]!.lab[axis] === e.lab[axis]) continue; // never cut between equal values
      const rest = [SX[0]! - sx[0]!, SX[1]! - sx[1]!, SX[2]! - sx[2]!];
      const gain = whole - sse(w, sx, sq) - sse(W - w, rest, SQ - sq);
      if (!best || gain > best.gain) best = { gain, axis, cut: i + 1 };
    }
  }
  if (!best) return null;
  const order = sorted[best.axis]!;
  return { gain: best.gain, left: order.slice(0, best.cut), right: order.slice(best.cut) };
}

function cluster(members: Entry[]): Cluster {
  let w = 0;
  const c: Lab = [0, 0, 0];
  for (const m of members) { w += m.w; c[0] += m.lab[0] * m.w; c[1] += m.lab[1] * m.w; c[2] += m.lab[2] * m.w; }
  return { members, w, centre: [c[0] / w, c[1] / w, c[2] / w] };
}

// ---------------------------------------------------------------- ordering and output

/** Below this chroma (C*ab) a colour counts as a neutral. */
const NEUTRAL_CHROMA = 10;

/** Neutrals first (dark→light), then 12 hue groups of 30° starting at red, each dark→light. */
export function sortPalette(palette: readonly RGB[]): RGB[] {
  const keyed = palette.map((rgb) => {
    const [L, a, b] = toLab(rgb);
    const C = Math.hypot(a, b);
    const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
    const group = C < NEUTRAL_CHROMA ? -1 : Math.floor(((h + 15) % 360) / 30);
    return { rgb, L, group, n: (rgb[0] << 16) | (rgb[1] << 8) | rgb[2] };
  });
  keyed.sort((x, y) => x.group - y.group || x.L - y.L || x.n - y.n);
  return keyed.map((k) => k.rgb);
}

export function formatHexPalette(palette: readonly RGB[]): string {
  return palette.map((c) => c.map((v) => v.toString(16).padStart(2, '0')).join('')).join('\n') + '\n';
}

const SWATCH = 16;
const GAP = 2;
const INK: [number, number, number, number] = [0x1a, 0x16, 0x26, 255];

/** One row per hue group (neutrals first), 16×16 swatches on ink, in the same order as the file. */
export function renderPreview(palette: readonly RGB[]): Image {
  const rows: RGB[][] = [];
  let lastGroup: number | undefined;
  for (const rgb of sortPalette(palette)) {
    const [, a, b] = toLab(rgb);
    const C = Math.hypot(a, b);
    const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
    const group = C < NEUTRAL_CHROMA ? -1 : Math.floor(((h + 15) % 360) / 30);
    if (group !== lastGroup) rows.push([]);
    rows[rows.length - 1]!.push(rgb);
    lastGroup = group;
  }
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const img = createImage(GAP + cols * (SWATCH + GAP), GAP + Math.max(1, rows.length) * (SWATCH + GAP), INK);
  rows.forEach((row, y) => row.forEach((rgb, x) => {
    blit(img, createImage(SWATCH, SWATCH, [...rgb, 255]), GAP + x * (SWATCH + GAP), GAP + y * (SWATCH + GAP));
  }));
  return img;
}
