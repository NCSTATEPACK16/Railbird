// Layouts for the menu screens (Title, Settings, Results; the drills are in drillLayout.ts), in world px inside the 640 core (160–800).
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

export type TitleTarget = 'CoachTable' | 'Drills' | 'HeatCheck' | 'RegularsPit' | 'Climb' | 'Settings';

/** Row-major in a 2×3 grid: the trainer and its drills on top, then the other modes, then Settings. */
export const TITLE_MENU: readonly { label: string; target: TitleTarget }[] = [
  { label: 'COACH TABLE', target: 'CoachTable' },
  { label: 'DRILLS', target: 'Drills' },
  { label: 'DAILY HEAT CHECK', target: 'HeatCheck' },
  { label: "REGULARS' PIT", target: 'RegularsPit' },
  { label: 'HIGH-LIMIT CLIMB', target: 'Climb' },
  { label: 'SETTINGS', target: 'Settings' },
];

const TITLE_W = 160;
const TITLE_GAP = 16;
export const TITLE_FIRST_Y = 116;

/** Two columns of 160-wide pills, centred on the core, one 44-px row each. */
export function titleSlots(labels: readonly string[]): ButtonSlot[] {
  const left = CENTRE_X - TITLE_W - TITLE_GAP / 2;
  return labels.map((l, i) => slot(l, left + (i % 2) * (TITLE_W + TITLE_GAP), TITLE_FIRST_Y + Math.floor(i / 2) * MIN_HIT, TITLE_W));
}

// Settings: two columns of four rows (a label, then its control), BACK centred underneath.
const SETTINGS_LABEL_W = 80;
export const SETTINGS_CTRL_W = 128;
const SETTINGS_COL_W = SETTINGS_LABEL_W + 16 + SETTINGS_CTRL_W;
const SETTINGS_COL_GAP = 32;
const SETTINGS_LEFT = CENTRE_X - SETTINGS_COL_W - SETTINGS_COL_GAP / 2;
export const SETTINGS_FIRST_Y = 60;
export const SETTINGS_ROWS = 4;
const SMALL_W = 44;

/** Where row `row` (0–7) sits: column row ÷ 4, its label x, its control x and its top (visible pill) y. */
export function settingsRow(row: number): { labelX: number; ctrlX: number; y: number } {
  const col = Math.floor(row / SETTINGS_ROWS);
  const labelX = SETTINGS_LEFT + col * (SETTINGS_COL_W + SETTINGS_COL_GAP);
  return { labelX, ctrlX: labelX + SETTINGS_LABEL_W + 16, y: SETTINGS_FIRST_Y + (row % SETTINGS_ROWS) * MIN_HIT };
}

/**
 * Labels in order: sound, volume −, volume +, deal speed, motion (left column); X-Ray, auto hint, replay
 * tour, reset (right column); back. Volume − and + share row 1, with the number shown between them.
 */
export function settingsSlots(labels: readonly string[]): ButtonSlot[] {
  if (labels.length !== 10) throw new Error(`Settings has 10 controls, got ${labels.length}`);
  const [sound, minus, plus, deal, motion, xray, hint, tour, reset, back] = labels as [
    string, string, string, string, string, string, string, string, string, string,
  ];
  const wide = (l: string, row: number) => slot(l, settingsRow(row).ctrlX, settingsRow(row).y, SETTINGS_CTRL_W);
  const vol = settingsRow(1);
  return [
    wide(sound, 0),
    slot(minus, vol.ctrlX, vol.y, SMALL_W),
    slot(plus, vol.ctrlX + SETTINGS_CTRL_W - SMALL_W, vol.y, SMALL_W),
    wide(deal, 2),
    wide(motion, 3),
    wide(xray, 4),
    wide(hint, 5),
    wide(tour, 6),
    wide(reset, 7),
    slot(back, CENTRE_X - 48, SETTINGS_FIRST_Y + SETTINGS_ROWS * MIN_HIT + 16, 96),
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
