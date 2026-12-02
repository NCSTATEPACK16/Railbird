// Regulars' Pit placeholders drawn in code (PLAN §4 rule 1): mini cards, the bank sparkline and the
// seat panel under each regular's bust. Pure PixelImages.
import { rankOf, suitOf, type Card } from '@railbird/core';
import { RANK_LABELS } from '../cards/cardArt';
import { drawText, PIP9 } from '../cards/glyphs';
import { blit, blitMask, createImage, fillRect, PALETTE, setPixel, type Colour, type PixelImage } from '../cards/pixels';
import { formatChips } from '../heat/shareCard';

export const MINI_W = 14;
export const MINI_H = 20;
export const PANEL_W = 64;
export const PANEL_H = 50;
export const SPARK_W = PANEL_W - 6;
export const SPARK_H = 7;

const RED_SUITS = new Set([1, 2]);

/** A 14×20 card: rank and suit, or the back when `card` is null. */
export function drawMiniCard(card: Card | null): PixelImage {
  const img = createImage(MINI_W, MINI_H);
  fillRect(img, 1, 0, MINI_W - 2, MINI_H, PALETTE.ink);
  fillRect(img, 0, 1, MINI_W, MINI_H - 2, PALETTE.ink);
  if (card === null) {
    fillRect(img, 1, 1, MINI_W - 2, MINI_H - 2, PALETTE.burgundy);
    for (let y = 3; y < MINI_H - 3; y += 2) for (let x = 3 + (y % 4 === 1 ? 1 : 0); x < MINI_W - 3; x += 2) setPixel(img, x, y, PALETTE.accentDark);
    return img;
  }
  fillRect(img, 1, 1, MINI_W - 2, MINI_H - 2, PALETTE.cream);
  const colour: Colour = RED_SUITS.has(suitOf(card)) ? PALETTE.red : PALETTE.ink;
  drawText(img, RANK_LABELS[rankOf(card)]!, 2, 2, colour);
  blitMask(img, PIP9[suitOf(card)]!, 3, 10, colour);
  return img;
}

/** The bank over the last hands: a warm line, with the starting bank as a dotted mute line. */
export function drawSparkline(history: readonly number[], start: number, w = SPARK_W, h = SPARK_H): PixelImage {
  const img = createImage(w, h);
  const lo = Math.min(start, ...history);
  const hi = Math.max(start, ...history);
  const span = Math.max(1, hi - lo);
  const yOf = (v: number) => Math.round((h - 1) * (1 - (v - lo) / span));
  for (let x = 0; x < w; x += 2) setPixel(img, x, yOf(start), PALETTE.mute);
  if (history.length === 0) return img;
  const n = history.length;
  let prev: number | null = null;
  for (let x = 0; x < w; x++) {
    const i = n === 1 ? 0 : Math.round((x / (w - 1)) * (n - 1));
    const y = yOf(history[i]!);
    const from = prev ?? y;
    for (let yy = Math.min(from, y); yy <= Math.max(from, y); yy++) setPixel(img, x, yy, history[i]! >= start ? PALETTE.warm : PALETTE.accentLight);
    prev = y;
  }
  return img;
}

export interface SeatPanelView {
  /** The hole cards, or null before the first deal. */
  readonly hole: readonly Card[] | null;
  readonly faceUp: boolean;
  readonly trips: boolean;
  /** The action tag (or the net after settlement). */
  readonly tag: string;
  readonly bank: number;
  readonly history: readonly number[];
  readonly start: number;
}

/** 64×50: two mini cards (and a Trips chip), the action tag, the bank and the sparkline. */
export function drawSeatPanel(v: SeatPanelView): PixelImage {
  const img = createImage(PANEL_W, PANEL_H);
  fillRect(img, 1, 0, PANEL_W - 2, PANEL_H, PALETTE.ink);
  fillRect(img, 0, 1, PANEL_W, PANEL_H - 2, PALETTE.ink);
  fillRect(img, 1, 1, PANEL_W - 2, PANEL_H - 2, PALETTE.panel);
  if (v.hole) {
    v.hole.forEach((c, i) => blit(img, drawMiniCard(v.faceUp ? c : null), 3 + i * (MINI_W + 2), 3));
  }
  if (v.trips && v.hole) {
    fillRect(img, 37, 9, 12, 7, PALETTE.ink);
    fillRect(img, 38, 10, 10, 5, PALETTE.navy);
    fillRect(img, 40, 12, 6, 1, PALETTE.cream);
  }
  const tagColour = v.tag.includes('+') ? PALETTE.warm : v.tag.includes('-') ? PALETTE.accentLight : PALETTE.cream;
  drawText(img, v.tag, 3, 25, tagColour);
  drawText(img, formatChips(v.bank), 3, 34, v.bank >= v.start ? PALETTE.warm : PALETTE.accentLight);
  blit(img, drawSparkline(v.history, v.start), 3, 42);
  return img;
}
