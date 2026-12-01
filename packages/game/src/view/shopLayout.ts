// Comp Shop layout (world px): three item cards across the core, a BUY button under each, and the usual
// right-hand column. Artie and his bubble sit where they do at the table.
import { BUTTON_H, BUTTON_W, MIN_HIT, type ButtonSlot } from './buttons';
import type { Rect } from './scaling';

export const SHOP_CARD_W = 164;
export const SHOP_CARD_H = 136;
export const SHOP_CARD_Y = 64;
export const SHOP_CARD_X = [168, 346, 524] as const;
const BUY_Y = 210;

export function shopCards(): Rect[] {
  return SHOP_CARD_X.map((x) => ({ x, y: SHOP_CARD_Y, w: SHOP_CARD_W, h: SHOP_CARD_H }));
}

/** One BUY button centred under each card: visible 96×32 at y 210, hit 96×44. */
export function buySlots(labels: readonly string[]): ButtonSlot[] {
  if (labels.length !== SHOP_CARD_X.length) throw new Error(`One label per card, got ${labels.length}`);
  const pad = (MIN_HIT - BUTTON_H) / 2;
  return labels.map((label, i) => {
    const x = SHOP_CARD_X[i]! + (SHOP_CARD_W - BUTTON_W) / 2;
    return { label, visible: { x, y: BUY_Y, w: BUTTON_W, h: BUTTON_H }, hit: { x, y: BUY_Y - pad, w: BUTTON_W, h: MIN_HIT } };
  });
}
