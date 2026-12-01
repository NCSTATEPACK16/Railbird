/**
 * Preflop EV: a lookup in the table the exact solver generates
 * (packages/tools/solver; regenerate with `pnpm --filter @railbird/tools solve`).
 */

import type { Card } from '../cards';
import table from '../data/preflop.json' with { type: 'json' };
import { preflopClass } from '../strategy';
import { assertDeal, evResult, type EvResult } from './types';

export type PreflopAction = 'bet4x' | 'bet3x' | 'check';

export interface PreflopRow {
  readonly hand: string;
  readonly combos: number;
  readonly bet4x: number;
  readonly bet3x: number;
  readonly check: number;
}

export const PREFLOP_TABLE: readonly PreflopRow[] = table.classes;

const BY_CLASS = new Map(PREFLOP_TABLE.map((row) => [row.hand, row]));

/** Exact EV of Play 4x, Play 3x and check (then perfect play), in Antes. */
export function preflopEv(hole: readonly Card[]): EvResult<PreflopAction> {
  assertDeal(hole, [], 0);
  const row = BY_CLASS.get(preflopClass(hole))!;
  return evResult<PreflopAction>({ bet4x: row.bet4x, bet3x: row.bet3x, check: row.check });
}
