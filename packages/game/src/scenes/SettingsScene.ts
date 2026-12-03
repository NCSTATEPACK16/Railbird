// Settings: sound, volume, deal speed, reduce motion, X-Ray Felt, the auto hint, replay the tour, reset progress
// (with a confirm).
// Every change is saved at once through the store (src/save/settings.ts).
import { TITLE_LINES } from '../gameTitle';
import { resetProgress } from '../save/profile';
import { VOLUME_MAX } from '../save/settings';
import { bubbleLines } from '../coach/bubble';
import type { MenuSnapshot } from '../testHooks';
import { UI } from '../ui/colours';
import { confirmSlots, CONFIRM_Y, SETTINGS_CTRL_W, settingsRow, settingsSlots } from '../ui/menuLayout';
import type { ButtonSlot } from '../view/buttons';
import { appSettings, appStore, updateSettings } from './app';
import { MenuScene, type MenuDef } from './MenuScene';

const ROW_LABELS = ['SOUND', 'VOLUME', 'DEAL SPEED', 'MOTION', 'X-RAY FELT', 'AUTO HINT', 'TUTORIAL', 'PROGRESS'];

export class SettingsScene extends MenuScene {
  private confirming = false;
  private note = '';

  constructor() {
    super('Settings');
  }

  protected layout(labels: string[]): ButtonSlot[] {
    return this.confirming ? confirmSlots(labels) : settingsSlots(labels);
  }

  protected override snapshotExtra(): Partial<MenuSnapshot> {
    return { settings: { ...appSettings(this) } };
  }

  protected build(): void {
    this.confirming = false;
    this.note = '';
    this.draw();
  }

  private draw(): void {
    this.clearTexts();
    this.centredText(['SETTINGS'], 18, UI.title, 2, UI.shadow);
    if (this.confirming) {
      this.centredText(bubbleLines(TITLE_LINES.resetAsk, 300), CONFIRM_Y - 48, UI.text, 1, UI.shadow);
      this.setButtons([
        { label: 'ERASE', primary: true, act: () => this.reset() },
        { label: 'KEEP', primary: false, act: () => this.confirm(false) },
      ]);
      return;
    }
    if (this.note) this.centredText([this.note], 40, UI.up);
    ROW_LABELS.forEach((l, row) => this.text([l], settingsRow(row).labelX, settingsRow(row).y + 12, UI.label, { shadow: UI.shadow }));
    const s = appSettings(this);
    const vol = settingsRow(1);
    this.text([`${s.volume}`], vol.ctrlX + SETTINGS_CTRL_W / 2, vol.y + 12, UI.text, { centre: true, shadow: UI.shadow });
    const defs: MenuDef[] = [
      { label: s.sound ? 'SOUND: ON' : 'SOUND: OFF', primary: false, act: () => this.change({ sound: !s.sound }) },
      { label: '-', primary: false, act: () => this.change({ volume: Math.max(0, s.volume - 1) }) },
      { label: '+', primary: false, act: () => this.change({ volume: Math.min(VOLUME_MAX, s.volume + 1) }) },
      { label: s.dealSpeed === 'fast' ? 'DEAL: FAST' : 'DEAL: NORMAL', primary: false, act: () => this.change({ dealSpeed: s.dealSpeed === 'fast' ? 'normal' : 'fast' }) },
      { label: s.reduceMotion ? 'MOTION: REDUCED' : 'MOTION: FULL', primary: false, act: () => this.change({ reduceMotion: !s.reduceMotion }) },
      { label: s.xray ? 'X-RAY: ON' : 'X-RAY: OFF', primary: false, act: () => this.change({ xray: !s.xray }) },
      { label: s.autoHint ? 'HINT: ON' : 'HINT: OFF', primary: false, act: () => this.change({ autoHint: !s.autoHint }) },
      { label: 'REPLAY TOUR', primary: false, act: () => this.replayTour() },
      { label: 'RESET', primary: false, act: () => this.confirm(true) },
      { label: 'BACK', primary: true, act: () => this.scene.start('Title') },
    ];
    this.relabel(defs);
  }

  private change(patch: Parameters<typeof updateSettings>[1]): void {
    updateSettings(this, patch);
    this.note = '';
    this.draw();
  }

  private confirm(open: boolean): void {
    this.confirming = open;
    this.setButtons([]);
    this.draw();
  }

  private reset(): void {
    resetProgress(appStore(this));
    this.registry.remove('climbRun');
    this.note = TITLE_LINES.resetDone;
    this.confirm(false);
  }

  private replayTour(): void {
    this.registry.set('tourRequested', true);
    this.scene.start('CoachTable');
  }
}

