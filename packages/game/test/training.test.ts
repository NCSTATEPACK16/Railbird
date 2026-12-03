// Training extras (docs/specs/2026-12-02-training-extras.md): settings, X-Ray Felt, the mistake receipt,
// the drills and their layouts. Pure modules only.
import { describe, expect, it } from 'vitest';
import {
  mulberry32,
  parseCards,
  preflopAdvice,
  preflopClass,
  preflopEv,
  PREFLOP_TABLE,
  riverAdvice,
  riverEv,
  riverFeatures,
  type Action,
  type RuleId,
} from '@railbird/core';
import { BUBBLE_LINES, bubbleLines } from '../src/coach/bubble';
import { RULE_LINES } from '../src/coach/lines';
import { decision, newSession, startHand, type CallResult, type Choice, type DecisionEv } from '../src/coach/session';
import { emptyLog, fillCost, handReceipt, logCall, mistakeLines, receiptLines, RECEIPT_W } from '../src/coach/summary';
import { EVEN_GAP, xray, xrayLines } from '../src/coach/xray';
import { DEFAULT_SETTINGS, parseSettings } from '../src/save/settings';
import { DEFAULT_DRILLS, loadDrills, parseDrills, saveDrills } from '../src/save/drills';
import { resetProgress } from '../src/save/profile';
import { MemoryStore } from '../src/climb/meta';
import {
  drawFlashcard,
  FLASH_DECK,
  flashWeight,
  gradeFlashcard,
  newFlashRun,
  recordFlash,
  FLASH_LINES,
} from '../src/drills/flashcards';
import {
  bracketOf,
  BOARD_MS,
  BRACKETS,
  dealRiverBoard,
  gradeRiver,
  newRiverRound,
  recordRiver,
  ROUND_BOARDS,
  RIVER_LINES,
  scoreRiver,
} from '../src/drills/riverRound';
import { MIN_HIT, type ButtonSlot } from '../src/view/buttons';
import { SPOTS, type Rect } from '../src/view/spots';
import { settingsSlots, titleSlots, TITLE_MENU } from '../src/ui/menuLayout';
import { drillHubSlots, flashSlots, riverSlots } from '../src/ui/drillLayout';
import { modeMenuLabels } from '../src/scenes/modes';
import { TITLE_LINES } from '../src/gameTitle';
import { textWidth } from '../src/cards/glyphs';

const BANNED = /casino|vegas|real money|cash|dollar|\$|£|€|bank ?roll|wager|gambl|las |atlantic city|macau|buy|purchase/i;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, outer: Rect) =>
  a.x >= outer.x && a.y >= outer.y && a.x + a.w <= outer.x + outer.w && a.y + a.h <= outer.y + outer.h;

function checkSlots(slots: ButtonSlot[]) {
  for (const s of slots) {
    expect(s.hit.w, s.label).toBeGreaterThanOrEqual(MIN_HIT);
    expect(s.hit.h, s.label).toBeGreaterThanOrEqual(MIN_HIT);
    expect(inside(s.visible, s.hit), s.label).toBe(true);
    expect(inside(s.hit, SPOTS.core), s.label).toBe(true);
    // The label fits its pill with the button's padding.
    expect(textWidth(s.label), s.label).toBeLessThanOrEqual(s.visible.w - 8);
  }
  for (let i = 0; i < slots.length; i++)
    for (let j = i + 1; j < slots.length; j++) expect(overlaps(slots[i]!.hit, slots[j]!.hit), `${slots[i]!.label}/${slots[j]!.label}`).toBe(false);
}

// ---------------------------------------------------------------- settings

describe('training settings', () => {
  it('X-Ray Felt and the auto hint are off by default', () => {
    expect(DEFAULT_SETTINGS.xray).toBe(false);
    expect(DEFAULT_SETTINGS.autoHint).toBe(false);
  });

  it('an old save without the new fields loads them off; bad values fall back field by field', () => {
    const old = parseSettings({ sound: false, volume: 3, dealSpeed: 'fast', reduceMotion: true }, DEFAULT_SETTINGS);
    expect(old).toEqual({ sound: false, volume: 3, dealSpeed: 'fast', reduceMotion: true, xray: false, autoHint: false });
    expect(parseSettings({ xray: true, autoHint: 'yes' }, DEFAULT_SETTINGS)).toMatchObject({ xray: true, autoHint: false });
  });
});

