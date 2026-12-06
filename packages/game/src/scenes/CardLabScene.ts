// CardLab: check how cards look and move at the real scale, on a real screen (brief §7b, PLAN §9 S4).
import Phaser from 'phaser';
import { FULL_DECK, type Card } from '@railbird/core/src/cards';
import { mulberry32, shuffledDeck, shuffleWith } from '@railbird/core/src/rng';
import { CardView } from '../cards/CardView';
import { addPixelTexture, ensureCardTextures } from '../cards/textures';
import { cardFeel } from '../cards/cardFeel.config';
import { drawTable } from '../table/tableArt';
import { glintSequence, propAtlas, propPlacement } from '../art/props';
import { PixelButton } from '../ui/PixelButton';
import { PixelText } from '../ui/PixelText';
import { buttonLayout, type ButtonSlot } from '../view/buttons';
import { safeRect, type Insets, type Point, type View } from '../view/scaling';
import { cardRestPositions, shoePoint, SPOTS } from '../view/spots';
import { BUTTONS, type ButtonLabel } from '../testHooks';

export interface LabOptions {
  seed: number;
  /** Idle sway off: for reduced motion and deterministic screenshots. */
  still: boolean;
}

export class CardLabScene extends Phaser.Scene {
  private cards: CardView[] = [];
  private deck: Card[] = [];
  private deals = 0;
  private stage = 0;
  private rng: () => number = Math.random;
  private hud!: PixelText;
  private grabbed: { card: CardView; dx: number; dy: number } | null = null;
  private hovered: CardView | null = null;
  private slots: ButtonSlot[] = [];
  private opts!: LabOptions;

  constructor() {
    super('CardLab');
  }

  preload(): void {
    const a = propAtlas('prop_watch');
    if (!this.textures.exists(a.key)) this.load.atlas(a.key, a.png, a.json);
  }

