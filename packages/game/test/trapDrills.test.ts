import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@railbird/core';
import {
  drawFlopTrap,
  drawMarginal4xTrap,
  drawRiverTrap,
  FLOP_TRAPS,
  MARGINAL_4X_TRAPS,
  RIVER_TRAPS,
} from '../src/drills/trapDrills';

describe('trapDrills (Colab Track 3 curated EV traps)', () => {
  it('loads all 215 curated trap spots with valid unique cards and positive EV edges', () => {
    expect(MARGINAL_4X_TRAPS.length).toBe(15);
    expect(FLOP_TRAPS.length).toBe(100);
    expect(RIVER_TRAPS.length).toBe(100);

    for (const t of MARGINAL_4X_TRAPS) {
      expect(new Set(t.hole).size).toBe(2);
      expect(['bet4x', 'check']).toContain(t.best);
      expect(t.evEdge).toBeGreaterThan(0);
    }
    for (const t of FLOP_TRAPS) {
      expect(new Set([...t.hole, ...t.board]).size).toBe(5);
      expect(['bet2x', 'check']).toContain(t.best);
      expect(t.evEdge).toBeGreaterThan(0);
    }
    for (const t of RIVER_TRAPS) {
      expect(new Set([...t.hole, ...t.board]).size).toBe(7);
      expect(['bet1x', 'fold']).toContain(t.best);
      expect(t.evEdge).toBeGreaterThan(0);
    }
  });

  it('draws deterministically from a seeded rng', () => {
    const a = drawRiverTrap(mulberry32(42));
    const b = drawRiverTrap(mulberry32(42));
    expect(a).toEqual(b);
    expect(drawFlopTrap(mulberry32(7))).toEqual(drawFlopTrap(mulberry32(7)));
    expect(drawMarginal4xTrap(mulberry32(9))).toEqual(drawMarginal4xTrap(mulberry32(9)));
  });
});
