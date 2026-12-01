// window.__cardlab: a small read/drive surface for the Playwright suite and manual checks.
// Type-only, no Phaser import, so the e2e tests can share it.
import type { Card } from '@railbird/core/src/cards';
import type { ButtonSlot } from './view/buttons';
import type { View } from './view/scaling';

export const BUTTONS = ['DEAL', 'FLIP', 'SLIDE', 'WIN POP', 'FOLD', 'RESET'] as const;
export type ButtonLabel = (typeof BUTTONS)[number];

export interface CardState {
  card: Card;
  x: number;
  y: number;
  faceUp: boolean;
  visible: boolean;
  /** Composed transform of the card art (pop, flip, hover), for regression checks. */
  scaleX: number;
  rotation: number;
}

export interface CardLabHooks {
  ready: boolean;
  view: () => View;
  buttons: () => ButtonSlot[];
  busy: () => boolean;
  cards: () => CardState[];
  press: (label: ButtonLabel) => void;
  fps: () => number;
}

/** What the Coach Table shows, for the e2e suite. */
export interface CoachSnapshot {
  phase: 'BET' | 'PREFLOP' | 'FLOP' | 'RIVER' | 'SHOWDOWN' | 'SETTLE' | null;
  handNo: number;
  chips: number;
  streak: number;
  best: number;
  asked: boolean;
  /** The exact EV for the current decision has arrived (always true when there is no decision). */
  evReady: boolean;
  /** Artie's bubble text, as wrapped lines. */
  bubble: string[];
  pose: string;
  decision: { street: string; ruleId: string; action: string; choices: string[] } | null;
  lastCall: { verdict: string; close: boolean; asked: boolean } | null;
  labels: string[];
}

export interface CoachHooks {
  ready: boolean;
  view: () => View;
  buttons: () => ButtonSlot[];
  busy: () => boolean;
  state: () => CoachSnapshot;
  cards: () => CardState[];
  /** Presses the on-screen button with this label; false if it isn't showing. */
  press: (label: string) => boolean;
}

declare global {
  interface Window {
    __cardlab?: CardLabHooks;
    __coach?: CoachHooks;
  }
}
