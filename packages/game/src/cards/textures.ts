// Phaser adapter: copy a pure PixelImage into a canvas texture (nearest-filtered via pixelArt).
import type Phaser from 'phaser';
import type { Card } from '@railbird/core/src/cards';
import { CARD_H, CARD_W, drawBack, drawFace, drawFoldedBack, drawFoldedFace, drawWinOutline } from './cardArt';
import { createImage, fillRect, PALETTE, setPixel, type PixelImage } from './pixels';

export function addPixelTexture(scene: Phaser.Scene, key: string, img: PixelImage): string {
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, img.w, img.h);
  if (!tex) throw new Error(`could not create texture ${key}`);
  const ctx = tex.getContext();
  const data = ctx.createImageData(img.w, img.h);
  data.data.set(img.data);
  ctx.putImageData(data, 0, 0);
  tex.refresh();
  return key;
}

export const BACK_KEY = 'card-back';
export const SHADOW_KEY = 'card-shadow';
export const faceKey = (card: Card) => `card-${card}`;
export const FOLDED_BACK_KEY = 'card-back-folded';
export const WIN_KEY = 'card-win-outline';
export const foldedFaceKey = (card: Card) => `card-${card}-folded`;

/** The card silhouette in ink, used as the drop shadow (alpha set on the Image). */
export function drawShadow(): PixelImage {
  const img = createImage(CARD_W, CARD_H);
  fillRect(img, 2, 0, CARD_W - 4, CARD_H, PALETTE.ink);
  fillRect(img, 0, 2, CARD_W, CARD_H - 4, PALETTE.ink);
  for (const [x, y] of [[1, 1], [CARD_W - 2, 1], [1, CARD_H - 2], [CARD_W - 2, CARD_H - 2]] as const) setPixel(img, x, y, PALETTE.ink);
  return img;
}

export function ensureCardTextures(scene: Phaser.Scene, cards: readonly Card[]): void {
  addPixelTexture(scene, BACK_KEY, drawBack());
  addPixelTexture(scene, SHADOW_KEY, drawShadow());
  addPixelTexture(scene, FOLDED_BACK_KEY, drawFoldedBack());
  addPixelTexture(scene, WIN_KEY, drawWinOutline());
  for (const c of cards) {
    addPixelTexture(scene, faceKey(c), drawFace(c));
    addPixelTexture(scene, foldedFaceKey(c), drawFoldedFace(c));
  }
}
