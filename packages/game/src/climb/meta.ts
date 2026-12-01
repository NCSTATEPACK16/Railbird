// High-Limit Climb meta progress: what persists between runs (brief §6 "meta-unlocks persist").
// The store is any localStorage-shaped object, so tests use MemoryStore, the web build uses
// localStorage, and S8 can wrap Capacitor Preferences. Pure apart from the store it is handed.
import { FLOORS, type FloorId } from './climb';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class MemoryStore implements KeyValueStore {
  private readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

export const META_KEY = 'railbird.climb.v1';

export interface ClimbMeta {
  /** The most floors cleared in one run. */
  readonly bestFloor: number;
  readonly runs: number;
  /** Runs that cleared every floor built so far. */
  readonly clears: number;
  /** Floors unlocked by clearing the one before. */
  readonly unlocks: readonly FloorId[];
}

export const EMPTY_META: ClimbMeta = Object.freeze({ bestFloor: 0, runs: 0, clears: 0, unlocks: Object.freeze([]) });

const count = (v: unknown, fallback: number) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : fallback);

/** The saved meta, or EMPTY_META when there is none, it is unreadable, or the store refuses. */
export function loadMeta(store: KeyValueStore): ClimbMeta {
  let raw: string | null;
  try {
    raw = store.getItem(META_KEY);
  } catch {
    return EMPTY_META;
  }
  if (!raw) return EMPTY_META;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return EMPTY_META;
  }
  if (typeof data !== 'object' || data === null) return EMPTY_META;
  const known = new Set<unknown>(FLOORS.map((f) => f.id));
  const unlocks = Array.isArray(data.unlocks)
    ? [...new Set(data.unlocks.filter((u): u is FloorId => known.has(u)))]
    : [];
  return {
    bestFloor: count(data.bestFloor, 0),
    runs: count(data.runs, 0),
    clears: count(data.clears, 0),
    unlocks,
  };
}

/** Saves the meta; a store that refuses (private browsing, quota) loses it quietly. */
export function saveMeta(store: KeyValueStore, meta: ClimbMeta): void {
  try {
    store.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // Progress is a nicety; the game plays on without it.
  }
}

export interface FinishedRun {
  readonly phase: 'shop' | 'floor' | 'cleared' | 'failed';
  readonly floorsCleared: number;
}

/** Folds a finished run into the meta. Clearing floor n unlocks floor n + 1. */
export function recordRun(meta: ClimbMeta, run: FinishedRun, floorIds: readonly FloorId[] = FLOORS.map((f) => f.id)): ClimbMeta {
  if (run.phase !== 'cleared' && run.phase !== 'failed') throw new Error(`The run is still going (${run.phase})`);
  const unlocked = floorIds.slice(1, run.floorsCleared + 1);
  return {
    bestFloor: Math.max(meta.bestFloor, run.floorsCleared),
    runs: meta.runs + 1,
    clears: meta.clears + (run.phase === 'cleared' ? 1 : 0),
    unlocks: [...meta.unlocks, ...unlocked.filter((id) => !meta.unlocks.includes(id))],
  };
}
