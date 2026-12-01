// Table layout from the S3b Blender blockout. Every card, spot and the shoe sit where
// art/blender/spots.json says; nothing here hand-places a coordinate.
import spotsJson from '../../../../art/blender/spots.json' with { type: 'json' };
import type { Point, Rect } from './scaling';

export type { Point, Rect };

export interface Ellipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export type SpotName = 'trips' | 'ante' | 'blind' | 'play';

export interface Spots {
  canvas: { w: number; h: number };
  core: Rect;
  card: { w: number; h: number };
  bust: { w: number; h: number };
  spots: Record<SpotName, Ellipse>;
  anchors: {
    dealerCards: Point[];
    board: Point[];
    playerCards: Point[];
    dealerBust: Point;
    artieBust: Point;
    shoe: Point;
  };
}

export const SPOTS: Spots = spotsJson;

export interface RestPositions {
  dealer: Point[];
  board: Point[];
  player: Point[];
}

/**
 * Anchors are card centres. Snap each one so the card's edges land on whole art pixels
 * (brief §7b: "snap resting positions to whole pixels at the base resolution").
 */
export function snapCentre(p: Point, size: { w: number; h: number }): Point {
  return { x: Math.round(p.x - size.w / 2) + size.w / 2, y: Math.round(p.y - size.h / 2) + size.h / 2 };
}

export function cardRestPositions(s: Spots): RestPositions {
  const snap = (p: Point) => snapCentre(p, s.card);
  return {
    dealer: s.anchors.dealerCards.map(snap),
    board: s.anchors.board.map(snap),
    player: s.anchors.playerCards.map(snap),
  };
}

export function cardRect(centre: Point, size: { w: number; h: number }): Rect {
  return { x: centre.x - size.w / 2, y: centre.y - size.h / 2, w: size.w, h: size.h };
}

export function shoePoint(s: Spots): Point {
  return { x: Math.round(s.anchors.shoe.x), y: Math.round(s.anchors.shoe.y) };
}
