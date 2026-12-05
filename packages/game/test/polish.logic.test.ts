import { describe, expect, it } from 'vitest';
import type { RuleId } from '@railbird/core';
import { BUBBLE_LINES, bubbleLines } from '../src/coach/bubble';
import { RULE_LINES } from '../src/coach/lines';
import type { CallResult, Choice, DecisionEv } from '../src/coach/session';
import { emptyLog, fillCost, logCall, logHand, mistakeLines, summarize, RESULTS_LINES } from '../src/coach/summary';
import { TOUR_STEPS, tourLabels, tourRect } from '../src/coach/tour';
import { emitSfx, onSfx } from '../src/audio/bus';
import { masterGain, playsFor, RECIPES, SFX_IDS, JITTER, type SfxEvent } from '../src/audio/sfx';
import { DEFAULT_SETTINGS } from '../src/save/settings';
import { coachButtons, hudAnchors } from '../src/view/coachLayout';
import { SPOTS, type Rect } from '../src/view/spots';
import { MIN_HIT, type ButtonSlot } from '../src/view/buttons';
import { confirmSlots, resultsSlots, settingsSlots, titleSlots, TITLE_MENU } from '../src/ui/menuLayout';
import { GAME_TITLE, TITLE_LINES } from '../src/gameTitle';
import { computeView, safeRect } from '../src/view/scaling';

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, outer: Rect) =>
  a.x >= outer.x && a.y >= outer.y && a.x + a.w <= outer.x + outer.w && a.y + a.h <= outer.y + outer.h;

function call(id: string, ruleId: RuleId, choice: Choice, advised: Choice, verdict: 'right' | 'wrong', street: CallResult['street'] = 'preflop'): CallResult {
  return { id, street, ruleId, advised, choice, verdict, close: false, asked: false, solverAction: null };
}
const ev = (costs: Partial<Record<Choice, number>>): DecisionEv => ({ action: 'bet4x', evByAction: {}, mistakeCost: costs });

describe('session summary (Results screen)', () => {
  it('is empty before any hand', () => {
    expect(summarize(emptyLog())).toEqual({ hands: 0, calls: 0, right: 0, rate: null, bestStreak: 0, net: 0, mistakes: [] });
  });

  it('counts hands, right calls, the session best streak and the net of settled hands', () => {
    let log = emptyLog();
    log = logCall(log, call('1:preflop', 'PF_ACE', 'bet4x', 'bet4x', 'right'), null, 1);
    log = logCall(log, call('1:river', 'RV_FOLD', 'bet1x', 'fold', 'wrong', 'river'), ev({ bet1x: 0.2 }), 0);
    log = logHand(log, -30);
    log = logCall(log, call('2:preflop', 'PF_PAIR', 'bet4x', 'bet4x', 'right'), null, 1);
    log = logCall(log, call('2:flop', 'FL_CHECK', 'check', 'check', 'right', 'flop'), null, 2);
    log = logCall(log, call('2:river', 'RV_HIDDEN_PAIR', 'bet1x', 'bet1x', 'right', 'river'), null, 3);
    log = logHand(log, 70);
    const s = summarize(log);
    expect([s.hands, s.calls, s.right, s.rate, s.bestStreak, s.net]).toEqual([2, 5, 4, 80, 3, 40]);
  });

  it('ranks the three costliest mistakes by EV, unknown costs last, with Artie\'s line for the rule', () => {
    let log = emptyLog();
    log = logCall(log, call('1:preflop', 'PF_CHECK', 'bet4x', 'check', 'wrong'), ev({ bet4x: 0.12 }), 0);
    log = logCall(log, call('2:preflop', 'PF_ACE', 'check', 'bet4x', 'wrong'), ev({ check: 0.9 }), 0);
    log = logCall(log, call('3:flop', 'FL_HIDDEN_PAIR', 'check', 'bet2x', 'wrong', 'flop'), null, 0);
    log = logCall(log, call('4:river', 'RV_FOLD', 'bet1x', 'fold', 'wrong', 'river'), ev({ bet1x: 0.31 }), 0);
    log = logCall(log, call('5:preflop', 'PF_PAIR', 'bet4x', 'bet4x', 'right'), ev({ check: 0.5 }), 1);
    const m = summarize(log).mistakes;
    expect(m.map((x) => [x.ruleId, x.cost])).toEqual([
      ['PF_ACE', 0.9],
      ['RV_FOLD', 0.31],
      ['PF_CHECK', 0.12],
    ]);
    expect(m[0]!.take).toBe(RULE_LINES.PF_ACE.wrong);
    expect(summarize(log, 5).mistakes.at(-1)).toMatchObject({ ruleId: 'FL_HIDDEN_PAIR', cost: null });
  });

  it('a flop EV that lands after the tap fills in the cost', () => {
    let log = logCall(emptyLog(), call('3:flop', 'FL_HIDDEN_PAIR', 'check', 'bet2x', 'wrong', 'flop'), null, 0);
    log = fillCost(log, '3:flop', ev({ check: 0.44 }));
    expect(summarize(log).mistakes[0]!.cost).toBe(0.44);
    // A known cost is never overwritten, and other ids are ignored.
    expect(fillCost(log, '3:flop', ev({ check: 9 })).calls[0]!.cost).toBe(0.44);
    expect(fillCost(log, '9:flop', ev({ check: 9 }))).toBe(log);
  });

  it('formats a mistake as street, your call, the book call and the cost', () => {
    let log = logCall(emptyLog(), call('1:flop', 'FL_HIDDEN_PAIR', 'check', 'bet2x', 'wrong', 'flop'), ev({ check: 0.344 }), 0);
    log = logCall(log, call('2:river', 'RV_FOLD', 'bet1x', 'fold', 'wrong', 'river'), null, 0);
    const [a, b] = summarize(log).mistakes;
    expect(mistakeLines(a!)).toEqual(['FLOP: CHECK, BOOK SAYS BET 2X', 'THAT CHECK COST 0.34 ANTES']);
    expect(mistakeLines(b!)).toEqual(['RIVER: BET 1X, BOOK SAYS FOLD', 'COST N/A']);
  });
});

