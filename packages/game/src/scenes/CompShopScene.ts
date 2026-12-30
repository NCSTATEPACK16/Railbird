// The Comp Shop (brief §6): before each Climb floor, spend comps on power-ups that change payouts only
// and last one floor. Artie gives each item's honest value in this game. The run is pure
// (src/climb/climb.ts) and passes to the floor through the registry ('climbRun').
import Phaser from 'phaser';
import { MODIFIER_IDS, type ModifierId } from '@railbird/core';
import { addBust, loadBust } from '../art/bustSprite';
import { textWidth } from '../cards/glyphs';
import { PALETTE } from '../cards/pixels';
import { addPixelTexture } from '../cards/textures';
import { buy, canBuy, enterFloor, floorOf, nextRun, PRICES, type ClimbRun } from '../climb/climb';
import { drawMetaCard, drawShopBackdrop, drawShopCard, type ShopCardState } from '../climb/climbArt';
import { loadMeta, type ClimbMeta } from '../climb/meta';
import { CLIMB_MISC, VALUE_LINES } from '../climb/climbLines';
import { bubbleLines } from '../coach/bubble';
import { formatChips } from '../heat/shareCard';
import { drawBubble, drawNameTag } from '../table/coachArt';
import type { ShopSnapshot } from '../testHooks';
import { PixelButton } from '../ui/PixelButton';
import { PixelText } from '../ui/PixelText';
import type { ButtonSlot } from '../view/buttons';
import { bubbleRect, bustRect, coachButtons, hudAnchors } from '../view/coachLayout';
import { safeRect, type Insets, type View } from '../view/scaling';
import { buySlots, shopCards } from '../view/shopLayout';
import { SPOTS } from '../view/spots';
import type { ClimbOptions } from './ClimbScene';
import { modeMenu, type MenuDef } from './modes';

const SHOP_ICON_KEYS: Record<ModifierId, { key: string; path: string }> = {
  dealerStumbles: { key: 'shop-icon-stumbles', path: 'assets/props/icon_stumbles.png' },
  insurance4x: { key: 'shop-icon-insurance', path: 'assets/props/icon_insurance.png' },
  hotTrips: { key: 'shop-icon-hot-trips', path: 'assets/props/icon_hot_trips.png' },
  peek: { key: 'shop-icon-peek', path: 'assets/props/icon_peek.png' },
  whisper: { key: 'shop-icon-whisper', path: 'assets/props/icon_whisper.png' },
};

const BUY_LABEL: Record<ModifierId, string> = {
  dealerStumbles: 'BUY STUMBLES',
  insurance4x: 'BUY INSURANCE',
  hotTrips: 'BUY HOT TRIPS',
  peek: 'BUY PEEK',
  whisper: 'BUY WHISPER',
};

export class CompShopScene extends Phaser.Scene {
  private run!: ClimbRun;
  private meta!: ClimbMeta;
  private cardImages: Phaser.GameObjects.Image[] = [];
  private buyButtons: PixelButton[] = [];
  private column: PixelButton[] = [];
  private columnDefs: MenuDef[] = [];
  private menuOpen = false;
  private bubble!: Phaser.GameObjects.Image;
  private bubbleText: string[] = [];
  private hud!: { title: PixelText; floor: PixelText; comps: PixelText; chips: PixelText };

  constructor() {
    super('CompShop');
  }

  preload(): void {
    loadBust(this, 'artie');
    for (const { key, path } of Object.values(SHOP_ICON_KEYS)) {
      if (!this.textures.exists(key)) this.load.image(key, path);
    }
  }

