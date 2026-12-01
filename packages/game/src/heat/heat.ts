// Daily Heat Check (brief §6, PLAN §9 S6): a 20-hand shoe from today's seed. Heat builds on CORRECT
// DECISIONS, never on wins: 1x → 2x → 3x → 5x, one tier per 3 correct calls in a row; a mistake drops
// one tier. Score = chips × heat. Pure: hands, grading and payouts all go through the Coach Table
// session, which uses @railbird/core's rules untouched.
import {
  advance,
  cleanHand,
  decide,
  newSession,
  startHand,
  type CallResult,
  type Choice,
  type Session,
  type Verdict,
} from '../coach/session';

export const HEAT_TIERS = [1, 2, 3, 5] as const;
/** Correct decisions in a row that move heat up one tier. */
export const HEAT_STEP = 3;
export const SHOE_HANDS = 20;

export interface Heat {
  /** Index into HEAT_TIERS. */
  readonly tier: number;
  /** Correct decisions in a row at this tier, toward the next one. */
  readonly progress: number;
  /** The highest tier index reached this run. */
  readonly topTier: number;
  readonly correct: number;
  readonly decisions: number;
}

export type HeatChange = 'up' | 'down' | 'none';

export function newHeat(): Heat {
  return { tier: 0, progress: 0, topTier: 0, correct: 0, decisions: 0 };
}

export function applyCall(h: Heat, verdict: Verdict): { heat: Heat; change: HeatChange } {
  const top = HEAT_TIERS.length - 1;
  const decisions = h.decisions + 1;
  if (verdict === 'wrong') {
    const tier = Math.max(0, h.tier - 1);
    return { heat: { ...h, tier, progress: 0, decisions }, change: tier < h.tier ? 'down' : 'none' };
  }
  const correct = h.correct + 1;
  if (h.tier < top && h.progress + 1 >= HEAT_STEP) {
    const tier = h.tier + 1;
    return { heat: { tier, progress: 0, topTier: Math.max(h.topTier, tier), correct, decisions }, change: 'up' };
  }
  const progress = h.tier < top ? h.progress + 1 : 0;
  return { heat: { ...h, progress, correct, decisions }, change: 'none' };
}

export function multiplier(h: Heat): number {
  return HEAT_TIERS[h.tier]!;
}

export function score(chips: number, h: Heat): number {
  return Math.max(0, chips) * multiplier(h);
}

// ---------------------------------------------------------------- the daily seed

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** The local calendar date, YYYY-MM-DD. */
export function dayKey(d: Date): string {
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A valid YYYY-MM-DD date, or null. */
export function parseDayKey(text: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d ? m[0] : null;
}

/** FNV-1a (32-bit) over "railbird-heat:<day>": the same date gives the same seed everywhere. */
export function dailySeed(day: string): number {
  let h = 0x811c9dc5;
  for (const ch of `railbird-heat:${day}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// ---------------------------------------------------------------- a run

export type HandMark = 'clean' | 'miss';

export interface HeatRun {
  readonly day: string;
  readonly session: Session;
  readonly heat: Heat;
  /** One mark per settled hand. */
  readonly hands: readonly HandMark[];
}

export function newRun(day: string): HeatRun {
  // Hand i is createHand({ seed: daySeed + i - 1 }) (see newSession/startHand).
  return { day, session: newSession({ seed: dailySeed(day), topUp: false }), heat: newHeat(), hands: [] };
}

export function runOver(run: HeatRun): boolean {
  return run.hands.length >= SHOE_HANDS;
}

export function startRunHand(run: HeatRun): HeatRun {
  if (runOver(run)) throw new Error(`The shoe is done (${SHOE_HANDS} hands)`);
  return { ...run, session: startHand(run.session, { trips: false }) };
}

export function runDecide(run: HeatRun, choice: Choice): { run: HeatRun; call: CallResult; change: HeatChange } {
  const { session, call } = decide(run.session, choice);
  const { heat, change } = applyCall(run.heat, call.verdict);
  return { run: { ...run, session, heat }, call, change };
}

/** One CONTINUE; on settlement the hand gets its mark. */
export function runAdvance(run: HeatRun): HeatRun {
  const session = advance(run.session);
  if (session.hand?.phase !== 'SETTLE') return { ...run, session };
  return { ...run, session, hands: [...run.hands, cleanHand(session) ? 'clean' : 'miss'] };
}

export interface HeatResult {
  readonly day: string;
  readonly score: number;
  readonly chips: number;
  readonly multiplier: number;
  readonly topMultiplier: number;
  readonly correct: number;
  readonly decisions: number;
  readonly bestStreak: number;
  readonly hands: readonly HandMark[];
}

export function runResult(run: HeatRun): HeatResult {
  return {
    day: run.day,
    score: score(run.session.bank, run.heat),
    chips: run.session.bank,
    multiplier: multiplier(run.heat),
    topMultiplier: HEAT_TIERS[run.heat.topTier]!,
    correct: run.heat.correct,
    decisions: run.heat.decisions,
    bestStreak: run.session.best,
    hands: run.hands,
  };
}
