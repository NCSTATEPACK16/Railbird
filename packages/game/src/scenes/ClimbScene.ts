// High-Limit Climb floor (brief §6, PLAN §9 S7): the Coach Table's hand flow with a hand count, a chip
// quota and the power-ups bought in the Comp Shop. The run is pure (src/climb/climb.ts) and lives in the
// registry ('climbRun') so the shop and the floor hand it back and forth.
import Phaser from 'phaser';
import { HOT_TRIPS_PAY_TABLE, MODIFIERS, type Settlement } from '@railbird/core';
import { textWidth } from '../cards/glyphs';
import { PALETTE, type PixelImage } from '../cards/pixels';
import { addPixelTexture } from '../cards/textures';
import {
  canDeal,
  climbAdvance,
  climbDeal,
  climbDecide,
  floorOf,
  FLOORS,
  newRun,
  type ClimbRun,
} from '../climb/climb';
import { changedLine, CLIMB_MISC } from '../climb/climbLines';
import { loadMeta, recordRun, saveMeta, type ClimbMeta, type KeyValueStore } from '../climb/meta';
import { reactionLine } from '../coach/lines';
import { decision, type CallResult, type Choice, type Session } from '../coach/session';
import { formatChips } from '../heat/shareCard';
import { drawFeltPrint, drawPanel } from '../table/coachArt';
import type { CoachSnapshot } from '../testHooks';
import { PixelText } from '../ui/PixelText';
import { hudAnchors } from '../view/coachLayout';
import { safeRect, type Insets } from '../view/scaling';
import { SPOTS } from '../view/spots';
import { CHOICE_LABELS, CoachTableScene, type ButtonDef, type CoachOptions } from './CoachTableScene';
import type { ModeKey } from './modes';

/** Where the floor-result panel sits (inside the core, left of the buttons, over the board). */
const RESULT_X = 330;
const RESULT_Y = 110;

export interface ClimbOptions extends CoachOptions {
  store: KeyValueStore;
}

export class ClimbScene extends CoachTableScene {
  private run!: ClimbRun;
  private meta!: ClimbMeta;
  private endPanel: Phaser.GameObjects.Image | null = null;
  private climbHud!: { floor: PixelText; quota: PixelText; power: PixelText[]; chips: PixelText; comps: PixelText; mode: PixelText };

  constructor() {
    super('Climb');
  }

  // ---------------------------------------------------------------- mode hooks

  protected override options(): CoachOptions {
    const opts = this.registry.get('climbOptions') as ClimbOptions;
    this.meta = loadMeta(opts.store);
    this.endPanel = null;
    const run = this.registry.get('climbRun') as ClimbRun | undefined;
    // Normally the shop hands over a run on its floor; a direct start begins a run with nothing bought.
    this.run = run && run.phase === 'floor' ? run : { ...newRun({ seed: opts.seed }), phase: 'floor' };
    this.registry.set('climbRun', this.run);
    return opts;
  }

  protected override modeKey(): ModeKey {
    return 'Climb';
  }

  protected override modeTitle(): string {
    return 'HIGH-LIMIT CLIMB';
  }

  protected override feltKey(): string {
    return this.run.effects.active.join('+') || 'plain';
  }

  protected override drawFelt(table: PixelImage): void {
    const on = (id: string) => this.run.effects.active.includes(id as never);
    drawFeltPrint(table, SPOTS, {
      ...(on('dealerStumbles') ? { qualifier: 'PAIR, OR ANTE PAYS 1:1' } : {}),
      ...(on('hotTrips') ? { trips: HOT_TRIPS_PAY_TABLE } : {}),
    });
  }

  protected override initialSession(): Session {
    this.trips = this.run.trips;
    return this.run.session;
  }

  protected override welcomeLine(): string {
    const f = floorOf(this.run);
    return CLIMB_MISC.floor(f.name, f.hands, f.quota);
  }

  protected override startNextHand(): Session {
    this.setRun(climbDeal({ ...this.run, trips: this.trips }));
    return this.run.session;
  }

