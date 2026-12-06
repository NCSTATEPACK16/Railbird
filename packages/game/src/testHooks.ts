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

export interface ClimbMetaSnapshot {
  bestFloor: number;
  bestReached: number;
  runs: number;
  clears: number;
  unlocks: string[];
}

export interface ClimbSnapshot {
  phase: 'shop' | 'floor' | 'cleared' | 'failed';
  floor: string;
  /** Index into the floors of the floor on the table (the one just played while phase is shop). */
  floorIndex: number;
  floorsCleared: number;
  handsPlayed: number;
  hands: number;
  quota: number;
  comps: number;
  active: string[];
  insuranceUsed: boolean;
  trips: boolean;
  lastChange: string[];
  peeksLeft: number;
  whispersLeft: number;
  /** The dealer card Peek is showing on this hand (face up from the flop), or null. */
  peek: number | null;
  peekShown: boolean;
  /** The floor-end panel's lines, once a floor is over. */
  endPanel: string[];
  meta: ClimbMetaSnapshot;
}

export interface CoachSnapshot {
  mode: 'coach' | 'heat' | 'pit' | 'climb';
  /** The MODES menu is open. */
  menu: boolean;
  /** The first-run tour step showing, or null. */
  tour: number | null;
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
  /** Dolly's pose loop is playing (off under reduce motion and with ?still). */
  dealerAnimating: boolean;
  decision: { street: string; ruleId: string; action: string; choices: string[] } | null;
  lastCall: { verdict: string; close: boolean; asked: boolean } | null;
  labels: string[];
  /** X-Ray Felt for the current decision, or null when it is off or there is no decision. */
  xray: { state: 'pending' | 'ready'; lines: string[]; tones: string[] } | null;
  /** The mistake receipt on screen, with its tap (hit) area in world px, or null. */
  receipt: { lines: string[]; rect: { x: number; y: number; w: number; h: number } } | null;
  heat?: HeatSnapshot;
  pit?: PitSnapshot;
  climb?: ClimbSnapshot;
}

export interface ShopSnapshot {
  comps: number;
  chips: number;
  floor: string;
  items: { id: string; price: number; state: 'buy' | 'short' | 'owned' }[];
  floorIndex: number;
  meta: ClimbMetaSnapshot;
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

// Structural copies of Settings and Summary: this file is shared with the e2e project, which must not pull
// in core through the coach modules.
export interface SettingsSnapshot {
  sound: boolean;
  volume: number;
  dealSpeed: 'normal' | 'fast';
  reduceMotion: boolean;
  xray: boolean;
  autoHint: boolean;
}

export interface SummarySnapshot {
  hands: number;
  calls: number;
  right: number;
  rate: number | null;
  bestStreak: number;
  net: number;
  mistakes: readonly { ruleId: string; street: string; choice: string; advised: string; cost: number | null; take: string }[];
}

/** The drill screens (structural copies of src/save/drills.ts and the drill modules' state). */
export interface DrillSnapshot {
  kind: 'hub' | 'flash' | 'river';
  stats: { flashSeen: number; flashRight: number; flashBestRun: number; riverBest: number; riverRounds: number };
  /** Your two cards and (on the river) the board, as 'As', 'Td', … */
  hole?: string[];
  board?: string[];
  /** The rule's call for the cards showing. */
  advised?: string;
  /** The solver's call and whether it is a close call (river). */
  solver?: string;
  close?: boolean;
  outs?: number;
  answered?: boolean;
  bracket?: number | null;
  result?: { right: boolean; line: string; gapLine?: string; outsLine?: string; points?: number } | null;
  run?: { seen: number; right: number; run: number; bestRun: number };
  round?: { boards: number; right: number; score: number; done: boolean };
  /** The speed round's end screen is showing. */
  over?: boolean;
}

/** Title, Settings, Results and the drill screens. */
export interface MenuSnapshot {
  scene: string;
  labels: string[];
  /** Every line of text on screen. */
  lines: string[];
  settings?: SettingsSnapshot;
  summary?: SummarySnapshot;
  drill?: DrillSnapshot;
}

export interface MenuHooks {
  ready: boolean;
  scene: string;
  view: () => View;
  buttons: () => ButtonSlot[];
  state: () => MenuSnapshot;
  press: (label: string) => boolean;
}

/** The SFX player: 'locked' until the first gesture, then the AudioContext state; `heard` lists event types. */
export interface AudioHooks {
  state: () => string;
  heard: () => string[];
}

declare global {
  interface Window {
    __cardlab?: CardLabHooks;
    __coach?: CoachHooks;
    __shop?: ShopHooks;
    __menu?: MenuHooks;
    __audio?: AudioHooks;
  }
}
