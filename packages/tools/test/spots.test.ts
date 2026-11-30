import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// art/blender/spots.json is exported from the S3b Blender blockout (art/blender/render_layers.py).
// The game uses it for betting-spot hit areas and card/bust layout, so it must stay valid.

interface Ellipse { cx: number; cy: number; rx: number; ry: number }
interface Point { x: number; y: number }
interface Rect { x: number; y: number; w: number; h: number }
interface SpotsFile {
  canvas: { w: number; h: number };
  core: Rect;
  card: { w: number; h: number };
  bust: { w: number; h: number };
  spots: Record<'trips' | 'ante' | 'blind' | 'play', Ellipse>;
  anchors: {
    dealerCards: Point[];
    board: Point[];
    playerCards: Point[];
    dealerBust: Point;
    artieBust: Point;
  };
}

const SPOT_KEYS = ['trips', 'ante', 'blind', 'play'] as const;

const file = fileURLToPath(new URL('../../../art/blender/spots.json', import.meta.url));
const data = JSON.parse(readFileSync(file, 'utf8')) as SpotsFile;

/** True when point p lies strictly inside ellipse e. */
function insideEllipse(e: Ellipse, p: Point): boolean {
  const dx = (p.x - e.cx) / e.rx;
  const dy = (p.y - e.cy) / e.ry;
  return dx * dx + dy * dy < 1;
}

/**
 * Axis-aligned ellipses are convex, so they overlap exactly when one contains a
 * boundary point of the other, or one contains the other's centre.
 */
function ellipsesOverlap(a: Ellipse, b: Ellipse, samples = 1440): boolean {
  if (insideEllipse(a, { x: b.cx, y: b.cy }) || insideEllipse(b, { x: a.cx, y: a.cy })) return true;
  for (let i = 0; i < samples; i++) {
    const t = (2 * Math.PI * i) / samples;
    if (insideEllipse(b, { x: a.cx + a.rx * Math.cos(t), y: a.cy + a.ry * Math.sin(t) })) return true;
    if (insideEllipse(a, { x: b.cx + b.rx * Math.cos(t), y: b.cy + b.ry * Math.sin(t) })) return true;
  }
  return false;
}

function rectInside(inner: Rect, outer: Rect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

const ellipseBox = (e: Ellipse): Rect => ({ x: e.cx - e.rx, y: e.cy - e.ry, w: 2 * e.rx, h: 2 * e.ry });
const cardRect = (p: Point): Rect => ({ x: p.x - data.card.w / 2, y: p.y - data.card.h / 2, w: data.card.w, h: data.card.h });
const allCards = (): Point[] => [...data.anchors.dealerCards, ...data.anchors.board, ...data.anchors.playerCards];

describe('ellipsesOverlap', () => {
  it('detects crossing, nested and separate ellipses', () => {
    expect(ellipsesOverlap({ cx: 0, cy: 0, rx: 10, ry: 5 }, { cx: 15, cy: 0, rx: 10, ry: 5 })).toBe(true);
    expect(ellipsesOverlap({ cx: 0, cy: 0, rx: 20, ry: 20 }, { cx: 2, cy: 1, rx: 3, ry: 2 })).toBe(true);
    expect(ellipsesOverlap({ cx: 0, cy: 0, rx: 10, ry: 5 }, { cx: 21, cy: 0, rx: 10, ry: 5 })).toBe(false);
    // bounding boxes overlap but the ellipses do not
    expect(ellipsesOverlap({ cx: 0, cy: 0, rx: 10, ry: 10 }, { cx: 15, cy: 15, rx: 10, ry: 10 })).toBe(false);
  });
});

describe('art/blender/spots.json', () => {
  it('has the canvas and centred 640 core from PLAN §3', () => {
    expect(data.canvas).toEqual({ w: 960, h: 360 });
    expect(data.core).toEqual({ x: 160, y: 0, w: 640, h: 360 });
    expect(data.card).toEqual({ w: 52, h: 72 });
    expect(data.bust).toEqual({ w: 96, h: 96 });
  });

  it('has every betting spot as a finite ellipse', () => {
    expect(Object.keys(data.spots).sort()).toEqual([...SPOT_KEYS].sort());
    for (const k of SPOT_KEYS) {
      const s = data.spots[k];
      for (const v of [s.cx, s.cy, s.rx, s.ry]) expect(Number.isFinite(v)).toBe(true);
      expect(s.rx).toBeGreaterThan(0);
      expect(s.ry).toBeGreaterThan(0);
    }
  });

  it('has every anchor', () => {
    const a = data.anchors;
    expect(a.dealerCards).toHaveLength(2);
    expect(a.board).toHaveLength(5);
    expect(a.playerCards).toHaveLength(2);
    for (const p of [...allCards(), a.dealerBust, a.artieBust]) {
      expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    }
  });

  it('keeps every betting spot inside the 640 core', () => {
    for (const k of SPOT_KEYS) expect(rectInside(ellipseBox(data.spots[k]), data.core), k).toBe(true);
  });

  it('keeps every card (52×72 around its anchor) inside the 640 core', () => {
    for (const p of allCards()) expect(rectInside(cardRect(p), data.core), JSON.stringify(p)).toBe(true);
  });

  it('keeps both busts on the canvas', () => {
    const canvas: Rect = { x: 0, y: 0, ...data.canvas };
    for (const p of [data.anchors.dealerBust, data.anchors.artieBust]) {
      const r: Rect = { x: p.x - data.bust.w / 2, y: p.y - data.bust.h / 2, ...data.bust };
      expect(rectInside(r, canvas), JSON.stringify(p)).toBe(true);
    }
  });

  it('has no overlapping spot ellipses', () => {
    for (let i = 0; i < SPOT_KEYS.length; i++) {
      for (let j = i + 1; j < SPOT_KEYS.length; j++) {
        const a = SPOT_KEYS[i]!;
        const b = SPOT_KEYS[j]!;
        expect(ellipsesOverlap(data.spots[a], data.spots[b]), `${a} vs ${b}`).toBe(false);
      }
    }
  });

  it('has no card overlapping another card or a betting spot', () => {
    const cards = allCards().map(cardRect);
    for (let i = 0; i < cards.length; i++) {
      for (let j = i + 1; j < cards.length; j++) expect(rectsOverlap(cards[i]!, cards[j]!), `cards ${i},${j}`).toBe(false);
      for (const k of SPOT_KEYS) expect(rectsOverlap(cards[i]!, ellipseBox(data.spots[k])), `card ${i} vs ${k}`).toBe(false);
    }
  });
});
