// CardView: the visual card. No game logic; it is told where to go and what to do.
//
// Phaser 4 has no Mesh or Plane, so 3D is faked (brief §7b, PLAN §2.2):
//   flip  = scaleX tween with a texture swap at the midpoint
//   tilt  = small rotation + foreshortening squash + shadow offset away from the pointer
//   slide = CardSpring to a target, with velocity tilt
//
//   CardView (Container: position, rotation)
//   ├─ shadow (Image, ink silhouette, offset down-right; grows as the card lifts)
//   └─ inner  (Container: lift, flip scale, squash)
//      ├─ back (Image)
//      ├─ face (Image)
//      └─ win  (Image, the G3 winning outline; shown by winPop until the card is parked)
import Phaser from 'phaser';
import type { Card } from '@railbird/core/src/cards';
import { cardFeel } from './cardFeel.config';
import { createMotion, motionAtRest, placeMotion, stepMotion, type CardMotion } from './cardMotion';
import type { Spring } from './CardSpring';
import { BACK_KEY, faceKey, FOLDED_BACK_KEY, foldedFaceKey, SHADOW_KEY, WIN_KEY } from './textures';
import type { Point } from '../view/scaling';

const DEG = Math.PI / 180;
type Mode = 'hidden' | 'dealing' | 'spring';

/** Tweened channels. Tweens write these; update() composes them into the transform. */
interface Fx {
  flipScale: number;
  flipLift: number;
  squashY: number;
  pop: number;
  popRot: number;
  hover: number;
  fold: number;
}

export interface CardViewOptions {
  sway: boolean;
  rng: () => number;
}

export class CardView extends Phaser.GameObjects.Container {
  card: Card;
  faceUp = false;
  rest: Point;
  mode: Mode = 'hidden';

  private readonly shadow: Phaser.GameObjects.Image;
  private readonly inner: Phaser.GameObjects.Container;
  private readonly back: Phaser.GameObjects.Image;
  private readonly face: Phaser.GameObjects.Image;
  private readonly win: Phaser.GameObjects.Image;
  private isFolded = false;
  /** Position springs and velocity tilt (pure; see cardMotion.ts). */
  private readonly motion: CardMotion;
  private get sx(): Spring {
    return this.motion.sx;
  }
  private get sy(): Spring {
    return this.motion.sy;
  }
  private get tilt(): Spring {
    return this.motion.tilt;
  }
  private readonly fx: Fx = { flipScale: 1, flipLift: 0, squashY: 1, pop: 1, popRot: 0, hover: 0, fold: 0 };
  private pointer = { x: 0, y: 0 };
  private flipping = false;
  /** A deal is scheduled (its delay may not have started yet). */
  private dealing = false;
  private dealPos: Point = { x: 0, y: 0 };
  private readonly swayPhase: number;
  private readonly swayPeriod: number;
  private readonly sway: boolean;
  private age = 0;
  private hoverTween: Phaser.Tweens.Tween | undefined;
  /** The pending winPop that shows the outline; park() and fold() cancel it so it can't land on a new deal. */
  private winTimer: Phaser.Time.TimerEvent | undefined;
  /** Resolvers of deal/flip promises still in flight; park() settles them so no await hangs. */
  private readonly pending = new Set<() => void>();

  constructor(scene: Phaser.Scene, card: Card, rest: Point, opts: CardViewOptions) {
    super(scene, rest.x, rest.y);
    this.card = card;
    this.rest = { ...rest };
    this.motion = createMotion(rest.x, rest.y);
    this.sway = opts.sway;
    const { periodMinS, periodMaxS } = cardFeel.idleSway;
    this.swayPhase = opts.rng() * Math.PI * 2;
    this.swayPeriod = periodMinS + opts.rng() * (periodMaxS - periodMinS);

    this.shadow = scene.add.image(cardFeel.shadow.x, cardFeel.shadow.y, SHADOW_KEY).setAlpha(cardFeel.shadow.alpha);
    this.back = scene.add.image(0, 0, BACK_KEY);
    this.face = scene.add.image(0, 0, faceKey(card)).setVisible(false);
    this.win = scene.add.image(0, 0, WIN_KEY).setVisible(false);
    this.inner = scene.add.container(0, 0, [this.back, this.face, this.win]);
    this.add([this.shadow, this.inner]);
    this.setVisible(false);
    scene.add.existing(this);
  }

