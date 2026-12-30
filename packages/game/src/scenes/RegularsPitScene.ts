// Regulars' Pit (brief §6, PLAN §9 S7): the Coach Table's hand flow with three AI regulars beside you,
// all against the same dealer hand. The rules and the regulars live in src/pit/ (pure); this scene draws
// their busts and seat panels and drives WATCH 25.
import Phaser from 'phaser';
import { cardToString, type Settlement } from '@railbird/core';
import { hasSpriteBust, regularPose, type SpriteBust } from '../art/busts';
import { addBust, setBustPose } from '../art/bustSprite';
import { addPixelTexture } from '../cards/textures';
import type { PixelImage } from '../cards/pixels';
import { MISC } from '../coach/lines';
import { canStartHand, decision, type CallResult, type Choice, type Session } from '../coach/session';
import { newPit, pitAdvance, pitDecide, SEAT_START, seatTag, startPitHand, watch, WATCH_HANDS, type Pit } from '../pit/pit';
import { drawSeatPanel } from '../pit/pitArt';
import { PIT_MISC, watchLine } from '../pit/pitLines';
import { REGULARS } from '../pit/regulars';
import { reviewSeat } from '../pit/seatCoach';
import { drawBust, drawPitFeltPrint } from '../table/coachArt';
import type { CoachSnapshot } from '../testHooks';
import { PIT_DEALER_LABEL, seatRects } from '../view/pitLayout';
import { shoePoint, SPOTS, type Point } from '../view/spots';
import { emitVoice, type VoiceId } from '../audio/bus';
import { CoachTableScene, type ButtonDef, type CoachOptions } from './CoachTableScene';
import type { ModeKey } from './modes';

export class RegularsPitScene extends CoachTableScene {
  private pit!: Pit;
  private panels: Phaser.GameObjects.Image[] = [];
  /** Each regular's bust: animated sprite sheets for Frank, Nora, and Trixie. */
  private busts: (Phaser.GameObjects.Sprite | Phaser.GameObjects.Image)[] = [];
  /** The texture each panel shows now; the previous one is freed when it changes, so long sessions don't pile them up. */
  private panelKeys: string[] = [];

  constructor() {
    super('RegularsPit');
  }

  // ---------------------------------------------------------------- mode hooks

  protected override spriteBusts(): SpriteBust[] {
    return [...super.spriteBusts(), ...REGULARS.flatMap((r) => (hasSpriteBust(r.id) ? [r.id] : []))];
  }

  protected override options(): CoachOptions {
    return this.registry.get('pitOptions') as CoachOptions;
  }

  protected override modeKey(): ModeKey {
    return 'RegularsPit';
  }

  protected override modeTitle(): string {
    return "REGULARS' PIT";
  }

  protected override initialSession(): Session {
    this.pit = newPit({ seed: this.opts.seed });
    return this.pit.session;
  }

  protected override welcomeLine(): string {
    return PIT_MISC.welcome;
  }

  protected override drawFelt(table: PixelImage): void {
    drawPitFeltPrint(table, SPOTS);
  }

  protected override createExtras(): void {
    this.panels = [];
    this.panelKeys = [];
    this.busts = [];
    const rects = seatRects();
    REGULARS.forEach((r, i) => {
      const { bust, panel } = rects[i]!;
      const id = r.id;
      const actor = hasSpriteBust(id)
        ? addBust(this, bust.x, bust.y, id, 'idle', this.animateBusts)
        : this.add.image(bust.x, bust.y, addPixelTexture(this, `bust-${id}-idle`, drawBust(id))).setOrigin(0, 0);
      if (hasSpriteBust(id)) this.addNameTag(r.name, bust);
      actor.setInteractive({ useHandCursor: true }).on('pointerup', () => this.askAboutSeat(i));
      this.busts.push(actor);
      const panelImg = this.add.image(panel.x, panel.y, '__DEFAULT').setOrigin(0, 0);
      panelImg.setInteractive({ useHandCursor: true }).on('pointerup', () => this.askAboutSeat(i));
      this.panels.push(panelImg);
    });
  }

  /** Tap any regular's bust or panel to have Artie grade what they should have done. */
  private askAboutSeat(seatIndex: number): void {
    if (this.busyFlow || !this.pit) return;
    const seat = this.pit.seats[seatIndex];
    if (!seat) return;
    const hand = this.session.hand;
    const board = hand?.deal.board ?? [];
    const phase = hand?.phase ?? 'BET';
    const review = reviewSeat(seat, board, phase);
    this.say(review.line, review.pose);
    const voiceById: Partial<Record<string, VoiceId>> = {
      frank: 'frank_win',
      nora: 'nora_fold',
      trixie: 'trixie_win',
    };
    emitVoice(voiceById[seat.id] ?? 'artie_hmm');
  }

