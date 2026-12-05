// Drill stats that survive a reload: Preflop Flashcards totals and best run, the River Speed Round best score.
// Pure; saved through a KeyValueStore with the same field-by-field recovery as the profile.
import { fields, readJson, writeJson, type KeyValueStore } from './store';

export const DRILLS_KEY = 'railbird.drills.v1';

export interface DrillStats {
  readonly flashSeen: number;
  readonly flashRight: number;
  /** The longest run of right flashcards in a row. */
  readonly flashBestRun: number;
  /** The best River Speed Round score. */
  readonly riverBest: number;
  readonly riverRounds: number;
}

export const DEFAULT_DRILLS: DrillStats = Object.freeze({ flashSeen: 0, flashRight: 0, flashBestRun: 0, riverBest: 0, riverRounds: 0 });

const count = (v: unknown, fallback: number) => (Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : fallback);

export function parseDrills(raw: unknown): DrillStats {
  const f = fields(raw);
  return {
    flashSeen: count(f.flashSeen, DEFAULT_DRILLS.flashSeen),
    flashRight: count(f.flashRight, DEFAULT_DRILLS.flashRight),
    flashBestRun: count(f.flashBestRun, DEFAULT_DRILLS.flashBestRun),
    riverBest: count(f.riverBest, DEFAULT_DRILLS.riverBest),
    riverRounds: count(f.riverRounds, DEFAULT_DRILLS.riverRounds),
  };
}

export function loadDrills(store: KeyValueStore): DrillStats {
  return parseDrills(readJson(store, DRILLS_KEY));
}

export function saveDrills(store: KeyValueStore, d: DrillStats): void {
  writeJson(store, DRILLS_KEY, d);
}