  setCard(card: Card): void {
    this.card = card;
    this.face.setTexture(this.isFolded ? foldedFaceKey(card) : faceKey(card));
  }

  /** Face and back in their folded (G3: darker, cooler) or normal art. */
  private showFolded(folded: boolean): void {
    this.isFolded = folded;
    this.face.setTexture(folded ? foldedFaceKey(this.card) : faceKey(this.card));
    this.back.setTexture(folded ? FOLDED_BACK_KEY : BACK_KEY);
  }

  private showFace(up: boolean): void {
    this.faceUp = up;
    this.face.setVisible(up);
    this.back.setVisible(!up);
  }

  /** Back to the shoe, hidden and face down, all motion cancelled. */
  park(at: Point): void {
    this.scene.tweens.killTweensOf(this.fx);
    this.scene.tweens.killTweensOf(this.dealPos);
    for (const done of this.pending) done();
    this.pending.clear();
    Object.assign(this.fx, { flipScale: 1, flipLift: 0, squashY: 1, pop: 1, popRot: 0, hover: 0, fold: 0 });
    this.flipping = false;
    this.dealing = false;
    this.hoverTween = undefined;
    this.mode = 'hidden';
    this.hideWin();
    this.showFolded(false);
    this.showFace(false);
    this.setVisible(false);
    placeMotion(this.motion, at.x, at.y);
    this.setPosition(at.x, at.y);
  }

