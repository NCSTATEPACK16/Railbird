// River Outs Speed Round (brief §6): a river board and your two cards, BET 1X or FOLD against the clock,
// with an optional guess at the dealer-out count. Pure. Graded exactly as the Coach Table grades a river
// call: the rule's action is right, and in a close call by the exact EV the solver's action is right too.
import { FULL_DECK, riverAdvice, riverEv, riverFeatures, shuffleWith, type Advice, type Card, type Rng } from '@railbird/core';
import { RULE_LINES } from '../coach/lines';
import { isCloseCall, type DecisionEv } from '../coach/session';
import { drawRiverTrap, RIVER_TRAPS } from './trapDrills';

export const ROUND_BOARDS = 10;
/** Each board's clock. */
export const BOARD_MS = 8000;
export const RIGHT_POINTS = 100;
/** Up to this much more for answering fast (linear in the time left). */
export const SPEED_POINTS = 100;
export const BRACKET_POINTS = 50;
/** One draw in five is any river at all; ~35% come from Colab-mined blocker traps; the rest are live count draws. */
const FREE_DRAW = 0.2;
const TRAP_DRAW = 0.35;
const COUNT_MIN = 12;
const COUNT_MAX = 30;
const MAX_TRIES = 60;

export const BRACKETS: readonly { label: string; lo: number; hi: number }[] = [
  { label: '0-10', lo: 0, hi: 10 },
  { label: '11-20', lo: 11, hi: 20 },
  { label: '21-30', lo: 21, hi: 30 },
  { label: '31+', lo: 31, hi: Infinity },
];

export function bracketOf(outs: number): number {
  return BRACKETS.findIndex((b) => outs >= b.lo && outs <= b.hi);
}

export interface RiverBoard {
  readonly hole: readonly Card[];
  readonly board: readonly Card[];
  /** Unseen cards that, with the board alone, beat you (the RV_21_OUTS count). */
  readonly outs: number;
  readonly hidden: boolean;
  readonly advice: Advice;
  readonly ev: DecisionEv;
  readonly close: boolean;
}

function boardFrom(cards: readonly Card[]): RiverBoard {
  const hole = cards.slice(0, 2);
  const board = cards.slice(2, 7);
  const f = riverFeatures(hole, board);
  const advice = riverAdvice(hole, board);
  const ev = riverEv(hole, board);
  return { hole, board, outs: f.dealerOuts, hidden: f.hidden, advice, ev, close: isCloseCall(advice, ev) };
}

/** A river board: blends curated Colab-mined river traps with live boards where the dealer-out count decides. */
export function dealRiverBoard(rng: Rng): RiverBoard {
  const roll = rng();
  if (RIVER_TRAPS.length > 0 && roll < TRAP_DRAW) {
    const trap = drawRiverTrap(rng);
    return boardFrom([...trap.hole, ...trap.board]);
  }
  const free = roll < TRAP_DRAW + FREE_DRAW;
  let cards = shuffleWith(FULL_DECK, rng).slice(0, 7);
  for (let i = 0; !free && i < MAX_TRIES; i++) {
    const f = riverFeatures(cards.slice(0, 2), cards.slice(2, 7));
    if (!f.hidden && f.dealerOuts >= COUNT_MIN && f.dealerOuts <= COUNT_MAX) break;
    cards = shuffleWith(FULL_DECK, rng).slice(0, 7);
  }
  return boardFrom(cards);
}

export type RiverChoice = 'bet1x' | 'fold';

export interface RiverAnswer {
  /** null: the clock ran out. */
  readonly choice: RiverChoice | null;
  /** The bracket picked (index into BRACKETS), or null for no guess. */
  readonly bracket: number | null;
  /** Time taken. */
  readonly ms: number;
}

export interface RiverResult {
  readonly right: boolean;
  readonly bracketRight: boolean;
  readonly points: number;
  readonly timedOut: boolean;
  /** Artie's line for the rule. */
  readonly line: string;
  /** "14 DEALER CARDS BEAT YOU." */
  readonly outsLine: string;
}

/** 100 + up to 100 for speed when right, +50 for the right bracket; 0 when wrong or out of time. */
export function scoreRiver(right: boolean, ms: number, bracketRight: boolean): number {
  if (!right || ms > BOARD_MS) return 0;
  const speed = Math.round((SPEED_POINTS * Math.max(0, BOARD_MS - ms)) / BOARD_MS);
  return RIGHT_POINTS + speed + (bracketRight ? BRACKET_POINTS : 0);
}

export function gradeRiver(b: RiverBoard, a: RiverAnswer): RiverResult {
  const timedOut = a.choice === null || a.ms > BOARD_MS;
  const right = !timedOut && (a.choice === b.advice.action || (b.close && a.choice === b.ev.action));
  const bracketRight = a.bracket !== null && a.bracket === bracketOf(b.outs);
  const lines = RULE_LINES[b.advice.ruleId];
  return {
    right,
    bracketRight,
    timedOut,
    points: scoreRiver(right, a.ms, bracketRight),
    line: right ? (b.close ? lines.close : lines.right) : lines.wrong,
    outsLine: b.outs === 1 ? '1 DEALER CARD BEATS YOU.' : `${b.outs} DEALER CARDS BEAT YOU.`,
  };
}

export interface RiverRound {
  readonly boards: number;
  readonly right: number;
  readonly score: number;
  readonly done: boolean;
}

export function newRiverRound(): RiverRound {
  return { boards: 0, right: 0, score: 0, done: false };
}

export function recordRiver(r: RiverRound, res: RiverResult): RiverRound {
  if (r.done) throw new Error('The round is over');
  const boards = r.boards + 1;
  return { boards, right: r.right + (res.right ? 1 : 0), score: r.score + res.points, done: boards >= ROUND_BOARDS };
}

/** Fixed lines on the speed-round screen. */
export const RIVER_LINES = {
  intro: 'Bet 1X or fold, fast. Guess the dealer outs for a bonus.',
  timeUp: "Time's up.",
  best: 'New best score!',
} as const;
