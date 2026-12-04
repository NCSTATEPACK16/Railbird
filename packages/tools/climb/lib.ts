// High-Limit Climb balance (docs/specs/2026-12-02-climb-floors.md §5): a basic-strategy player through the
// floors, quota calibration, and the value of each Comp Shop item. Pure functions of an RNG; sim.ts runs them.
import {
  deckWithout,
  evaluate7,
  FLOORS,
  floorEffects,
  floorStatus,
  flopAdvice,
  flopEv,
  flopEvPeek,
  peekRiverSumsRaw,
  preflopAdvice,
  riverAdvice,
  riverEv,
  settle,
  settleModified,
  CLIMB_ANTE,
  CLIMB_START_CHIPS,
  type Card,
  type FloorDef,
  type FloorEffects,
  type ModifierId,
  type PlayDecision,
  type RiverSums,
  type Rng,
} from '../solver/core';

/** The first 9 cards of a uniform shuffle (partial Fisher-Yates), in deal order: hole 0-1, dealer 2-3, board 4-8. */
export function deal9(rng: Rng, deck: Int32Array = Int32Array.from({ length: 52 }, (_, i) => i)): Card[] {
  for (let i = 0; i < 9; i++) {
    const j = i + Math.floor(rng() * (52 - i));
    const t = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = t;
  }
  return Array.from(deck.subarray(0, 9));
}

export interface BasicHand {
  readonly play: PlayDecision;
  /** Decisions the player faced: 1 (4x preflop), 2 (2x at the flop) or 3. */
  readonly decisions: number;
  readonly player: number;
  readonly dealer: number;
}

/** Plays a dealt hand by the book (basic strategy). */
export function playBasic(cards: readonly Card[]): BasicHand {
  const hole = cards.slice(0, 2);
  const board = cards.slice(4, 9) as [Card, Card, Card, Card, Card];
  let play: PlayDecision;
  let decisions = 1;
  if (preflopAdvice(hole).action === 'bet4x') play = 4;
  else {
    decisions++;
    if (flopAdvice(hole, board.slice(0, 3)).action === 'bet2x') play = 2;
    else {
      decisions++;
      play = riverAdvice(hole, board).action === 'bet1x' ? 1 : 'fold';
    }
  }
  return {
    play,
    decisions,
    player: evaluate7(cards[0]!, cards[1]!, ...board),
    dealer: evaluate7(cards[2]!, cards[3]!, ...board),
  };
}

export interface FloorResult {
  readonly status: 'cleared' | 'failed';
  readonly bank: number;
  readonly hands: number;
}

/**
 * One floor by the book from `bank` chips, with the floor's power-ups (none by default), no Trips. The
 * floor ends as core's floorStatus says.
 */
export function playFloor(rng: Rng, floor: FloorDef, bank: number, bought: readonly ModifierId[] = []): FloorResult {
  let fx: FloorEffects = floorEffects(bought);
  let hands = 0;
  for (;;) {
    const status = floorStatus(floor, hands, bank);
    if (status !== 'playing') return { status, bank, hands };
    const h = playBasic(deal9(rng));
    const r = settleModified({ ante: CLIMB_ANTE, trips: 0, play: h.play, player: h.player, dealer: h.dealer }, fx);
    fx = r.effects;
    bank += r.settlement.net;
    hands++;
  }
}

export interface RunStats {
  readonly runs: number;
  /** Per floor: runs that reached it, and runs that cleared it. */
  readonly reached: number[];
  readonly cleared: number[];
}

/** `n` runs through `floors` from the start, by the book, buying nothing. */
export function simulateRuns(rng: Rng, n: number, floors: readonly FloorDef[] = FLOORS): RunStats {
  const reached = floors.map(() => 0);
  const cleared = floors.map(() => 0);
  for (let i = 0; i < n; i++) {
    let bank = CLIMB_START_CHIPS;
    for (let f = 0; f < floors.length; f++) {
      reached[f]!++;
      const r = playFloor(rng, floors[f]!, bank);
      if (r.status === 'failed') break;
      cleared[f]!++;
      bank = r.bank;
    }
  }
  return { runs: n, reached, cleared };
}