  create(): void {
    this.opts = this.registry.get('labOptions') as LabOptions;
    this.rng = mulberry32(this.opts.seed);
    ensureCardTextures(this, FULL_DECK);
    this.add.image(0, 0, addPixelTexture(this, 'table', drawTable(SPOTS))).setOrigin(0, 0);
    this.addWatchProp();

    const rest = cardRestPositions(SPOTS);
    const homes = [rest.player[0]!, rest.dealer[0]!, rest.player[1]!, rest.dealer[1]!, ...rest.board];
    this.cards = homes.map((p) => new CardView(this, 0, p, { sway: !this.opts.still, rng: this.rng }));

    this.slots = buttonLayout(BUTTONS, SPOTS);
    const actions: Record<ButtonLabel, () => void> = {
      DEAL: () => void this.deal(),
      FLIP: () => this.flipNext(),
      SLIDE: () => this.slide(),
      'WIN POP': () => this.winPop(),
      FOLD: () => this.fold(),
      RESET: () => this.reset(),
    };
    this.slots.forEach((slot, i) => new PixelButton(this, slot, i === 0, actions[slot.label as ButtonLabel]));

    this.hud = new PixelText(this, 0, 0, 'hud', 48);
    this.applyView();
    this.registry.events.on('changedata-view', () => this.applyView());
    this.registry.events.on('changedata-insets', () => this.applyView());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.registry.events.off('changedata-view');
      this.registry.events.off('changedata-insets');
    });

    this.setupPointer();
    this.reset();

    window.__cardlab = {
      ready: true,
      view: () => this.view(),
      buttons: () => this.slots,
      busy: () => this.cards.some((c) => c.busy()),
      cards: () =>
        this.cards.map((c) => ({
          card: c.card, x: c.x, y: c.y, faceUp: c.faceUp, visible: c.visible, scaleX: c.artScaleX, rotation: c.rotation,
        })),
      press: (label) => actions[label](),
      fps: () => this.game.loop.actualFps,
    };
  }

  /** The Blender pilot prop (v2 knick-knack): a gold watch on a plate, glinting now and then. */
  private addWatchProp(): void {
    const a = propAtlas('prop_watch');
    const p = propPlacement('prop_watch');
    const sprite = this.add.sprite(p.x, p.y, a.key, 'prop_watch_0').setOrigin(0, 0);
    if (this.opts.still) return;
    if (!this.anims.exists('prop_watch_glint')) {
      this.anims.create({
        key: 'prop_watch_glint',
        frames: glintSequence('prop_watch').map((frame) => ({ key: a.key, frame })),
        frameRate: 12,
        repeat: -1,
        repeatDelay: 2400,
      });
    }
    sprite.play('prop_watch_glint');
  }

  private view(): View {
    return this.registry.get('view') as View;
  }

  /** Integer camera zoom k, centred so world x [offX, offX + gameW) fills the canvas. */
  private applyView(): void {
    const v = this.view();
    const cam = this.cameras.main;
    cam.setSize(v.canvasW, v.canvasH);
    cam.setZoom(v.k);
    cam.centerOn(v.offX + v.gameW / 2, v.gameH / 2);
    const safe = safeRect(v, (this.registry.get('insets') as Insets | undefined) ?? { left: 0, right: 0, top: 0, bottom: 0 });
    this.hud.setPosition(safe.x + 4, safe.y + 4);
    this.updateHud();
  }

  private updateHud(): void {
    const v = this.view();
    const fps = Math.round(this.game.loop.actualFps);
    this.hud.setText(`CARDLAB  K=${v.k}  ${v.gameW}×${v.gameH}  DPR ${v.dpr}  ${fps} FPS`);
  }

  private setupPointer(): void {
    const world = (p: Phaser.Input.Pointer): Point => ({ x: p.worldX, y: p.worldY });
    // Topmost by display depth (grab and deal reorder the display list, not this.cards).
    const topCardAt = (pt: Point) =>
      this.cards
        .filter((c) => c.contains(pt) && !c.folded)
        .sort((a, b) => this.children.getIndex(b) - this.children.getIndex(a))[0] ?? null;

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const pt = world(p);
      if (this.grabbed) {
        this.grabbed.card.dragTo({ x: pt.x - this.grabbed.dx, y: pt.y - this.grabbed.dy });
        this.grabbed.card.pointAt(pt);
        return;
      }
      if (p.wasTouch) return;
      const over = topCardAt(pt);
      if (over !== this.hovered) {
        this.hovered?.setHover(false);
        over?.setHover(true);
        this.hovered = over;
      }
      over?.pointAt(pt);
    });

    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length) return; // a button
      const pt = world(p);
      const card = topCardAt(pt);
      if (!card || card.mode !== 'spring') return;
      this.grabbed = { card, dx: pt.x - card.x, dy: pt.y - card.y };
      this.children.bringToTop(card);
      card.pointAt(pt);
      card.setHover(true);
    });

    const drop = () => {
      if (!this.grabbed) return;
      const { card } = this.grabbed;
      this.grabbed = null;
      card.release();
      if (card !== this.hovered) card.setHover(false);
    };
    this.input.on('pointerup', drop);
    this.input.on('pointerupoutside', drop);
  }

  private reset(): void {
    this.grabbed = null;
    this.hovered = null;
    this.stage = 0;
    const shoe = shoePoint(SPOTS);
    for (const c of this.cards) c.park(shoe);
  }

  /** Deal order as at the table: player, dealer, player, dealer, then the five board cards. */
  private async deal(): Promise<void> {
    this.reset();
    this.deck = shuffledDeck(this.opts.seed + this.deals++);
    const rest = cardRestPositions(SPOTS);
    const homes = [rest.player[0]!, rest.dealer[0]!, rest.player[1]!, rest.dealer[1]!, ...rest.board];
    const shoe = shoePoint(SPOTS);
    const { staggerMs } = cardFeel.deal;
    const landings = this.cards.map((c, i) => {
      c.setCard(this.deck[i]!);
      this.children.bringToTop(c);
      return c.deal(shoe, homes[i]!, i * staggerMs);
    });
    await Promise.all(landings);
    await Promise.all([this.cards[0]!.flip(0), this.cards[2]!.flip(cardFeel.winPop.staggerMs)]);
  }

  /** Flop, then turn and river, then the dealer's cards, then everything back face down. */
  private flipNext(): void {
    const groups = [[4, 5, 6], [7, 8], [1, 3]];
    const group = groups[this.stage];
    const targets = group ? group.map((i) => this.cards[i]!) : this.cards.filter((c) => c.faceUp);
    // Only advance when the whole group can flip now (not before DEAL, not mid-deal or mid-flip).
    if (targets.length === 0 || !targets.every((c) => c.canFlip())) return;
    targets.forEach((c, n) => void c.flip(n * cardFeel.winPop.staggerMs));
    this.stage = group ? this.stage + 1 : 0;
  }

  /** Shuffle the board cards between their spots, so they spring across each other. */
  private slide(): void {
    const board = this.cards.slice(4);
    const spots = board.map((c) => c.rest);
    const identity = spots.map((_, i) => i);
    let order = identity;
    while (order.every((v, i) => v === i)) order = shuffleWith(identity, this.rng);
    board.forEach((c, i) => c.slideTo(spots[order[i]!]!));
  }

  private winPop(): void {
    const scoring = [this.cards[0]!, this.cards[2]!, ...this.cards.slice(4)].filter((c) => c.faceUp && !c.folded);
    scoring.forEach((c, i) => c.winPop(i * cardFeel.winPop.staggerMs, this.rng));
  }

  private fold(): void {
    for (const c of [this.cards[0]!, this.cards[2]!]) if (c.mode === 'spring') c.fold();
  }

  private hudTimer = 0;

  update(_time: number, delta: number): void {
    for (const c of this.cards) c.step(delta);
    this.hudTimer += delta;
    if (this.hudTimer > 500) {
      this.hudTimer = 0;
      this.updateHud();
    }
  }
}
