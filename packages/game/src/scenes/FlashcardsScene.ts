// Preflop Flashcards (brief §6): two cards, BET 4X or CHECK, then the verdict, Artie's rule line and the EV gap.
// The logic is src/drills/flashcards.ts; this scene only draws it.
import { emitSfx } from '../audio/bus';
import { bubbleLines } from '../coach/bubble';
import { drawFlashcard, FLASH_LINES, gradeFlashcard, newFlashRun, recordFlash, type FlashChoice, type Flashcard, type FlashResult, type FlashRun } from '../drills/flashcards';
import type { MenuSnapshot } from '../testHooks';
import { UI } from '../ui/colours';
import { FLASH, flashSlots } from '../ui/drillLayout';
import { CENTRE_X } from '../ui/menuLayout';
import { cardNames, DrillScene } from './DrillScene';

const FEEDBACK_W = 320;

export class FlashcardsScene extends DrillScene {
  private card!: Flashcard;
  private run: FlashRun = newFlashRun();
  private result: FlashResult | null = null;

  constructor() {
    super('Flashcards');
  }

  protected layout(labels: string[]) {
    return flashSlots(labels);
  }

  protected override snapshotExtra(): Partial<MenuSnapshot> {
    const { seen, right, run, bestRun } = this.run;
    return {
      drill: {
        kind: 'flash',
        stats: { ...this.stats() },
        hole: cardNames(this.card.hole),
        advised: this.card.cls.action,
        answered: this.result !== null,
        result: this.result ? { right: this.result.right, line: this.result.line, gapLine: this.result.gapLine } : null,
        run: { seen, right, run, bestRun },
      },
    };
  }

  protected build(): void {
    this.run = newFlashRun();
    this.deal();
  }

  private deal(): void {
    this.card = drawFlashcard(this.rng, new Set(this.run.misses));
    this.result = null;
    this.draw();
  }

  private answer(choice: FlashChoice): void {
    if (this.result) return;
    this.result = gradeFlashcard(this.card.hole, choice);
    this.run = recordFlash(this.run, this.result);
    const right = this.result.right;
    const run = this.run.run;
    this.saveStats((d) => ({
      ...d,
      flashSeen: d.flashSeen + 1,
      flashRight: d.flashRight + (right ? 1 : 0),
      flashBestRun: Math.max(d.flashBestRun, run),
    }));
    emitSfx({ type: 'heat', change: right ? 'up' : 'down' });
    this.draw();
  }

  private draw(): void {
    this.clearTexts();
    this.clearCards();
    this.centredText(['PREFLOP FLASHCARDS'], FLASH.title, UI.title, 2, UI.shadow);
    const best = Math.max(this.stats().flashBestRun, this.run.bestRun);
    this.centredText([`RIGHT ${this.run.right}/${this.run.seen}   RUN ${this.run.run}   BEST RUN ${best}`], FLASH.stats, UI.label, 1, UI.shadow);
    this.cardRow(this.card.hole, CENTRE_X, FLASH.cardsY);
    const r = this.result;
    if (!r) {
      this.centredText(['BET 4X OR CHECK?'], FLASH.ask, UI.text, 1, UI.shadow);
      if (this.run.seen === 0) this.centredLines(bubbleLines(FLASH_LINES.intro, FEEDBACK_W), FLASH.feedback, UI.muted, false);
      this.setButtons([
        { label: 'BET 4X', primary: true, act: () => this.answer('bet4x') },
        { label: 'CHECK', primary: true, act: () => this.answer('check') },
        { label: 'DONE', primary: false, act: () => this.scene.start('Drills') },
      ]);
      return;
    }
    this.centredText([(r.right ? FLASH_LINES.right : FLASH_LINES.wrong).toUpperCase()], FLASH.ask, r.right ? UI.up : UI.down, 1, UI.shadow);
    const take = bubbleLines(r.line, FEEDBACK_W);
    this.centredLines(take, FLASH.feedback, UI.text);
    this.centredText([r.gapLine], FLASH.feedback + take.length * 9 + 6, UI.label, 1, UI.shadow);
    this.setButtons([
      { label: 'NEXT CARD', primary: true, act: () => this.deal() },
      { label: 'DONE', primary: false, act: () => this.scene.start('Drills') },
    ]);
  }
}
