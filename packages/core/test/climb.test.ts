import { describe, expect, it } from 'vitest';
import {
  CLIMB_START_CHIPS,
  COMPS_PER_ANTE,
  FLOORS,
  FULL_HAND_CHIPS,
  MEASURED_VALUE,
  MIN_PRICE,
  PRICES,
  floorStatus,
  nextFloorIndex,
  priceFor,
} from '../src/climb';
import { MODIFIER_IDS } from '../src/modifiers';

describe('floors', () => {
  it('climbs Tunica, Atlantic City, Vegas, Monaco, with hands and quotas rising', () => {
    expect(FLOORS.map((f) => f.name)).toEqual(['TUNICA', 'ATLANTIC CITY', 'VEGAS', 'MONACO']);
    for (let i = 1; i < FLOORS.length; i++) {
      expect(FLOORS[i]!.hands).toBeGreaterThan(FLOORS[i - 1]!.hands);
      expect(FLOORS[i]!.quota).toBeGreaterThan(FLOORS[i - 1]!.quota);
      expect(FLOORS[i]!.targetClearRate).toBeLessThan(FLOORS[i - 1]!.targetClearRate);
    }
    expect(FLOORS[0]).toMatchObject({ hands: 12, quota: 450 }); // S7's Tunica is unchanged
    expect(Object.isFrozen(FLOORS) && FLOORS.every(Object.isFrozen)).toBe(true);
    expect(CLIMB_START_CHIPS).toBe(500);
  });

  it('a floor plays on until its hands are done, then clears at the quota or fails under it', () => {
    const tunica = FLOORS[0]!;
    expect(floorStatus(tunica, 0, 500)).toBe('playing');
    expect(floorStatus(tunica, 11, 200)).toBe('playing');
    expect(floorStatus(tunica, 12, 450)).toBe('cleared');
    expect(floorStatus(tunica, 12, 449)).toBe('failed');
  });

  it('a bank that cannot cover a full hand ends the floor early, as a fail', () => {
    const tunica = FLOORS[0]!;
    expect(FULL_HAND_CHIPS).toBe(60);
    expect(floorStatus(tunica, 3, 59)).toBe('failed');
    expect(floorStatus(tunica, 3, 60)).toBe('playing');
  });

  it('after a clear comes the next floor; after Monaco the run is cleared', () => {
    expect([0, 1, 2, 3].map(nextFloorIndex)).toEqual([1, 2, 3, null]);
  });
});

describe('Comp Shop prices', () => {
  it('follow the measured value at S7 rate, never below the minimum', () => {
    expect(priceFor(1.7)).toBe(8);
    expect(priceFor(0)).toBe(MIN_PRICE);
    expect(priceFor(1)).toBe(Math.round(COMPS_PER_ANTE));
    for (const id of MODIFIER_IDS) {
      if (id === 'hotTrips') continue; // S7's discount for Trips' swing
      expect(PRICES[id], id).toBe(priceFor(MEASURED_VALUE[id]));
    }
    expect(PRICES.hotTrips).toBe(6);
  });

  it('keeps S7 prices for the S7 items', () => {
    expect([PRICES.dealerStumbles, PRICES.insurance4x, PRICES.hotTrips]).toEqual([8, 8, 6]);
  });
});
