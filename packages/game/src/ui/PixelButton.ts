// A pixel-art button drawn in code: 96×32 visible, with a hit area of at least 44×44 art px.
import Phaser from 'phaser';
import { drawText, textWidth } from '../cards/glyphs';
import { createImage, fillRect, PALETTE, type PixelImage } from '../cards/pixels';
import { addPixelTexture } from '../cards/textures';
import type { ButtonSlot } from '../view/buttons';

type ButtonState = 'up' | 'hover' | 'down';

function drawButton(w: number, h: number, label: string, primary: boolean, state: ButtonState): PixelImage {
  const img = createImage(w, h + 2);
  const fill = primary
    ? state === 'up' ? PALETTE.accent : state === 'hover' ? PALETTE.accentLight : PALETTE.accentDark
    : state === 'up' ? PALETTE.panel : state === 'hover' ? PALETTE.panelHi : PALETTE.ink;
  const border = primary ? PALETTE.warm : PALETTE.gold;
  const dy = state === 'down' ? 1 : 0;
  fillRect(img, 2, h, w - 4, 2, PALETTE.ink); // drop edge
  fillRect(img, 1, dy, w - 2, h, PALETTE.ink);
  fillRect(img, 0, dy + 1, w, h - 2, PALETTE.ink);
  fillRect(img, 2, dy + 1, w - 4, h - 2, border);
  fillRect(img, 1, dy + 2, w - 2, h - 4, border);
  fillRect(img, 2, dy + 2, w - 4, h - 4, fill);
  if (state !== 'down') fillRect(img, 3, dy + 3, w - 6, 1, primary ? PALETTE.accentLight : PALETTE.panelHi);
  const tx = Math.floor((w - textWidth(label)) / 2);
  const ty = dy + Math.floor((h - 7) / 2);
  drawText(img, label, tx + 1, ty + 1, PALETTE.ink);
  drawText(img, label, tx, ty, primary ? PALETTE.cream : PALETTE.warm);
  return img;
}

export class PixelButton extends Phaser.GameObjects.Container {
  private readonly image: Phaser.GameObjects.Image;
  private readonly keys: Record<ButtonState, string>;
  private pressed = false;

  constructor(scene: Phaser.Scene, slot: ButtonSlot, primary: boolean, onClick: () => void) {
    // Phaser hit-tests a Container around its centre (it adds displayOrigin = size / 2 to the
    // local point), so the container sits at the hit-area centre and children are offset from it.
    const cx = slot.hit.x + slot.hit.w / 2;
    const cy = slot.hit.y + slot.hit.h / 2;
    super(scene, cx, cy);
    const { w, h } = slot.visible;
    const id = `btn-${slot.label}-${primary ? 'p' : 's'}`;
    this.keys = {
      up: addPixelTexture(scene, `${id}-up`, drawButton(w, h, slot.label, primary, 'up')),
      hover: addPixelTexture(scene, `${id}-hover`, drawButton(w, h, slot.label, primary, 'hover')),
      down: addPixelTexture(scene, `${id}-down`, drawButton(w, h, slot.label, primary, 'down')),
    };
    this.image = scene.add.image(slot.visible.x - cx, slot.visible.y - cy, this.keys.up).setOrigin(0, 0);
    this.add(this.image);
    this.setSize(slot.hit.w, slot.hit.h);
    this.setInteractive(new Phaser.Geom.Rectangle(0, 0, slot.hit.w, slot.hit.h), Phaser.Geom.Rectangle.Contains);
    this.setName(slot.label);
    this.on('pointerover', () => this.show(this.pressed ? 'down' : 'hover'));
    this.on('pointerout', () => {
      this.pressed = false;
      this.show('up');
    });
    this.on('pointerdown', () => {
      this.pressed = true;
      this.show('down');
    });
    this.on('pointerup', () => {
      const fire = this.pressed;
      this.pressed = false;
      this.show('hover');
      if (fire) onClick();
    });
    scene.add.existing(this);
  }

  private show(state: ButtonState): void {
    this.image.setTexture(this.keys[state]);
  }
}
