// High-Limit Climb meta progress: what persists between runs (brief §6 "meta-unlocks persist"). The rules
// (what a run adds, how a save is read) are core's climbMeta; this file keeps them in a store. The store is
// any localStorage-shaped object, so tests use MemoryStore, the web build uses localStorage, and S8 can wrap
// Capacitor Preferences.
import { EMPTY_META, parseMeta, type ClimbMeta } from '@railbird/core';

export { EMPTY_META, earnedCosmetics, recordRun, type ClimbMeta, type FinishedRun } from '@railbird/core';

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

/** The saved meta, or EMPTY_META when there is none, it is unreadable, or the store refuses. */
export function loadMeta(store: KeyValueStore): ClimbMeta {
  let raw: string | null;
  try {
    raw = store.getItem(META_KEY);
  } catch {
    return EMPTY_META;
  }
  if (!raw) return EMPTY_META;
  try {
    return parseMeta(JSON.parse(raw));
  } catch {
    return EMPTY_META;
  }
}

/** Saves the meta; a store that refuses (private browsing, quota) loses it quietly. */
export function saveMeta(store: KeyValueStore, meta: ClimbMeta): void {
  try {
    store.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // Progress is a nicety; the game plays on without it.
  }
}
