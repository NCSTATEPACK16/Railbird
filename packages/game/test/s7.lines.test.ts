import { describe, expect, it } from 'vitest';
import { BUBBLE_LINES, bubbleLines } from '../src/coach/bubble';
import { FONT5 } from '../src/cards/glyphs';
import { MODIFIER_IDS, MODIFIERS } from '@railbird/core';
import { allClimbLines, changedLine } from '../src/climb/climbLines';
import { allPitLines } from '../src/pit/pitLines';
import type { ModifiedSettlement } from '@railbird/core';

// City names are the brief's floor names; casino brands and money talk never appear.
const banned = /casino|real money|cash|dollar|\$|£|€|bank ?roll|wager|gambl|macau|win big/i;

describe("Artie's Pit, Climb and shop lines", () => {
  it.each([...allPitLines(), ...allClimbLines()])('fits the bubble and the guardrails: %s', (text) => {
    expect(bubbleLines(text).length).toBeLessThanOrEqual(BUBBLE_LINES);
    expect(text).not.toMatch(banned);
  });

  // The font drops what it can't draw, so a ';' would silently run two sentences together.
  it.each([...allClimbLines(), ...MODIFIER_IDS.flatMap((id) => [MODIFIERS[id].name, MODIFIERS[id].effect])])(
    'uses only characters the font draws: %s',
    (text) => {
      const missing = [...text.toUpperCase()].filter((ch) => !/\s/.test(ch) && FONT5[ch] === undefined);
      expect(missing).toEqual([]);
    },
  );

  it('changedLine is null when no power-up changed the hand', () => {
    expect(changedLine({ changedBy: [] } as unknown as ModifiedSettlement)).toBeNull();
  });
});
