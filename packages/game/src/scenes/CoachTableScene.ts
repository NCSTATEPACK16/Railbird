// Coach Table (PLAN §9 S5): a full hand against Dolly, with Artie coaching each decision.
// The rules, payouts and advice come from @railbird/core through src/coach/session.ts; this scene
// only animates the session and draws it.
import Phaser from 'phaser';
import { CATEGORY_NAMES, FULL_DECK, visibleBoard, type Settlement } from '@railbird/core';
import { dealerPoseFor, type DealerPose, type SpriteBust } from '../art/busts';
import { addBust, loadBust, setBustPose } from '../art/bustSprite';
import { CardView } from '../cards/CardView';
import { cardFeel } from '../cards/cardFeel.config';
import { textWidth } from '../cards/glyphs';
import { createImage, PALETTE, type Colour } from '../cards/pixels';
import { addPixelTexture, ensureCardTextures } from '../cards/textures';
import { bubbleLines } from '../coach/bubble';
import { EvClient } from '../coach/evClient';
import { autoHintLine, hintLine, MISC, promptLine, reactionLine, resultLine } from '../coach/lines';
import {
  advance,
  ask,
  canStartHand,
  cleanHand,
  decide,
  decision,
  newSession,
  setEv,
  startHand,
  UNIT,
  type CallResult,
  type Choice,
  type Session,
} from '../coach/session';
import { drawBettingRings, drawCardMarks, drawTable } from '../table/tableArt';
import {
  drawBubble,
  drawNameTag,
  drawChipStack,
  drawFeltPrint,
  drawHeatBar,
  drawPanel,
  HEAT_SEGMENTS,
  MAX_STACK,
  type Pose,
} from '../table/coachArt';
import type { CoachSnapshot } from '../testHooks';
import type { PixelImage } from '../cards/pixels';
import { modeMenu, type ModeKey } from './modes';
import { PixelButton } from '../ui/PixelButton';
import { PixelText } from '../ui/PixelText';
import { MIN_HIT, type ButtonSlot } from '../view/buttons';
import { bubbleRect, bustRect, coachButtons, hudAnchors } from '../view/coachLayout';
import { safeRect, type Insets, type View } from '../view/scaling';
import { cardRestPositions, shoePoint, SPOTS, type Point, type SpotName } from '../view/spots';
import { emitSfx, emitVoice, setHotStreak } from '../audio/bus';
import { emptyLog, fillCost, handReceipt, logCall, logHand, receiptLines, summarize, type ReceiptKind, type SessionLog } from '../coach/summary';
import { xray, xrayLines, type XRay } from '../coach/xray';
import { drawXrayTint, xrayBox } from '../coach/xrayArt';
import { TOUR_STEPS, tourLabels, tourRect } from '../coach/tour';
import { loadProfile, saveProfile } from '../save/profile';
import { motionSpeed, type Settings } from '../save/settings';
import { appSettings, appStore } from './app';

export interface CoachOptions {
  seed: number;
  /** Idle sway off: for reduced motion and deterministic screenshots. */
  still: boolean;
}

export interface ButtonDef {
  label: string;
  primary: boolean;
  act: () => void;
}

export const CHOICE_LABELS: Record<Choice, string> = {
  bet4x: 'BET 4X',
  bet2x: 'BET 2X',
  bet1x: 'BET 1X',
  check: 'CHECK',
  fold: 'FOLD',
};

const CHIP_COLOURS: Record<SpotName, Colour> = {
  ante: PALETTE.red,
  blind: PALETTE.red,
  trips: PALETTE.navy,
  play: PALETTE.accent,
};

// Result labels: right of the dealer's cards (below the shoe), and left of the player's cards.
const DEALER_LABEL_X = 541;
const DEALER_LABEL_Y = 148;
const PLAYER_LABEL_RIGHT = 306;
const PLAYER_LABEL_Y = 282;
// X-Ray's EV panel, right of the Play spot and under Artie's bubble; the mistake receipt, top left over the felt print.
const XRAY_PANEL_X = 514;
const XRAY_PANEL_BOTTOM = 352;
const RECEIPT_X = 168;
/** Under the streak HUD (its last row ends at y 43), above the board's top edge (y 182). */
const RECEIPT_Y = 46;
const RECEIPT_COLOURS: Record<ReceiptKind, Colour> = {
  title: PALETTE.warm,
  what: PALETTE.cream,
  cost: PALETTE.accentLight,
  take: PALETTE.mute,
  total: PALETTE.warm,
};

export class CoachTableScene extends Phaser.Scene {
  protected opts!: CoachOptions;
  protected session!: Session;
  protected ev!: EvClient;
  protected trips = false;
  protected busyFlow = false;
  protected cards: CardView[] = [];
  protected buttons: PixelButton[] = [];
  protected defs: ButtonDef[] = [];
  protected slots: ButtonSlot[] = [];
  protected artie!: Phaser.GameObjects.Sprite;
  protected dealer!: Phaser.GameObjects.Sprite;
  protected dealerPose: DealerPose = 'idle';
  protected pose: Pose = 'idle';
  protected bubble!: Phaser.GameObjects.Image;
  protected bubbleText: string[] = [];
  protected stacks!: Record<SpotName, Phaser.GameObjects.Image>;
  protected labels: Phaser.GameObjects.Image[] = [];
  protected labelKeys: string[] = [];
  protected labelText: string[] = [];
  protected lastCall: CallResult | null = null;
  /** The MODES menu is showing in place of the betting buttons. */
  protected menuOpen = false;
  /** The decision id the EV worker last answered (even with no result). */
  protected evAnswered = '';
  /** The decision whose EV the buttons are waiting for (see waitForEv). */
  protected evWait: string | null = null;
  protected hud!: {
    title: PixelText;
    bar: Phaser.GameObjects.Image;
    flame?: Phaser.GameObjects.Sprite;
    chipIcon?: Phaser.GameObjects.Image;
    streak: PixelText;
    chips: PixelText;
    hand: PixelText;
    mode: PixelText;
  };
  protected readonly rng = Math.random;
  /** Every call and settled hand this session, for the Results screen. */
  protected log: SessionLog = emptyLog();
  /** Settings → deal speed and reduce motion: tweens, timers and card springs run this much faster. */
  protected speed = 1;
  /** Busts play their pose loops (Dolly's idle breathing and blink); off under reduce motion and in still scenes. */
  protected animateBusts = true;
  /** The first-run tour step showing, or null. */
  protected tourStep: number | null = null;
  protected tourBox: Phaser.GameObjects.Graphics | null = null;
  protected tourGhost: PixelText | null = null;
  /** X-Ray Felt: the spot tint and the EV panel (Coach Table only, Settings → X-RAY). */
  protected xrayTint!: Phaser.GameObjects.Image;
  protected xrayPanel!: Phaser.GameObjects.Image;
  protected xrayShown: XRay | null = null;
  /** The mistake receipt after a hand with a wrong call; one tap on it dismisses it. */
  protected receipt!: Phaser.GameObjects.Image;
  protected receiptHand: number | null = null;
  protected receiptText: string[] = [];