// ---------------------------------------------------------------- X-Ray Felt

const evOf = (evByAction: Partial<Record<Action, number>>, action: Action): DecisionEv => {
  const best = evByAction[action]!;
  const mistakeCost = Object.fromEntries(Object.entries(evByAction).map(([k, v]) => [k, best - v!]));
  return { action, evByAction, mistakeCost };
};

describe('X-Ray Felt', () => {
  const s = startHand(newSession({ seed: 4 }), { trips: false });
  const d = decision(s)!;

  it('is pending until the EV arrives', () => {
    expect(xray(d, null)).toEqual({ state: 'pending' });
    expect(xrayLines({ state: 'pending' })).toEqual(['X-RAY  WORKING']);
  });

  it('compares the two offered choices, marks the best and tones them', () => {
    const x = xray(d, evOf({ bet4x: 1.66, bet3x: 1.32, check: 0.99 }, 'bet4x'));
    expect(x).toMatchObject({
      state: 'ready',
      bet: { choice: 'bet4x', ev: 1.66, best: true, tone: 'best' },
      other: { choice: 'check', ev: 0.99, best: false, tone: 'worse' },
    });
    if (x.state !== 'ready') throw new Error('not ready');
    expect(x.gap).toBeCloseTo(0.67);
    expect(xrayLines(x)).toEqual(['X-RAY  EV IN ANTES', 'BET 4X  +1.66  BEST', 'CHECK  +0.99']);
  });

  it('ignores 3X (never offered) and marks the other choice best when it is', () => {
    const x = xray(d, evOf({ bet4x: -1.2, bet3x: -0.9, check: -0.5 }, 'check'));
    expect(x).toMatchObject({ bet: { best: false, tone: 'worse' }, other: { best: true, tone: 'best' } });
    expect(xrayLines(x)).toEqual(['X-RAY  EV IN ANTES', 'BET 4X  -1.20', 'CHECK  -0.50  BEST']);
  });

  it('calls a gap under the threshold even, in both tones, but still names the best', () => {
    const x = xray(d, evOf({ bet4x: 0.1, check: 0.1 - EVEN_GAP / 2 }, 'bet4x'));
    expect(x).toMatchObject({ bet: { tone: 'even', best: true }, other: { tone: 'even', best: false } });
    expect(xrayLines(x)[1]).toBe('BET 4X  +0.10  BEST');
  });

  it('works on the river with real EVs (fold is -2 Antes)', () => {
    const hole = parseCards('2c 3d');
    const board = parseCards('Ks Qh 9d 7c 5s');
    const ev = riverEv(hole, board);
    const rd = { ...d, street: 'river' as const, choices: ['bet1x', 'fold'] as const, hole, board };
    const x = xray(rd, ev);
    expect(x).toMatchObject({ other: { choice: 'fold', ev: -2 } });
    expect(xrayLines(x)[2]).toMatch(/^FOLD  -2\.00/);
  });

  it('every line fits the panel', () => {
    for (const l of xrayLines(xray(d, evOf({ bet4x: -10.55, check: -10.5 }, 'check')))) expect(textWidth(l)).toBeLessThanOrEqual(120);
  });
});

// ---------------------------------------------------------------- mistake receipt

function call(id: string, ruleId: RuleId, choice: Choice, advised: Choice, verdict: 'right' | 'wrong', street: CallResult['street']): CallResult {
  return { id, street, ruleId, advised, choice, verdict, close: false, asked: false, solverAction: null };
}
const cost = (c: Partial<Record<Choice, number>>): DecisionEv => ({ action: 'bet4x', evByAction: {}, mistakeCost: c });

