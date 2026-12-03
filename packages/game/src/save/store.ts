// Saves go through S7's KeyValueStore (localStorage on the web; S8 can wrap Capacitor Preferences).
// A store that refuses (private browsing, quota) never stops the game: reads give undefined, writes
// are dropped. Pure apart from the store it is handed.
import type { KeyValueStore } from '../climb/meta';

export type { KeyValueStore };

/** The parsed value at `key`, or undefined when it is missing, unreadable or the store refuses. */
export function readJson(store: KeyValueStore, key: string): unknown {
  let raw: string | null;
  try {
    raw = store.getItem(key);
  } catch {
    return undefined;
  }
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

export function writeJson(store: KeyValueStore, key: string, value: unknown): void {
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    // Progress is a nicety; the game plays on without it.
  }
}

/** A plain object's fields, or an empty record for anything else (arrays, strings, null). */
export function fields(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** The browser's localStorage behind the store interface; a sandbox that hides it gives a refusing store. */
export function browserStore(): KeyValueStore {
  return {
    getItem: (key) => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
  };
}
