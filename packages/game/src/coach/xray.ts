// X-Ray Felt (brief §5b): the exact EV of the two choices on offer, for tinting the betting spots.
// Pure. The EV comes from the Coach Table's EvClient (preflop JSON, river on the main thread, flop in the
// worker); this module only compares the two offered choices (preflop 3X is never offered).
import type { Choice, Decision, DecisionEv } from './session';

/** Below this gap (in Antes) the two choices are as good as even. */
export const EVEN_GAP = 0.05;

export type Tone = 'best' | 'worse' | 'even';

export interface XRayOption {
  readonly choice: Choice;
  /** Whole-hand EV in Antes (folding on the river is -2). */
  readonly ev: number;
  readonly best: boolean;
  readonly tone: Tone;
}

export type XRay =
  | { readonly state: 'pending' }
  | { readonly state: 'ready'; readonly bet: XRayOption; readonly other: XRayOption; readonly gap: number };

/** What X-Ray shows for this decision: pending until the EV arrives. */
export function xray(d: Pick<Decision, 'choices'>, ev: DecisionEv | null): XRay {
  if (!ev) return { state: 'pending' };
  const [betChoice, otherChoice] = d.choices;
  const betEv = ev.evByAction[betChoice];
  const otherEv = ev.evByAction[otherChoice];
  if (betEv === undefined || otherEv === undefined) return { state: 'pending' };
  const gap = Math.abs(betEv - otherEv);
  const even = gap < EVEN_GAP;
  const betBest = betEv >= otherEv;
  const option = (choice: Choice, value: number, best: boolean): XRayOption => ({
    choice,
    ev: value,
    best,
    tone: even ? 'even' : best ? 'best' : 'worse',
  });
  return { state: 'ready', bet: option(betChoice, betEv, betBest), other: option(otherChoice, otherEv, !betBest), gap };
}

const NAMES: Readonly<Record<Choice, string>> = {
  bet4x: 'BET 4X',
  bet2x: 'BET 2X',
  bet1x: 'BET 1X',
  check: 'CHECK',
  fold: 'FOLD',
};

/** A signed EV with two decimals: +1.66, -0.12, -2.00. */
export function signedEv(v: number): string {
  const r = Math.round(v * 100) / 100;
  return `${r >= 0 ? '+' : '-'}${Math.abs(r).toFixed(2)}`;
}

/** The panel's lines. The words carry the answer (BEST), so the tint is never the only cue. */
export function xrayLines(x: XRay): string[] {
  if (x.state === 'pending') return ['X-RAY  WORKING'];
  const line = (o: XRayOption) => `${NAMES[o.choice]}  ${signedEv(o.ev)}${o.best ? '  BEST' : ''}`;
  return ['X-RAY  EV IN ANTES', line(x.bet), line(x.other)];
}
