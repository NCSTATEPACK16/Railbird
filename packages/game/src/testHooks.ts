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
export interface HeatSnapshot {
  day: string;
  multiplier: number;
  progress: number;
  score: number;
  handsPlayed: number;
  over: boolean;
  hands: string[];
  correct: number;
  decisions: number;
  /** The share PNG is encoded and SHARE will act on a tap. */
  shareReady: boolean;
}

export interface SeatSnapshot {
  /** The bust's pose: idle, action, win or loss (Nora's drawn placeholder reports it too). */
  pose: string;
  id: string;
  bank: number;
  tag: string;
  faceUp: boolean;
  hole: string[];
  history: number;
  net: number | null;
}

export interface PitSnapshot {
  seats: SeatSnapshot[];
  watched: { hands: number; you: number; seats: number[] } | null;
}

export interface ClimbSnapshot {
  phase: 'shop' | 'floor' | 'cleared' | 'failed';
  floor: string;
  handsPlayed: number;
  hands: number;
  quota: number;
  comps: number;
  active: string[];
  insuranceUsed: boolean;
  trips: boolean;
  lastChange: string[];
  meta: { bestFloor: number; runs: number; clears: number; unlocks: string[] };
}

export interface CoachSnapshot {
  mode: 'coach' | 'heat' | 'pit' | 'climb';
  /** The MODES menu is open. */
  menu: boolean;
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
  /** Dolly's sprite pose: idle, deal, flip, push or clap. */
  dealerPose: string;
  decision: { street: string; ruleId: string; action: string; choices: string[] } | null;
  lastCall: { verdict: string; close: boolean; asked: boolean } | null;
  labels: string[];
  heat?: HeatSnapshot;
  pit?: PitSnapshot;
  climb?: ClimbSnapshot;
}

export interface ShopSnapshot {
  comps: number;
  chips: number;
  floor: string;
  items: { id: string; price: number; state: 'buy' | 'short' | 'owned' }[];
  bubble: string[];
  labels: string[];
}

export interface ShopHooks {
  ready: boolean;
  view: () => View;
  buttons: () => ButtonSlot[];
  state: () => ShopSnapshot;
  press: (label: string) => boolean;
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
  /** Heat Check only: the 1200×630 result card as a PNG data URL, once the shoe is done. */
  shareCard?: () => string | null;
}

declare global {
  interface Window {
    __cardlab?: CardLabHooks;
    __coach?: CoachHooks;
    __shop?: ShopHooks;
  }
}
