// Portrait mobile layout (360×640 safe core, expanding vertically up to 780 art px).
// Pure: no Phaser, no DOM. Keeps all touch hitboxes ≥ 44×44 art px inside the bottom thumb zone.
import { BUTTON_H, BUTTON_W, MIN_HIT, type ButtonSlot } from './buttons';
import type { Point, Rect } from './scaling';
import type { HudAnchors } from './coachLayout';

const MAX_PORTRAIT_BUTTONS = 4;
const COL_GAP = 16;
const ROW_GAP = 6;
const BOTTOM_MARGIN = 12;

/**
 * Bottom-thumb action bar in portrait mode (2-column grid for 2–4 buttons, centred for 1).
 * Every slot has a visible 96×32 pill and a non-overlapping ≥44×44 art px hit area inside `safe`.
 */
export function portraitButtons(labels: readonly string[], safe: Rect): ButtonSlot[] {
  if (labels.length === 0) return [];
  if (labels.length > MAX_PORTRAIT_BUTTONS) {
    throw new Error(`At most ${MAX_PORTRAIT_BUTTONS} portrait buttons, got ${labels.length}`);
  }
  const padY = (MIN_HIT - BUTTON_H) / 2;
  const rows = labels.length <= 2 ? 1 : 2;
  const gridH = rows * MIN_HIT + (rows - 1) * ROW_GAP;
  const topY = safe.y + safe.h - BOTTOM_MARGIN - gridH;

  return labels.map((label, i) => {
    const row = Math.floor(i / 2);
    const colsInRow = row === rows - 1 && labels.length % 2 === 1 ? 1 : 2;
    const col = i % 2;
    const rowW = colsInRow * BUTTON_W + (colsInRow - 1) * COL_GAP;
    const startX = Math.round(safe.x + (safe.w - rowW) / 2);
    const x = startX + col * (BUTTON_W + COL_GAP);
    const hitY = topY + row * (MIN_HIT + ROW_GAP);
    const vy = hitY + padY;
    return {
      label,
      visible: { x, y: vy, w: BUTTON_W, h: BUTTON_H },
      hit: { x, y: hitY, w: BUTTON_W, h: MIN_HIT },
    };
  });
}

/** Portrait HUD anchors: 8 px inside the safe rect top/left/right. */
export function portraitHudAnchors(safe: Rect): HudAnchors {
  return {
    left: safe.x + 8,
    right: safe.x + safe.w - 8,
    top: safe.y + 8,
  };
}

/** Portrait card rest positions inside the 360-wide core, centred vertically above the thumb bar. */
export function portraitCardPositions(safe: Rect): { dealer: Point[]; board: Point[]; player: Point[] } {
  const cx = Math.round(safe.x + safe.w / 2);
  const top = safe.y + 128;
  const cardGap = 62;
  return {
    dealer: [
      { x: cx - 32, y: top + 36 },
      { x: cx + 32, y: top + 36 },
    ],
    board: [-2, -1, 0, 1, 2].map((i) => ({ x: cx + i * cardGap, y: top + 124 })),
    player: [
      { x: cx - 32, y: top + 218 },
      { x: cx + 32, y: top + 218 },
    ],
  };
}
