// Preflop Flashcards (brief §6): two cards, BET 4X or CHECK, instant feedback with the rule's line and the
// exact EV gap. Pure. The deck is core's 169 starting-hand classes, weighted toward close calls and the
// rule-boundary hands players miss most; a hand missed this run comes up three times as often.
import {
  makeCard,
  preflopAdvice,
  preflopClass,
  PREFLOP_TABLE,
  preflopRule,
  RANK_CHARS,
  type Card,
  type Rng,
  type RuleId,
  type Suit,
} from '@railbird/core';
import { RULE_LINES } from '../coach/lines';

export type FlashChoice = 'bet4x' | 'check';

export interface FlashClass {
  /** 'AKs', 'T9o', '77'. */
  readonly hand: string;
  readonly ruleId: RuleId;
  /** The rule's call. */
  readonly action: FlashChoice;
  /** Whole-hand EV in Antes, from the shipped solver table. */
  readonly bet4x: number;
  readonly check: number;
  /** |EV(4X) - EV(CHECK)|. */
  readonly gap: number;
  /** Moving the low card one rank flips the rule's call (K4o/K5o, Q7o/Q8o, 22/33, …). */
  readonly boundary: boolean;
}

/** Concrete cards for a class, with suits `a` and `b` (b is forced to a for suited, away from a otherwise). */
function cardsFor(hand: string, a: Suit, other: Suit): [Card, Card] {
  const hi = RANK_CHARS.indexOf(hand[0]!);
  const lo = RANK_CHARS.indexOf(hand[1]!);
  const suited = hand[2] === 's';
  return [makeCard(hi, a), makeCard(lo, suited ? a : other)];
}

const rankName = (r: number) => RANK_CHARS[r]!;

/** The class `hand` with its low card moved to rank `lo`, or null if that isn't a different class of the same shape. */
function neighbour(hand: string, lo: number): string | null {
  const hi = RANK_CHARS.indexOf(hand[0]!);
  const pair = hand.length === 2;
  if (lo < 0 || lo > 12) return null;
  if (pair) return rankName(lo) + rankName(lo);
  if (lo >= hi) return null;
  return rankName(hi) + rankName(lo) + hand[2]!;
}

function isBoundary(hand: string): boolean {
  const rule = (h: string) => preflopAdvice(cardsFor(h, 0, 1)).action;
  const lo = RANK_CHARS.indexOf(hand[1]!);
  const mine = rule(hand);
  return [lo - 1, lo + 1].some((r) => {
    const n = neighbour(hand, r);
    return n !== null && rule(n) !== mine;
  });
}

export const FLASH_DECK: readonly FlashClass[] = Object.freeze(
  PREFLOP_TABLE.map((row) => {
    const ruleId = preflopRule(cardsFor(row.hand, 0, 1));
    return {
      hand: row.hand,
      ruleId,
      action: preflopAdvice(cardsFor(row.hand, 0, 1)).action as FlashChoice,
      bet4x: row.bet4x,
      check: row.check,
      gap: Math.abs(row.bet4x - row.check),
      boundary: isBoundary(row.hand),
    };
  }),
);

const BY_HAND = new Map(FLASH_DECK.map((c) => [c.hand, c]));

/** 1 + a closeness term (up to 4 for a dead-even hand) + 3 at a rule boundary; ×3 for a hand missed this run. */
export function flashWeight(c: FlashClass, misses: ReadonlySet<string>): number {
  const w = 1 + 4 * Math.exp(-c.gap / 0.25) + (c.boundary ? 3 : 0);
  return misses.has(c.hand) ? 3 * w : w;
}

export interface Flashcard {
  readonly cls: FlashClass;
  readonly hole: [Card, Card];
}

/** Picks a class by weight, then its suits, all from `rng`. */
export function drawFlashcard(rng: Rng, misses: ReadonlySet<string>): Flashcard {
  const weights = FLASH_DECK.map((c) => flashWeight(c, misses));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < FLASH_DECK.length - 1 && r >= weights[i]!) r -= weights[i++]!;
  const cls = FLASH_DECK[i]!;
  const a = Math.floor(rng() * 4) as Suit;
  const other = ((a + 1 + Math.floor(rng() * 3)) % 4) as Suit;
  return { cls, hole: cardsFor(cls.hand, a, other) };
}

export interface FlashResult {
  readonly hand: string;
  readonly ruleId: RuleId;
  readonly choice: FlashChoice;
  readonly right: boolean;
  /** Artie's line for the rule: its "right" line, or its "wrong" line. */
  readonly line: string;
  /** "4X BEATS CHECK BY 0.67 ANTES". */
  readonly gapLine: string;
}

/** Grades a pick against the rule (which agrees with the exact EV on all 169 classes). */
export function gradeFlashcard(hole: readonly Card[], choice: FlashChoice): FlashResult {
  const advice = preflopAdvice(hole);
  const cls = BY_HAND.get(preflopClass(hole))!;
  const right = choice === advice.action;
  const [win, lose] = cls.bet4x >= cls.check ? ['4X', 'CHECK'] : ['CHECK', '4X'];
  return {
    hand: cls.hand,
    ruleId: advice.ruleId,
    choice,
    right,
    line: right ? RULE_LINES[advice.ruleId].right : RULE_LINES[advice.ruleId].wrong,
    gapLine: `${win} BEATS ${lose} BY ${cls.gap.toFixed(2)} ANTES`,
  };
}

export interface FlashRun {
  readonly seen: number;
  readonly right: number;
  /** Right answers in a row, now. */
  readonly run: number;
  readonly bestRun: number;
  /** Classes missed this run (each comes up three times as often). */
  readonly misses: readonly string[];
}

export function newFlashRun(): FlashRun {
  return { seen: 0, right: 0, run: 0, bestRun: 0, misses: [] };
}

export function recordFlash(r: FlashRun, res: FlashResult): FlashRun {
  const run = res.right ? r.run + 1 : 0;
  return {
    seen: r.seen + 1,
    right: r.right + (res.right ? 1 : 0),
    run,
    bestRun: Math.max(r.bestRun, run),
    misses: res.right || r.misses.includes(res.hand) ? r.misses : [...r.misses, res.hand],
  };
}

/** Artie's fixed lines on the flashcards screen. */
export const FLASH_LINES = {
  intro: 'Two cards. Bet 4X or check? Go with your gut, then learn the why.',
  right: 'Right.',
  wrong: 'Not quite.',
} as const;
