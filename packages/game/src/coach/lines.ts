// Artie's lines, keyed by core's strategy rule IDs. Hints come from core (RULES[id].hint), so the
// coaching can't drift from the rules the game grades against. Lines talk about this game only:
// practice chips, no real casinos, no real money.
import type { Advice, HandOutcome, RuleId } from '@railbird/core';
import type { CallResult } from './session';
import { UNIT } from './session';

export interface RuleLines {
  /** The player made the rule's call. */
  readonly right: string;
  /** The player made the other call. */
  readonly wrong: string;
  /** The rule and the exact math disagree by a hair; either call is fine. */
  readonly close: string;
}

export const RULE_LINES: Readonly<Record<RuleId, RuleLines>> = {
  PF_PAIR: {
    right: 'Right call. Any pair from threes up is a 4X bet.',
    wrong: "I'd bet 4X. A pair from threes up is too good to check.",
    close: 'Close one. A pair says 4X, but the math calls it near even.',
  },
  PF_ACE: {
    right: 'Right call. An ace is always worth 4X.',
    wrong: "I'd bet 4X. Any ace, any kicker, it's a 4X hand.",
    close: 'Close one. The ace says 4X, and the math barely agrees.',
  },
  PF_KING: {
    right: 'Right call. That king is good enough for 4X.',
    wrong: "I'd bet 4X. King suited, or offsuit with a 5 or better.",
    close: 'Close one. That king is right on the line for 4X.',
  },
  PF_QUEEN: {
    right: 'Right call. Queen with that kicker earns a 4X bet.',
    wrong: "I'd bet 4X. Queen with a suited 6 up, or offsuit 8 up.",
    close: 'Close one. That queen sits right on the edge.',
  },
  PF_JACK: {
    right: 'Right call. Jack with that kicker is a 4X bet.',
    wrong: "I'd bet 4X. Jack with a suited 8 up, or an offsuit ten.",
    close: 'Close one. That jack is the last hand worth 4X.',
  },
  PF_CHECK: {
    right: "Good check. That hand isn't worth 4X. See the flop.",
    wrong: "Too much. That hand is a check. Save 4X for the good ones.",
    close: 'Close one. A check is the rule, but 4X is near even.',
  },
  FL_UNDERPAIR: {
    right: 'Good check. A small pair under a paired flop is too weak for 2X.',
    wrong: "I'd check. Twos to fours under a paired flop, every card higher, aren't worth 2X.",
    close: 'Close one. The rule says check this small pair, but 2X is near even.',
  },
  FL_TWO_PAIR: {
    right: 'Right call. Two pair with your cards: bet 2X.',
    wrong: "I'd bet 2X. Two pair or better is a strong hand here.",
    close: 'Close one. Either call is fine with this two pair.',
  },
  FL_HIDDEN_PAIR: {
    right: 'Right call. Your card made a pair: bet 2X.',
    wrong: "I'd bet 2X. A pair that uses your card is worth it.",
    close: 'Close one. The pair says 2X, but the math says near even.',
  },
  FL_FLUSH_DRAW: {
    right: 'Right call. Four to a flush with a high card: bet 2X.',
    wrong: "I'd bet 2X. Four to a flush with your ten or better.",
    close: 'Close one. That draw is right on the line for 2X.',
  },
  FL_CHECK: {
    right: 'Good check. Nothing here yet. Wait for the river.',
    wrong: "I'd check. Nothing on that flop is worth 2X.",
    close: 'Close one. The rule says check, but 2X is near even.',
  },
  RV_HIDDEN_PAIR: {
    right: 'Right call. Your hole card paired: always bet 1X.',
    wrong: "I'd bet 1X. Any pair using your hole card beats folding.",
    close: 'Close one. Your pair says 1X, math is near even.',
  },
  RV_21_OUTS: {
    right: 'Right call. Under 21 outs (<72% lose): bet 1X.',
    wrong: "I'd bet 1X. Under 21/45 outs (<72% lose) is a call.",
    close: 'Close one. Under 21 outs says 1X, math is near even.',
  },
  RV_FOLD: {
    right: 'Good fold. 21+ outs (72%+ lose) is a fold.',
    wrong: "I'd fold. At 21+ outs (72%+ lose), calling leaks chips.",
    close: 'Close one. 21+ outs says fold, math is near even.',
  },
};

export const PROMPTS = {
  bet: "Ante and Blind are up. Deal when you're ready.",
  preflop: 'Your two cards. Bet 4X or check?',
  flop: 'Three on the board. Bet 2X or check?',
  river: 'Last call. Bet 1X or fold?',
} as const;

