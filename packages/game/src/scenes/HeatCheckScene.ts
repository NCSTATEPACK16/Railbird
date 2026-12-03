// Daily Heat Check (PLAN §9 S6, brief §6): the Coach Table's hand flow, dealt from today's 20-hand
// shoe, with heat on correct decisions and a shareable result card at the end. No Ask Artie, no Trips.
import Phaser from 'phaser';
import { emitSfx } from '../audio/bus';
import type { Settlement } from '@railbird/core';
import { textWidth } from '../cards/glyphs';
import { addPixelTexture } from '../cards/textures';
import { HEAT_MISC, heatLine } from '../coach/lines';
import { canStartHand, cleanHand, decision, newSession, startHand, type CallResult, type Session } from '../coach/session';
import {
  applyCall,
  dailySeed,
  dayKey,
  HEAT_STEP,
  HEAT_TIERS,
  multiplier,
  newHeat,
  runOver,
  runResult,
  score,
  SHOE_HANDS,
  type HandMark,
  type Heat,
  type HeatResult,
} from '../heat/heat';
import { drawShareCard, formatChips, scaleImage, shareText } from '../heat/shareCard';
import { drawHeatBar } from '../table/coachArt';
import type { CoachSnapshot } from '../testHooks';
import { PixelText } from '../ui/PixelText';
import { hudAnchors } from '../view/coachLayout';
import { safeRect, type Insets } from '../view/scaling';
import { SPOTS } from '../view/spots';
import { CHOICE_LABELS, CoachTableScene, type ButtonDef, type CoachOptions } from './CoachTableScene';

export interface HeatOptions {
  /** A fixed YYYY-MM-DD (?day=, for tests and screenshots); null for today's local date. */
  day: string | null;
  still: boolean;
}

/** Where the 400×210 result card sits on the table (inside the core, left of the buttons). */
const CARD_X = 176;
const CARD_Y = 76;

export class HeatCheckScene extends CoachTableScene {
  /** The shoe's local calendar date, taken each time the scene starts (an app left open overnight moves on). */
  private day = '';
  /** The result card as a PNG file, built when the shoe ends so SHARE can call Web Share inside the tap. */
  private shareFile: File | null = null;
  private heat: Heat = newHeat();
  private marks: HandMark[] = [];
  private card: Phaser.GameObjects.Image | null = null;
  private heatHud!: {
    title: PixelText;
    bar: Phaser.GameObjects.Image;
    streak: PixelText;
    heat: PixelText;
    score: PixelText;
    chips: PixelText;
    hand: PixelText;
    mode: PixelText;
  };

  constructor() {
    super('HeatCheck');
  }

  // ---------------------------------------------------------------- mode hooks

  protected override options(): CoachOptions {
    const opts = this.registry.get('heatOptions') as HeatOptions;
    this.day = opts.day ?? dayKey(new Date());
    this.heat = newHeat();
    this.marks = [];
    this.card = null;
    this.shareFile = null;
    return { seed: dailySeed(this.day), still: opts.still };
  }

  protected override initialSession(): Session {
    // Hand i is createHand({ seed: daySeed + i - 1 }), as in heat.ts newRun().
    return newSession({ seed: this.opts.seed, topUp: false });
  }

  protected override welcomeLine(): string {
    return HEAT_MISC.welcome;
  }

  protected override startNextHand(): Session {
    if (this.over()) throw new Error('The shoe is done');
    return startHand(this.session, { trips: false });
  }

  protected override waitForEv(): boolean {
    return true; // calls are scored, so each one is graded with its EV (close calls included)
  }

  protected override onCall(call: CallResult): void {
    const { heat, change } = applyCall(this.heat, call.verdict);
    this.heat = heat;
    emitSfx({ type: 'heat', change });
    const pose = call.close ? 'advise' : call.verdict === 'right' ? 'nod' : 'wince';
    this.say(heatLine(call, change, multiplier(heat)), pose);
  }

  protected override onSettled(st: Settlement): void {
    this.showResult(st);
    this.marks.push(cleanHand(this.session) ? 'clean' : 'miss');
    if (this.over()) this.showEnd();
  }

  protected override buttonDefs(): ButtonDef[] {
    const d = decision(this.session);
    if (d) {
      const [bet, other] = d.choices;
      return [
        { label: CHOICE_LABELS[bet], primary: true, act: () => void this.choose(bet) },
        { label: CHOICE_LABELS[other], primary: false, act: () => void this.choose(other) },
      ];
    }
    if (this.over()) {
      return [
        { label: 'SHARE', primary: true, act: () => this.share() },
        { label: 'COACH TABLE', primary: false, act: () => this.scene.start('CoachTable') },
        { label: 'TITLE', primary: false, act: () => this.scene.start('Title') },
      ];
    }
    if (canStartHand(this.session)) {
      return [
        { label: this.session.handNo === 0 ? 'DEAL' : 'NEXT HAND', primary: true, act: () => void this.deal() },
        { label: 'COACH TABLE', primary: false, act: () => this.scene.start('CoachTable') },
        { label: 'TITLE', primary: false, act: () => this.scene.start('Title') },
      ];
    }
    return [];
  }

  protected override installHooks(): void {
    super.installHooks();
    window.__coach!.shareCard = () => (this.over() ? this.shareCanvas().toDataURL('image/png') : null);
  }

  protected override snapshotExtra(): Partial<CoachSnapshot> {
    return {
      mode: 'heat',
      heat: {
        day: this.day,
        multiplier: multiplier(this.heat),
        progress: this.heat.progress,
        score: score(this.session.bank, this.heat),
        handsPlayed: this.marks.length,
        over: this.over(),
        hands: [...this.marks],
        correct: this.heat.correct,
        decisions: this.heat.decisions,
        shareReady: this.shareFile !== null,
      },
    };
  }

