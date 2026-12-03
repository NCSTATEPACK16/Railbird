// PLAN §3 scaling rule. Pure: no DOM, no Phaser.
//
//   k      = largest integer with 640·k ≤ screenW and 360·k ≤ screenH   (device pixels)
//   gameW  = min(960, floor(screenW / k));  gameH = 360
//   canvas = gameW·k × 360·k, centred; letterbox the rest in ink (the palette's #191526)
//
// World coordinates are the 960×360 table canvas of art/blender/spots.json. The camera shows
// world x in [offX, offX + gameW), so the 640-wide core (x 160..800) is always visible.

import { PALETTE } from '../art/palette';

export const CORE_W = 640;
export const CORE_H = 360;
export const MAX_W = 960;
/** The palette's ink (#191526), which PLAN §3's ink (1a1626) rounds to; see src/art/palette.ts. */
export const INK = PALETTE.ink;

export interface Point {
  x: number;
  y: number;
}

export interface View {
  /** Device pixels per art pixel. */
  k: number;
  /** Visible world width in art px (640..960). */
  gameW: number;
  gameH: number;
  /** World x of the left edge of the visible area. */
  offX: number;
  /** Canvas backing size in device px. */
  canvasW: number;
  canvasH: number;
  /** Canvas display size in CSS px. */
  cssW: number;
  cssH: number;
  /** CSS px of letterbox on each side. */
  marginX: number;
  marginY: number;
  dpr: number;
  /** False when the screen is smaller than 640×360 device px and the canvas is shrunk to fit. */
  fits: boolean;
}

export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const finitePositive = (n: number, fallback: number) => (Number.isFinite(n) && n > 0 ? n : fallback);

export function computeView(cssWidth: number, cssHeight: number, devicePixelRatio: number): View {
  const dpr = finitePositive(devicePixelRatio, 1);
  const cssW0 = finitePositive(cssWidth, CORE_W);
  const cssH0 = finitePositive(cssHeight, CORE_H);
  const screenW = Math.round(cssW0 * dpr);
  const screenH = Math.round(cssH0 * dpr);

  const kFit = Math.floor(Math.min(screenW / CORE_W, screenH / CORE_H));
  const fits = kFit >= 1;
  const k = fits ? kFit : 1;
  const gameW = fits ? Math.min(MAX_W, Math.floor(screenW / k)) : CORE_W;
  const gameH = CORE_H;
  const canvasW = gameW * k;
  const canvasH = gameH * k;

  let cssW = canvasW / dpr;
  let cssH = canvasH / dpr;
  if (!fits) {
    const shrink = Math.min(cssW0 / cssW, cssH0 / cssH);
    cssW *= shrink;
    cssH *= shrink;
  }

  return {
    k,
    gameW,
    gameH,
    offX: Math.floor((MAX_W - gameW) / 2),
    canvasW,
    canvasH,
    cssW,
    cssH,
    marginX: (cssW0 - cssW) / 2,
    marginY: (cssH0 - cssH) / 2,
    dpr,
    fits,
  };
}

/** World (art px, 960-wide table space) → canvas device px. */
export function worldToDevice(p: Point, v: View): Point {
  return { x: (p.x - v.offX) * v.k, y: p.y * v.k };
}

/** Canvas device px → world (art px). */
export function deviceToWorld(p: Point, v: View): Point {
  return { x: p.x / v.k + v.offX, y: p.y / v.k };
}

/**
 * The visible world rect minus the device safe-area insets (CSS px, from `env(safe-area-inset-*)`).
 * Only the part of an inset that reaches past the letterbox margin into the canvas counts, and
 * partial art pixels round inward.
 */
export function safeRect(v: View, insets: Insets): Rect {
  const toArt = (insetCss: number, marginCss: number) =>
    Math.max(0, Math.ceil((Math.max(0, insetCss - marginCss) * v.dpr) / v.k - 1e-9));
  const left = toArt(insets.left, v.marginX);
  const right = toArt(insets.right, v.marginX);
  const top = toArt(insets.top, v.marginY);
  const bottom = toArt(insets.bottom, v.marginY);
  return { x: v.offX + left, y: top, w: v.gameW - left - right, h: v.gameH - top - bottom };
}
