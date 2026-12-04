/**
 * High-Limit Climb meta progress: what persists between runs (brief §6 "meta-unlocks persist"). Pure: the
 * game reads and writes it through its own key-value store (src/climb/meta.ts in the game).
 */

import { FLOORS, type FloorId } from './climb';

export interface ClimbMeta {
  /** The most floors cleared in one run (0–4). */
  readonly bestFloor: number;
  /** The highest floor reached in a run, counting from 1 (0 before the first run). */
  readonly bestReached: number;
  readonly runs: number;
  /** Runs that cleared every floor. */
  readonly clears: number;
  /** Floors whose previous floor has been cleared, in climb order. */
  readonly unlocks: readonly FloorId[];
}

export const EMPTY_META: ClimbMeta = Object.freeze({ bestFloor: 0, bestReached: 0, runs: 0, clears: 0, unlocks: Object.freeze([]) });

const count = (v: unknown, fallback: number, max = Number.MAX_SAFE_INTEGER) =>
  Number.isInteger(v) && (v as number) >= 0 ? Math.min(v as number, max) : fallback;

/** A saved meta from parsed JSON. Anything unreadable falls back field by field; never throws. */
export function parseMeta(data: unknown): ClimbMeta {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return EMPTY_META;
  const d = data as Record<string, unknown>;
  const known = FLOORS.map((f) => f.id);
  const saved = Array.isArray(d.unlocks) ? d.unlocks : [];
  const unlocks = known.filter((id) => saved.includes(id));
  const bestFloor = count(d.bestFloor, 0, FLOORS.length);
  const runs = count(d.runs, 0);
  // Saves from before bestReached: a run reached at least the floor after its best clear.
  const reachedFallback = runs > 0 ? Math.min(FLOORS.length, bestFloor + 1) : 0;
  const bestReached = Math.max(count(d.bestReached, reachedFallback, FLOORS.length), reachedFallback);
  return { bestFloor, bestReached, runs, clears: count(d.clears, 0), unlocks };
}

export interface FinishedRun {
  readonly phase: 'shop' | 'floor' | 'cleared' | 'failed';
  readonly floorsCleared: number;
  /** Index into FLOORS of the last floor played. */
  readonly floor: number;
}

/** Folds a finished run into the meta. Clearing floor n unlocks floor n + 1. */
export function recordRun(meta: ClimbMeta, run: FinishedRun): ClimbMeta {
  if (run.phase !== 'cleared' && run.phase !== 'failed') throw new Error(`The run is still going (${run.phase})`);
  const unlocked = FLOORS.slice(1, run.floorsCleared + 1).map((f) => f.id);
  const unlocks = FLOORS.map((f) => f.id).filter((id) => meta.unlocks.includes(id) || unlocked.includes(id));
  return {
    bestFloor: Math.max(meta.bestFloor, run.floorsCleared),
    bestReached: Math.max(meta.bestReached, Math.min(FLOORS.length, run.floor + 1)),
    runs: meta.runs + 1,
    clears: meta.clears + (run.phase === 'cleared' ? 1 : 0),
    unlocks,
  };
}

// ---------------------------------------------------------------- cosmetic rewards (hook)

export type CosmeticKind = 'felt' | 'cardBack' | 'chipSet' | 'dealerOutfit' | 'tableLamp' | 'musicTrack';

/** A cosmetic earned from the meta (brief §6: felts, card backs, chip sets...). Never sold. */
export interface CosmeticUnlock {
  readonly id: string;
  readonly kind: CosmeticKind;
  /** True once the meta has earned it, e.g. `(m) => m.clears >= 1`. */
  readonly earned: (meta: ClimbMeta) => boolean;
}

/**
 * The cosmetic track. Empty until the cosmetics are drawn: add entries here and the game lists what
 * earnedCosmetics() returns. The save format doesn't change, since what's earned is derived from the meta.
 */
export const COSMETIC_UNLOCKS: readonly CosmeticUnlock[] = Object.freeze([]);

export function earnedCosmetics(meta: ClimbMeta, track: readonly CosmeticUnlock[] = COSMETIC_UNLOCKS): string[] {
  return track.filter((c) => c.earned(meta)).map((c) => c.id);
}
