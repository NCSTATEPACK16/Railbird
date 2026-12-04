import { describe, expect, it } from 'vitest';
import { COSMETIC_UNLOCKS, EMPTY_META, earnedCosmetics, parseMeta, recordRun, type CosmeticUnlock } from '../src/climbMeta';

describe('recordRun', () => {
  it('counts a failed first floor as a run that reached floor 1', () => {
    expect(recordRun(EMPTY_META, { phase: 'failed', floorsCleared: 0, floor: 0 })).toEqual({
      bestFloor: 0,
      bestReached: 1,
      runs: 1,
      clears: 0,
      unlocks: [],
    });
  });

  it('clearing Tunica and failing Atlantic City: best floor 1, reached 2, Atlantic City unlocked', () => {
    expect(recordRun(EMPTY_META, { phase: 'failed', floorsCleared: 1, floor: 1 })).toEqual({
      bestFloor: 1,
      bestReached: 2,
      runs: 1,
      clears: 0,
      unlocks: ['atlanticCity'],
    });
  });

  it('a cleared run counts as a clear, reaches Monaco and unlocks every floor after Tunica', () => {
    const m = recordRun(EMPTY_META, { phase: 'cleared', floorsCleared: 4, floor: 3 });
    expect(m).toEqual({ bestFloor: 4, bestReached: 4, runs: 1, clears: 1, unlocks: ['atlanticCity', 'vegas', 'monaco'] });
  });

  it('keeps the bests: a worse run only adds to the run count', () => {
    const good = recordRun(EMPTY_META, { phase: 'failed', floorsCleared: 2, floor: 2 });
    const after = recordRun(good, { phase: 'failed', floorsCleared: 0, floor: 0 });
    expect(after).toEqual({ ...good, runs: 2 });
  });

  it('refuses a run still going', () => {
    expect(() => recordRun(EMPTY_META, { phase: 'floor', floorsCleared: 0, floor: 0 })).toThrow();
    expect(() => recordRun(EMPTY_META, { phase: 'shop', floorsCleared: 1, floor: 1 })).toThrow();
  });
});

describe('parseMeta', () => {
  it('round-trips a meta', () => {
    const m = recordRun(EMPTY_META, { phase: 'failed', floorsCleared: 1, floor: 1 });
    expect(parseMeta(JSON.parse(JSON.stringify(m)))).toEqual(m);
  });

  it('reads an S7 save (no bestReached) as having reached the floor after its best clear', () => {
    expect(parseMeta({ bestFloor: 1, runs: 3, clears: 1, unlocks: ['atlanticCity'] })).toEqual({
      bestFloor: 1,
      bestReached: 2,
      runs: 3,
      clears: 1,
      unlocks: ['atlanticCity'],
    });
  });

  it('falls back field by field on junk, drops unknown floors, keeps climb order', () => {
    expect(parseMeta(null)).toEqual(EMPTY_META);
    expect(parseMeta([1, 2])).toEqual(EMPTY_META);
    expect(parseMeta('x')).toEqual(EMPTY_META);
    expect(parseMeta({ bestFloor: -1, runs: 2.5, clears: 'no', unlocks: ['moon', 'vegas', 'atlanticCity', 'vegas'] })).toEqual({
      bestFloor: 0,
      bestReached: 0,
      runs: 0,
      clears: 0,
      unlocks: ['atlanticCity', 'vegas'],
    });
    expect(parseMeta({ bestFloor: 99, bestReached: 99, runs: 1 })).toMatchObject({ bestFloor: 4, bestReached: 4 });
  });
});

describe('cosmetic hook', () => {
  it('is empty for now, and lists what a track earns from the meta', () => {
    expect(COSMETIC_UNLOCKS).toEqual([]);
    expect(earnedCosmetics(EMPTY_META)).toEqual([]);
    const track: CosmeticUnlock[] = [
      { id: 'felt-monaco', kind: 'felt', earned: (m) => m.clears >= 1 },
      { id: 'back-vegas', kind: 'cardBack', earned: (m) => m.bestReached >= 3 },
    ];
    const m = recordRun(EMPTY_META, { phase: 'failed', floorsCleared: 2, floor: 2 });
    expect(earnedCosmetics(m, track)).toEqual(['back-vegas']);
  });
});
