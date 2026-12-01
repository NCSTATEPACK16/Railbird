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

declare global {
  interface Window {
    __cardlab?: CardLabHooks;
  }
}
