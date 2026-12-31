import { describe, expect, it } from 'vitest';
import { RULES, type RuleId } from '@railbird/core';
import { FONT5 } from '../src/cards/glyphs';
import { BUBBLE_LINES, BUBBLE_TEXT_W, bubbleLines } from '../src/coach/bubble';
import { allLines, heatLine, hintLine, MISC, promptLine, reactionLine, resultLine, RULE_LINES, PROMPTS } from '../src/coach/lines';
import type { CallResult } from '../src/coach/session';

const RULE_IDS = Object.keys(RULES) as RuleId[];

function call(ruleId: RuleId, verdict: 'right' | 'wrong', close = false): CallResult {
  const rule = RULES[ruleId];
  return {
    id: 'x',
    street: rule.street,
    ruleId,
    advised: rule.action,
    choice: rule.action as CallResult['choice'],
    verdict,
    close,
    asked: false,
    solverAction: null,
  };
}

describe("Artie's lines", () => {
  it('has a right, a wrong and a close line for every rule', () => {
    for (const id of RULE_IDS) {
      const l = RULE_LINES[id];
      expect(l.right, id).toBeTruthy();
      expect(l.wrong, id).toBeTruthy();
      expect(l.close, id).toBeTruthy();
      expect(new Set([l.right, l.wrong, l.close]).size, id).toBe(3);
    }
  });

  it('picks the line by rule ID and verdict', () => {
    expect(reactionLine(call('PF_ACE', 'right'))).toBe(RULE_LINES.PF_ACE.right);
    expect(reactionLine(call('PF_ACE', 'wrong'))).toBe(RULE_LINES.PF_ACE.wrong);
    expect(reactionLine(call('RV_FOLD', 'wrong'))).toBe(RULE_LINES.RV_FOLD.wrong);
  });

  it('uses the close variant in a close call, whatever the verdict', () => {
    expect(reactionLine(call('FL_CHECK', 'right', true))).toBe(RULE_LINES.FL_CHECK.close);
    expect(reactionLine(call('FL_CHECK', 'wrong', true))).toBe(RULE_LINES.FL_CHECK.close);
  });

  it('the hint is the core rule hint, with exact dealer-beat % and 21/45 formula on the river', () => {
    expect(hintLine({ ruleId: 'PF_PAIR', action: 'bet4x', hint: RULES.PF_PAIR.hint }, null)).toBe(RULES.PF_PAIR.hint);
    expect(hintLine({ ruleId: 'RV_21_OUTS', action: 'bet1x', hint: RULES.RV_21_OUTS.hint }, 12)).toBe(
      '47% of dealer hands beat you (12/45 outs). Bet 1X under 21 (<72%).',
    );
    expect(hintLine({ ruleId: 'RV_FOLD', action: 'fold', hint: RULES.RV_FOLD.hint }, 41)).toBe(
      '99% of dealer hands beat you (41/45 outs). Fold at 21+ (72%+).',
    );
    expect(hintLine({ ruleId: 'RV_21_OUTS', action: 'bet1x', hint: RULES.RV_21_OUTS.hint }, 1)).toBe(
      '4% of dealer hands beat you (1/45 outs). Bet 1X under 21 (<72%).',
    );
  });

  it('end-of-hand lines depend on the outcome and on whether every call was right', () => {
    expect(resultLine('win', 30, true)).not.toBe(resultLine('win', 30, false));
    expect(resultLine('lose', -40, true)).toBeTruthy();
    expect(resultLine('tie', 0, true)).toBeTruthy();
    expect(resultLine('fold', -20, true)).toBeTruthy();
    expect(resultLine('win', 200, true)).not.toBe(resultLine('win', 20, true));
  });

  it('every line fits the speech bubble in the pixel font', () => {
    const hints = RULE_IDS.map((id) => hintLine({ ruleId: id, action: RULES[id].action, hint: RULES[id].hint }, 20));
    for (const text of [...allLines(), ...hints, promptLine('preflop', true)]) {
      const lines = bubbleLines(text);
      expect(lines.length, text).toBeLessThanOrEqual(BUBBLE_LINES);
      for (const line of lines) {
        for (const ch of line) expect(FONT5[ch], `${JSON.stringify(ch)} in "${text}"`).toBeDefined();
      }
      expect(lines.join(' ').length, text).toBeGreaterThan(0);
    }
    expect(BUBBLE_TEXT_W).toBeGreaterThan(100);
  });

  it('never mentions real casinos or real money', () => {
    const banned = /casino|vegas|real money|cash|dollar|\$|£|€|bank ?roll|wager|gambl|las |atlantic city|macau/i;
    const hints = RULE_IDS.map((id) => RULES[id].hint);
    for (const text of [...allLines(), ...hints]) expect(text, text).not.toMatch(banned);
  });

  it('keeps the top-up line on screen by folding it into the first prompt', () => {
    expect(promptLine('preflop', true)).toBe(`${MISC.topUp} ${PROMPTS.preflop}`);
    expect(promptLine('preflop', false)).toBe(PROMPTS.preflop);
    expect(promptLine('flop', true)).toBe(PROMPTS.flop);
  });

  it('heat lines lead with the heat change and still fit the bubble', () => {
    expect(heatLine(call('PF_ACE', 'right'), 'up', 2)).toBe(`Heat up: 2X! ${RULE_LINES.PF_ACE.right}`);
    expect(heatLine(call('PF_ACE', 'wrong'), 'down', 1)).toBe(`Heat drops to 1X. ${RULE_LINES.PF_ACE.wrong}`);
    expect(heatLine(call('PF_ACE', 'right'), 'none', 3)).toBe(RULE_LINES.PF_ACE.right);
    for (const id of RULE_IDS) {
      for (const [verdict, change] of [['right', 'up'], ['wrong', 'down'], ['right', 'none']] as const) {
        for (const close of [false, true]) {
          const text = heatLine(call(id, verdict, close), change, 5);
          expect(bubbleLines(text).length, text).toBeLessThanOrEqual(BUBBLE_LINES);
        }
      }
    }
  });

  it('has a prompt for each street', () => {
    expect(PROMPTS.bet).toBeTruthy();
    expect(PROMPTS.preflop).toBeTruthy();
    expect(PROMPTS.flop).toBeTruthy();
    expect(PROMPTS.river).toBeTruthy();
  });
});

describe('bubble wrapping', () => {
  it('upper-cases and wraps on spaces', () => {
    const lines = bubbleLines('Any pair from threes up: bet 4x. That is the whole rule, partner.');
    expect(lines[0]).toBe(lines[0]!.toUpperCase());
    expect(lines.length).toBeGreaterThan(1);
  });

  it('drops characters the pixel font does not have', () => {
    expect(bubbleLines('ok — fine')).toEqual(['OK FINE']);
  });
});
