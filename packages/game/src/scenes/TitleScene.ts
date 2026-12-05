// The Title: the game's name (one constant, src/gameTitle.ts), the saved progress, and the way into every mode.
import type { ClimbRun } from '../climb/climb';
import { GAME_TITLE, TITLE_LINES } from '../gameTitle';
import { loadProfile } from '../save/profile';
import { UI } from '../ui/colours';
import { TITLE_MENU, titleSlots, type TitleTarget } from '../ui/menuLayout';
import { appStore } from './app';
import { MenuScene } from './MenuScene';
import { sceneFor } from './modes';

const NAME_SCALE = 5;

export class TitleScene extends MenuScene {
  constructor() {
    super('Title');
  }

  protected layout(labels: string[]) {
    return titleSlots(labels);
  }

  protected build(): void {
    this.centredText([GAME_TITLE], 30, UI.title, NAME_SCALE, UI.shadow);
    this.centredText([TITLE_LINES.subtitle], 74, UI.label, 1, UI.shadow);
    const p = loadProfile(appStore(this));
    this.centredText([`PRACTICE CHIPS ${p.chips}   BEST STREAK ${p.bestStreak}`], 92, UI.muted);
    this.centredText([TITLE_LINES.footer], 338, UI.muted);
    this.setButtons(TITLE_MENU.map((m, i) => ({ label: m.label, primary: i === 0, act: () => this.go(m.target) })));
  }

  private go(target: TitleTarget): void {
    if (target === 'Climb') this.scene.start(sceneFor('Climb', this.registry.get('climbRun') as ClimbRun | undefined));
    else if (target === 'Drills') this.scene.start('Drills', { from: 'Title' });
    else this.scene.start(target);
  }
}