/** The quota (a multiple of 10) whose clear rate over these end-of-floor banks is closest to `target`. */
export function quotaFor(endBanks: readonly number[], target: number, step = 10): number {
  const sorted = [...endBanks].sort((a, b) => a - b);
  const rate = (q: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid]! < q) lo = mid + 1;
      else hi = mid;
    }
    return (sorted.length - lo) / sorted.length;
  };
  let best = step;
  for (let q = step; q <= sorted[sorted.length - 1]! + step; q += step) {
    if (Math.abs(rate(q) - target) < Math.abs(rate(best) - target)) best = q;
  }
  return best;
}

/**
 * Picks each floor's quota in turn: `n` runs reach floor k under the quotas already picked, and floor k's
 * quota is the one that clears its target share of them. The first floor keeps its quota when `keepFirst`.
 */
export function calibrateQuotas(rng: Rng, n: number, floors: readonly FloorDef[] = FLOORS, keepFirst = true): FloorDef[] {
  const out: FloorDef[] = [];
  let starts: number[] = Array.from({ length: n }, () => CLIMB_START_CHIPS);
  for (let f = 0; f < floors.length; f++) {
    const floor = floors[f]!;
    // Play every start through the floor with no quota (0 can't fail except by going broke).
    const open = { ...floor, quota: 0 };
    const ends = starts.map((bank) => playFloor(rng, open, bank)).map((r) => (r.hands < floor.hands ? -1 : r.bank));
    const quota = f === 0 && keepFirst ? floor.quota : quotaFor(ends, floor.targetClearRate);
    out.push({ ...floor, quota });
    const next = ends.filter((b) => b >= quota);
    // Refill to n starts by resampling the survivors, so later floors keep a full sample.
    starts = Array.from({ length: n }, () => next[Math.floor(rng() * next.length)]!);
  }
  return out;
}

// ---------------------------------------------------------------- Peek

/** Exact EV (Antes) of the book's flop-and-river play when the dealer's card `known` is in fact there. */
export function basicEvGivenCard(hole: readonly Card[], flop: readonly Card[], known: Card): number {
  if (flopAdvice(hole, flop).action === 'bet2x') return flopEvPeek(hole, flop, known).evByAction.bet2x;
  const [h0, h1] = hole as [Card, Card];
  const [f0, f1, f2] = flop as [Card, Card, Card];
  const live = Int32Array.from(deckWithout([...hole, ...flop, known]));
  const n = live.length;
  const dealerLive = new Int32Array(n - 2);
  const out: RiverSums = { d: 0, c: 0 };
  let sum = 0;
  let runouts = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const t = live[i]!;
      const r = live[j]!;
      let k = 0;
      for (let x = 0; x < n; x++) if (x !== i && x !== j) dealerLive[k++] = live[x]!;
      if (riverAdvice(hole, [f0, f1, f2, t, r]).action === 'bet1x') {
        peekRiverSumsRaw(evaluate7(h0, h1, f0, f1, f2, t, r), known, f0, f1, f2, t, r, dealerLive, k, out);
        sum += (out.d + out.c) / k;
      } else sum -= 2;
      runouts++;
    }
  }
  return sum / runouts;
}

/** What a peek is worth on this hand: best play knowing the card, less the book's play, both exact. */
export function peekGain(hole: readonly Card[], flop: readonly Card[], known: Card): number {
  const ev = flopEvPeek(hole, flop, known);
  return ev.evByAction[ev.action] - basicEvGivenCard(hole, flop, known);
}

// ---------------------------------------------------------------- Coach's Whisper

/** What the exact EV saves the book's call at this decision, in Antes (0 when the book is right). */
export function whisperGain(street: 'preflop' | 'flop' | 'river', hole: readonly Card[], board: readonly Card[]): number {
  if (street === 'preflop') return 0; // the book matches the solver on every preflop hand (solver summary)
  if (street === 'flop') {
    const ev = flopEv(hole, board.slice(0, 3));
    return ev.mistakeCost[flopAdvice(hole, board.slice(0, 3)).action as 'bet2x' | 'check'];
  }
  const ev = riverEv(hole, board);
  return ev.mistakeCost[riverAdvice(hole, board).action as 'bet1x' | 'fold'];
}

/** Settles a by-the-book hand with Trips at one Ante, for Hot Trips' value. */
export const tripsInput = (h: BasicHand) => ({ ante: CLIMB_ANTE, trips: CLIMB_ANTE, play: h.play, player: h.player, dealer: h.dealer });
export { settle };
