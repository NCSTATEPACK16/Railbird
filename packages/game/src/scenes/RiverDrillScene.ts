// River Outs Speed Round (brief §6): ten river boards, BET 1X or FOLD on an 8-second clock, with an optional
// guess at the dealer-out count. The logic is src/drills/riverRound.ts; this scene draws it and runs the clock.
import Phaser from 'phaser';
import { emitSfx } from '../audio/bus';
import { bubbleLines } from '../coach/bubble';
import {
  BOARD_MS,
  BRACKETS,
  dealRiverBoard,
  gradeRiver,
  newRiverRound,
  recordRiver,
  RIVER_LINES,
  ROUND_BOARDS,
  type RiverBoard,
  type RiverChoice,
  type RiverResult,
  type RiverRound,
} from '../drills/riverRound';
import type { MenuSnapshot } from '../testHooks';
import { UI } from '../ui/colours';
import { RIVER, riverSlots } from '../ui/drillLayout';
import { CENTRE_X } from '../ui/menuLayout';
import type { MenuDef } from './MenuScene';
import { cardNames, DrillScene } from './DrillScene';

const FEEDBACK_W = 400;
const colour = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;

export class RiverDrillScene extends DrillScene {
  private board!: RiverBoard;
  private round: RiverRound = newRiverRound();
  private result: RiverResult | null = null;
  private bracket: number | null = null;
  /**
   * When the board was drawn (performance.now()), or null while the clock is stopped. A wall clock, not the scene
   * clock: the scene clock is stale until the scene's first update, and a board drawn then would get free time.
   */
  private startedAt: number | null = null;
  private timer!: Phaser.GameObjects.Graphics;
  private over = false;
  private newBest = false;

  constructor() {
    super('RiverDrill');
  }

  protected layout(labels: string[]) {
    return riverSlots(labels);
  }

  protected override snapshotExtra(): Partial<MenuSnapshot> {
    const r = this.result;
    return {
      drill: {
        kind: 'river',
        stats: { ...this.stats() },
        hole: cardNames(this.board.hole),
        board: cardNames(this.board.board),
        advised: this.board.advice.action,
        solver: this.board.ev.action,
        close: this.board.close,
        outs: this.board.outs,
        answered: r !== null,
        bracket: this.bracket,
        result: r ? { right: r.right, line: r.line, outsLine: r.outsLine, points: r.points } : null,
        round: { ...this.round },
        over: this.over,
      },
    };
  }

  protected build(): void {
    this.timer = this.add.graphics().setDepth(2);
    this.round = newRiverRound();
    this.over = false;
    this.newBest = false;
    this.next();
  }

  override update(): void {
    if (this.startedAt === null) return;
    const left = Math.max(0, BOARD_MS - (performance.now() - this.startedAt));
    this.drawTimer(left);
    if (left <= 0) this.answer(null);
  }

  private next(): void {
    this.board = dealRiverBoard(this.rng);
    this.result = null;
    this.bracket = null;
    this.startedAt = performance.now();
    this.draw();
  }

  private pick(i: number): void {
    if (this.result) return;
    this.bracket = this.bracket === i ? null : i;
    this.relabel(this.answerDefs());
  }

  private answer(choice: RiverChoice | null): void {
    if (this.result || this.startedAt === null) return;
    const ms = choice === null ? BOARD_MS + 1 : performance.now() - this.startedAt;
    this.startedAt = null;
    this.result = gradeRiver(this.board, { choice, bracket: this.bracket, ms });
    this.round = recordRiver(this.round, this.result);
    emitSfx({ type: 'heat', change: this.result.right ? 'up' : 'down' });
    if (this.round.done) {
      const before = this.stats().riverBest;
      const score = this.round.score;
      this.newBest = score > before;
      this.saveStats((d) => ({ ...d, riverBest: Math.max(d.riverBest, score), riverRounds: d.riverRounds + 1 }));
    }
    this.draw();
  }

