// Coach Table layout (world px), from spots.json and the approved prototype.
import { BUBBLE_W, LINE_H } from '../coach/bubble';
import { BUTTON_H, BUTTON_W, MIN_HIT, type ButtonSlot } from './buttons';
import type { Point, Rect } from './scaling';
import type { Spots } from './spots';

const COLUMN_INSET = 8;
const FIRST_BUTTON_Y = 128;
const MAX_BUTTONS = 4;

/**
 * The right-hand button column: visible 96×32 pills at y 128/172/216, hit areas 96×44 around them.
 * A fourth button (a betting phase with MODES) starts the column one slot higher, at y 84.
 */
export function coachButtons(labels: readonly string[], s: Spots): ButtonSlot[] {
  if (labels.length > MAX_BUTTONS) throw new Error(`At most ${MAX_BUTTONS} buttons, got ${labels.length}`);
  const x = s.core.x + s.core.w - COLUMN_INSET - BUTTON_W;
  const pad = (MIN_HIT - BUTTON_H) / 2;
  const first = labels.length === MAX_BUTTONS ? FIRST_BUTTON_Y - MIN_HIT : FIRST_BUTTON_Y;
  return labels.map((label, i) => {
    const vy = first + i * MIN_HIT;
    return { label, visible: { x, y: vy, w: BUTTON_W, h: BUTTON_H }, hit: { x, y: vy - pad, w: BUTTON_W, h: MIN_HIT } };
  });
}

export const BUBBLE_X = 528;
export const BUBBLE_BOTTOM = 310;

export function bubbleRect(lines: number): Rect {
  const h = lines * LINE_H + 9;
  return { x: BUBBLE_X, y: BUBBLE_BOTTOM - h, w: BUBBLE_W, h };
}

export function bustRect(centre: Point, s: Spots): Rect {
  return {
    x: Math.round(centre.x - s.bust.w / 2),
    y: Math.round(centre.y - s.bust.h / 2),
    w: s.bust.w,
    h: s.bust.h,
  };
}

export interface HudAnchors {
  /** Left edge of the left HUD block. */
  readonly left: number;
  /** Right edge of the right HUD block. */
  readonly right: number;
  readonly top: number;
}

/** HUD corners: 8 px inside the core, pushed further in (4 px clear) when a safe-area inset reaches the core. */
export function hudAnchors(safe: Rect, s: Spots): HudAnchors {
  const coreRight = s.core.x + s.core.w;
  return {
    left: Math.max(s.core.x + 8, safe.x + 4),
    right: Math.min(coreRight - 8, safe.x + safe.w - 4),
    top: Math.max(8, safe.y + 4),
  };
}