  protected override applyChoice(choice: Choice): CallResult {
    const { run, call } = climbDecide(this.run, choice);
    this.setRun(run);
    return call;
  }

  protected override advanceHand(): void {
    this.setRun(climbAdvance(this.run));
  }

  protected override waitForEv(): boolean {
    return true; // comps come from graded calls, so every call is graded with its EV
  }

  protected override onCall(call: CallResult): void {
    this.say(reactionLine(call), call.close ? 'advise' : call.verdict === 'right' ? 'nod' : 'wince');
  }

  protected override onSettled(st: Settlement): void {
    this.showResult(st);
    const extra = this.run.lastSettlement ? changedLine(this.run.lastSettlement) : null;
    if (extra) this.say(extra, 'nod');
    if (this.run.phase === 'cleared' || this.run.phase === 'failed') this.showEnd();
  }

  protected override toggleTrips(): void {
    super.toggleTrips();
    this.setRun({ ...this.run, trips: this.trips });
  }

  protected override buttonDefs(): ButtonDef[] {
    if (this.menuOpen) return this.menuDefs();
    const d = decision(this.session);
    if (d) {
      const [bet, other] = d.choices;
      return [
        { label: CHOICE_LABELS[bet], primary: true, act: () => void this.choose(bet) },
        { label: CHOICE_LABELS[other], primary: false, act: () => void this.choose(other) },
      ];
    }
    if (this.run.phase === 'cleared' || this.run.phase === 'failed') {
      return [{ label: 'NEW RUN', primary: true, act: () => this.newRun() }, this.modesButton()];
    }
    if (this.run.phase === 'shop') {
      return [{ label: 'COMP SHOP', primary: true, act: () => this.scene.start('CompShop') }, this.modesButton()];
    }
    if (canDeal(this.run)) {
      return [
        { label: this.session.handNo === 0 || this.run.handsPlayed === 0 ? 'DEAL' : 'NEXT HAND', primary: true, act: () => void this.deal() },
        { label: this.trips ? 'TRIPS: ON' : 'TRIPS: OFF', primary: false, act: () => this.toggleTrips() },
        this.modesButton(),
      ];
    }
    return [];
  }

  private setRun(run: ClimbRun): void {
    this.run = run;
    this.session = run.session;
    this.registry.set('climbRun', run);
  }

  private newRun(): void {
    // The finished run stays in the registry so the shop seeds the next one from it (nextRun).
    this.scene.start('CompShop');
  }

  // ---------------------------------------------------------------- end of the floor

  private showEnd(): void {
    const opts = this.registry.get('climbOptions') as ClimbOptions;
    this.meta = recordRun(this.meta, this.run);
    saveMeta(opts.store, this.meta);
    const f = floorOf(this.run);
    const cleared = this.run.phase === 'cleared';
    const unlocked = FLOORS[this.run.floor + 1];
    const next = cleared && unlocked ? `${unlocked.name} UNLOCKED` : `BEST FLOOR ${this.meta.bestFloor}`;
    const lines = [
      cleared ? `${f.name} CLEARED` : 'RUN OVER',
      `CHIPS ${formatChips(this.run.session.bank)} / QUOTA ${formatChips(f.quota)}`,
      `HANDS ${this.run.handsPlayed}/${f.hands}`,
      `COMPS EARNED ${this.run.compsEarned}`,
      next,
      cleared ? 'IT OPENS IN A LATER BUILD' : `RUNS ${this.meta.runs}`,
    ];
    const colours = [cleared ? PALETTE.warm : PALETTE.accentLight, PALETTE.cream, PALETTE.cream, PALETTE.cream, PALETTE.goldPale, PALETTE.mute];
    const key = `climb-end:${lines.join('|')}`;
    this.endPanel = this.add.image(RESULT_X, RESULT_Y, addPixelTexture(this, key, drawPanel(lines, colours))).setOrigin(0, 0);
    this.children.bringToTop(this.endPanel);
    this.say(cleared ? CLIMB_MISC.cleared(f.name) : CLIMB_MISC.failed, cleared ? 'nod' : 'wince');
    this.children.bringToTop(this.bubble);
  }

