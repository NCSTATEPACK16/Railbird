// Layouts for the drill screens (hub, Preflop Flashcards, River Speed Round), in world px inside the 640 core.
// Every hit area is at least 44×44 (PLAN §3); pills are 32 tall.
import { CENTRE_X, slot } from './menuLayout';
import type { ButtonSlot } from '../view/buttons';

const PAIR_W = 96;
const PAIR_GAP = 16;

/** Two (or one) pills side by side, centred, at visible y `vy`. */
function row(labels: readonly string[], vy: number, w = PAIR_W, gap = PAIR_GAP): ButtonSlot[] {
  const total = labels.length * w + (labels.length - 1) * gap;
  const left = CENTRE_X - total / 2;
  return labels.map((l, i) => slot(l, left + i * (w + gap), vy, w));
}

// ---------------------------------------------------------------- hub

export const HUB_FIRST_Y = 120;
const HUB_W = 176;

/** The drills, one per row, then BACK. */
export function drillHubSlots(labels: readonly string[]): ButtonSlot[] {
  const drills = labels.slice(0, -1);
  const back = labels.at(-1)!;
  return [
    ...drills.map((l, i) => slot(l, CENTRE_X - HUB_W / 2, HUB_FIRST_Y + i * 64, HUB_W)),
    slot(back, CENTRE_X - 48, 288, 96),
  ];
}

// ---------------------------------------------------------------- Preflop Flashcards

export const FLASH = {
  title: 18,
  stats: 40,
  cardsY: 56,
  ask: 138,
  feedback: 154,
  buttons: 228,
  exit: 300,
} as const;

/** BET 4X | CHECK (or NEXT CARD alone) in the middle row; the last label (DONE) at the bottom. */
export function flashSlots(labels: readonly string[]): ButtonSlot[] {
  return [...row(labels.slice(0, -1), FLASH.buttons), slot(labels.at(-1)!, CENTRE_X - 48, FLASH.exit, 96)];
}

// ---------------------------------------------------------------- River Speed Round

export const RIVER = {
  header: 18,
  timerY: 30,
  timerX: 240,
  timerW: 480,
  boardY: 44,
  holeY: 124,
  bracketLabel: 206,
  feedback: 206,
  brackets: 226,
  answer: 276,
} as const;

const BRACKET_W = 56;
const BRACKET_GAP = 8;

/**
 * Six labels: the four outs brackets in a row, then BET 1X | FOLD under them.
 * Two labels (NEXT | QUIT, PLAY AGAIN | DRILLS): side by side on the answer row.
 */
export function riverSlots(labels: readonly string[]): ButtonSlot[] {
  if (labels.length === 6) return [...row(labels.slice(0, 4), RIVER.brackets, BRACKET_W, BRACKET_GAP), ...row(labels.slice(4), RIVER.answer)];
  return row(labels, RIVER.answer);
}
