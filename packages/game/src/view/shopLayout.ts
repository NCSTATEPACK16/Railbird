// Comp Shop layout (world px): two rows of three cards across the core (payout power-ups on top; the
// information power-ups and YOUR CLIMB below), a BUY button under each item card, and the usual right-hand
// column. Artie and his bubble sit where they do at the table.
import { BUTTON_H, BUTTON_W, MIN_HIT, type ButtonSlot } from './buttons';
import type { Rect } from './scaling';

export const SHOP_CARD_W = 160;
export const SHOP_CARD_H = 84;
/** Three columns across the core, the third clear of the right-hand HUD (x 680). */
export const SHOP_CARD_X = [166, 340, 514] as const;
export const SHOP_ROW_Y = [34, 162] as const;
/** Six card slots: five items, then the YOUR CLIMB card. */
export const SHOP_SLOTS = SHOP_CARD_X.length * SHOP_ROW_Y.length;

/** Card i's rectangle: row by row, left to right. */
export function shopCard(i: number): Rect {
  if (i < 0 || i >= SHOP_SLOTS) throw new Error(`No shop slot ${i}`);
  return { x: SHOP_CARD_X[i % 3]!, y: SHOP_ROW_Y[Math.floor(i / 3)]!, w: SHOP_CARD_W, h: SHOP_CARD_H };
}

export function shopCards(): Rect[] {
  return Array.from({ length: SHOP_SLOTS }, (_, i) => shopCard(i));
}

/** One BUY button centred under each of the first labels.length cards: visible 96×32, hit 96×44. */
export function buySlots(labels: readonly string[]): ButtonSlot[] {
  if (labels.length >= SHOP_SLOTS) throw new Error(`At most ${SHOP_SLOTS - 1} items, got ${labels.length}`);
  const pad = (MIN_HIT - BUTTON_H) / 2;
  return labels.map((label, i) => {
    const card = shopCard(i);
    const x = card.x + (SHOP_CARD_W - BUTTON_W) / 2;
    // The 44-px hit area starts right under the card, so the visible button sits `pad` lower.
    const y = card.y + SHOP_CARD_H + pad;
    return { label, visible: { x, y, w: BUTTON_W, h: BUTTON_H }, hit: { x, y: y - pad, w: BUTTON_W, h: MIN_HIT } };
  });
}
