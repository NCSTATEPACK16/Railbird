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

/** The other modes, then BACK: four buttons at most. */
export function modeMenu(scene: Phaser.Scene, current: ModeKey, back: () => void): MenuDef[] {
  const go = (key: ModeKey) => scene.scene.start(sceneFor(key, scene.registry.get('climbRun') as ClimbRun | undefined));
  return [
    ...MODES.filter((m) => m.key !== current).map((m) => ({ label: m.label, primary: false, act: () => go(m.key) })),
    { label: 'BACK', primary: true, act: back },
  ];
}
