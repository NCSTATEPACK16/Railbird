// Exact EV for a Coach Table decision, straight from core. Pure, so it runs in the worker and in tests.
import { flopEv, preflopEv, riverEv, type Action, type Card, type EvResult, type Street } from '@railbird/core';

export interface EvRequest {
  readonly id: string;
  readonly street: Street;
  readonly hole: readonly Card[];
  readonly board: readonly Card[];
}

export interface EvResponse {
  readonly id: string;
  readonly ev: EvResult<Action> | null;
}

export function evFor(street: Street, hole: readonly Card[], board: readonly Card[]): EvResult<Action> {
  switch (street) {
    case 'preflop':
      return preflopEv(hole);
    case 'flop':
      return flopEv(hole, board.slice(0, 3));
    case 'river':
      return riverEv(hole, board);
  }
}

export function answer(req: EvRequest): EvResponse {
  try {
    return { id: req.id, ev: evFor(req.street, req.hole, req.board) };
  } catch {
    return { id: req.id, ev: null };
  }
}
