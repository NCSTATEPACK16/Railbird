// Regulars' Pit layout (world px): the regulars' busts share the top band with Dolly, each with a seat
// panel under it, clear of the dealer's cards and the shoe. See docs/specs/2026-12-01-s7-full-loop.md.
import { PANEL_H, PANEL_W } from '../pit/pitArt';
import type { Point, Rect } from './scaling';

/** Bust left edges, seat order Frank, Nora, Trixie (Dolly stays at 432). */
export const SEAT_BUST_X = [176, 312, 536] as const;
export const SEAT_PANEL_Y = 98;
export const BUST_SIZE = 96;

export interface SeatRects {
  readonly bust: Rect;
  readonly panel: Rect;
}

export function seatRects(): SeatRects[] {
  return SEAT_BUST_X.map((x) => ({
    bust: { x, y: 0, w: BUST_SIZE, h: BUST_SIZE },
    panel: { x: x + 4, y: SEAT_PANEL_Y, w: PANEL_W, h: PANEL_H },
  }));
}

/** The dealer's result label moves down a little, under Trixie's panel. */
export const PIT_DEALER_LABEL: Point = { x: 541, y: 152 };
