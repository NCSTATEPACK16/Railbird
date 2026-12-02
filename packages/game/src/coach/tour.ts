// The first-run walkthrough on the Coach Table: Artie points at the bets, the Play bet, Ask Artie and the
// streak. Pure: steps, button labels and the rectangle each step highlights (world px).
import { textWidth } from '../cards/glyphs';
import type { HudAnchors } from '../view/coachLayout';
import { coachButtons } from '../view/coachLayout';
import type { Rect, Spots } from '../view/spots';

export type TourTarget = 'bets' | 'play' | 'ask' | 'streak';

export interface TourStep {
  readonly text: string;
  readonly target: TourTarget;
}

export const TOUR_STEPS: readonly TourStep[] = [
  { text: 'Every hand starts with an Ante and an equal Blind. Trips is an extra side bet.', target: 'bets' },
  { text: 'You get one Play bet: 4X before the flop, 2X on the flop, or 1X on the river.', target: 'play' },
  { text: "Not sure? Tap Ask Artie and I'll give you the rule. Asking won't grow your streak.", target: 'ask' },
  { text: 'The streak counts right calls, not wins. Play by the book and watch it climb.', target: 'streak' },
];

export function tourLabels(step: number): string[] {
  return step >= TOUR_STEPS.length - 1 ? ['GOT IT'] : ['NEXT', 'SKIP'];
}

const PAD = 3;

function grow(r: Rect, pad = PAD): Rect {
  return { x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad };
}

function union(rects: Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.w));
  const bottom = Math.max(...rects.map((r) => r.y + r.h));
  return { x, y, w: right - x, h: bottom - y };
}

const ellipseBox = (e: { cx: number; cy: number; rx: number; ry: number }): Rect => ({
  x: Math.floor(e.cx - e.rx),
  y: Math.floor(e.cy - e.ry),
  w: Math.ceil(2 * e.rx),
  h: Math.ceil(2 * e.ry),
});

/** The highlight for a step: the felt spots, the ASK ARTIE slot, or the streak HUD. */
export function tourRect(target: TourTarget, s: Spots, hud: HudAnchors): Rect {
  switch (target) {
    case 'bets':
      return grow(union([ellipseBox(s.spots.trips), ellipseBox(s.spots.ante), ellipseBox(s.spots.blind)]));
    case 'play':
      return grow(ellipseBox(s.spots.play));
    case 'ask':
      return grow(coachButtons(['BET 4X', 'CHECK', 'ASK ARTIE'], s)[2]!.visible);
    case 'streak':
      return { x: hud.left - 4, y: Math.max(0, hud.top - 4), w: textWidth('STREAK 00  BEST 00') + 40, h: 42 };
  }
}