  /** Arc from the shoe to `to`: ease-out, then a landing squash. Resolves on landing. */
  deal(from: Point, to: Point, delayMs: number): Promise<void> {
    const { durationMs, arcPx, landSquashY, landMs } = cardFeel.deal;
    this.park(from);
    this.rest = { ...to };
    const ctrl = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - arcPx };
    this.dealing = true;
    return new Promise((done) => {
      const resolve = this.track(done);
      this.dealPos.x = 0;
      this.scene.tweens.add({
        targets: this.dealPos,
        x: 1,
        duration: durationMs,
        delay: delayMs,
        ease: 'Cubic.easeOut',
        onStart: () => {
          this.mode = 'dealing';
          this.setVisible(true);
        },
        onUpdate: () => {
          const t = this.dealPos.x;
          const u = 1 - t;
          this.sx.value = u * u * from.x + 2 * u * t * ctrl.x + t * t * to.x;
          this.sy.value = u * u * from.y + 2 * u * t * ctrl.y + t * t * to.y;
        },
        onComplete: () => {
          this.dealing = false;
          this.mode = 'spring';
          // rest, not `to`: a slideTo() issued mid-deal wins.
          this.sx.value = to.x;
          this.sy.value = to.y;
          this.sx.target = this.rest.x;
          this.sy.target = this.rest.y;
          this.sx.velocity = this.sy.velocity = 0;
          this.fx.squashY = landSquashY;
          this.scene.tweens.add({ targets: this.fx, squashY: 1, duration: landMs, ease: 'Quad.easeOut' });
          resolve();
        },
      });
    });
  }

  /** scaleX 1 → 0, swap face, 0 → 1 with back-out and a small pop. */
  flip(delayMs = 0): Promise<void> {
    if (this.flipping || this.mode === 'hidden') return Promise.resolve();
    this.flipping = true;
    const { inMs, outMs, pop, squashY, liftPx } = cardFeel.flip;
    return new Promise((done) => {
      const resolve = this.track(done);
      this.scene.tweens.add({
        targets: this.fx,
        flipScale: 0,
        flipLift: -liftPx,
        squashY,
        duration: inMs,
        delay: delayMs,
        ease: 'Quad.easeIn',
        onComplete: () => {
          this.showFace(!this.faceUp);
          this.scene.tweens.add({ targets: this.fx, flipScale: 1, duration: outMs, ease: 'Back.easeOut' });
          this.scene.tweens.add({ targets: this.fx, flipLift: 0, squashY: 1, duration: outMs, ease: 'Quad.easeOut' });
          this.scene.tweens.add({
            targets: this.fx,
            pop: { from: 1, to: pop },
            duration: outMs / 2,
            yoyo: true,
            ease: 'Quad.easeOut',
            onComplete: () => {
              this.flipping = false;
              resolve();
            },
          });
        },
      });
    });
  }

  /** Spring to a new resting place (velocity tilt comes for free). */
  slideTo(p: Point): void {
    this.rest = { ...p };
    this.sx.target = p.x;
    this.sy.target = p.y;
  }

  /** Follow a dragged pointer; the spring keeps it weighty. */
  dragTo(p: Point): void {
    this.sx.target = p.x;
    this.sy.target = p.y;
  }

  /** Release: spring home with a 1.02 → 1 settle. */
  release(): void {
    this.sx.target = this.rest.x;
    this.sy.target = this.rest.y;
    this.fx.pop = cardFeel.release.settleFrom;
    this.scene.tweens.add({ targets: this.fx, pop: 1, duration: cardFeel.release.durationMs, ease: 'Quad.easeOut' });
  }

  /** Hover or press: lift, scale up, and tilt toward the pointer (world coordinates). */
  setHover(on: boolean): void {
    const target = on ? 1 : 0;
    if (this.fx.hover === target) return;
    this.hoverTween?.remove();
    this.hoverTween = this.scene.tweens.add({
      targets: this.fx,
      hover: target,
      duration: cardFeel.hover.durationMs,
      ease: on ? 'Back.easeOut' : 'Quad.easeOut',
    });
  }

  pointAt(world: Point): void {
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    this.pointer = { x: clamp((world.x - this.x) / 26), y: clamp((world.y - this.y) / 36) };
  }

  /** Hit test against the card as drawn: lifted and scaled while hovered (rotation is small and ignored). */
  contains(world: Point): boolean {
    const grow = 1 + (cardFeel.hover.scale - 1) * this.fx.hover;
    const cy = this.y + cardFeel.hover.liftPx * this.fx.hover;
    return this.visible && Math.abs(world.x - this.x) <= 26 * grow && Math.abs(world.y - cy) <= 36 * grow;
  }

  /** Art scale on x (flip × hover × pop), as drawn. */
  get artScaleX(): number {
    return this.inner.scaleX;
  }

  /** True when a flip would start now: on the table, settled from its deal, not mid-flip. */
  canFlip(): boolean {
    return this.mode === 'spring' && !this.flipping;
  }

  private track(done: () => void): () => void {
    const resolve = () => {
      if (this.pending.delete(resolve)) done();
    };
    this.pending.add(resolve);
    return resolve;
  }

  winPop(delayMs: number, rng: () => number): void {
    const { scale, durationMs, rotDeg } = cardFeel.winPop;
    this.winTimer?.remove();
    this.winTimer = this.scene.time.delayedCall(delayMs, () => {
      this.winTimer = undefined;
      if (this.mode !== 'hidden') {
        this.win.setVisible(true);
        if (this.scene.textures.exists('fx-gold-glint') && this.scene.anims.exists('fx-gold-glint-play')) {
          const glint = this.scene.add.sprite(0, 0, 'fx-gold-glint', 0);
          this.inner.add(glint);
          glint.play('fx-gold-glint-play');
          glint.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => glint.destroy());
        }
      }
    });
    // Explicit `from` values: a yoyo returns to its start value, so a pop that starts mid-pop
    // must still end at pop 1 and popRot 0.
    this.scene.tweens.add({ targets: this.fx, pop: { from: 1, to: scale }, duration: durationMs, delay: delayMs, yoyo: true, ease: 'Quad.easeOut' });
    this.scene.tweens.add({
      targets: this.fx,
      popRot: { from: 0, to: (rng() * 2 - 1) * rotDeg * DEG },
      duration: durationMs,
      delay: delayMs,
      yoyo: true,
      ease: 'Quad.easeOut',
    });
  }

  /** Fold: the card turns to its G3 folded art (darker, cooler) and lifts a little; its shadow fades. */
  fold(): void {
    this.hideWin();
    this.showFolded(true);
    this.scene.tweens.add({ targets: this.fx, fold: 1, duration: cardFeel.fold.durationMs, ease: 'Quad.easeIn' });
  }

  private hideWin(): void {
    this.winTimer?.remove();
    this.winTimer = undefined;
    this.win.setVisible(false);
  }

  get folded(): boolean {
    return this.isFolded;
  }

  busy(): boolean {
    if (this.dealing) return true;
    if (this.mode === 'hidden') return false;
    // Tilt counts too: a card isn't at rest until its rotation is back at exactly 0.
    return this.flipping || !motionAtRest(this.motion) || this.scene.tweens.isTweening(this.fx);
  }

  /** Called by the scene every frame. */
  step(deltaMs: number): void {
    if (this.mode === 'hidden') return;
    const dt = Math.min(deltaMs, 100) / 1000;
    this.age += dt;
    stepMotion(this.motion, dt, this.mode === 'spring');

    const { hover, flipScale, flipLift, squashY, pop, popRot, fold } = this.fx;
    const h = cardFeel.hover;
    const swayOn = this.sway && this.mode === 'spring' && hover === 0;
    const w = (this.age * Math.PI * 2) / this.swayPeriod + this.swayPhase;
    // Keep resting rotation crisp at 0 (avoids sub-degree pixel-art WebGL tear) while preserving gentle vertical float.
    const swayY = swayOn ? Math.sin(w * 0.5 + 1) * cardFeel.idleSway.yPx : 0;

    // Airborne parabolic elevation during deal so the card visibly floats above its felt shadow.
    const dealArcLift = this.mode === 'dealing' ? -10 * Math.sin(this.dealPos.x * Math.PI) : 0;

    // Fake tilt toward the pointer: foreshorten on both axes, a little rotation, shadow away.
    const ax = this.pointer.x * h.maxTiltDeg * DEG * hover;
    const ay = this.pointer.y * h.maxTiltDeg * DEG * hover;
    const grow = 1 + (h.scale - 1) * hover;

    const rawRot = this.tilt.value + popRot + ax * 0.25;
    const rot = Math.abs(rawRot) < 0.002 ? 0 : Math.max(-cardFeel.maxRotation, Math.min(cardFeel.maxRotation, rawRot));
    this.setPosition(Math.round(this.sx.value), Math.round(this.sy.value + swayY));
    this.setRotation(rot);

    const lift = h.liftPx * hover + flipLift + dealArcLift + cardFeel.fold.floatPx * fold;
    const scaleX = flipScale * grow * pop * Math.cos(ax);
    const scaleY = squashY * grow * pop * Math.cos(ay) * (1 - (1 - h.squashY) * Math.abs(this.pointer.y) * hover);
    this.inner.setPosition(0, lift);
    this.inner.setScale(scaleX, scaleY);

    const shadowGrow = h.shadowPx * hover - flipLift - dealArcLift * 0.6;
    this.shadow.setPosition(
      cardFeel.shadow.x + shadowGrow - this.pointer.x * 2 * hover,
      cardFeel.shadow.y + shadowGrow - this.pointer.y * 2 * hover,
    );
    this.shadow.setScale(scaleX, scaleY);
    this.shadow.setAlpha(cardFeel.shadow.alpha * (1 - fold));
  }
}
