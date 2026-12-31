// Shared base for the menu screens (Title, Settings, Results): the PLAN §3 camera, a felt backdrop inside
// the 640 core, pixel-text helpers, buttons, and the window.__menu hook for the e2e suite.
import Phaser from 'phaser';
import { createImage, fillRect, setPixel, type Colour, type PixelImage } from '../cards/pixels';
import { addPixelTexture } from '../cards/textures';
import type { MenuSnapshot } from '../testHooks';
import { UI } from '../ui/colours';
import { CENTRE_X } from '../ui/menuLayout';
import { PixelButton } from '../ui/PixelButton';
import { textImage, uiTextWidth } from '../ui/uiText';
import type { ButtonSlot } from '../view/buttons';
import type { View } from '../view/scaling';

export interface MenuDef {
  label: string;
  primary: boolean;
  act: () => void;
}

const BG_KEY = 'menu-backdrop';

/** Felt inside the core with a wood rail and a soft lamp pool at the top; ink beyond (PLAN §3 letterbox). */
function drawBackdrop(): PixelImage {
  const img = createImage(960, 360);
  fillRect(img, 0, 0, 960, 360, UI.backdrop);
  const x0 = 168;
  const w = 624;
  fillRect(img, x0, 6, w, 348, UI.railDark);
  fillRect(img, x0 + 2, 8, w - 4, 344, UI.rail);
  fillRect(img, x0 + 2, 8, w - 4, 1, UI.railLight);
  fillRect(img, x0 + 8, 14, w - 16, 332, UI.felt);
  // Lamp pool: concentric ellipses of lighter felt, dithered at the edge.
  const cx = 480;
  const cy = 70;
  for (let y = 14; y < 346; y++) {
    for (let x = x0 + 8; x < x0 + w - 8; x++) {
      const d = ((x - cx) / 230) ** 2 + ((y - cy) / 120) ** 2;
      if (d < 0.55) setPixel(img, x, y, UI.feltLit);
      else if (d < 1 && (x + y) % 2 === 0) setPixel(img, x, y, UI.feltLit);
      else if (d < 1.4 && (x + y) % 4 === 0) setPixel(img, x, y, UI.feltLit);
    }
  }
  return img;
}

export abstract class MenuScene extends Phaser.Scene {
  protected defs: MenuDef[] = [];
  protected slots: ButtonSlot[] = [];
  protected buttons: PixelButton[] = [];
  private texts: Phaser.GameObjects.Image[] = [];
  private shown: string[] = [];

  /** The slots for these labels (each screen has its own layout). */
  protected abstract layout(labels: string[]): ButtonSlot[];
  protected abstract build(): void;

  protected snapshotExtra(): Partial<MenuSnapshot> {
    return {};
  }

  protected addBackdrop(): void {
    this.add.image(0, 0, addPixelTexture(this, BG_KEY, drawBackdrop())).setOrigin(0, 0);
  }

  create(): void {
    this.defs = [];
    this.slots = [];
    this.buttons = [];
    this.texts = [];
    this.shown = [];
    this.addBackdrop();
    this.applyView();
    const onView = () => this.applyView();
    this.registry.events.on('changedata-view', onView);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.registry.events.off('changedata-view', onView);
      delete window.__menu;
    });
    this.build();
    window.__menu = {
      ready: true,
      scene: this.scene.key,
      view: () => this.view(),
      buttons: () => this.slots,
      press: (label) => {
        const d = this.defs.find((x) => x.label === label);
        if (!d) return false;
        d.act();
        return true;
      },
      state: () => ({ scene: this.scene.key, labels: this.defs.map((d) => d.label), lines: [...this.shown], ...this.snapshotExtra() }),
    };
  }

  protected view(): View {
    return this.registry.get('view') as View;
  }

  private applyView(): void {
    const v = this.view();
    const cam = this.cameras.main;
    cam.setSize(v.canvasW, v.canvasH);
    cam.setZoom(v.k);
    cam.centerOn(v.offX + v.gameW / 2, v.gameH / 2);
  }

  // ---------------------------------------------------------------- text

  /** Draws lines at (x, y); `align: 'centre'` centres each block on x. Returns the image. */
  protected text(lines: readonly string[], x: number, y: number, colour: Colour, opts: { scale?: number; centre?: boolean; shadow?: Colour | undefined } = {}): Phaser.GameObjects.Image {
    const scale = opts.scale ?? 1;
    const img = textImage(lines, colour, scale, opts.shadow);
    const key = `ui:${scale}:${colour}:${opts.shadow ?? ''}:${lines.join('|')}`;
    const left = opts.centre ? Math.round(x - Math.max(...lines.map((l) => uiTextWidth(l, scale))) / 2) : x;
    const im = this.add.image(left, y, addPixelTexture(this, key, img)).setOrigin(0, 0);
    this.texts.push(im);
    this.shown.push(...lines);
    return im;
  }

  protected centredText(lines: readonly string[], y: number, colour: Colour, scale = 1, shadow?: Colour): Phaser.GameObjects.Image {
    return this.text(lines, CENTRE_X, y, colour, { scale, centre: true, shadow });
  }

  protected clearTexts(): void {
    for (const t of this.texts) t.destroy();
    this.texts = [];
    this.shown = [];
  }

  // ---------------------------------------------------------------- buttons

  /**
   * Rebuilds the buttons. A brand-new button is hit-tested from the next frame on, so a tap in the same
   * frame is dropped; screens that change labels often use relabel() instead.
   */
  protected setButtons(defs: MenuDef[]): void {
    for (const b of this.buttons) b.destroy();
    this.defs = defs;
    this.slots = defs.length ? this.layout(defs.map((d) => d.label)) : [];
    this.buttons = this.slots.map((slot, i) => new PixelButton(this, slot, defs[i]!.primary, () => this.defs[i]?.act()));
  }

  /** Relabels in place when the labels change but the count doesn't (keeps them tappable this frame). */
  protected relabel(defs: MenuDef[]): void {
    if (defs.length !== this.buttons.length) {
      this.setButtons(defs);
      return;
    }
    const old = this.defs;
    this.defs = defs;
    this.slots = this.layout(defs.map((d) => d.label));
    defs.forEach((d, i) => {
      if (d.label !== old[i]?.label || d.primary !== old[i]?.primary) this.buttons[i]!.setLabel(d.label, d.primary);
    });
  }
}
