// What survives a reload on the Coach Table: practice chips, the best right-call streak and whether the
// first-run tour has been seen. Pure; saved through a KeyValueStore.
import { EMPTY_META, saveMeta } from '../climb/meta';
import { START_CHIPS } from '../coach/session';
import { DEFAULT_DRILLS, saveDrills } from './drills';
import { fields, readJson, writeJson, type KeyValueStore } from './store';

export const PROFILE_KEY = 'railbird.profile.v1';

export interface Profile {
  /** Coach Table practice chips, as of the last settled hand. */
  readonly chips: number;
  readonly bestStreak: number;
  readonly tourSeen: boolean;
}

export const DEFAULT_PROFILE: Profile = Object.freeze({ chips: START_CHIPS, bestStreak: 0, tourSeen: false });

const count = (v: unknown, fallback: number) => (Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : fallback);

export function parseProfile(raw: unknown): Profile {
  const f = fields(raw);
  return {
    chips: count(f.chips, DEFAULT_PROFILE.chips),
    bestStreak: count(f.bestStreak, DEFAULT_PROFILE.bestStreak),
    tourSeen: typeof f.tourSeen === 'boolean' ? f.tourSeen : DEFAULT_PROFILE.tourSeen,
  };
}

export function loadProfile(store: KeyValueStore): Profile {
  return parseProfile(readJson(store, PROFILE_KEY));
}

export function saveProfile(store: KeyValueStore, p: Profile): void {
  writeJson(store, PROFILE_KEY, p);
}

/** Settings → RESET PROGRESS: chips, best streak, drill stats and the Climb meta go back to new. Settings and the tour flag stay. */
export function resetProgress(store: KeyValueStore): void {
  const { tourSeen } = loadProfile(store);
  saveProfile(store, { ...DEFAULT_PROFILE, tourSeen });
  saveMeta(store, EMPTY_META);
  saveDrills(store, DEFAULT_DRILLS);
}
