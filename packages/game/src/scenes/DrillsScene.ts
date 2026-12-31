// The Drills hub (brief §6): Preflop Flashcards and the River Speed Round, with their saved bests.
// Reached from the Title and from the Coach Table's MODES menu; BACK returns to whichever it came from.
import type { MenuSnapshot } from '../testHooks';
import { UI } from '../ui/colours';
import { drillHubSlots, HUB_FIRST_Y } from '../ui/drillLayout';
import { DrillScene } from './DrillScene';

export interface DrillsData {
  /** Where BACK goes: the Coach Table when the player came from its MODES menu, else the Title. */
  from?: string;
}

export const DRILL_LABELS = { flash: 'PREFLOP FLASHCARDS', river: 'RIVER SPEED ROUND' } as const;

export class DrillsScene extends DrillScene {
  constructor() {
    super('Drills');
  }

  preload(): void {
    if (!this.textures.exists('drills-backdrop')) {
      this.load.image('drills-backdrop', 'assets/menus/drills_backdrop.png');
    }
  }

  protected override addBackdrop(): void {
    if (this.textures.exists('drills-backdrop')) {
      this.add.image(0, 0, 'drills-backdrop').setOrigin(0, 0);
    } else {
      super.addBackdrop();
    }
  }

  init(data: DrillsData): void {
    // The drill screens come back here with no data; keep the way out the player came in by.
    if (data?.from) this.registry.set('drillsFrom', data.from);
  }

  protected layout(labels: string[]) {
    return drillHubSlots(labels);
  }

  protected override snapshotExtra(): Partial<MenuSnapshot> {
    return { drill: { kind: 'hub', stats: { ...this.stats() } } };
  }

  protected build(): void {
    const d = this.stats();
    this.centredText(['DRILLS'], 18, UI.title, 2, UI.shadow);
    this.centredText(['ONE SKILL AT A TIME. PRACTICE CHIPS ONLY.'], 42, UI.muted);
    const flash = d.flashSeen ? `${d.flashRight}/${d.flashSeen} RIGHT   BEST RUN ${d.flashBestRun}` : 'NOT PLAYED YET';
    this.centredLines(['BET 4X OR CHECK ON TWO CARDS.', flash], HUB_FIRST_Y + 38, UI.text);
    const river = d.riverRounds ? `BEST SCORE ${d.riverBest}` : 'NOT PLAYED YET';
    this.centredLines(['BET OR FOLD THE RIVER AGAINST THE CLOCK.', river], HUB_FIRST_Y + 64 + 38, UI.text);
    const from = (this.registry.get('drillsFrom') as string | undefined) ?? 'Title';
    this.setButtons([
      { label: DRILL_LABELS.flash, primary: true, act: () => this.scene.start('Flashcards') },
      { label: DRILL_LABELS.river, primary: true, act: () => this.scene.start('RiverDrill') },
      { label: 'BACK', primary: false, act: () => this.scene.start(from === 'CoachTable' ? 'CoachTable' : 'Title') },
    ]);
  }
}
