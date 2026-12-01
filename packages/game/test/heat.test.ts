import { describe, expect, it } from 'vitest';
import { createHand } from '@railbird/core';
import { decision, newSession, startHand, START_CHIPS, type Choice } from '../src/coach/session';
import {
  applyCall,
  dailySeed,
  dayKey,
  HEAT_TIERS,
  multiplier,
  newHeat,
  newRun,
  parseDayKey,
  runAdvance,
  runDecide,
  runOver,
  runResult,
  score,
  SHOE_HANDS,
  startRunHand,
  type Heat,
  type HeatRun,
} from '../src/heat/heat';

const DAY = '2026-12-01';

/** Plays the current hand to the end with a policy, returning the run after settlement. */
function playHand(run: HeatRun, policy: (advised: Choice, choices: readonly Choice[]) => Choice): HeatRun {
  run = startRunHand(run);
  for (;;) {
    const d = decision(run.session);
    if (d) {
      run = runDecide(run, policy(d.advice.action as Choice, d.choices)).run;
      continue;
    }
    if (run.session.hand?.phase === 'SETTLE') return run;
    run = runAdvance(run);
  }
}

const follow = (advised: Choice) => advised;
/** Always the other button: every call is a mistake (no EV is set, so no close calls). */
const contrary = (advised: Choice, choices: readonly Choice[]) => choices.find((c) => c !== advised)!;

describe('daily seed', () => {
  it('uses the local calendar date', () => {
    expect(dayKey(new Date(2026, 11, 1, 23, 59))).toBe('2026-12-01');
    expect(dayKey(new Date(2026, 0, 9, 0, 1))).toBe('2026-01-09');
  });

  it('parses only real YYYY-MM-DD dates', () => {
    expect(parseDayKey('2026-12-01')).toBe('2026-12-01');
    expect(parseDayKey('2026-02-30')).toBeNull();
    expect(parseDayKey('26-12-01')).toBeNull();
    expect(parseDayKey(null)).toBeNull();
  });

  it('gives the same uint32 seed for the same day and a different one for another day', () => {
    const a = dailySeed(DAY);
    expect(a).toBe(dailySeed(DAY));
    expect(Number.isInteger(a) && a >= 0 && a < 2 ** 32).toBe(true);
    expect(dailySeed('2026-12-02')).not.toBe(a);
  });

  it("deals hand i from core's createHand with seed daySeed + i - 1", () => {
    let run = newRun(DAY);
    for (let i = 1; i <= 3; i++) {
      run = playHand(run, follow);
      expect(run.session.handNo).toBe(i);
      expect(run.session.hand?.deal).toEqual(createHand({ seed: (dailySeed(DAY) + i - 1) >>> 0 }).deal);
    }
  });

  it('the same day replays the same 20-hand shoe; another day differs', () => {
    const deals = (day: string) => {
      let run = newRun(day);
      const out: unknown[] = [];
      while (!runOver(run)) {
        run = playHand(run, follow);
        out.push(run.session.hand!.deal);
      }
      return out;
    };
    const a = deals(DAY);
    expect(a).toHaveLength(SHOE_HANDS);
    expect(deals(DAY)).toEqual(a);
    expect(deals('2026-12-02')[0]).not.toEqual(a[0]);
  });
});

describe('heat tiers', () => {
  const calls = (h: Heat, verdicts: ('right' | 'wrong')[]) => verdicts.reduce((acc, v) => applyCall(acc, v).heat, h);

  it('goes 1x → 2x → 3x → 5x, one tier per 3 correct decisions in a row', () => {
    expect(HEAT_TIERS).toEqual([1, 2, 3, 5]);
    let h = newHeat();
    expect(multiplier(h)).toBe(1);
    h = calls(h, ['right', 'right']);
    expect(multiplier(h)).toBe(1);
    const up = applyCall(h, 'right');
    expect(up.change).toBe('up');
    expect(multiplier(up.heat)).toBe(2);
    h = calls(up.heat, ['right', 'right', 'right']);
    expect(multiplier(h)).toBe(3);
    h = calls(h, ['right', 'right', 'right']);
    expect(multiplier(h)).toBe(5);
    h = calls(h, ['right', 'right', 'right', 'right']);
    expect(multiplier(h)).toBe(5);
    expect(h.topTier).toBe(3);
  });

  it('a mistake drops one tier, resets progress, and never goes below 1x', () => {
    let h = calls(newHeat(), ['right', 'right', 'right', 'right', 'right', 'right', 'right']); // 3x, 1 in progress
    expect(multiplier(h)).toBe(3);
    expect(h.progress).toBe(1);
    const down = applyCall(h, 'wrong');
    expect(down.change).toBe('down');
    expect(multiplier(down.heat)).toBe(2);
    expect(down.heat.progress).toBe(0);
    h = calls(down.heat, ['wrong', 'wrong']);
    expect(multiplier(h)).toBe(1);
    expect(applyCall(h, 'wrong').change).toBe('none');
    expect(h.topTier).toBe(2);
  });

  it('counts decisions and correct decisions', () => {
    const h = calls(newHeat(), ['right', 'wrong', 'right']);
    expect([h.correct, h.decisions]).toEqual([2, 3]);
  });
});