export const MISC = {
  welcome: "I'm Artie. Play your hand, and ask me if you're stuck.",
  dealing: 'Here they come.',
  topUp: "You're low. Here's another 1,000 practice chips.",
  /** The top-up notice when it shares the bubble with the auto hint. */
  topUpShort: '+1,000 practice chips.',
  tripsOn: 'Trips is a side bet on your own hand. Fun, but it costs you over time.',
  tripsOff: 'No Trips. Just Ante and Blind.',
} as const;

/** What Artie says when a decision comes up with no call to react to yet. */
export function promptLine(street: keyof typeof PROMPTS, toppedUp: boolean): string {
  return toppedUp && street === 'preflop' ? `${MISC.topUp} ${PROMPTS.preflop}` : PROMPTS[street];
}

/** Exact % of the dealer's C(45,2) 2-card hands containing at least one of `outs` unseen beating cards. */
export function dealerBeatPct(outs: number): number {
  const n = Math.max(0, Math.min(45, outs));
  const safe = ((45 - n) * (44 - n)) / (45 * 44);
  return Math.round((1 - safe) * 100);
}

/** The hint Ask Artie shows: core's rule hint, or on the river the exact dealer-beat % and 21/45 (72%) cutoff formula. */
export function hintLine(advice: Advice, outs: number | null): string {
  if ((advice.ruleId === 'RV_21_OUTS' || advice.ruleId === 'RV_FOLD') && outs !== null) {
    const pct = dealerBeatPct(outs);
    const rule = advice.ruleId === 'RV_FOLD' ? 'Fold at 21+ (72%+).' : 'Bet 1X under 21 (<72%).';
    return `${pct}% of dealer hands beat you (${outs}/45 outs). ${rule}`;
  }
  return advice.hint;
}

/** Settings → AUTO HINT: the hint as each decision comes up, keeping the top-up notice on a topped-up hand. */
export function autoHintLine(advice: Advice, outs: number | null, toppedUp: boolean, street: keyof typeof PROMPTS): string {
  const hint = hintLine(advice, outs);
  return toppedUp && street === 'preflop' ? `${MISC.topUpShort} ${hint}` : hint;
}

export function reactionLine(call: CallResult): string {
  const lines = RULE_LINES[call.ruleId];
  if (call.close) return lines.close;
  return call.verdict === 'right' ? lines.right : lines.wrong;
}

const RESULT = {
  bigWin: 'Beautiful. Right plays, and the cards came.',
  win: 'Nice hand. You played it right.',
  luckyWin: "A win, but not the right plays. Luck won't last.",
  lose: 'Played it right. The dealer just had more.',
  badLose: 'That one got away. Ask me when you are unsure.',
  tie: 'A push. Nobody gets hurt.',
  fold: 'Good fold. That saved you a bet.',
  badFold: 'A fold costs Ante and Blind. Pick your spots.',
} as const;

/** The line after settlement. `clean` = every call this hand was right. */
export function resultLine(outcome: HandOutcome, net: number, clean: boolean): string {
  switch (outcome) {
    case 'win':
      if (!clean) return RESULT.luckyWin;
      return net >= 10 * UNIT ? RESULT.bigWin : RESULT.win;
    case 'lose':
      return clean ? RESULT.lose : RESULT.badLose;
    case 'tie':
      return RESULT.tie;
    case 'fold':
      return clean ? RESULT.fold : RESULT.badFold;
  }
}

export const HEAT_MISC = {
  welcome: 'Daily Heat Check: 20 hands, the same shoe for everyone today. Right calls heat you up.',
  done: "That's the shoe. Share your card and come back tomorrow.",
} as const;

/** Heat Check reaction: the rule line, led by the heat change. */
export function heatLine(call: CallResult, change: 'up' | 'down' | 'none', multiplier: number): string {
  const base = reactionLine(call);
  if (change === 'up') return `Heat up: ${multiplier}X! ${base}`;
  if (change === 'down') return `Heat drops to ${multiplier}X. ${base}`;
  return base;
}

/** Every fixed line, for the fit and guardrail tests. */
export function allLines(): string[] {
  return [
    ...Object.values(RULE_LINES).flatMap((l) => [l.right, l.wrong, l.close]),
    ...Object.values(PROMPTS),
    ...Object.values(MISC),
    ...Object.values(HEAT_MISC),
    ...Object.values(RESULT),
  ];
}
