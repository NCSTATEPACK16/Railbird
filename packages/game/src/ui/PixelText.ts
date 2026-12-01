// A single-line pixel-font label that redraws into one fixed-size canvas texture (no leaks on update).
import Phaser from 'phaser';
import { drawText, textWidth } from '../cards/glyphs';
import { createImage, fillRect, PALETTE, type Colour } from '../cards/pixels';

export class PixelText extends Phaser.GameObjects.Image {
  private readonly tex: Phaser.Textures.CanvasTexture;
  private current = '';

  constructor(scene: Phaser.Scene, x: number, y: number, key: string, maxChars: number, private readonly colour: Colour = PALETTE.warm) {
    const w = maxChars * 6 + 3;
    // Texture keys belong to the game, so reuse one left by an earlier run of the scene.
    const existing = scene.textures.exists(key) ? scene.textures.get(key) : null;
    const tex = existing instanceof Phaser.Textures.CanvasTexture ? existing : scene.textures.createCanvas(key, w, 11);
    if (!tex) throw new Error(`could not create ${key}`);
    super(scene, x, y, key);
    this.tex = tex;
    this.setOrigin(0, 0);
    scene.add.existing(this);
  }

  setText(text: string): this {
    if (text === this.current) return this;
    this.current = text;
    const { width, height } = this.tex;
    const img = createImage(width, height);
    const w = Math.min(width, textWidth(text) + 4);
    fillRect(img, 0, 0, w, height, PALETTE.ink);
    drawText(img, text, 2, 2, this.colour);
    const ctx = this.tex.getContext();
    const data = ctx.createImageData(width, height);
    data.data.set(img.data);
    ctx.putImageData(data, 0, 0);
    this.tex.refresh();
    return this;
  }
}
