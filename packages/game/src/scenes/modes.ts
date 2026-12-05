// The MODES menu: every table's betting phase can switch to another mode. Climb opens the Comp Shop
// unless a floor is in progress.
import type Phaser from 'phaser';
import type { ClimbRun } from '../climb/climb';

export type ModeKey = 'CoachTable' | 'HeatCheck' | 'RegularsPit' | 'Climb';

export const MODES: readonly { key: ModeKey; label: string }[] = [
  { key: 'CoachTable', label: 'COACH TABLE' },
  { key: 'HeatCheck', label: 'HEAT CHECK' },
  { key: 'RegularsPit', label: "REGULARS' PIT" },
  { key: 'Climb', label: 'CLIMB' },
];

export interface MenuDef {
  label: string;
  primary: boolean;
  act: () => void;
}

/** The scene a mode starts in: the Climb goes to the Comp Shop unless a floor is being played. */
export function sceneFor(key: ModeKey, run: ClimbRun | undefined): string {
  if (key !== 'Climb') return key;
  return run?.phase === 'floor' ? 'Climb' : 'CompShop';
}

/**
 * The menu's labels, four at most (the column's limit). Away from the Coach Table, TITLE takes the
 * COACH TABLE slot: the Title is the hub, and the Coach Table is one tap from it (its own way out is END).
 * On the Coach Table, DRILLS (its free training) takes the CLIMB slot; the Climb is one tap from the Title.
 */
export function modeMenuLabels(current: ModeKey): (ModeKey | 'Title' | 'Drills' | 'BACK')[] {
  if (current === 'CoachTable') return ['Drills', 'HeatCheck', 'RegularsPit', 'BACK'];
  const others = MODES.map((m) => m.key).filter((k) => k !== current && k !== 'CoachTable');
  return ['Title', ...others, 'BACK'];
}

export function modeMenu(scene: Phaser.Scene, current: ModeKey, back: () => void): MenuDef[] {
  const go = (key: ModeKey) => scene.scene.start(sceneFor(key, scene.registry.get('climbRun') as ClimbRun | undefined));
  return modeMenuLabels(current).map((k) => {
    if (k === 'BACK') return { label: 'BACK', primary: true, act: back };
    if (k === 'Title') return { label: 'TITLE', primary: false, act: () => scene.scene.start('Title') };
    if (k === 'Drills') return { label: 'DRILLS', primary: false, act: () => scene.scene.start('Drills', { from: current }) };
    return { label: MODES.find((m) => m.key === k)!.label, primary: false, act: () => go(k) };
  });
}