describe('mistake receipt', () => {
  let log = emptyLog();
  log = logCall(log, call('1:preflop', 'PF_KING', 'check', 'bet4x', 'wrong', 'preflop'), cost({ check: 0.12 }), 0);
  log = logCall(log, call('2:preflop', 'PF_CHECK', 'check', 'check', 'right', 'preflop'), cost({ check: 0 }), 1);
  log = logCall(log, call('2:flop', 'FL_HIDDEN_PAIR', 'check', 'bet2x', 'wrong', 'flop'), null, 0);
  log = logCall(log, call('2:river', 'RV_FOLD', 'bet1x', 'fold', 'wrong', 'river'), cost({ bet1x: 0.2 }), 0);
  log = logCall(log, call('12:preflop', 'PF_ACE', 'check', 'bet4x', 'wrong', 'preflop'), cost({ check: 0.5 }), 0);

  it("lists one hand's wrong calls in street order (hand 2 is not hand 12)", () => {
    const r = handReceipt(log, 2);
    expect(r.map((m) => m.id)).toEqual(['2:flop', '2:river']);
    expect(r[0]!.take).toBe(RULE_LINES.FL_HIDDEN_PAIR.wrong);
    expect(handReceipt(log, 3)).toEqual([]);
  });

  it('formats like the Results screen: "that check cost 0.34 Antes"', () => {
    const [m] = handReceipt(fillCost(log, '2:flop', cost({ check: 0.34 })), 2);
    expect(mistakeLines(m!)).toEqual(['FLOP: CHECK, BOOK SAYS BET 2X', 'THAT CHECK COST 0.34 ANTES']);
    expect(mistakeLines(handReceipt(log, 2)[0]!)[1]).toBe('COST N/A');
  });

  it('builds the receipt lines with a total when every cost is known', () => {
    const filled = fillCost(log, '2:flop', cost({ check: 0.34 }));
    const lines = receiptLines(handReceipt(filled, 2));
    expect(lines[0]).toEqual({ text: 'MISTAKE RECEIPT. TAP TO CLOSE.', kind: 'title' });
    expect(lines.filter((l) => l.kind === 'cost').map((l) => l.text)).toEqual(['THAT CHECK COST 0.34 ANTES', 'THAT BET 1X COST 0.20 ANTES']);
    expect(lines.find((l) => l.kind === 'total')?.text).toBe('THIS HAND: 0.54 ANTES');
    // An unknown cost: no total.
    expect(receiptLines(handReceipt(log, 2)).some((l) => l.kind === 'total')).toBe(false);
    // One mistake: no total either.
    expect(receiptLines(handReceipt(log, 1)).some((l) => l.kind === 'total')).toBe(false);
  });

  it('fits between the HUD and the board, three mistakes included, for every mix of rules', () => {
    const rules = (street: string) => (Object.keys(RULE_LINES) as RuleId[]).filter((r) => r.startsWith(street));
    let tallest = 0;
    for (const pf of rules('PF_'))
      for (const fl of rules('FL_'))
        for (const rv of rules('RV_')) {
          let big = emptyLog();
          big = logCall(big, call('5:preflop', pf, 'check', 'bet4x', 'wrong', 'preflop'), cost({ check: 10.11 }), 0);
          big = logCall(big, call('5:flop', fl, 'check', 'bet2x', 'wrong', 'flop'), cost({ check: 10.22 }), 0);
          big = logCall(big, call('5:river', rv, 'bet1x', 'fold', 'wrong', 'river'), cost({ bet1x: 10.33 }), 0);
          const lines = receiptLines(handReceipt(big, 5));
          for (const l of lines) expect(textWidth(l.text), l.text).toBeLessThanOrEqual(RECEIPT_W - 10);
          tallest = Math.max(tallest, lines.length * 9 + 7);
        }
    // Top at y 46 (under the streak HUD), bottom above the board's top edge (y 182).
    const boardTop = SPOTS.anchors.board[0]!.y - SPOTS.card.h / 2;
    expect(46 + tallest).toBeLessThanOrEqual(boardTop);
  });

  it('every rule line used as a take fits', () => {
    for (const r of Object.values(RULE_LINES)) expect(bubbleLines(r.wrong, RECEIPT_W - 10).length).toBeLessThanOrEqual(3);
  });
});

