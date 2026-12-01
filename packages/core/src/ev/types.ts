/**
 * Shared shapes for the exact-EV modules. Every EV is the whole-hand net in
 * Antes (Blind = Ante), so folding at the river is worth -2.
 */

import { isCard, type Card } from '../cards';

export type Action = 'bet4x' | 'bet3x' | 'check' | 'bet2x' | 'bet1x' | 'fold';

export interface EvResult<A extends Action> {
  /** The best action; on an exact tie, the first action in evByAction's order. */
  readonly action: A;
  readonly evByAction: Readonly<Record<A, number>>;
  /** best EV - this action's EV, in Antes (0 for the best action). */
  readonly mistakeCost: Readonly<Record<A, number>>;
}

/** Builds an EvResult from EVs listed in tie-break order. */
export function evResult<A extends Action>(evByAction: Record<A, number>): EvResult<A> {
  const actions = Object.keys(evByAction) as A[];
  let action = actions[0]!;
  for (const a of actions) if (evByAction[a] > evByAction[action]) action = a;
  const best = evByAction[action];
  const mistakeCost = {} as Record<A, number>;
  for (const a of actions) mistakeCost[a] = best - evByAction[a];
  return { action, evByAction, mistakeCost };
}

/** Throws unless hole has 2 cards, board has boardSize, and all are distinct cards. */
export function assertDeal(hole: readonly Card[], board: readonly Card[], boardSize: number): void {
  if (hole.length !== 2) throw new RangeError(`Need 2 hole cards, got ${hole.length}`);
  if (board.length !== boardSize) throw new RangeError(`Need ${boardSize} board cards, got ${board.length}`);
  const all = [...hole, ...board];
  if (!all.every(isCard) || new Set(all).size !== all.length) {
    throw new RangeError(`Need distinct cards in 0..51, got [${all.join(', ')}]`);
  }
}