  protected override startNextHand(): Session {
    this.pit = startPitHand(this.pit, { trips: this.trips });
    return this.pit.session;
  }

  protected override applyChoice(choice: Choice): CallResult {
    const { pit, call } = pitDecide(this.pit, choice);
    this.pit = pit;
    this.session = pit.session;
    return call;
  }

  protected override advanceHand(): void {
    this.pit = pitAdvance(this.pit);
    this.session = this.pit.session;
  }

  protected override dealerLabelPos(): Point {
    return PIT_DEALER_LABEL;
  }

  protected override onSettled(st: Settlement): void {
    this.showResult(st);
    this.refreshSeats();
  }

  protected override buttonDefs(): ButtonDef[] {
    if (this.menuOpen) return this.menuDefs();
    if (!decision(this.session) && canStartHand(this.session)) {
      return [
        { label: this.session.handNo === 0 ? 'DEAL' : 'NEXT HAND', primary: true, act: () => void this.deal() },
        { label: this.trips ? 'TRIPS: ON' : 'TRIPS: OFF', primary: false, act: () => this.toggleTrips() },
        { label: `WATCH ${WATCH_HANDS}`, primary: false, act: () => this.watchHands() },
        this.modesButton(),
      ];
    }
    return super.buttonDefs();
  }

  protected override refresh(): void {
    super.refresh();
    this.refreshSeats();
  }

  protected override async revealBoard(): Promise<void> {
    this.refreshSeats();
    await super.revealBoard();
  }

  // ---------------------------------------------------------------- HUD: the right block only (the regulars sit top left)

  protected override layoutHud(): void {
    super.layoutHud();
    this.hud.title.setVisible(false);
    this.hud.bar.setVisible(false);
    this.hud.streak.setVisible(false);
  }

  // ---------------------------------------------------------------- seats

  private faceUp(): boolean {
    const phase = this.session.hand?.phase;
    return phase === 'SHOWDOWN' || phase === 'SETTLE';
  }

  private refreshSeats(): void {
    if (!this.pit || this.panels.length === 0) return;
    const phase = this.session.hand?.phase ?? 'BET';
    this.pit.seats.forEach((seat, i) => {
      const id = seat.id;
      const sprite = this.busts[i];
      if (hasSpriteBust(id) && sprite instanceof Phaser.GameObjects.Sprite) setBustPose(sprite, id, regularPose(seat, phase), this.animateBusts);
      const view = {
        hole: seat.hole,
        faceUp: this.faceUp(),
        trips: seat.play?.trips ?? false,
        tag: seatTag(seat, phase),
        bank: seat.bank,
        history: seat.history,
        start: SEAT_START,
      };
      const key = `seat-${seat.id}-${seat.hole?.join('.') ?? 'none'}-${view.faceUp}-${view.trips}-${view.tag}-${seat.bank}-${seat.history.join('.')}`;
      const old = this.panelKeys[i];
      if (old === key) return;
      this.panels[i]!.setTexture(addPixelTexture(this, key, drawSeatPanel(view)));
      this.panelKeys[i] = key;
      if (old && this.textures.exists(old)) this.textures.remove(old);
    });
  }

  private watchHands(): void {
    if (this.busyFlow || !canStartHand(this.session)) return;
    this.pit = watch(this.pit, WATCH_HANDS);
    this.session = this.pit.session;
    this.lastCall = null;
    this.clearLabels();
    const shoe = shoePoint(SPOTS);
    for (const c of this.cards) c.park(shoe);
    for (const img of Object.values(this.stacks)) img.setVisible(false);
    this.setDealerPose('idle');
    this.say(this.pit.watched ? watchLine(this.pit.watched) : MISC.dealing, 'advise');
    this.refresh();
  }

  // ---------------------------------------------------------------- hooks

  protected override snapshotExtra(): Partial<CoachSnapshot> {
    const phase = this.session.hand?.phase ?? 'BET';
    return {
      mode: 'pit',
      pit: {
        seats: this.pit.seats.map((s) => ({
          id: s.id,
          pose: regularPose(s, phase),
          bank: s.bank,
          tag: seatTag(s, phase),
          faceUp: this.faceUp(),
          hole: s.hole ? s.hole.map(cardToString) : [],
          history: s.history.length,
          net: s.result?.net ?? null,
        })),
        watched: this.pit.watched ? { ...this.pit.watched, seats: [...this.pit.watched.seats] } : null,
      },
    };
  }
}