describe('score', () => {
  it('is chips × heat, never negative', () => {
    const hot = { ...newHeat(), tier: 3 };
    expect(score(1200, newHeat())).toBe(1200);
    expect(score(1200, hot)).toBe(6000);
    expect(score(-30, hot)).toBe(0);
  });
});

describe('a run', () => {
  it('ends after 20 hands and refuses a 21st', () => {
    let run = newRun(DAY);
    for (let i = 0; i < SHOE_HANDS; i++) {
      expect(runOver(run)).toBe(false);
      run = playHand(run, follow);
    }
    expect(runOver(run)).toBe(true);
    expect(() => startRunHand(run)).toThrow();
  });

  it('perfect play heats to 5x; the result adds up', () => {
    let run = newRun(DAY);
    while (!runOver(run)) run = playHand(run, follow);
    const r = runResult(run);
    expect(r.day).toBe(DAY);
    expect(r.correct).toBe(r.decisions);
    expect(r.decisions).toBeGreaterThanOrEqual(SHOE_HANDS);
    expect(r.multiplier).toBe(5);
    expect(r.topMultiplier).toBe(5);
    expect(r.chips).toBe(run.session.bank);
    expect(r.score).toBe(Math.max(0, r.chips) * 5);
    expect(r.hands).toEqual(Array(SHOE_HANDS).fill('clean'));
    expect(r.bestStreak).toBe(r.decisions);
  });

  it('all mistakes stay at 1x with a zero streak; every hand is marked', () => {
    let run = newRun(DAY);
    while (!runOver(run)) run = playHand(run, contrary);
    const r = runResult(run);
    expect(r.correct).toBe(0);
    expect(r.multiplier).toBe(1);
    expect(r.bestStreak).toBe(0);
    expect(r.hands).toEqual(Array(SHOE_HANDS).fill('miss'));
  });

  it('reports each decision with its heat change', () => {
    let run = startRunHand(newRun(DAY));
    const d = decision(run.session)!;
    const res = runDecide(run, d.advice.action as Choice);
    expect(res.call.verdict).toBe('right');
    expect(res.change).toBe('none');
    expect(res.run.heat.progress).toBe(1);
    run = res.run;
  });
});

describe('no top-up in Heat Check', () => {
  it('a session can turn the practice top-up off', () => {
    const s = startHand(newSession({ seed: 1, chips: 0, topUp: false }), { trips: false });
    expect(s.toppedUp).toBe(false);
    expect(s.bank).toBe(-20);
    expect(newRun(DAY).session.bank).toBe(START_CHIPS);
  });
});

describe('new flop rules grade like any other', () => {
  /** The first seed whose first hand, checked preflop, reaches a flop decision under this rule. */
  function reachFlop(ruleId: string): HeatRun {
    for (let seed = 1; seed < 50_000; seed++) {
      let run: HeatRun = { ...newRun(DAY), session: newSession({ seed, topUp: false }) };
      run = startRunHand(run);
      run = runDecide(run, 'check').run;
      while (!decision(run.session) && run.session.hand?.phase !== 'SETTLE') run = runAdvance(run);
      const d = decision(run.session);
      if (d?.street === 'flop' && d.advice.ruleId === ruleId) return run;
    }
    throw new Error(`no seed reaches ${ruleId}`);
  }

  it('FL_UNDERPAIR: its check counts as a correct call and the 2x bet as a mistake', () => {
    const run = reachFlop('FL_UNDERPAIR');
    expect(decision(run.session)!.advice.action).toBe('check');
    const right = runDecide(run, 'check');
    expect(right.call.verdict).toBe('right');
    expect(right.run.heat.correct).toBe(run.heat.correct + 1);
    const wrong = runDecide(run, 'bet2x');
    expect(wrong.call.verdict).toBe('wrong');
    expect(wrong.run.heat.progress).toBe(0);
  });
});