  constructor(key = 'CoachTable') {
    super(key);
  }

  // ---------------------------------------------------------------- mode hooks (Heat Check overrides these)

  protected options(): CoachOptions {
    return this.registry.get('coachOptions') as CoachOptions;
  }

  protected modeKey(): ModeKey {
    return 'CoachTable';
  }

  /** The mode's name in the HUD. */
  protected modeTitle(): string {
    return 'COACH TABLE';
  }

  /** Prints the felt text onto the table image. */
  protected drawFelt(table: PixelImage): void {
    drawFeltPrint(table, SPOTS);
  }

  /** Extra objects (the Pit's regulars), created after the busts and before the cards. */
  protected createExtras(): void {}

  /** Applies the player's call to the session and returns its grade. */
  protected applyChoice(choice: Choice): CallResult {
    const { session, call } = decide(this.session, choice);
    this.session = session;
    return call;
  }

  /** One CONTINUE of the hand machine. */
  protected advanceHand(): void {
    this.session = advance(this.session);
  }

  protected dealerLabelPos(): Point {
    return { x: DEALER_LABEL_X, y: DEALER_LABEL_Y };
  }

  protected initialSession(): Session {
    if (!this.keepsProgress()) return newSession({ seed: this.opts.seed });
    // Save/resume: the practice chips and best streak from the last settled hand.
    const p = loadProfile(appStore(this));
    return { ...newSession({ seed: this.opts.seed, chips: p.chips }), best: p.bestStreak };
  }

  /** Only the Coach Table itself saves chips and streaks; the other modes are per run or per shoe. */
  protected keepsProgress(): boolean {
    return this.scene.key === 'CoachTable';
  }

  /** X-Ray Felt, the auto hint and the mistake receipt are Coach Table training aids, off in the other modes. */
  protected trainingAids(): boolean {
    return this.scene.key === 'CoachTable';
  }

  /** The settings, with the training aids forced off away from the Coach Table. */
  protected aids(): Pick<Settings, 'xray' | 'autoHint'> {
    const s = appSettings(this);
    return this.trainingAids() ? { xray: s.xray, autoHint: s.autoHint } : { xray: false, autoHint: false };
  }

  protected welcomeLine(): string {
    return MISC.welcome;
  }

  protected startNextHand(): Session {
    return startHand(this.session, { trips: this.trips });
  }

  /** Artie reacts to a call. */
  protected onCall(call: CallResult): void {
    this.say(reactionLine(call), call.close ? 'advise' : call.verdict === 'right' ? 'nod' : 'wince');
    emitVoice(call.close ? 'artie_hmm' : call.verdict === 'right' ? 'artie_nice' : 'artie_tough');
  }

  protected onSettled(st: Settlement): void {
    this.showResult(st);
  }

  protected snapshotExtra(): Partial<CoachSnapshot> {
    return {};
  }

  /**
   * True to keep the choice buttons hidden until the EV for the decision has answered, so every call is
   * graded with it (close calls depend on it). Heat Check scores calls, so it waits; the Coach Table doesn't.
   */
  protected waitForEv(): boolean {
    return false;
  }

  // ---------------------------------------------------------------- scene

  /** The character sheets this scene shows (packed atlases in public/assets). */
  protected spriteBusts(): SpriteBust[] {
    return ['dolly', 'artie'];
  }

  /** Which Blender 3D-to-pixel table backdrop this scene uses. */
  protected tableBackdrop(): 'lounge' | 'atlantic_city' | 'vegas' | 'monaco' {
    return 'lounge';
  }

  preload(): void {
    for (const who of this.spriteBusts()) loadBust(this, who);
    if (!this.textures.exists('prop-shoe')) this.load.image('prop-shoe', 'assets/props/shoe.png');
    if (!this.textures.exists('prop-dealer-tray')) this.load.image('prop-dealer-tray', 'assets/props/dealer_tray.png');
    if (!this.textures.exists('hud-chips-icon')) this.load.image('hud-chips-icon', 'assets/props/hud_chips_icon.png');
    if (!this.textures.exists('hud-streak-flame')) {
      this.load.spritesheet('hud-streak-flame', 'assets/props/hud_streak_flame.png', { frameWidth: 24, frameHeight: 24 });
    }
    if (!this.textures.exists('fx-confetti')) {
      this.load.spritesheet('fx-confetti', 'assets/props/fx_confetti.png', { frameWidth: 128, frameHeight: 96 });
    }
    if (!this.textures.exists('fx-slam-ring')) {
      this.load.spritesheet('fx-slam-ring', 'assets/props/fx_slam_ring.png', { frameWidth: 64, frameHeight: 64 });
    }
    if (!this.textures.exists('fx-gold-glint')) {
      this.load.spritesheet('fx-gold-glint', 'assets/props/fx_gold_glint.png', { frameWidth: 52, frameHeight: 72 });
    }
    const bg = this.tableBackdrop();
    const bgKey = `table-backdrop-${bg}`;
    if (!this.textures.exists(bgKey)) this.load.image(bgKey, `assets/tables/table_${bg}.png`);
  }

