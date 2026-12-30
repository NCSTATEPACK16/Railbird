// Curated high-EV-leak training spots mined on Google Colab (Track 3):
// 15 marginal 4x preflop hands, 100 flop 2x traps, and 100 river blocker traps.
import { parseCard, type Card, type Rng } from '@railbird/core';
import raw from './trapDrills.json';

export interface Marginal4xTrap {
  readonly hole: readonly [Card, Card];
  readonly best: 'bet4x' | 'check';
  readonly evEdge: number;
}

export interface FlopTrap {
  readonly hole: readonly [Card, Card];
  readonly board: readonly [Card, Card, Card];
  readonly best: 'bet2x' | 'check';
  readonly bet2xEv: number;
  readonly checkEv: number;
  readonly evEdge: number;
}

export interface RiverTrap {
  readonly hole: readonly [Card, Card];
  readonly board: readonly [Card, Card, Card, Card, Card];
  readonly best: 'bet1x' | 'fold';
  readonly callEv: number;
  readonly foldEv: number;
  readonly evEdge: number;
}

function pair(cards: readonly string[]): readonly [Card, Card] {
  return [parseCard(cards[0]!), parseCard(cards[1]!)];
}

export const MARGINAL_4X_TRAPS: readonly Marginal4xTrap[] = Object.freeze(
  raw.marginal_4x.map((t) => ({
    hole: pair(t.hole),
    best: t.best as 'bet4x' | 'check',
    evEdge: t.evEdge,
  })),
);

export const FLOP_TRAPS: readonly FlopTrap[] = Object.freeze(
  raw.flop_traps.map((t) => ({
    hole: pair(t.hole),
    board: [parseCard(t.board[0]!), parseCard(t.board[1]!), parseCard(t.board[2]!)] as const,
    best: t.best as 'bet2x' | 'check',
    bet2xEv: t.bet2xEv,
    checkEv: t.checkEv,
    evEdge: t.evEdge,
  })),
);

export const RIVER_TRAPS: readonly RiverTrap[] = Object.freeze(
  raw.river_traps.map((t) => ({
    hole: pair(t.hole),
    board: [
      parseCard(t.board[0]!),
      parseCard(t.board[1]!),
      parseCard(t.board[2]!),
      parseCard(t.board[3]!),
      parseCard(t.board[4]!),
    ] as const,
    best: t.best as 'bet1x' | 'fold',
    callEv: t.callEv,
    foldEv: t.foldEv,
    evEdge: t.evEdge,
  })),
);

export function drawMarginal4xTrap(rng: Rng): Marginal4xTrap {
  return MARGINAL_4X_TRAPS[Math.floor(rng() * MARGINAL_4X_TRAPS.length)]!;
}

export function drawFlopTrap(rng: Rng): FlopTrap {
  return FLOP_TRAPS[Math.floor(rng() * FLOP_TRAPS.length)]!;
}

export function drawRiverTrap(rng: Rng): RiverTrap {
  return RIVER_TRAPS[Math.floor(rng() * RIVER_TRAPS.length)]!;
}