  // ---------------------------------------------------------------- HUD

  protected override createHud(): void {
    this.heatHud = {
      title: new PixelText(this, 0, 0, 'heat-hud-title', 20),
      bar: this.add.image(0, 0, '__DEFAULT').setOrigin(0, 0),
      streak: new PixelText(this, 0, 0, 'heat-hud-streak', 24),
      heat: new PixelText(this, 0, 0, 'heat-hud-heat', 16),
      score: new PixelText(this, 0, 0, 'heat-hud-score', 18),
      chips: new PixelText(this, 0, 0, 'heat-hud-chips', 16),
      hand: new PixelText(this, 0, 0, 'heat-hud-hand', 16),
      mode: new PixelText(this, 0, 0, 'heat-hud-mode', 18),
    };
    this.heatHud.title.setText('CORRECT-CALL STREAK');
    this.heatHud.mode.setText('DAILY HEAT CHECK');
  }

  private texts(): { score: string; chips: string; hand: string; heat: string } {
    const m = multiplier(this.heat);
    const top = this.heat.tier >= HEAT_TIERS.length - 1;
    const pips = top ? 'MAX' : `${'+'.repeat(this.heat.progress)}${'-'.repeat(HEAT_STEP - this.heat.progress)}`;
    return {
      score: `SCORE ${formatChips(score(this.session.bank, this.heat))}`,
      chips: `CHIPS ${formatChips(this.session.bank)}`,
      hand: `HAND ${Math.min(this.session.handNo, SHOE_HANDS)}/${SHOE_HANDS}`,
      heat: `HEAT ${m}X ${pips}`,
    };
  }

  protected override layoutHud(): void {
    if (!this.heatHud) return;
    const insets = (this.registry.get('insets') as Insets | undefined) ?? { left: 0, right: 0, top: 0, bottom: 0 };
    const a = hudAnchors(safeRect(this.view(), insets), SPOTS);
    const h = this.heatHud;
    const t = this.texts();
    h.title.setPosition(a.left - 2, a.top - 2);
    h.bar.setPosition(a.left, a.top + 11);
    h.streak.setPosition(a.left - 2, a.top + 24);
    h.heat.setPosition(a.left - 2, a.top + 35);
    const right = (p: PixelText, text: string, y: number) => p.setPosition(a.right + 2 - (textWidth(text) + 4), y);
    right(h.score, t.score, a.top - 2);
    right(h.chips, t.chips, a.top + 9);
    right(h.hand, t.hand, a.top + 20);
    right(h.mode, 'DAILY HEAT CHECK', a.top + 31);
  }

  protected override refreshHud(): void {
    if (!this.heatHud) return;
    const s = this.session;
    const lit = Math.min(10, s.streak);
    const t = this.texts();
    this.heatHud.bar.setTexture(addPixelTexture(this, `heat-${lit}`, drawHeatBar(lit)));
    this.heatHud.streak.setText(`STREAK ${s.streak}  BEST ${s.best}`);
    this.heatHud.heat.setText(t.heat);
    this.heatHud.score.setText(t.score);
    this.heatHud.chips.setText(t.chips);
    this.heatHud.hand.setText(t.hand);
    this.layoutHud();
  }

  // ---------------------------------------------------------------- end of the shoe

  private over(): boolean {
    return runOver({ day: this.day, session: this.session, heat: this.heat, hands: this.marks });
  }

  private result(): HeatResult {
    return runResult({ day: this.day, session: this.session, heat: this.heat, hands: this.marks });
  }

  private showEnd(): void {
    const r = this.result();
    const key = `heat-card-${r.day}-${r.score}-${r.correct}-${r.decisions}-${r.bestStreak}-${r.hands.join('')}`;
    this.card = this.add.image(CARD_X, CARD_Y, addPixelTexture(this, key, drawShareCard(r))).setOrigin(0, 0);
    this.children.bringToTop(this.card);
    this.say(HEAT_MISC.done, 'nod');
    this.children.bringToTop(this.bubble); // Artie's line stays readable over the card's corner
    const day = r.day;
    this.shareCanvas().toBlob((blob) => {
      if (blob && this.over() && this.day === day) this.shareFile = new File([blob], `railbird-heat-${day}.png`, { type: 'image/png' });
    }, 'image/png');
  }

  /** The full-size 1200×630 card on a canvas. */
  private shareCanvas(): HTMLCanvasElement {
    const img = scaleImage(drawShareCard(this.result()), 3);
    const canvas = document.createElement('canvas');
    canvas.width = img.w;
    canvas.height = img.h;
    const ctx = canvas.getContext('2d')!;
    const data = ctx.createImageData(img.w, img.h);
    data.data.set(img.data);
    ctx.putImageData(data, 0, 0);
    return canvas;
  }

  /**
   * Web Share with the PNG where the browser takes files, otherwise a download. Web Share is called
   * synchronously inside the tap (WebKit needs the user gesture), so the file is built ahead in showEnd().
   */
  private share(): void {
    const file = this.shareFile;
    if (!file) return; // still encoding; the next tap will have it
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
    if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
      nav.share({ files: [file], text: shareText(this.result()) }).catch((err: Error) => {
        if (err.name !== 'AbortError') this.download(file); // AbortError: the player closed the share sheet
      });
      return;
    }
    this.download(file);
  }

  private download(file: File): void {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
