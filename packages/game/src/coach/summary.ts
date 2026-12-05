// The Coach Table session log behind the Results screen. Pure. The Session clears its calls every hand,
// so the scene logs each call (with its exact-EV cost, when known) and each settled hand's net here.
import type { RuleId, Street } from '@railbird/core';
import { bubbleLines } from './bubble';
import { RULE_LINES } from './lines';
import type { CallResult, Choice, DecisionEv, Verdict } from './session';

export interface LoggedCall {
  readonly id: string;
  readonly street: Street;
  readonly ruleId: RuleId;
  readonly choice: Choice;
  readonly advised: Choice;
  readonly verdict: Verdict;
  /** The EV this call gave up, in Antes; null until the exact EV is known. */
  readonly cost: number | null;
}

export interface SessionLog {
  readonly calls: readonly LoggedCall[];
  readonly hands: number;
  /** Sum of settled nets: practice-chip top-ups are not winnings. */
  readonly net: number;
  /** The best right-call streak reached this session. */
  readonly bestStreak: number;
}

export interface Mistake extends LoggedCall {
  /** Artie's one line on it: the rule's "wrong" line from the coach data. */
  readonly take: string;
}

export interface Summary {
  readonly hands: number;
  readonly calls: number;
  readonly right: number;
  /** Right calls as a whole percent; null with no calls. */
  readonly rate: number | null;
  readonly bestStreak: number;
  readonly net: number;
  readonly mistakes: readonly Mistake[];
}

export const RESULTS_LINES = {
  clean: "No mistakes to show this session. That's how it's done.",
  none: 'No hands played yet. Deal me in next time.',
  mistakes: 'Here are the calls that cost you the most. Learn these and the rest is easy.',
} as const;

export function emptyLog(): SessionLog {
  return { calls: [], hands: 0, net: 0, bestStreak: 0 };
}

const costOf = (choice: Choice, ev: DecisionEv | null) => ev?.mistakeCost[choice] ?? null;

/** Logs a graded call. `streak` is the session's streak after it. */
export function logCall(log: SessionLog, call: CallResult, ev: DecisionEv | null, streak: number): SessionLog {
  const entry: LoggedCall = {
    id: call.id,
    street: call.street,
    ruleId: call.ruleId,
    choice: call.choice,
    advised: call.advised as Choice,
    verdict: call.verdict,
    cost: costOf(call.choice, ev),
  };
  return { ...log, calls: [...log.calls, entry], bestStreak: Math.max(log.bestStreak, streak) };
}

/** An EV that arrived after the tap (the flop worker) fills in that call's missing cost. */
export function fillCost(log: SessionLog, id: string, ev: DecisionEv): SessionLog {
  const i = log.calls.findIndex((c) => c.id === id && c.cost === null);
  if (i < 0) return log;
  const calls = [...log.calls];
  calls[i] = { ...calls[i]!, cost: costOf(calls[i]!.choice, ev) };
  return { ...log, calls };
}

export function logHand(log: SessionLog, net: number): SessionLog {
  return { ...log, hands: log.hands + 1, net: log.net + net };
}

const withTake = (c: LoggedCall): Mistake => ({ ...c, take: RULE_LINES[c.ruleId].wrong });

/** The session in numbers, with the `top` costliest wrong calls (known costs first, highest first). */
export function summarize(log: SessionLog, top = 3): Summary {
  const right = log.calls.filter((c) => c.verdict === 'right').length;
  const wrong = log.calls.filter((c) => c.verdict === 'wrong');
  const ranked = [...wrong].sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1));
  return {
    hands: log.hands,
    calls: log.calls.length,
    right,
    rate: log.calls.length ? Math.round((right / log.calls.length) * 100) : null,
    bestStreak: log.bestStreak,
    net: log.net,
    mistakes: ranked.slice(0, top).map(withTake),
  };
}

const CALL_NAMES: Readonly<Record<Choice, string>> = {
  bet4x: 'BET 4X',
  bet2x: 'BET 2X',
  bet1x: 'BET 1X',
  check: 'CHECK',
  fold: 'FOLD',
};

/** Two pixel-font lines: what happened, and what it cost ("THAT CHECK COST 0.34 ANTES", brief §5b). */
export function mistakeLines(m: LoggedCall): [string, string] {
  return [
    `${m.street.toUpperCase()}: ${CALL_NAMES[m.choice]}, BOOK SAYS ${CALL_NAMES[m.advised]}`,
    m.cost === null ? 'COST N/A' : `THAT ${CALL_NAMES[m.choice]} COST ${m.cost.toFixed(2)} ANTES`,
  ];
}

/** The mistake receipt: hand `handNo`'s wrong calls, in the order they were made (preflop, flop, river). */
export function handReceipt(log: SessionLog, handNo: number): Mistake[] {
  const prefix = `${handNo}:`;
  return log.calls.filter((c) => c.verdict === 'wrong' && c.id.startsWith(prefix)).map(withTake);
}

/** The receipt panel's outer width in world px (text is 10 px narrower). */
export const RECEIPT_W = 252;

export type ReceiptKind = 'title' | 'what' | 'cost' | 'take' | 'total';

export interface ReceiptLine {
  readonly text: string;
  readonly kind: ReceiptKind;
}

/** The receipt's lines, built from the Results screen's own formatting (mistakeLines and the rule's line). */
export function receiptLines(mistakes: readonly Mistake[]): ReceiptLine[] {
  const out: ReceiptLine[] = [{ text: 'MISTAKE RECEIPT. TAP TO CLOSE.', kind: 'title' }];
  for (const m of mistakes) {
    const [what, cost] = mistakeLines(m);
    out.push({ text: what, kind: 'what' }, { text: cost, kind: 'cost' });
    for (const l of bubbleLines(m.take, RECEIPT_W - 10)) out.push({ text: l, kind: 'take' });
  }
  if (mistakes.length > 1 && mistakes.every((m) => m.cost !== null)) {
    const total = mistakes.reduce((sum, m) => sum + m.cost!, 0);
    out.push({ text: `THIS HAND: ${total.toFixed(2)} ANTES`, kind: 'total' });
  }
  return out;
}