  create(): void {
    this.opts = this.options();
    const settings = appSettings(this);
    this.speed = motionSpeed(settings);
    this.animateBusts = !this.opts.still && !settings.reduceMotion;
    this.tweens.timeScale = this.speed;
    this.time.timeScale = this.speed;
    this.log = emptyLog();
    // A restarted scene reuses this object; the old tour objects were destroyed with the old display list.
    this.tourStep = null;
    this.tourBox = null;
    this.tourGhost = null;
    this.session = this.initialSession();
    this.trips = false;
    this.busyFlow = false;
    this.buttons = [];
    this.defs = [];
    this.labels = [];
    this.labelKeys = [];
    this.labelText = [];
    this.lastCall = null;
    this.menuOpen = false;
    this.evWait = null;
    this.ev = new EvClient((res) => {
      this.evAnswered = res.id;
      if (res.ev) this.session = setEv(this.session, res.id, res.ev);
      if (res.ev) this.log = fillCost(this.log, res.id, res.ev);
      this.drawXray();
      // A flop cost that arrives after the hand settled fills in the receipt.
      if (res.ev && this.receiptHand !== null && res.id.startsWith(`${this.receiptHand}:`)) this.showReceipt(this.receiptHand);
      if (res.id === this.evWait) {
        this.evWait = null;
        this.busyFlow = false;
        this.refresh();
      }
    });
    ensureCardTextures(this, FULL_DECK);

    if (this.textures.exists('fx-slam-ring') && !this.anims.exists('fx-slam-ring-play')) {
      this.anims.create({
        key: 'fx-slam-ring-play',
        frames: this.anims.generateFrameNumbers('fx-slam-ring', { start: 0, end: 5 }),
        frameRate: 16,
        repeat: 0,
      });
    }
    if (this.textures.exists('fx-gold-glint') && !this.anims.exists('fx-gold-glint-play')) {
      this.anims.create({
        key: 'fx-gold-glint-play',
        frames: this.anims.generateFrameNumbers('fx-gold-glint', { start: 0, end: 7 }),
        frameRate: 18,
        repeat: 0,
      });
    }

    if (this.textures.exists('hud-streak-flame') && !this.anims.exists('hud-streak-flame-burn')) {
      this.anims.create({
        key: 'hud-streak-flame-burn',
        frames: this.anims.generateFrameNumbers('hud-streak-flame', { start: 0, end: 5 }),
        frameRate: 10,
        repeat: -1,
      });
    }
    if (this.textures.exists('fx-confetti') && !this.anims.exists('fx-confetti-play')) {
      this.anims.create({
        key: 'fx-confetti-play',
        frames: this.anims.generateFrameNumbers('fx-confetti', { start: 0, end: 7 }),
        frameRate: 14,
        repeat: 0,
      });
    }

    const bgKey = `table-backdrop-${this.tableBackdrop()}`;
    if (this.textures.exists(bgKey)) {
      this.add.image(0, 0, bgKey).setOrigin(0, 0);
      const overlay = createImage(SPOTS.canvas.w, SPOTS.canvas.h);
      drawBettingRings(overlay, SPOTS);
      drawCardMarks(overlay, SPOTS);
      this.drawFelt(overlay);
      this.add.image(0, 0, addPixelTexture(this, `table-overlay-${this.scene.key}-${this.feltKey()}`, overlay)).setOrigin(0, 0);
    } else {
      const table = drawTable(SPOTS);
      this.drawFelt(table);
      this.add.image(0, 0, addPixelTexture(this, `table-${this.scene.key}-${this.feltKey()}`, table)).setOrigin(0, 0);
    }
    // On the felt, under the chip stacks and the cards (both are added later).
    const box = xrayBox(SPOTS);
    this.xrayTint = this.add.image(box.x, box.y, '__DEFAULT').setOrigin(0, 0).setVisible(false);
    this.xrayShown = null;

    const dolly = bustRect(SPOTS.anchors.dealerBust, SPOTS);
    this.dealerPose = 'idle';
    this.dealer = addBust(this, dolly.x, dolly.y, 'dolly', 'idle', this.animateBusts);
    this.addNameTag('DOLLY', dolly, PALETTE.accent);
    if (this.scene.key !== 'RegularsPit' && this.textures.exists('prop-dealer-tray')) {
      this.add.image(dolly.x - 44, dolly.y + 66, 'prop-dealer-tray').setOrigin(0.5, 0.5);
    }
    const artie = bustRect(SPOTS.anchors.artieBust, SPOTS);
    this.artie = addBust(this, artie.x, artie.y, 'artie', 'idle', this.animateBusts);
    this.addNameTag('ARTIE', artie, PALETTE.gold);
    if (this.textures.exists('prop-shoe')) {
      const shoePos = shoePoint(SPOTS);
      this.add.image(shoePos.x, shoePos.y - 4, 'prop-shoe').setOrigin(0.5, 0.5);
    }
    this.createExtras();

    this.stacks = {} as Record<SpotName, Phaser.GameObjects.Image>;
    for (const name of ['trips', 'ante', 'blind', 'play'] as const) {
      this.stacks[name] = this.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 1).setVisible(false);
    }