describe('first-run tour', () => {
  it('has three or four steps that each fit in one bubble', () => {
    expect(TOUR_STEPS.length).toBeGreaterThanOrEqual(3);
    expect(TOUR_STEPS.length).toBeLessThanOrEqual(4);
    for (const s of TOUR_STEPS) expect(bubbleLines(s.text).length).toBeLessThanOrEqual(BUBBLE_LINES);
    expect(TOUR_STEPS.map((s) => s.target)).toEqual(['bets', 'play', 'ask', 'streak']);
  });

  it('offers NEXT and SKIP, then GOT IT on the last step', () => {
    expect(tourLabels(0)).toEqual(['NEXT', 'SKIP']);
    expect(tourLabels(TOUR_STEPS.length - 1)).toEqual(['GOT IT']);
  });

  it('points inside the core at the bets, the Play spot, the ASK ARTIE slot and the streak', () => {
    const hud = hudAnchors(safeRect(computeView(844, 390, 3), { left: 0, right: 0, top: 0, bottom: 0 }), SPOTS);
    const rects = TOUR_STEPS.map((s) => tourRect(s.target, SPOTS, hud));
    for (const r of rects) expect(inside(r, SPOTS.core)).toBe(true);
    const [bets, play, ask, streak] = rects as [Rect, Rect, Rect, Rect];
    const e = SPOTS.spots;
    expect(bets.x).toBeLessThan(e.ante.cx - e.ante.rx);
    expect(bets.x + bets.w).toBeGreaterThan(e.blind.cx + e.blind.rx);
    expect(play.y).toBeLessThan(e.play.cy - e.play.ry);
    const askSlot = coachButtons(['BET 4X', 'CHECK', 'ASK ARTIE'], SPOTS)[2]!.visible;
    expect(inside(askSlot, ask)).toBe(true);
    expect(streak.x).toBeLessThanOrEqual(hud.left);
    expect(streak.y).toBeLessThanOrEqual(hud.top);
  });
});

