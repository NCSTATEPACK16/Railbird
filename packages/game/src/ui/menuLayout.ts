// Layouts for the menu screens (Title, Settings, Results), in world px inside the 640 core (160–800).
// Visible pills are 32 tall; every hit area is at least 44×44 (PLAN §3).
import { BUTTON_H, MIN_HIT, type ButtonSlot } from '../view/buttons';

export const CORE_X = 160;
export const CORE_W = 640;
export const CENTRE_X = CORE_X + CORE_W / 2;

/** A pill at (x, vy), `w` wide; its hit area is 44 tall and at least 44 wide, centred on it. */
export function slot(label: string, x: number, vy: number, w: number): ButtonSlot {
  const pad = (MIN_HIT - BUTTON_H) / 2;
  const hw = Math.max(w, MIN_HIT);
  return { label, visible: { x, y: vy, w, h: BUTTON_H }, hit: { x: x - (hw - w) / 2, y: vy - pad, w: hw, h: MIN_HIT } };
}

export type TitleTarget = 'CoachTable' | 'HeatCheck' | 'RegularsPit' | 'Climb' | 'Settings';

export const TITLE_MENU: readonly { label: string; target: TitleTarget }[] = [
  { label: 'COACH TABLE', target: 'CoachTable' },
  { label: 'DAILY HEAT CHECK', target: 'HeatCheck' },
  { label: "REGULARS' PIT", target: 'RegularsPit' },
  { label: 'HIGH-LIMIT CLIMB', target: 'Climb' },
  { label: 'SETTINGS', target: 'Settings' },
];

const TITLE_W = 160;
export const TITLE_FIRST_Y = 112;

export function titleSlots(labels: readonly string[]): ButtonSlot[] {
  return labels.map((l, i) => slot(l, CENTRE_X - TITLE_W / 2, TITLE_FIRST_Y + i * MIN_HIT, TITLE_W));
}

// Settings: a label column on the left, controls on the right, one 44-tall row each.
export const SETTINGS_LABEL_X = 208;
export const SETTINGS_CTRL_X = 456;
export const SETTINGS_CTRL_W = 136;
export const SETTINGS_FIRST_Y = 56;
const SMALL_W = 44;

/** The row's top (visible pill) y. */
export const settingsRowY = (row: number) => SETTINGS_FIRST_Y + row * MIN_HIT;

/**
 * Labels in order: sound, volume −, volume +, deal speed, motion, replay tour, reset, back.
 * Volume − and + share row 1, with the number shown between them.
 */
export function settingsSlots(labels: readonly string[]): ButtonSlot[] {
  if (labels.length !== 8) throw new Error(`Settings has 8 controls, got ${labels.length}`);
  const [sound, minus, plus, deal, motion, tour, reset, back] = labels as [string, string, string, string, string, string, string, string];
  const wide = (l: string, row: number) => slot(l, SETTINGS_CTRL_X, settingsRowY(row), SETTINGS_CTRL_W);
  return [
    wide(sound, 0),
    slot(minus, SETTINGS_CTRL_X, settingsRowY(1), SMALL_W),
    slot(plus, SETTINGS_CTRL_X + SETTINGS_CTRL_W - SMALL_W, settingsRowY(1), SMALL_W),
    wide(deal, 2),
    wide(motion, 3),
    wide(tour, 4),
    wide(reset, 5),
    slot(back, CENTRE_X - 48, settingsRowY(6), 96),
  ];
}

export const CONFIRM_Y = 200;

/** The reset confirm: two buttons side by side under the question. */
export function confirmSlots(labels: readonly string[]): ButtonSlot[] {
  return labels.map((l, i) => slot(l, CENTRE_X - 104 + i * 112, CONFIRM_Y, 96));
}

export const RESULTS_BUTTON_Y = 316;

export function resultsSlots(labels: readonly string[]): ButtonSlot[] {
  return labels.map((l, i) => slot(l, CENTRE_X - 104 + i * 112, RESULTS_BUTTON_Y, 96));
}