// ---------------------------------------------------------------- Preflop Flashcards

describe('Preflop Flashcards', () => {
  it('holds all 169 classes, and the rule agrees with the exact EV on every one', () => {
    expect(FLASH_DECK).toHaveLength(169);
    expect(new Set(FLASH_DECK.map((c) => c.hand)).size).toBe(169);
    for (const c of FLASH_DECK) {
      const best = c.bet4x >= c.check ? 'bet4x' : 'check';
      expect(c.action, c.hand).toBe(best);
      expect(c.gap).toBeCloseTo(Math.abs(c.bet4x - c.check));
    }
    expect(PREFLOP_TABLE).toHaveLength(169);
  });

  it('marks the rule-boundary hands', () => {
    const byHand = new Map(FLASH_DECK.map((c) => [c.hand, c]));
    for (const h of ['K4o', 'K5o', 'Q7o', 'Q8o', 'Q5s', 'Q6s', 'J9o', 'JTo', 'J7s', 'J8s', '22', '33']) expect(byHand.get(h)!.boundary, h).toBe(true);
    for (const h of ['AA', 'AKs', '72o', 'T2o', 'K2s']) expect(byHand.get(h)!.boundary, h).toBe(false);
  });

  it('weights close and boundary hands over clear ones, and a missed hand triple', () => {
    const byHand = new Map(FLASH_DECK.map((c) => [c.hand, c]));
    const none = new Set<string>();
    expect(flashWeight(byHand.get('K5o')!, none)).toBeGreaterThan(3 * flashWeight(byHand.get('AA')!, none));
    expect(flashWeight(byHand.get('72o')!, none)).toBeLessThan(flashWeight(byHand.get('Q8o')!, none));
    expect(flashWeight(byHand.get('72o')!, new Set(['72o']))).toBeCloseTo(3 * flashWeight(byHand.get('72o')!, none));
  });

  it('draws are seeded, match their class, and favour the weighted hands', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const none = new Set<string>();
    for (let i = 0; i < 20; i++) expect(drawFlashcard(a, none)).toEqual(drawFlashcard(b, none));
    const rng = mulberry32(99);
    let boundary = 0;
    const N = 2000;
    for (let i = 0; i < N; i++) {
      const { cls, hole } = drawFlashcard(rng, none);
      expect(preflopClass(hole)).toBe(cls.hand);
      if (cls.boundary) boundary++;
    }
    const share = FLASH_DECK.filter((c) => c.boundary).length / FLASH_DECK.length;
    expect(boundary / N).toBeGreaterThan(share * 1.5);
  });

  it('grades against the rule, with the rule line and the EV gap', () => {
    const hole = parseCards('Kd 5c');
    const right = gradeFlashcard(hole, 'bet4x');
    expect(right.right).toBe(true);
    expect(right.ruleId).toBe('PF_KING');
    expect(right.line).toBe(RULE_LINES.PF_KING.right);
    const ev = preflopEv(hole);
    expect(right.gapLine).toBe(`4X BEATS CHECK BY ${(ev.evByAction.bet4x - ev.evByAction.check).toFixed(2)} ANTES`);
    const wrong = gradeFlashcard(hole, 'check');
    expect(wrong.right).toBe(false);
    expect(wrong.line).toBe(RULE_LINES.PF_KING.wrong);
    expect(gradeFlashcard(parseCards('7d 2c'), 'check').gapLine).toMatch(/^CHECK BEATS 4X BY \d\.\d\d ANTES$/);
    expect(preflopAdvice(hole).action).toBe('bet4x');
  });

  it('keeps the run: right/seen, current run, best run and the misses', () => {
    let run = newFlashRun();
    run = recordFlash(run, gradeFlashcard(parseCards('Ah 2c'), 'bet4x'));
    run = recordFlash(run, gradeFlashcard(parseCards('Kh Kc'), 'bet4x'));
    run = recordFlash(run, gradeFlashcard(parseCards('Kd 4c'), 'bet4x'));
    run = recordFlash(run, gradeFlashcard(parseCards('9h 9c'), 'bet4x'));
    expect(run).toEqual({ seen: 4, right: 3, run: 1, bestRun: 2, misses: ['K4o'] });
  });
});

