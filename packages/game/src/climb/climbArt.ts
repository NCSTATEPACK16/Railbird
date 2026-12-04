// Comp Shop and Climb placeholders drawn in code (PLAN §4 rule 1): the shop backdrop, the item cards
// with a 32×32 icon each, and the YOUR CLIMB card. Pure PixelImages; final art is G13.
import { FLOORS, MODIFIERS, type ClimbMeta, type ModifierId } from '@railbird/core';
import { bubbleLines } from '../coach/bubble';
import { drawText, textWidth } from '../cards/glyphs';
import { createImage, fillRect, PALETTE, setPixel, type PixelImage } from '../cards/pixels';
import { SHOP_CARD_H, SHOP_CARD_W } from '../view/shopLayout';

export type ShopCardState = 'buy' | 'short' | 'owned';

const ICON_TEXT: Record<ModifierId, string> = { dealerStumbles: '1:1', insurance4x: '50', hotTrips: '+1', peek: '', whisper: 'EV' };
export const EFFECT_W = SHOP_CARD_W - 12;
export const EFFECT_TOP = 44;
export const LINE_H = 9;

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

function frame(img: PixelImage, edge: string): void {
  fillRect(img, 1, 0, SHOP_CARD_W - 2, SHOP_CARD_H, PALETTE.ink);
  fillRect(img, 0, 1, SHOP_CARD_W, SHOP_CARD_H - 2, PALETTE.ink);
  fillRect(img, 1, 1, SHOP_CARD_W - 2, SHOP_CARD_H - 2, edge);
  fillRect(img, 2, 2, SHOP_CARD_W - 4, SHOP_CARD_H - 4, PALETTE.panel);
}

/** Peek's icon: a card back with Dolly's shown card tipped up beside it. */
function drawPeekIcon(img: PixelImage, x: number, y: number): void {
  fillRect(img, x + 4, y + 6, 13, 19, PALETTE.ink);
  fillRect(img, x + 5, y + 7, 11, 17, PALETTE.burgundy);
  fillRect(img, x + 14, y + 4, 13, 19, PALETTE.ink);
  fillRect(img, x + 15, y + 5, 11, 17, PALETTE.cream);
  fillRect(img, x + 19, y + 11, 3, 5, PALETTE.red);
  fillRect(img, x + 18, y + 12, 5, 3, PALETTE.red);
}

/** One 160×84 item card: icon, name, price (or OWNED), and the effect underneath. */
export function drawShopCard(id: ModifierId, price: number, state: ShopCardState): PixelImage {
  const img = createImage(SHOP_CARD_W, SHOP_CARD_H);
  const owned = state === 'owned';
  frame(img, owned ? PALETTE.warm : PALETTE.gold);
  // icon
  fillRect(img, 6, 6, 32, 32, PALETTE.ink);
  fillRect(img, 7, 7, 30, 30, PALETTE.accent);
  fillRect(img, 8, 8, 28, 1, PALETTE.accentLight);
  if (id === 'peek') drawPeekIcon(img, 6, 6);
  else {
    const icon = ICON_TEXT[id];
    const scale = textWidth(icon, 2) <= 28 ? 2 : 1;
    drawText(img, icon, 6 + Math.floor((32 - textWidth(icon, scale)) / 2), 22 - Math.ceil((7 * scale) / 2), PALETTE.cream, scale);
  }
  // name and price
  drawText(img, MODIFIERS[id].name, 44, 8, PALETTE.warm);
  const priceText = owned ? 'OWNED' : `${price} COMPS`;
  const colour = owned ? PALETTE.warm : state === 'short' ? PALETTE.mute : PALETTE.goldPale;
  drawText(img, priceText, 44, 20, colour, 2);
  // effect
  bubbleLines(MODIFIERS[id].effect, EFFECT_W).forEach((line, i) => drawText(img, line, 6, EFFECT_TOP + i * LINE_H, PALETTE.cream));
  return img;
}

/** The YOUR CLIMB card: what the meta has kept between runs. */
export function drawMetaCard(meta: ClimbMeta): PixelImage {
  const img = createImage(SHOP_CARD_W, SHOP_CARD_H);
  frame(img, PALETTE.goldDark);
  const reached = meta.bestReached > 0 ? FLOORS[meta.bestReached - 1]!.name : 'NONE YET';
  const rows: [string, string][] = [
    ['YOUR CLIMB', PALETTE.warm],
    [`FURTHEST: ${reached}`, PALETTE.cream],
    [`MOST CLEARED: ${meta.bestFloor} OF ${FLOORS.length}`, PALETTE.cream],
    [`RUNS ${meta.runs}  RUNS CLEARED ${meta.clears}`, PALETTE.cream],
    ['KEPT BETWEEN RUNS', PALETTE.mute],
  ];
  rows.forEach(([text, c], i) => drawText(img, text, 6, 8 + i * 14, c));
  return img;
}