describe('sound selection (pure)', () => {
  const fixed = () => 0.5; // no jitter

  it('has a recipe for every sound, each short and never clipping', () => {
    for (const id of SFX_IDS) {
      const r = RECIPES[id];
      const parts = [...(r.tones ?? []), ...(r.noise ?? [])];
      expect(parts.length, id).toBeGreaterThan(0);
      for (const p of parts) {
        expect((p.start ?? 0) + p.dur, id).toBeLessThanOrEqual(1.2);
        expect(p.gain, id).toBeGreaterThan(0);
        expect(p.gain, id).toBeLessThanOrEqual(1);
      }
    }
  });

  it('deals one sound per card on the stagger', () => {
    const plays = playsFor({ type: 'deal', count: 3, staggerMs: 40 }, fixed);
    expect(plays.map((p) => [p.id, p.delay])).toEqual([['deal', 0], ['deal', 0.04], ['deal', 0.08]]);
  });

  it('stacks chips one at a time, one semitone higher each', () => {
    const plays = playsFor({ type: 'chips', count: 4 }, fixed);
    expect(plays.map((p) => p.id)).toEqual(['chip', 'chip', 'chip', 'chip']);
    for (let i = 1; i < 4; i++) expect(plays[i]!.rate / plays[i - 1]!.rate).toBeCloseTo(2 ** (1 / 12));
    expect(plays[1]!.delay).toBeGreaterThan(plays[0]!.delay);
  });

  it('jitters every pitch by at most ±5%', () => {
    expect(JITTER).toBe(0.05);
    const lo = playsFor({ type: 'tap' }, () => 0)[0]!.rate;
    const hi = playsFor({ type: 'tap' }, () => 0.999999)[0]!.rate;
    expect(lo).toBeCloseTo(0.95);
    expect(hi).toBeCloseTo(1.05, 4);
  });

  it('picks the result sting: a Flush or better is a big hit, a loss or fold a thud, a push nothing', () => {
    const r = (e: Omit<Extract<SfxEvent, { type: 'result' }>, 'type'>) => playsFor({ type: 'result', ...e }, fixed).map((p) => p.id);
    expect(r({ outcome: 'win', category: 1, net: 20 })).toEqual(['win']);
    expect(r({ outcome: 'win', category: 5, net: 120 })).toEqual(['bigHit']);
    expect(r({ outcome: 'win', category: 9, net: 900 })).toEqual(['bigHit']);
    expect(r({ outcome: 'lose', category: 0, net: -60 })).toEqual(['lose']);
    expect(r({ outcome: 'fold', category: 0, net: -20 })).toEqual(['lose']);
    expect(r({ outcome: 'tie', category: 2, net: 0 })).toEqual([]);
  });

  it('heat tier up and down have their own whoosh; no change is silent', () => {
    expect(playsFor({ type: 'heat', change: 'up' }, fixed).map((p) => p.id)).toEqual(['heatUp']);
    expect(playsFor({ type: 'heat', change: 'down' }, fixed).map((p) => p.id)).toEqual(['heatDown']);
    expect(playsFor({ type: 'heat', change: 'none' }, fixed)).toEqual([]);
  });

  it('flips follow their stagger', () => {
    expect(playsFor({ type: 'flip', count: 2, staggerMs: 80 }, fixed).map((p) => [p.id, p.delay])).toEqual([['flip', 0], ['flip', 0.08]]);
  });

  it('the master gain follows mute and a perceptual volume curve', () => {
    expect(masterGain({ ...DEFAULT_SETTINGS, sound: false })).toBe(0);
    expect(masterGain({ ...DEFAULT_SETTINGS, volume: 0 })).toBe(0);
    expect(masterGain({ ...DEFAULT_SETTINGS, volume: 10 })).toBe(1);
    expect(masterGain({ ...DEFAULT_SETTINGS, volume: 5 })).toBeCloseTo(0.25);
  });

  it('the bus delivers events to listeners until they unsubscribe', () => {
    const got: SfxEvent[] = [];
    const off = onSfx((e) => got.push(e));
    emitSfx({ type: 'tap' });
    off();
    emitSfx({ type: 'tap' });
    expect(got).toEqual([{ type: 'tap' }]);
  });
});