// ---------------------------------------------------------------- River Outs Speed Round

describe('River Outs Speed Round', () => {
  it('deals mostly counting boards (no hidden pair, 12–30 outs), with some free draws', () => {
    const rng = mulberry32(3);
    let counting = 0;
    const N = 200;
    for (let i = 0; i < N; i++) {
      const b = dealRiverBoard(rng);
      expect(new Set([...b.hole, ...b.board]).size).toBe(7);
      const f = riverFeatures(b.hole, b.board);
      expect(b.outs).toBe(f.dealerOuts);
      expect(b.advice).toEqual(riverAdvice(b.hole, b.board));
      if (!f.hidden && f.dealerOuts >= 12 && f.dealerOuts <= 30) counting++;
    }
    expect(counting / N).toBeGreaterThan(0.7);
    expect(counting / N).toBeLessThan(1);
  });

  it('is seeded', () => {
    expect(dealRiverBoard(mulberry32(11))).toEqual(dealRiverBoard(mulberry32(11)));
  });

  it('brackets the dealer-out count', () => {
    expect(BRACKETS.map((b) => b.label)).toEqual(['0-10', '11-20', '21-30', '31+']);
    expect([0, 10, 11, 20, 21, 30, 31, 44].map(bracketOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('scores: 100 plus a speed bonus for a right answer, +50 for the bracket, 0 for wrong or a timeout', () => {
    expect(scoreRiver(true, 0, false)).toBe(200);
    expect(scoreRiver(true, BOARD_MS / 2, false)).toBe(150);
    expect(scoreRiver(true, BOARD_MS, true)).toBe(150);
    expect(scoreRiver(false, 100, true)).toBe(0);
    expect(scoreRiver(true, BOARD_MS + 1, true)).toBe(0);
  });

  it("grades with the Coach Table's verdict: the rule, or the solver's call in a close one", () => {
    const rng = mulberry32(5);
    for (let i = 0; i < 40; i++) {
      const b = dealRiverBoard(rng);
      const rule = b.advice.action as 'bet1x' | 'fold';
      const other = rule === 'bet1x' ? 'fold' : 'bet1x';
      expect(gradeRiver(b, { choice: rule, bracket: null, ms: 1000 }).right).toBe(true);
      expect(gradeRiver(b, { choice: other, bracket: null, ms: 1000 }).right).toBe(b.close && b.ev.action === other);
      expect(gradeRiver(b, { choice: null, bracket: bracketOf(b.outs), ms: BOARD_MS }).right).toBe(false);
      const g = gradeRiver(b, { choice: rule, bracket: bracketOf(b.outs), ms: 0 });
      expect(g).toMatchObject({ right: true, bracketRight: true, points: 250 });
      expect(g.line).toBe(b.close ? RULE_LINES[b.advice.ruleId].close : RULE_LINES[b.advice.ruleId].right);
      expect(g.outsLine).toBe(b.outs === 1 ? '1 DEALER CARD BEATS YOU.' : `${b.outs} DEALER CARDS BEAT YOU.`);
    }
  });

  it('runs a round of ten boards and tracks the score', () => {
    let r = newRiverRound();
    const rng = mulberry32(8);
    for (let i = 0; i < ROUND_BOARDS; i++) {
      const b = dealRiverBoard(rng);
      expect(r.done).toBe(false);
      r = recordRiver(r, gradeRiver(b, { choice: i % 2 ? (b.advice.action as 'bet1x' | 'fold') : null, bracket: null, ms: 0 }));
    }
    expect(r).toMatchObject({ boards: 10, right: 5, score: 1000, done: true });
    expect(() => recordRiver(r, gradeRiver(dealRiverBoard(rng), { choice: null, bracket: null, ms: 0 }))).toThrow();
  });
});

// ---------------------------------------------------------------- drill saves

describe('drill stats', () => {
  it('parses field by field and round-trips', () => {
    expect(parseDrills(null)).toEqual(DEFAULT_DRILLS);
    expect(parseDrills({ flashSeen: 10, flashRight: 'x', riverBest: -4, riverRounds: 2.5, flashBestRun: 3 })).toEqual({
      ...DEFAULT_DRILLS,
      flashSeen: 10,
      flashBestRun: 3,
    });
    const store = new MemoryStore();
    saveDrills(store, { flashSeen: 4, flashRight: 3, flashBestRun: 2, riverBest: 1450, riverRounds: 1 });
    expect(loadDrills(store)).toEqual({ flashSeen: 4, flashRight: 3, flashBestRun: 2, riverBest: 1450, riverRounds: 1 });
  });

  it('RESET PROGRESS clears them, and the confirm says so', () => {
    const store = new MemoryStore();
    saveDrills(store, { flashSeen: 4, flashRight: 3, flashBestRun: 2, riverBest: 1450, riverRounds: 1 });
    resetProgress(store);
    expect(loadDrills(store)).toEqual(DEFAULT_DRILLS);
    expect(TITLE_LINES.resetAsk).toMatch(/DRILL/);
  });
});

// ---------------------------------------------------------------- layouts and menus

describe('layouts', () => {
  it('the Title holds six buttons in a 2×3 grid', () => {
    expect(TITLE_MENU.map((m) => m.label)).toEqual(['COACH TABLE', 'DRILLS', 'DAILY HEAT CHECK', "REGULARS' PIT", 'HIGH-LIMIT CLIMB', 'SETTINGS']);
    const slots = titleSlots(TITLE_MENU.map((m) => m.label));
    checkSlots(slots);
    expect(new Set(slots.map((s) => s.visible.x)).size).toBe(2);
    expect(new Set(slots.map((s) => s.visible.y)).size).toBe(3);
    // Clear of the footer at y 338 and the progress line at y 92.
    for (const s of slots) expect(s.hit.y + s.hit.h).toBeLessThanOrEqual(336);
    for (const s of slots) expect(s.hit.y).toBeGreaterThanOrEqual(102);
  });

  it('Settings: two columns of four rows, then BACK', () => {
    const labels = ['SOUND: ON', '-', '+', 'DEAL: NORMAL', 'MOTION: REDUCED', 'X-RAY: OFF', 'HINT: OFF', 'REPLAY TOUR', 'RESET', 'BACK'];
    checkSlots(settingsSlots(labels));
    expect(() => settingsSlots(labels.slice(1))).toThrow();
  });

  it('the drill screens keep 44×44 targets inside the core', () => {
    checkSlots(drillHubSlots(['PREFLOP FLASHCARDS', 'RIVER SPEED ROUND', 'BACK']));
    checkSlots(flashSlots(['BET 4X', 'CHECK', 'DONE']));
    checkSlots(flashSlots(['NEXT CARD', 'DONE']));
    checkSlots(riverSlots(['0-10', '11-20', '21-30', '31+', 'BET 1X', 'FOLD']));
    checkSlots(riverSlots(['NEXT', 'QUIT']));
    checkSlots(riverSlots(['PLAY AGAIN', 'DRILLS']));
  });

  it('MODES on the Coach Table: DRILLS, HEAT CHECK, PIT, BACK; elsewhere unchanged', () => {
    expect(modeMenuLabels('CoachTable')).toEqual(['Drills', 'HeatCheck', 'RegularsPit', 'BACK']);
    expect(modeMenuLabels('RegularsPit')).toEqual(['Title', 'HeatCheck', 'Climb', 'BACK']);
    expect(modeMenuLabels('Climb')).toEqual(['Title', 'HeatCheck', 'RegularsPit', 'BACK']);
    expect(modeMenuLabels('HeatCheck')).toEqual(['Title', 'RegularsPit', 'Climb', 'BACK']);
  });
});

describe('training copy', () => {
  it('is about this game only, with practice chips only, and fits', () => {
    const lines = [...Object.values(FLASH_LINES), ...Object.values(RIVER_LINES), TITLE_LINES.resetAsk];
    for (const l of lines) expect(l, l).not.toMatch(BANNED);
    for (const l of [...Object.values(FLASH_LINES), ...Object.values(RIVER_LINES)]) expect(bubbleLines(l, 300).length, l).toBeLessThanOrEqual(BUBBLE_LINES);
  });
});

// ---------------------------------------------------------------- X-Ray tint art

import { drawXrayTint, TONE_COLOURS, xrayBox } from '../src/coach/xrayArt';
import { getPixel, hex } from '../src/cards/pixels';
import { inPalette } from '../src/art/palette';

describe('X-Ray tint', () => {
  const ready = (bet: 'best' | 'worse' | 'even', other: 'best' | 'worse' | 'even') =>
    ({ state: 'ready', gap: 1, bet: { choice: 'bet4x', ev: 1, best: bet === 'best', tone: bet }, other: { choice: 'check', ev: 0, best: other === 'best', tone: other } }) as const;

  it('covers the Ante, Blind and Play spots and stays clear of the player cards', () => {
    const box = xrayBox(SPOTS);
    for (const e of [SPOTS.spots.ante, SPOTS.spots.blind, SPOTS.spots.play]) {
      expect(e.cx - e.rx).toBeGreaterThanOrEqual(box.x);
      expect(e.cy + e.ry).toBeLessThanOrEqual(box.y + box.h);
    }
    const rightCard = SPOTS.anchors.playerCards[1]!.x + SPOTS.card.w / 2;
    expect(box.x).toBeGreaterThanOrEqual(rightCard);
  });

  it('draws only palette colours: the bet tone on Play, the other tone on Ante and Blind', () => {
    const img = drawXrayTint(ready('best', 'worse'), SPOTS);
    const box = xrayBox(SPOTS);
    const seen = new Set<string>();
    for (let y = 0; y < img.h; y++)
      for (let x = 0; x < img.w; x++) {
        const p = getPixel(img, x, y);
        if (p[3] === 0) continue;
        expect(inPalette(hex(p))).toBe(true);
        seen.add(hex(p));
      }
    expect([...seen].sort()).toEqual([TONE_COLOURS.best, TONE_COLOURS.worse].sort());
    const at = (wx: number, wy: number) => hex(getPixel(img, Math.floor(wx - box.x), Math.floor(wy - box.y)));
    // The ring's top edge, one pixel in, on each spot.
    expect(at(SPOTS.spots.play.cx, SPOTS.spots.play.cy - SPOTS.spots.play.ry + 1)).toBe(TONE_COLOURS.best);
    expect(at(SPOTS.spots.ante.cx, SPOTS.spots.ante.cy - SPOTS.spots.ante.ry + 1)).toBe(TONE_COLOURS.worse);
    expect(at(SPOTS.spots.blind.cx, SPOTS.spots.blind.cy - SPOTS.spots.blind.ry + 1)).toBe(TONE_COLOURS.worse);
    for (const c of Object.values(TONE_COLOURS)) expect(inPalette(c)).toBe(true);
  });
});

// ---------------------------------------------------------------- auto hint

import { autoHintLine, hintLine, MISC } from '../src/coach/lines';
import { RULES } from '@railbird/core';

describe('auto hint line', () => {
  it("is Ask Artie's hint, and keeps the top-up notice on a topped-up preflop", () => {
    const advice = { ruleId: 'PF_KING' as const, action: 'bet4x' as const, hint: RULES.PF_KING.hint };
    expect(autoHintLine(advice, null, false, 'preflop')).toBe(hintLine(advice, null));
    expect(autoHintLine(advice, null, true, 'preflop')).toBe(`${MISC.topUpShort} ${hintLine(advice, null)}`);
    expect(autoHintLine(advice, null, true, 'flop')).toBe(hintLine(advice, null));
  });

  it('fits the bubble for every rule, top-up and the biggest out counts included', () => {
    for (const [ruleId, r] of Object.entries(RULES)) {
      const advice = { ruleId: ruleId as RuleId, action: r.action, hint: r.hint };
      for (const outs of [null, 1, 44]) expect(bubbleLines(autoHintLine(advice, outs, true, 'preflop')).length, ruleId).toBeLessThanOrEqual(BUBBLE_LINES);
    }
  });
});
