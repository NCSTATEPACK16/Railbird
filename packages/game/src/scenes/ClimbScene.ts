// High-Limit Climb floor (brief §6; S7 and docs/specs/2026-12-02-climb-floors.md): the Coach Table's hand
// flow with a hand count, a chip quota and the power-ups bought in the Comp Shop, on the floor's own look.
// The run is pure (src/climb/climb.ts) and lives in the registry ('climbRun') so the shop and the floor hand
// it back and forth.
import { HOT_TRIPS_PAY_TABLE, MODIFIERS, visibleBoard, type ModifierId, type Settlement } from '@railbird/core';
import { CardView } from '../cards/CardView';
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
  whispering,
  type ClimbRun,
} from '../climb/climb';
import { changedLine, CLIMB_MISC, peekLine, peekWhisperLine, whisperLine } from '../climb/climbLines';
import { applyFloorLook, drawFloorSign } from '../climb/floorLook';
import { loadMeta, recordRun, saveMeta, type ClimbMeta, type KeyValueStore } from '../climb/meta';
import { PeekEvClient } from '../climb/peekEv';
import type { EvResponse } from '../coach/ev';
import { reactionLine } from '../coach/lines';
import { decision, setEv, type CallResult, type Choice, type Session } from '../coach/session';
import { fillCost } from '../coach/summary';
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
/** The HUD lists at most one line per power-up. */
const POWER_LINES = 5;

export interface ClimbOptions extends CoachOptions {
  store: KeyValueStore;
}

export class ClimbScene extends CoachTableScene {
  private run!: ClimbRun;
  private meta!: ClimbMeta;
  private endLines: string[] = [];
  /** Peek's face-up copy of Dolly's first card, laid over it from the flop to the next deal. */
  private peekView: CardView | null = null;
  /** The decision Coach's Whisper last spoke for. */
  private whispered = '';
  private climbHud!: { floor: PixelText; quota: PixelText; power: PixelText[]; chips: PixelText; comps: PixelText; mode: PixelText };

  constructor() {
    super('Climb');
  }

  override create(): void {
    super.create();
    // Peek decisions are graded with the EV that knows the shown card, so they answer here, not in the worker.
    this.ev.destroy();
    this.ev = new PeekEvClient((res) => this.onEvAnswer(res), () => this.run.peek);
  }

  /** As the Coach Table's EV callback: the answer feeds the grade, the log, and frees the waiting buttons. */
  private onEvAnswer(res: EvResponse): void {
    this.evAnswered = res.id;
    if (res.ev) {
      this.session = setEv(this.session, res.id, res.ev);
      this.log = fillCost(this.log, res.id, res.ev);
    }
    if (res.id === this.evWait) {
      this.evWait = null;
      this.busyFlow = false;
      this.refresh();
    }
  }

  // ---------------------------------------------------------------- mode hooks