  private answerDefs(): MenuDef[] {
    return [
      ...BRACKETS.map((b, i) => ({ label: b.label, primary: this.bracket === i, act: () => this.pick(i) })),
      { label: 'BET 1X', primary: true, act: () => this.answer('bet1x') },
      { label: 'FOLD', primary: true, act: () => this.answer('fold') },
    ];
  }

  private drawTimer(left: number): void {
    const w = Math.round((RIVER.timerW * left) / BOARD_MS);
    const low = left < BOARD_MS / 4;
    this.timer
      .clear()
      .fillStyle(colour(UI.panel), 1)
      .fillRect(RIVER.timerX, RIVER.timerY, RIVER.timerW, 6)
      .fillStyle(colour(low ? UI.down : UI.title), 1)
      .fillRect(RIVER.timerX, RIVER.timerY, w, 6);
  }

  private header(): void {
    const n = Math.min(ROUND_BOARDS, this.round.boards + (this.result ? 0 : 1));
    const best = this.stats().riverBest;
    this.centredText([`RIVER SPEED ROUND   BOARD ${n}/${ROUND_BOARDS}   SCORE ${this.round.score}   BEST ${best}`], RIVER.header, UI.label, 1, UI.shadow);
  }

  private draw(): void {
    this.clearTexts();
    this.clearCards();
    if (this.over) {
      this.drawEnd();
      return;
    }
    this.header();
    this.drawTimer(this.result ? 0 : BOARD_MS);
    this.cardRow(this.board.board, CENTRE_X, RIVER.boardY);
    this.cardRow(this.board.hole, CENTRE_X, RIVER.holeY);
    this.text(['BOARD'], 300, RIVER.boardY + 32, UI.muted, { shadow: UI.shadow });
    this.text(['YOU'], 392, RIVER.holeY + 32, UI.muted, { shadow: UI.shadow });
    const r = this.result;
    if (!r) {
      this.centredText([this.round.boards === 0 ? RIVER_LINES.intro.toUpperCase() : 'GUESS THE DEALER OUTS FOR +50. OPTIONAL.'], RIVER.bracketLabel, UI.muted);
      this.setButtons(this.answerDefs());
      return;
    }
    const verdict = r.timedOut ? RIVER_LINES.timeUp.toUpperCase() : r.right ? `RIGHT  +${r.points}` : 'NOT QUITE';
    const guess = this.bracket === null ? '' : r.bracketRight ? '  OUTS GUESS RIGHT' : `  YOU GUESSED ${BRACKETS[this.bracket]!.label}`;
    const lines = [r.outsLine + guess, ...bubbleLines(r.line, FEEDBACK_W)];
    this.centredText([verdict], RIVER.feedback - 4, r.right ? UI.up : UI.down, 1, UI.shadow);
    this.centredLines(lines, RIVER.feedback + 8, UI.text);
    this.setButtons([
      { label: this.round.done ? 'SCORE' : 'NEXT', primary: true, act: () => (this.round.done ? this.finish() : this.next()) },
      { label: 'QUIT', primary: false, act: () => this.scene.start('Drills') },
    ]);
  }

  private finish(): void {
    this.over = true;
    this.draw();
  }

  private drawEnd(): void {
    this.timer.clear();
    const best = this.stats().riverBest;
    this.centredText(['ROUND OVER'], 40, UI.title, 2, UI.shadow);
    this.centredText([`SCORE ${this.round.score}`], 90, UI.text, 2, UI.shadow);
    this.centredText([this.newBest ? RIVER_LINES.best.toUpperCase() : `BEST ${best}`], 124, this.newBest ? UI.up : UI.label, 1, UI.shadow);
    this.centredText([`RIGHT ${this.round.right}/${ROUND_BOARDS}`], 142, UI.label, 1, UI.shadow);
    this.centredText(['FAST AND RIGHT SCORES MOST. THE BONUS IS FOR THE OUTS GUESS.'], 176, UI.muted);
    this.setButtons([
      { label: 'PLAY AGAIN', primary: true, act: () => this.scene.restart() },
      { label: 'DRILLS', primary: false, act: () => this.scene.start('Drills') },
    ]);
  }
}