  create(): void {
    const opts = this.registry.get('climbOptions') as ClimbOptions;
    const saved = this.registry.get('climbRun') as ClimbRun | undefined;
    // A run in the shop carries on; anything else (none yet, a finished run) starts a new one.
    this.run = nextRun(saved, opts.seed);
    this.registry.set('climbRun', this.run);
    this.meta = loadMeta(opts.store);
    this.menuOpen = false;
    this.column = [];
    this.buyButtons = [];

    this.add.image(0, 0, addPixelTexture(this, 'shop-backdrop', drawShopBackdrop())).setOrigin(0, 0);
    const cards = shopCards();
    this.cardImages = MODIFIER_IDS.map((_, i) => this.add.image(cards[i]!.x, cards[i]!.y, '__DEFAULT').setOrigin(0, 0));
    MODIFIER_IDS.forEach((id, i) => {
      const iconKey = SHOP_ICON_KEYS[id].key;
      if (this.textures.exists(iconKey)) {
        this.add.image(cards[i]!.x + 6, cards[i]!.y + 6, iconKey).setOrigin(0, 0).setDepth(2);
      }
    });
    const metaSlot = cards[MODIFIER_IDS.length]!;
    const m = this.meta;
    const metaKey = `shop-meta-${m.bestFloor}-${m.bestReached}-${m.runs}-${m.clears}`;
    this.add.image(metaSlot.x, metaSlot.y, addPixelTexture(this, metaKey, drawMetaCard(m))).setOrigin(0, 0);
    const artie = bustRect(SPOTS.anchors.artieBust, SPOTS);
    addBust(this, artie.x, artie.y, 'artie', 'advise', !opts.still);
    const tag = drawNameTag('ARTIE', PALETTE.gold);
    this.add.image(artie.x + Math.floor((96 - tag.w) / 2), artie.y + 85, addPixelTexture(this, 'tag-ARTIE-shop', tag)).setOrigin(0, 0);
    this.bubble = this.add.image(0, 0, '__DEFAULT').setOrigin(0, 0);
    this.hud = {
      title: new PixelText(this, 0, 0, 'shop-hud-title', 10),
      floor: new PixelText(this, 0, 0, 'shop-hud-floor', 26),
      comps: new PixelText(this, 0, 0, 'shop-hud-comps', 16),
      chips: new PixelText(this, 0, 0, 'shop-hud-chips', 16),
    };
    this.hud.title.setText('COMP SHOP');

    this.buyButtons = buySlots(MODIFIER_IDS.map((id) => BUY_LABEL[id])).map(
      (slot, i) => new PixelButton(this, slot, false, () => this.tryBuy(MODIFIER_IDS[i]!)),
    );

    this.applyView();
    const onView = () => this.applyView();
    this.registry.events.on('changedata-view', onView);
    this.registry.events.on('changedata-insets', onView);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.registry.events.off('changedata-view', onView);
      this.registry.events.off('changedata-insets', onView);
      delete window.__shop;
    });

    const f = floorOf(this.run);
    this.say(`${CLIMB_MISC.shop(f.name, this.run.comps)}`);
    this.refresh();
    this.installHooks();
  }

  // ---------------------------------------------------------------- state

  private itemState(id: ModifierId): ShopCardState {
    if (this.run.bought.includes(id)) return 'owned';
    return canBuy(this.run, id) ? 'buy' : 'short';
  }

  private tryBuy(id: ModifierId): void {
    const state = this.itemState(id);
    if (state === 'owned') this.say(CLIMB_MISC.owned);
    else if (state === 'short') this.say(CLIMB_MISC.short(PRICES[id] - this.run.comps));
    else {
      this.run = buy(this.run, id);
      this.registry.set('climbRun', this.run);
      this.say(VALUE_LINES[id]);
    }
    this.refresh();
  }

  private toFloor(): void {
    this.registry.set('climbRun', enterFloor(this.run));
    this.scene.start('Climb');
  }

  private refresh(): void {
    MODIFIER_IDS.forEach((id, i) => {
      const state = this.itemState(id);
      this.cardImages[i]!.setTexture(addPixelTexture(this, `shop-card-${id}-${state}`, drawShopCard(id, PRICES[id], state)));
      this.buyButtons[i]!.setLabel(state === 'owned' ? 'OWNED' : BUY_LABEL[id], state === 'buy');
    });
    this.setColumn(
      this.menuOpen
        ? modeMenu(this, 'Climb', () => this.openMenu(false))
        : [
            { label: 'TO THE FLOOR', primary: true, act: () => this.toFloor() },
            { label: 'MODES', primary: false, act: () => this.openMenu(true) },
          ],
    );
    this.refreshHud();
  }

  private openMenu(open: boolean): void {
    this.menuOpen = open;
    this.refresh();
  }

  private setColumn(defs: MenuDef[]): void {
    this.columnDefs = defs;
    const slots = coachButtons(defs.map((d) => d.label), SPOTS);
    if (this.column.length === defs.length) {
      defs.forEach((d, i) => this.column[i]!.setLabel(d.label, d.primary));
      return;
    }
    for (const b of this.column) b.destroy();
    this.column = slots.map((slot, i) => new PixelButton(this, slot, defs[i]!.primary, () => this.columnDefs[i]?.act()));
  }

  private say(text: string): void {
    const lines = bubbleLines(text);
    this.bubbleText = lines;
    const r = bubbleRect(lines.length);
    this.bubble.setTexture(addPixelTexture(this, `bubble:${lines.join('|')}`, drawBubble(lines))).setPosition(r.x, r.y);
  }

  // ---------------------------------------------------------------- view and HUD

  private view(): View {
    return this.registry.get('view') as View;
  }

  private applyView(): void {
    const v = this.view();
    const cam = this.cameras.main;
    cam.setSize(v.canvasW, v.canvasH);
    cam.setZoom(v.k);
    cam.centerOn(v.offX + v.gameW / 2, v.gameH / 2);
    this.refreshHud();
  }

  private refreshHud(): void {
    if (!this.hud) return;
    const insets = (this.registry.get('insets') as Insets | undefined) ?? { left: 0, right: 0, top: 0, bottom: 0 };
    const a = hudAnchors(safeRect(this.view(), insets), SPOTS);
    const f = floorOf(this.run);
    const comps = `COMPS ${this.run.comps}`;
    const chips = `CHIPS ${formatChips(this.run.session.bank)}`;
    this.hud.floor.setText(`NEXT: FLOOR ${this.run.floor + 1} ${f.name}`);
    this.hud.comps.setText(comps);
    this.hud.chips.setText(chips);
    this.hud.title.setPosition(a.left - 2, a.top - 2);
    this.hud.floor.setPosition(a.left - 2, a.top + 9);
    this.hud.comps.setPosition(a.right + 2 - (textWidth(comps) + 4), a.top - 2);
    this.hud.chips.setPosition(a.right + 2 - (textWidth(chips) + 4), a.top + 9);
  }

  // ---------------------------------------------------------------- hooks

  private slots(): ButtonSlot[] {
    const buys = buySlots(this.buyButtons.map((b) => b.name));
    return [...buys, ...coachButtons(this.columnDefs.map((d) => d.label), SPOTS)];
  }

  private installHooks(): void {
    window.__shop = {
      ready: true,
      view: () => this.view(),
      buttons: () => this.slots(),
      state: (): ShopSnapshot => ({
        comps: this.run.comps,
        chips: this.run.session.bank,
        floor: floorOf(this.run).name,
        items: MODIFIER_IDS.map((id) => ({ id, price: PRICES[id], state: this.itemState(id) })),
        floorIndex: this.run.floor,
        meta: { ...this.meta, unlocks: [...this.meta.unlocks] },
        bubble: [...this.bubbleText],
        labels: this.slots().map((s) => s.label),
      }),
      press: (label) => {
        const i = MODIFIER_IDS.findIndex((id) => BUY_LABEL[id] === label);
        if (i >= 0) {
          this.tryBuy(MODIFIER_IDS[i]!);
          return true;
        }
        const def = this.columnDefs.find((d) => d.label === label);
        if (!def) return false;
        def.act();
        return true;
      },
    };
  }
}