describe('menu screens layout', () => {
  const check = (slots: ButtonSlot[]) => {
    for (const s of slots) {
      expect(s.hit.w, s.label).toBeGreaterThanOrEqual(MIN_HIT);
      expect(s.hit.h, s.label).toBeGreaterThanOrEqual(MIN_HIT);
      expect(inside(s.visible, s.hit), s.label).toBe(true);
      expect(inside(s.hit, SPOTS.core), s.label).toBe(true);
    }
    for (let i = 0; i < slots.length; i++)
      for (let j = i + 1; j < slots.length; j++) expect(overlaps(slots[i]!.hit, slots[j]!.hit), `${slots[i]!.label}/${slots[j]!.label}`).toBe(false);
  };

  it('title: six buttons in a 2×3 grid centred on the core (training.test.ts checks the grid)', () => {
    const slots = titleSlots(TITLE_MENU.map((m) => m.label));
    check(slots);
    const left = Math.min(...slots.map((s) => s.visible.x));
    const right = Math.max(...slots.map((s) => s.visible.x + s.visible.w));
    expect((left + right) / 2).toBe(480);
  });

  it('settings, the reset confirm and results keep 44×44 targets inside the core', () => {
    check(settingsSlots(['SOUND: ON', '-', '+', 'DEAL: NORMAL', 'MOTION: FULL', 'X-RAY: OFF', 'HINT: OFF', 'REPLAY TOUR', 'RESET', 'BACK']));
    check(confirmSlots(['ERASE', 'KEEP']));
    check(resultsSlots(['PLAY ON', 'TITLE']));
  });

  it('the name is one constant', () => {
    expect(GAME_TITLE).toBe('RAILBIRD');
  });

  it('new lines fit and never mention real casinos or real money', () => {
    const banned = /casino|vegas|real money|cash|dollar|\$|£|€|bank ?roll|wager|gambl|las |atlantic city|macau|buy|purchase/i;
    const lines = [...TOUR_STEPS.map((s) => s.text), ...Object.values(RESULTS_LINES), ...Object.values(TITLE_LINES)];
    for (const l of lines) expect(l, l).not.toMatch(banned);
    for (const l of Object.values(RESULTS_LINES)) expect(bubbleLines(l).length).toBeLessThanOrEqual(BUBBLE_LINES);
  });
});

import { modeMenuLabels } from '../src/scenes/modes';

describe('MODES menu', () => {
  it('lists DRILLS, two other modes and BACK on the Coach Table; elsewhere TITLE takes the Coach Table slot', () => {
    expect(modeMenuLabels('CoachTable')).toEqual(['Drills', 'HeatCheck', 'RegularsPit', 'BACK']);
    expect(modeMenuLabels('RegularsPit')).toEqual(['Title', 'HeatCheck', 'Climb', 'BACK']);
    expect(modeMenuLabels('Climb')).toEqual(['Title', 'HeatCheck', 'RegularsPit', 'BACK']);
    for (const k of ['CoachTable', 'HeatCheck', 'RegularsPit', 'Climb'] as const) expect(modeMenuLabels(k).length).toBeLessThanOrEqual(4);
  });
});

import { textImage, uiTextWidth } from '../src/ui/uiText';
import { textWidth } from '../src/cards/glyphs';

describe('menu text', () => {
  it('measures like the card font, plus a percent sign', () => {
    expect(uiTextWidth('RAILBIRD')).toBe(textWidth('RAILBIRD'));
    expect(uiTextWidth('RAILBIRD', 5)).toBe(textWidth('RAILBIRD', 5));
    expect(uiTextWidth('71%')).toBe(textWidth('71') + 6);
  });

  it('stacks lines into one image, sized for the widest line and the shadow', () => {
    const img = textImage(['AB', 'ABCD'], '#ffffff', 2, '#000000');
    expect(img.w).toBe(uiTextWidth('ABCD', 2) + 2);
    expect(img.h).toBe(2 * 9 * 2 - 2 * 2 + 2);
  });
});