  // ---------------------------------------------------------------- HUD

  protected override createHud(): void {
    this.climbHud = {
      floor: new PixelText(this, 0, 0, 'climb-hud-floor', 26),
      quota: new PixelText(this, 0, 0, 'climb-hud-quota', 26),
      power: [0, 1, 2].map((i) => new PixelText(this, 0, 0, `climb-hud-power-${i}`, 22, PALETTE.goldPale)),
      chips: new PixelText(this, 0, 0, 'climb-hud-chips', 16),
      comps: new PixelText(this, 0, 0, 'climb-hud-comps', 16),
      mode: new PixelText(this, 0, 0, 'climb-hud-mode', 18),
    };
    this.climbHud.mode.setText('HIGH-LIMIT CLIMB'); // the base HUD is never created here
  }

  private texts(): { floor: string; quota: string; power: string[]; chips: string; comps: string } {
    const f = floorOf(this.run);
    const power = this.run.effects.active.map((id) =>
      id === 'insurance4x' ? `${MODIFIERS[id].name}: ${this.run.effects.insuranceUsed ? 'USED' : 'READY'}` : MODIFIERS[id].name,
    );
    return {
      floor: `${f.name}  HAND ${Math.min(this.run.handsPlayed + (this.handLive() ? 1 : 0), f.hands)}/${f.hands}`,
      quota: `QUOTA ${formatChips(f.quota)}`,
      power,
      chips: `CHIPS ${formatChips(this.run.session.bank)}`,
      comps: `COMPS ${this.run.comps}`,
    };
  }

  private handLive(): boolean {
    const h = this.run.session.hand;
    return h !== null && h.phase !== 'SETTLE';
  }

  protected override layoutHud(): void {
    if (!this.climbHud) return;
    const insets = (this.registry.get('insets') as Insets | undefined) ?? { left: 0, right: 0, top: 0, bottom: 0 };
    const a = hudAnchors(safeRect(this.view(), insets), SPOTS);
    const h = this.climbHud;
    const t = this.texts();
    h.floor.setPosition(a.left - 2, a.top - 2);
    h.quota.setPosition(a.left - 2, a.top + 9);
    h.power.forEach((p, i) => p.setPosition(a.left - 2, a.top + 20 + i * 11).setVisible(i < t.power.length));
    const right = (p: PixelText, text: string, y: number) => p.setPosition(a.right + 2 - (textWidth(text) + 4), y);
    right(h.chips, t.chips, a.top - 2);
    right(h.comps, t.comps, a.top + 9);
    right(h.mode, 'HIGH-LIMIT CLIMB', a.top + 20);
  }

  protected override refreshHud(): void {
    if (!this.climbHud || !this.run) return;
    const t = this.texts();
    this.climbHud.floor.setText(t.floor);
    this.climbHud.quota.setText(t.quota);
    this.climbHud.power.forEach((p, i) => p.setText(t.power[i] ?? ''));
    this.climbHud.chips.setText(t.chips);
    this.climbHud.comps.setText(t.comps);
    this.layoutHud();
  }

  // ---------------------------------------------------------------- hooks

  protected override snapshotExtra(): Partial<CoachSnapshot> {
    const f = floorOf(this.run);
    return {
      mode: 'climb',
      climb: {
        phase: this.run.phase,
        floor: f.name,
        handsPlayed: this.run.handsPlayed,
        hands: f.hands,
        quota: f.quota,
        comps: this.run.comps,
        active: [...this.run.effects.active],
        insuranceUsed: this.run.effects.insuranceUsed,
        trips: this.run.trips,
        lastChange: [...(this.run.lastSettlement?.changedBy ?? [])],
        meta: { ...this.meta, unlocks: [...this.meta.unlocks] },
      },
    };
  }
}
