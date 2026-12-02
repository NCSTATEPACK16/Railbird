// Comp Shop and Climb placeholders drawn in code (PLAN §4 rule 1): the shop backdrop, the item cards
// with a 32×32 icon each, and the floor-result panel. Pure PixelImages; final art is G13.
import { MODIFIERS, type ModifierId } from '@railbird/core';
import { bubbleLines } from '../coach/bubble';
import { drawText, textWidth } from '../cards/glyphs';
import { createImage, fillRect, PALETTE, setPixel, type PixelImage } from '../cards/pixels';
import { SHOP_CARD_H, SHOP_CARD_W } from '../view/shopLayout';

export type ShopCardState = 'buy' | 'short' | 'owned';

const ICON_TEXT: Record<ModifierId, string> = { dealerStumbles: '1:1', insurance4x: '50', hotTrips: '+1' };
const EFFECT_W = SHOP_CARD_W - 16;
const LINE_H = 9;

/** The 960×360 shop: a burgundy wall, three warm lamps and a wooden counter. */
export function drawShopBackdrop(w = 960, h = 360): PixelImage {
  const img = createImage(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let c: string;
      if (y < 236) c = x % 8 < 4 ? PALETTE.burgundy : PALETTE.burgundyDark;
      else if (y < 244) c = PALETTE.woodLight;
      else if (y < 300) c = x % 48 === 0 ? PALETTE.woodDark : PALETTE.wood;
      else c = (x + y) % 16 === 0 ? PALETTE.panel : PALETTE.navy;
      setPixel(img, x, y, c);
    }
  }
  // Lamps hang between the cards, clear of the HUD corners.
  for (const lx of [339, 517]) {
    fillRect(img, lx - 1, 0, 2, 30, PALETTE.ink);
    fillRect(img, lx - 10, 30, 20, 8, PALETTE.goldDark);
    fillRect(img, lx - 8, 38, 16, 2, PALETTE.warm);
  }
  return img;
}

/** One 164×136 item card: icon, name, effect, price, and OWNED or a dimmed price when short. */
export function drawShopCard(id: ModifierId, price: number, state: ShopCardState): PixelImage {
  const img = createImage(SHOP_CARD_W, SHOP_CARD_H);
  const owned = state === 'owned';
  fillRect(img, 1, 0, SHOP_CARD_W - 2, SHOP_CARD_H, PALETTE.ink);
  fillRect(img, 0, 1, SHOP_CARD_W, SHOP_CARD_H - 2, PALETTE.ink);
  fillRect(img, 1, 1, SHOP_CARD_W - 2, SHOP_CARD_H - 2, owned ? PALETTE.warm : PALETTE.gold);
  fillRect(img, 2, 2, SHOP_CARD_W - 4, SHOP_CARD_H - 4, PALETTE.panel);
  // icon
  fillRect(img, 8, 8, 32, 32, PALETTE.ink);
  fillRect(img, 9, 9, 30, 30, PALETTE.accent);
  fillRect(img, 10, 10, 28, 1, PALETTE.accentLight);
  const icon = ICON_TEXT[id];
  const scale = textWidth(icon, 2) <= 28 ? 2 : 1;
  drawText(img, icon, 8 + Math.floor((32 - textWidth(icon, scale)) / 2), 24 - Math.ceil((7 * scale) / 2), PALETTE.cream, scale);
  // name and effect
  const info = MODIFIERS[id];
  drawText(img, info.name, 46, 12, PALETTE.warm);
  drawText(img, 'THIS FLOOR ONLY', 46, 24, PALETTE.mute);
  bubbleLines(info.effect, EFFECT_W).forEach((line, i) => drawText(img, line, 8, 48 + i * LINE_H, PALETTE.cream));
  // price
  const priceText = owned ? 'OWNED' : `${price} COMPS`;
  const colour = owned ? PALETTE.warm : state === 'short' ? PALETTE.mute : PALETTE.goldPale;
  drawText(img, priceText, Math.floor((SHOP_CARD_W - textWidth(priceText, 2)) / 2), SHOP_CARD_H - 24, colour, 2);
  return img;
}