  protected override options(): CoachOptions {
    const opts = this.registry.get('climbOptions') as ClimbOptions;
    this.meta = loadMeta(opts.store);
    this.endLines = [];
    this.peekView = null;
    this.whispered = '';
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

  protected override tableBackdrop(): 'lounge' | 'atlantic_city' | 'vegas' | 'monaco' {
    const id = this.run ? floorOf(this.run).id : 'tunica';
    if (id === 'atlanticCity') return 'atlantic_city';
    if (id === 'vegas') return 'vegas';
    if (id === 'monaco') return 'monaco';
    return 'lounge';
  }

  override preload(): void {
    super.preload();
    for (const bg of ['lounge', 'atlantic_city', 'vegas', 'monaco'] as const) {
      const key = `table-backdrop-${bg}`;
      if (!this.textures.exists(key)) this.load.image(key, `assets/tables/table_${bg}.png`);
    }
  }

  protected override feltKey(): string {
    return `${floorOf(this.run).id}:${this.run.effects.active.join('+') || 'plain'}`;
  }

  protected override drawFelt(table: PixelImage): void {
    const on = (id: ModifierId) => this.run.effects.active.includes(id);
    if (!this.textures.exists(`table-backdrop-${this.tableBackdrop()}`)) {
      applyFloorLook(table, floorOf(this.run).id);
    }
    drawFloorSign(table, floorOf(this.run), this.run.floor);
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
    this.clearPeek();
    this.setRun(climbDeal({ ...this.run, trips: this.trips }));
    return this.run.session;
  }

  protected override applyChoice(choice: Choice): CallResult {
    // this.session holds the decision's EV (the EV callback writes it there), so the grade can use it.
    // A Whisper is spent only on a decision Artie actually whispered.
    const whispered = this.whispered === decision(this.session)?.id;
    const { run, call } = climbDecide({ ...this.run, session: this.session }, choice, { whispered });
    this.setRun(run);
    return call;
  }

  protected override advanceHand(): void {
    this.setRun(climbAdvance({ ...this.run, session: this.session }));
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
    if (this.run.phase !== 'floor') this.showEnd();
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

  protected override refresh(): void {
    super.refresh();
    this.whisper();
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

  // ---------------------------------------------------------------- Peek and Coach's Whisper

  /** After the board turns: at the flop of a peek hand, Dolly's first card is shown face up. */
  protected override async revealBoard(): Promise<void> {
    await super.revealBoard();
    const card = this.run.peek;
    const hand = this.session.hand;
    if (card === null || this.peekView || !hand || visibleBoard(hand).length < 3) return;
    const real = this.cards[1]!;
    const view = new CardView(this, card, real.rest, { sway: false, rng: this.rng });
    this.peekView = view;
    real.setVisible(false); // the copy lies over it; the real card still turns at the showdown, unseen
    this.children.bringToTop(view);
    await view.deal(real.rest, real.rest, 0);
    this.flipSound(1);
    await view.flip(0);
    this.say(peekLine(card, this.run.effects.peeksLeft), 'advise');
  }

  private clearPeek(): void {
    this.peekView?.destroy();
    this.peekView = null;
  }

  /** Coach's Whisper: once a decision's EV is in, Artie says both numbers, once per decision. */
  private whisper(): void {
    const d = decision(this.session);
    const ev = this.session.ev;
    if (!d || !ev || this.busyFlow || this.whispered === d.id || !whispering(this.run)) return;
    const evs = d.choices.map((c) => ev.evByAction[c]);
    if (evs.some((x) => x === undefined)) return; // never whisper a made-up number
    this.whispered = d.id;
    const choices = d.choices.map((c, i) => ({ label: CHOICE_LABELS[c], ev: evs[i]! }));
    const left = this.run.effects.whispersLeft;
    // At the flop of a peek hand the Peek line has only just gone up: say both, or the Whisper would hide it.
    const peek = this.run.peek;
    const line = peek !== null && this.peekView && d.street === 'flop' ? peekWhisperLine(peek, choices, left) : whisperLine(choices, left);
    this.say(line, 'advise');
  }

  override update(time: number, delta: number): void {
    super.update(time, delta);
    this.peekView?.step(delta * this.speed);
  }

  // ---------------------------------------------------------------- end of the floor

  /** The floor whose hands are on the table: the one just cleared while the run waits in the shop. */
  private tableFloor(): number {
    return this.run.phase === 'shop' ? this.run.floor - 1 : this.run.floor;
  }

  private showEnd(): void {
    const opts = this.registry.get('climbOptions') as ClimbOptions;
    const runOver = this.run.phase === 'cleared' || this.run.phase === 'failed';
    if (runOver) {
      this.meta = recordRun(this.meta, this.run);
      saveMeta(opts.store, this.meta);
    }
    const played = FLOORS[this.tableFloor()]!;
    const chips = `CHIPS ${formatChips(this.run.lastFloorBank ?? this.run.session.bank)} / QUOTA ${formatChips(played.quota)}`;
    const common = [chips, `HANDS ${this.run.handsPlayed}/${played.hands}`, `COMPS EARNED ${this.run.compsEarned}`];
    let lines: string[];
    let line: string;
    if (this.run.phase === 'shop') {
      const next = floorOf(this.run);
      lines = [`${played.name} CLEARED`, ...common, `NEXT: FLOOR ${this.run.floor + 1} ${next.name}`, `QUOTA ${formatChips(next.quota)} IN ${next.hands} HANDS`];
      line = CLIMB_MISC.floorCleared(played.name, next.name);
    } else if (this.run.phase === 'cleared') {
      lines = ['RUN CLEARED!', ...common, `RUNS CLEARED ${this.meta.clears}`, `RUNS ${this.meta.runs}`];
      line = CLIMB_MISC.runCleared;
    } else {
      const reached = FLOORS[this.meta.bestReached - 1]?.name ?? played.name;
      lines = [`RUN OVER ON ${played.name}`, ...common, `FURTHEST: ${reached}`, `RUNS ${this.meta.runs}`];
      line = CLIMB_MISC.failed;
    }
    const good = this.run.phase !== 'failed';
    const colours = [good ? PALETTE.warm : PALETTE.accentLight, PALETTE.cream, PALETTE.cream, PALETTE.cream, PALETTE.goldPale, PALETTE.mute];
    this.endLines = lines;
    const key = `climb-end:${lines.join('|')}`;
    const panel = this.add.image(RESULT_X, RESULT_Y, addPixelTexture(this, key, drawPanel(lines, colours))).setOrigin(0, 0);
    this.children.bringToTop(panel);
    this.say(line, good ? 'nod' : 'wince');
    this.children.bringToTop(this.bubble);
  }

  // ---------------------------------------------------------------- HUD

  protected override createHud(): void {
    this.climbHud = {
      floor: new PixelText(this, 0, 0, 'climb-hud-floor', 26),
      quota: new PixelText(this, 0, 0, 'climb-hud-quota', 26),
      power: Array.from({ length: POWER_LINES }, (_, i) => new PixelText(this, 0, 0, `climb-hud-power-${i}`, 22, PALETTE.goldPale)),
      chips: new PixelText(this, 0, 0, 'climb-hud-chips', 16),
      comps: new PixelText(this, 0, 0, 'climb-hud-comps', 16),
      mode: new PixelText(this, 0, 0, 'climb-hud-mode', 18),
    };
    this.climbHud.mode.setText('HIGH-LIMIT CLIMB'); // the base HUD is never created here
  }

  private powerText(id: ModifierId): string {
    const fx = this.run.effects;
    if (id === 'insurance4x') return `${MODIFIERS[id].name}: ${fx.insuranceUsed ? 'USED' : 'READY'}`;
    if (id === 'peek') return `PEEK: ${fx.peeksLeft} LEFT`;
    if (id === 'whisper') return `WHISPER: ${fx.whispersLeft} LEFT`;
    return MODIFIERS[id].name;
  }

  private texts(): { floor: string; quota: string; power: string[]; chips: string; comps: string } {
    const f = FLOORS[this.tableFloor()]!;
    const hand = Math.min(this.run.handsPlayed + (this.handLive() ? 1 : 0), f.hands);
    return {
      floor: `${f.name}  HAND ${hand}/${f.hands}`,
      quota: `QUOTA ${formatChips(f.quota)}`,
      power: this.run.effects.active.map((id) => this.powerText(id)),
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
    const f = FLOORS[this.tableFloor()]!;
    const fx = this.run.effects;
    return {
      mode: 'climb',
      climb: {
        phase: this.run.phase,
        floor: f.name,
        floorIndex: this.tableFloor(),
        floorsCleared: this.run.floorsCleared,
        handsPlayed: this.run.handsPlayed,
        hands: f.hands,
        quota: f.quota,
        comps: this.run.comps,
        active: [...fx.active],
        insuranceUsed: fx.insuranceUsed,
        trips: this.run.trips,
        lastChange: [...(this.run.lastSettlement?.changedBy ?? [])],
        peeksLeft: fx.peeksLeft,
        whispersLeft: fx.whispersLeft,
        peek: this.run.peek,
        peekShown: this.peekView !== null,
        endPanel: [...this.endLines],
        meta: { ...this.meta, unlocks: [...this.meta.unlocks] },
      },
    };
  }
}