    const rest = cardRestPositions(SPOTS);
    const homes = [rest.player[0]!, rest.dealer[0]!, rest.player[1]!, rest.dealer[1]!, ...rest.board];
    this.cards = homes.map((p) => new CardView(this, 0, p, { sway: !this.opts.still && !settings.reduceMotion, rng: this.rng }));
    const shoe = shoePoint(SPOTS);
    for (const c of this.cards) c.park(shoe);

    this.bubble = this.add.image(0, 0, '__DEFAULT').setOrigin(0, 0).setVisible(false);
    this.xrayPanel = this.add.image(XRAY_PANEL_X, 0, '__DEFAULT').setOrigin(0, 0).setVisible(false);
    this.receipt = this.add.image(RECEIPT_X, RECEIPT_Y, '__DEFAULT').setOrigin(0, 0).setVisible(false).setDepth(5);
    this.receipt.setInteractive().on('pointerup', () => this.hideReceipt());
    this.receiptHand = null;
    this.receiptText = [];

    this.createHud();

    this.applyView();
    const onView = () => this.applyView();
    const onKey = (ev: KeyboardEvent) => this.handleShortcut(ev);
    window.addEventListener('keydown', onKey);
    this.registry.events.on('changedata-view', onView);
    this.registry.events.on('changedata-insets', onView);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('keydown', onKey);
      this.registry.events.off('changedata-view', onView);
      this.registry.events.off('changedata-insets', onView);
      this.clearLabels();
      this.ev.destroy();
      delete window.__coach;
    });

    this.say(this.welcomeLine(), 'idle');
    this.refresh();
    this.installHooks();
    this.maybeStartTour();
  }

  protected installHooks(): void {
    window.__coach = {
      ready: true,
      view: () => this.view(),
      buttons: () => this.slots,
      busy: () => this.busyFlow || this.cards.some((c) => c.busy()),
      state: () => this.snapshot(),
      cards: () =>
        this.cards.map((c) => ({
          card: c.card, x: c.x, y: c.y, faceUp: c.faceUp, visible: c.visible, scaleX: c.artScaleX, rotation: c.rotation,
        })),
      press: (label) => {
        const def = this.defs.find((d) => d.label === label);
        if (!def || this.busyFlow) return false;
        def.act();
        return true;
      },
    };
  }

  protected createHud(): void {
    this.hud = {
      title: new PixelText(this, 0, 0, 'coach-hud-title', 18),
      bar: this.add.image(0, 0, '__DEFAULT').setOrigin(0, 0),
      streak: new PixelText(this, 0, 0, 'coach-hud-streak', 24),
      chips: new PixelText(this, 0, 0, 'coach-hud-chips', 16),
      hand: new PixelText(this, 0, 0, 'coach-hud-hand', 16),
      mode: new PixelText(this, 0, 0, 'coach-hud-mode', 14),
    };
    if (this.textures.exists('hud-streak-flame')) {
      this.hud.flame = this.add.sprite(0, 0, 'hud-streak-flame', 0).setOrigin(0, 0.5).setVisible(false);
      if (this.animateBusts && this.anims.exists('hud-streak-flame-burn')) this.hud.flame.play('hud-streak-flame-burn');
    }
    if (this.textures.exists('hud-chips-icon')) {
      this.hud.chipIcon = this.add.image(0, 0, 'hud-chips-icon').setOrigin(1, 0.5);
    }
    this.hud.title.setText('RIGHT-CALL STREAK');
    this.hud.mode.setText(this.modeTitle());
  }

  // ---------------------------------------------------------------- view

  protected view(): View {
    return this.registry.get('view') as View;
  }

  protected applyView(): void {
    const v = this.view();
    const cam = this.cameras.main;
    cam.setSize(v.canvasW, v.canvasH);
    cam.setZoom(v.k);
    cam.centerOn(v.offX + v.gameW / 2, v.offY + v.gameH / 2);
    this.layoutHud();
  }

  /** Desktop keyboard ergonomics: Space/Enter = primary button, 1–4 = button slot, A = Ask Artie, T = Trips. */
  protected handleShortcut(ev: KeyboardEvent): void {
    if (this.busyFlow || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === ' ' || ev.key === 'Enter') {
      const primary = this.defs.find((d) => d.primary) ?? this.defs[0];
      if (!primary) return;
      ev.preventDefault();
      primary.act();
      return;
    }
    if (ev.key >= '1' && ev.key <= '4') {
      const def = this.defs[Number(ev.key) - 1];
      if (!def) return;
      ev.preventDefault();
      def.act();
      return;
    }
    const lower = ev.key.toLowerCase();
    if (lower === 'a') {
      const askDef = this.defs.find((d) => d.label === 'ASK ARTIE');
      if (askDef) {
        ev.preventDefault();
        askDef.act();
      }
    } else if (lower === 't') {
      const tripsDef = this.defs.find((d) => d.label.startsWith('TRIPS:'));
      if (tripsDef) {
        ev.preventDefault();
        tripsDef.act();
      }
    }
  }

  protected layoutHud(): void {
    const insets = (this.registry.get('insets') as Insets | undefined) ?? { left: 0, right: 0, top: 0, bottom: 0 };
    const a = hudAnchors(safeRect(this.view(), insets), SPOTS);
    this.hud.title.setPosition(a.left - 2, a.top - 2);
    this.hud.bar.setPosition(a.left, a.top + 11);
    if (this.hud.flame) this.hud.flame.setPosition(a.left + 122, a.top + 15);
    this.hud.streak.setPosition(a.left - 2, a.top + 24);
    const right = (t: PixelText, text: string, y: number) => t.setPosition(a.right + 2 - (textWidth(text) + 4), y);
    const chipsStr = this.chipsText();
    right(this.hud.chips, chipsStr, a.top - 2);
    if (this.hud.chipIcon) {
      this.hud.chipIcon.setPosition(a.right - textWidth(chipsStr) - 6, a.top + 6);
    }
    right(this.hud.hand, this.handText(), a.top + 9);
    right(this.hud.mode, this.modeTitle(), a.top + 20);
    this.drawTourBox();
  }

  protected chipsText(): string {
    return `CHIPS ${this.session.bank}`;
  }

  protected handText(): string {
    return `HAND ${this.session.handNo}`;
  }

  protected refreshHud(): void {
    const s = this.session;
    const lit = Math.min(HEAT_SEGMENTS, s.streak);
    this.hud.bar.setTexture(addPixelTexture(this, `heat-${lit}`, drawHeatBar(lit)));
    if (this.hud.flame) this.hud.flame.setVisible(s.streak >= 3 && this.hud.bar.visible);
    this.hud.streak.setText(`STREAK ${s.streak}  BEST ${s.best}`);
    this.hud.chips.setText(this.chipsText());
    this.hud.hand.setText(this.handText());
    setHotStreak(s.streak >= 5);
    this.layoutHud();
  }

  // ---------------------------------------------------------------- Artie

  protected say(text: string, pose: Pose): void {
    const lines = bubbleLines(text);
    this.bubbleText = lines;
    const key = `bubble:${lines.join('|')}`;
    const r = bubbleRect(lines.length);
    this.setOwnTexture(this.bubble, key, () => drawBubble(lines));
    this.bubble.setPosition(r.x, r.y).setVisible(true);
    this.setPose(pose);
  }

  protected setPose(pose: Pose): void {
    this.pose = pose;
    setBustPose(this.artie, 'artie', pose, this.animateBusts);
  }

  // ---------------------------------------------------------------- busts

  /** Dolly's sheet: dealing, flipping, then a clap or pushing the chips in at the settle. */
  protected setDealerPose(pose: DealerPose): void {
    this.dealerPose = pose;
    setBustPose(this.dealer, 'dolly', pose, this.animateBusts);
  }

  /** A name tag over the bottom of a 96-wide bust, where the drawn placeholders wore theirs. */
  protected addNameTag(name: string, bust: { x: number; y: number }, fill: Colour = PALETTE.cream): Phaser.GameObjects.Image {
    const tag = drawNameTag(name, fill);
    return this.add.image(bust.x + Math.floor((96 - tag.w) / 2), bust.y + 85, addPixelTexture(this, `tag-${name}-${fill}`, tag)).setOrigin(0, 0);
  }

  // ---------------------------------------------------------------- buttons

  protected refresh(): void {
    this.refreshHud();
    this.setButtons(this.busyFlow ? [] : this.buttonDefs());
    this.drawXray();
  }

  /** Varies the table texture key when the felt print depends on state (the Climb's power-ups). */
  protected feltKey(): string {
    return 'plain';
  }

  protected buttonDefs(): ButtonDef[] {
    if (this.tourStep !== null) return this.tourDefs(this.tourStep);
    if (this.menuOpen) return this.menuDefs();
    const s = this.session;
    const d = decision(s);
    if (d) {
      const [bet, other] = d.choices;
      return [
        { label: CHOICE_LABELS[bet], primary: true, act: () => void this.choose(bet) },
        { label: CHOICE_LABELS[other], primary: false, act: () => void this.choose(other) },
        { label: 'ASK ARTIE', primary: false, act: () => this.askArtie() },
      ];
    }
    if (canStartHand(s)) {
      return [
        { label: s.handNo === 0 ? 'DEAL' : 'NEXT HAND', primary: true, act: () => void this.deal() },
        { label: this.trips ? 'TRIPS: ON' : 'TRIPS: OFF', primary: false, act: () => this.toggleTrips() },
        s.handNo === 0
          ? { label: 'TITLE', primary: false, act: () => this.scene.start('Title') }
          : { label: 'END', primary: false, act: () => this.endSession() },
        this.modesButton(),
      ];
    }
    return [];
  }

  protected modesButton(): ButtonDef {
    return { label: 'MODES', primary: false, act: () => this.openMenu(true) };
  }

  protected openMenu(open: boolean): void {
    this.menuOpen = open;
    if (open) this.hideReceipt();
    this.refresh();
  }

  protected menuDefs(): ButtonDef[] {
    return modeMenu(this, this.modeKey(), () => this.openMenu(false));
  }

  protected setButtons(defs: ButtonDef[]): void {
    const old = this.defs;
    this.defs = defs;
    this.slots = coachButtons(defs.map((d) => d.label), SPOTS);
    if (this.buttons.length === defs.length) {
      // Same number of buttons: relabel in place so they stay tappable this frame (see PixelButton.setLabel).
      defs.forEach((d, i) => {
        if (d.label !== old[i]?.label || d.primary !== old[i]?.primary) this.buttons[i]!.setLabel(d.label, d.primary);
      });
      return;
    }
    for (const b of this.buttons) b.destroy();
    this.buttons = this.slots.map((slot, i) => new PixelButton(this, slot, defs[i]!.primary, () => this.defs[i]?.act()));
  }

  // ---------------------------------------------------------------- flow

  protected toggleTrips(): void {
    this.trips = !this.trips;
    this.say(this.trips ? MISC.tripsOn : MISC.tripsOff, 'idle');
    this.refresh();
  }

  protected wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.time.delayedCall(ms, resolve));
  }

  protected async deal(): Promise<void> {
    if (this.busyFlow || !canStartHand(this.session)) return;
    this.busyFlow = true;
    this.session = this.startNextHand();
    this.lastCall = null;
    this.clearLabels();
    this.hideReceipt();
    this.say(this.session.toppedUp ? MISC.topUp : MISC.dealing, this.session.toppedUp ? 'nod' : 'idle');
    this.setDealerPose('deal');
    this.showStacks();
    emitSfx({ type: 'chips', count: this.trips ? 3 : 2 });
    this.refresh();

    const deal = this.session.hand!.deal;
    const order = [deal.player[0], deal.dealer[0], deal.player[1], deal.dealer[1], ...deal.board];
    const shoe = shoePoint(SPOTS);
    const { staggerMs } = cardFeel.deal;
    emitSfx({ type: 'deal', count: this.cards.length, staggerMs: staggerMs / this.speed });
    await Promise.all(
      this.cards.map((c, i) => {
        c.setCard(order[i]!);
        this.children.bringToTop(c);
        return c.deal(shoe, c.rest, i * staggerMs);
      }),
    );
    this.flipSound(2);
    await Promise.all([this.cards[0]!.flip(0), this.cards[2]!.flip(cardFeel.winPop.staggerMs)]);
    this.setDealerPose('idle');
    this.toDecisionOrEnd();
  }

  protected askArtie(): void {
    const d = decision(this.session);
    if (!d) return;
    this.session = ask(this.session);
    this.say(hintLine(d.advice, d.outs), 'advise');
    this.refresh();
  }

  protected async choose(choice: Choice): Promise<void> {
    if (this.busyFlow || !decision(this.session)) return;
    this.busyFlow = true;
    const ev = this.session.ev;
    const call = this.applyChoice(choice);
    this.log = logCall(this.log, call, ev, this.session.streak);
    const chips = { bet4x: 4, bet2x: 2, bet1x: 1, check: 0, fold: 0 }[choice];
    if (chips) {
      emitSfx({ type: 'chips', count: chips });
      if (chips >= 2 && this.textures.exists('fx-slam-ring') && this.anims.exists('fx-slam-ring-play')) {
        const playSpot = SPOTS.spots.play;
        const ring = this.add.sprite(playSpot.cx, playSpot.cy, 'fx-slam-ring', 0).setDepth(3);
        ring.play('fx-slam-ring-play');
        ring.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => ring.destroy());
      }
    }
    this.lastCall = call;
    this.onCall(call);
    if (choice === 'fold') for (const c of [this.cards[0]!, this.cards[2]!]) c.fold();
    this.showStacks();
    this.refresh();
    await this.wait(250);
    await this.revealBoard();
    while (!decision(this.session) && this.session.hand && this.session.hand.phase !== 'SETTLE') {
      if (this.session.hand.phase === 'SHOWDOWN') {
        await this.wait(200);
        this.setDealerPose('flip');
        this.flipSound(2);
        await Promise.all([this.cards[1]!.flip(0), this.cards[3]!.flip(cardFeel.winPop.staggerMs)]);
        this.setDealerPose('idle');
        await this.wait(250);
      }
      this.advanceHand();
      await this.revealBoard();
    }
    this.toDecisionOrEnd();
  }

  /** Flips the board cards the hand machine says are visible now. */
  protected async revealBoard(): Promise<void> {
    const hand = this.session.hand;
    if (!hand) return;
    const shown = visibleBoard(hand).length;
    const toFlip = this.cards.slice(4, 4 + shown).filter((c) => !c.faceUp);
    if (!toFlip.length) return;
    this.setDealerPose('flip');
    this.flipSound(toFlip.length);
    await Promise.all(toFlip.map((c, i) => c.flip(i * cardFeel.winPop.staggerMs)));
    this.setDealerPose('idle');
    await this.wait(200);
  }

  protected toDecisionOrEnd(): void {
    const d = decision(this.session);
    const hand = this.session.hand;
    if (d) {
      const aids = this.aids();
      // X-Ray and the auto hint show the answer, so the call counts as asked: a right one keeps the streak.
      if (aids.xray || aids.autoHint) this.session = ask(this.session);
      if (aids.autoHint) this.say(autoHintLine(d.advice, d.outs, this.session.toppedUp, d.street), 'advise');
      // After a call, Artie's reaction stays up until the next action; otherwise he prompts.
      else if (!this.lastCall) this.say(promptLine(d.street, this.session.toppedUp), this.session.toppedUp ? 'nod' : 'idle');
      if (this.waitForEv()) {
        // Stay busy; the EV answer (a microtask, or the flop worker) releases the buttons.
        this.evWait = d.id;
        this.ev.request({ id: d.id, street: d.street, hole: d.hole, board: d.board });
        this.refresh();
        return;
      }
      this.ev.request({ id: d.id, street: d.street, hole: d.hole, board: d.board });
    } else if (hand?.phase === 'SETTLE') {
      this.afterSettle(hand.settlement);
      this.onSettled(hand.settlement);
      if (this.trainingAids()) this.showReceipt(this.session.handNo);
    }
    this.busyFlow = false;
    this.refresh();
  }

  protected flipSound(count: number): void {
    emitSfx({ type: 'flip', count, staggerMs: cardFeel.winPop.staggerMs / this.speed });
  }

  /** Every table: the result sting and the session log. The Coach Table also saves chips and the best streak. */
  protected afterSettle(st: Settlement): void {
    emitSfx({ type: 'result', outcome: st.outcome, category: st.playerCategory, net: st.net });
    if (st.outcome === 'win') {
      emitVoice(st.playerCategory >= 5 ? 'dolly_luck' : 'dolly_nice');
      if (st.playerCategory >= 5 && this.textures.exists('fx-confetti') && this.anims.exists('fx-confetti-play')) {
        const conf = this.add.sprite(480, 190, 'fx-confetti', 0).setDepth(6);
        conf.play('fx-confetti-play');
        conf.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => conf.destroy());
      }
    } else if (st.outcome === 'lose') {
      emitVoice('dolly_house');
    }
    this.log = logHand(this.log, st.net);
    if (!this.keepsProgress()) return;
    const store = appStore(this);
    const p = loadProfile(store);
    saveProfile(store, { ...p, chips: this.session.bank, bestStreak: Math.max(p.bestStreak, this.session.best) });
  }

  /** END: the Results screen for this session. */
  protected endSession(): void {
    this.scene.start('Results', { summary: summarize(this.log), chips: this.session.bank });
  }

  // ---------------------------------------------------------------- X-Ray Felt

  /** Shows the EV tint and panel for the current decision while X-Ray is on; hides them otherwise. */
  protected drawXray(): void {
    if (!this.xrayTint || !this.xrayPanel) return;
    const d = decision(this.session);
    // Not while the cards are moving: the decision is only offered (and its EV asked for) once they settle.
    const show = d && !this.busyFlow && this.aids().xray && !this.menuOpen && this.tourStep === null;
    if (!d || !show) {
      this.xrayShown = null;
      this.xrayTint.setVisible(false);
      this.xrayPanel.setVisible(false);
      return;
    }
    const x = xray(d, this.session.ev);
    this.xrayShown = x;
    if (x.state === 'ready') {
      const key = `xray-tint-${x.bet.tone}-${x.other.tone}`;
      this.xrayTint.setTexture(addPixelTexture(this, key, drawXrayTint(x, SPOTS))).setVisible(true);
    } else {
      this.xrayTint.setVisible(false);
    }
    const lines = xrayLines(x);
    // The tint carries the tones; the panel's text stays high-contrast (gold for the best line, cream otherwise).
    const lineColour = (best: boolean) => (best ? PALETTE.warm : PALETTE.cream);
    const colours = x.state === 'ready' ? [PALETTE.mute, lineColour(x.bet.best), lineColour(x.other.best)] : [PALETTE.mute];
    const key = `xray-panel:${lines.join('|')}:${colours.join(',')}`;
    this.setOwnTexture(this.xrayPanel, key, () => drawPanel(lines, colours));
    this.xrayPanel.setPosition(XRAY_PANEL_X, XRAY_PANEL_BOTTOM - this.xrayPanel.height).setVisible(true);
  }

  // ---------------------------------------------------------------- mistake receipt

  /** The receipt for hand `handNo`, if it had a wrong call. Redraws in place when a late cost arrives. */
  protected showReceipt(handNo: number): void {
    const mistakes = handReceipt(this.log, handNo);
    if (!mistakes.length) {
      this.hideReceipt();
      return;
    }
    const lines = receiptLines(mistakes);
    const texts = lines.map((l) => l.text);
    const colours = lines.map((l) => RECEIPT_COLOURS[l.kind]);
    const key = `receipt:${texts.join('|')}`;
    this.setOwnTexture(this.receipt, key, () => drawPanel(texts, colours));
    this.receipt.setVisible(true);
    // The hit area follows the new texture's size, and is never under the 44-px touch minimum.
    this.receipt.input?.hitArea.setTo(0, 0, this.receipt.width, Math.max(MIN_HIT, this.receipt.height));
    this.receiptHand = handNo;
    this.receiptText = texts;
  }

  /**
   * Gives `img` the texture `key`, drawing it if new, and frees the texture it showed before. The X-Ray panel and
   * the receipt carry EV numbers in their keys, so without this every decision would leave a canvas behind.
   */
  protected setOwnTexture(img: Phaser.GameObjects.Image, key: string, draw: () => PixelImage): void {
    const prev = img.texture.key;
    if (prev === key) return;
    img.setTexture(addPixelTexture(this, key, draw()));
    if (prev !== '__DEFAULT' && this.textures.exists(prev)) this.textures.remove(prev);
  }

  protected hideReceipt(): void {
    this.receipt?.setVisible(false);
    this.receiptHand = null;
    this.receiptText = [];
  }

  // ---------------------------------------------------------------- first-run tour

  protected maybeStartTour(): void {
    if (!this.keepsProgress()) return;
    const requested = this.registry.get('tourRequested') === true;
    this.registry.set('tourRequested', false);
    const allowed = this.registry.get('tourAllowed') !== false;
    if (requested || (allowed && !loadProfile(appStore(this)).tourSeen)) this.showTourStep(0);
  }

  protected tourDefs(step: number): ButtonDef[] {
    return tourLabels(step).map((label) => ({
      label,
      primary: label !== 'SKIP',
      act: label === 'NEXT' ? () => this.showTourStep(step + 1) : () => this.endTour(),
    }));
  }

  protected showTourStep(step: number): void {
    this.tourStep = step;
    this.say(TOUR_STEPS[step]!.text, 'advise');
    this.refresh(); // refresh → layoutHud → drawTourBox
  }

  /** The highlight follows the HUD's safe-area anchors, so it is redrawn with every HUD layout. */
  protected drawTourBox(): void {
    if (this.tourStep === null) return;
    const t = TOUR_STEPS[this.tourStep]!;
    const insets = (this.registry.get('insets') as Insets | undefined) ?? { left: 0, right: 0, top: 0, bottom: 0 };
    const r = tourRect(t.target, SPOTS, hudAnchors(safeRect(this.view(), insets), SPOTS));
    this.tourBox ??= this.add.graphics().setDepth(10);
    this.tourBox.clear().lineStyle(2, Phaser.Display.Color.HexStringToColor(PALETTE.warm).color, 1).strokeRect(r.x, r.y, r.w, r.h);
    this.tourGhost ??= new PixelText(this, 0, 0, 'coach-tour-ghost', 10).setDepth(10).setText('ASK ARTIE');
    this.tourGhost.setPosition(r.x + 3 + 18, r.y + 3 + 10).setVisible(t.target === 'ask');
  }

  protected endTour(): void {
    this.tourStep = null;
    this.tourBox?.clear();
    this.tourGhost?.setVisible(false);
    const store = appStore(this);
    saveProfile(store, { ...loadProfile(store), tourSeen: true });
    this.say(this.welcomeLine(), 'idle');
    this.refresh();
  }

  protected showResult(st: Settlement): void {
    const net = st.net;
    const dealerName = CATEGORY_NAMES[st.dealerCategory]!.toUpperCase();
    const playerName = CATEGORY_NAMES[st.playerCategory]!.toUpperCase();
    const dealerLines = [`DEALER: ${dealerName}`, st.dealerQualifies ? 'QUALIFIES' : 'NO PAIR: ANTE PUSHES'];
    const playerLine = st.outcome === 'fold' ? 'YOU FOLDED' : `YOU: ${playerName}`;
    const netText = net > 0 ? `+${net}` : `${net}`;
    const netColour = net > 0 ? PALETTE.warm : net < 0 ? PALETTE.accentLight : PALETTE.cream;
    this.addLabel(dealerLines, [PALETTE.warm, PALETTE.mute], () => this.dealerLabelPos());
    this.addLabel([playerLine, `${netText} CHIPS`], [PALETTE.warm, netColour], (w) => ({ x: PLAYER_LABEL_RIGHT - w, y: PLAYER_LABEL_Y }));
    this.payStacks(st);
    this.setDealerPose(dealerPoseFor(net));
    if (st.outcome === 'win') {
      [this.cards[0]!, this.cards[2]!].forEach((c, i) => c.winPop(i * cardFeel.winPop.staggerMs, this.rng));
    }
    const clean = cleanHand(this.session);
    this.say(resultLine(st.outcome, net, clean), clean ? (st.outcome === 'lose' ? 'idle' : 'nod') : 'wince');
  }

  // ---------------------------------------------------------------- chips and labels

  protected stakes(): Record<SpotName, number> {
    const hand = this.session.hand;
    if (!hand || hand.phase === 'BET') return { ante: 0, blind: 0, trips: 0, play: 0 };
    const play = hand.play === null || hand.play === 'fold' ? 0 : hand.play * hand.ante;
    return { ante: hand.ante, blind: hand.ante, trips: hand.trips, play };
  }

  protected setStack(name: SpotName, amount: number): void {
    const img = this.stacks[name];
    const n = Math.min(MAX_STACK, Math.ceil(amount / UNIT));
    if (n <= 0) {
      img.setVisible(false);
      return;
    }
    const e = SPOTS.spots[name];
    const key = `chips-${name}-${n}`;
    const wasHidden = !img.visible || img.texture.key !== key;
    const targetY = Math.round(e.cy + 4);
    img.setTexture(addPixelTexture(this, key, drawChipStack(n, CHIP_COLOURS[name])));
    img.setPosition(Math.round(e.cx), targetY).setVisible(true);
    if (wasHidden && this.animateBusts) {
      img.setY(targetY - 10);
      this.tweens.add({ targets: img, y: targetY, duration: 140, ease: 'Back.easeOut' });
    }
    this.children.bringToTop(img);
  }

  protected showStacks(): void {
    const st = this.stakes();
    for (const name of ['trips', 'ante', 'blind', 'play'] as const) this.setStack(name, st[name]);
  }

  /** After settlement: losing bets go, wins pile up their payout, pushes stay. */
  protected payStacks(st: Settlement): void {
    for (const name of ['trips', 'ante', 'blind', 'play'] as const) {
      const b = st[name];
      this.setStack(name, b.outcome === 'none' || b.outcome === 'lose' ? 0 : b.stake + b.net);
    }
  }

  protected addLabel(lines: string[], colours: Colour[], at: (w: number) => { x: number; y: number }): void {
    const key = `label:${this.scene.key}:${this.labels.length}:${lines.join('|')}:${colours.join(',')}`;
    const img = drawPanel(lines, colours);
    const p = at(img.w);
    const label = this.add.image(p.x, p.y, addPixelTexture(this, key, img)).setOrigin(0, 0);
    this.labels.push(label);
    this.labelKeys.push(key);
    this.labelText.push(...lines);
  }

  protected clearLabels(): void {
    for (const l of this.labels) l.destroy();
    for (const key of this.labelKeys) {
      if (this.textures.exists(key)) this.textures.remove(key);
    }
    this.labels = [];
    this.labelKeys = [];
    this.labelText = [];
  }

  // ---------------------------------------------------------------- hooks

  protected snapshot(): CoachSnapshot {
    const s = this.session;
    const d = decision(s);
    return {
      mode: 'coach',
      menu: this.menuOpen,
      tour: this.tourStep,
      phase: s.hand?.phase ?? null,
      handNo: s.handNo,
      chips: s.bank,
      streak: s.streak,
      best: s.best,
      asked: s.asked,
      evReady: !d || s.ev !== null || this.evAnswered === d.id,
      bubble: [...this.bubbleText],
      pose: this.pose,
      dealerPose: this.dealerPose,
      dealerAnimating: this.dealer.anims.isPlaying,
      decision: d ? { street: d.street, ruleId: d.advice.ruleId, action: d.advice.action, choices: [...d.choices] } : null,
      lastCall: this.lastCall ? { verdict: this.lastCall.verdict, close: this.lastCall.close, asked: this.lastCall.asked } : null,
      labels: [...this.labelText],
      xray: this.xrayShown
        ? {
            state: this.xrayShown.state,
            lines: xrayLines(this.xrayShown),
            tones: this.xrayShown.state === 'ready' ? [this.xrayShown.bet.tone, this.xrayShown.other.tone] : [],
          }
        : null,
      receipt: this.receipt?.visible
        ? { lines: [...this.receiptText], rect: { x: this.receipt.x, y: this.receipt.y, w: this.receipt.width, h: Math.max(MIN_HIT, this.receipt.height) } }
        : null,
      ...this.snapshotExtra(),
    };
  }

  update(_time: number, delta: number): void {
    for (const c of this.cards) c.step(delta * this.speed);
  }
}
