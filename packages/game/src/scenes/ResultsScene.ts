// Results, after END on the Coach Table: the session in numbers and the three costliest calls by exact EV,
// each with Artie's one line on the rule. PLAY ON starts a fresh session with the saved chips.
import { bubbleLines } from '../coach/bubble';
import { mistakeLines, RESULTS_LINES, type Summary } from '../coach/summary';
import type { MenuSnapshot } from '../testHooks';
import { UI } from '../ui/colours';
import { resultsSlots } from '../ui/menuLayout';
import { MenuScene } from './MenuScene';

export interface ResultsData {
  summary: Summary;
  chips: number;
}

const LEFT_X = 188;
const RIGHT_X = 420;
const RIGHT_W = 360;
const TOP_Y = 56;

export class ResultsScene extends MenuScene {
  private results!: ResultsData;

  constructor() {
    super('Results');
  }

  init(data: ResultsData): void {
    this.results = data;
  }

  protected layout(labels: string[]) {
    return resultsSlots(labels);
  }

  protected override snapshotExtra(): Partial<MenuSnapshot> {
    return { summary: this.results.summary };
  }

  protected build(): void {
    const s = this.results.summary;
    this.centredText(['SESSION RESULTS'], 18, UI.title, 2, UI.shadow);

    const rows: [string, string][] = [
      ['HANDS PLAYED', `${s.hands}`],
      ['RIGHT CALLS', s.rate === null ? '-' : `${s.right}/${s.calls}  ${s.rate}%`],
      ['BEST STREAK', `${s.bestStreak}`],
      ['CHIPS UP/DOWN', s.net > 0 ? `+${s.net}` : `${s.net}`],
      ['PRACTICE CHIPS', `${this.results.chips}`],
    ];
    rows.forEach(([label, value], i) => {
      const y = TOP_Y + i * 18;
      this.text([label], LEFT_X, y, UI.label, { shadow: UI.shadow });
      const colour = label === 'CHIPS UP/DOWN' ? (s.net > 0 ? UI.up : s.net < 0 ? UI.down : UI.text) : UI.text;
      this.text([value], LEFT_X + 132, y, colour, { shadow: UI.shadow });
    });

    const artie = s.hands === 0 ? RESULTS_LINES.none : s.mistakes.length ? RESULTS_LINES.mistakes : RESULTS_LINES.clean;
    this.text(['ARTIE:', ...bubbleLines(artie, 200)], LEFT_X, TOP_Y + 5 * 18 + 16, UI.text, { shadow: UI.shadow });

    this.text(['COSTLIEST CALLS'], RIGHT_X, TOP_Y, UI.title, { shadow: UI.shadow });
    let y = TOP_Y + 18;
    if (!s.mistakes.length) this.text(['NONE. NICE.'], RIGHT_X, y, UI.muted);
    for (const m of s.mistakes) {
      const [what, cost] = mistakeLines(m);
      this.text([what], RIGHT_X, y, UI.text, { shadow: UI.shadow });
      this.text([cost], RIGHT_X, y + 10, UI.down, { shadow: UI.shadow });
      const take = bubbleLines(m.take, RIGHT_W);
      this.text(take, RIGHT_X, y + 21, UI.muted);
      y += 21 + take.length * 9 + 12;
    }

    this.setButtons([
      { label: 'PLAY ON', primary: true, act: () => this.scene.start('CoachTable') },
      { label: 'TITLE', primary: false, act: () => this.scene.start('Title') },
    ]);
  }
}
