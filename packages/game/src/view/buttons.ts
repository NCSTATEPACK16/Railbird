// CardLab button column: inside the 640 core, left of the player cards.
// PLAN §3: visible buttons may be smaller (32 tall) if the hit area is at least 44×44 art px.
import type { Rect } from './scaling';
import type { Spots } from './spots';

export const MIN_HIT = 44;
export const BUTTON_W = 96;
export const BUTTON_H = 32;
const COLUMN_INSET = 8;

export interface ButtonSlot {
  label: string;
  visible: Rect;
  hit: Rect;
}

export function buttonLayout(labels: readonly string[], s: Spots): ButtonSlot[] {
  const total = labels.length * MIN_HIT;
  if (total > s.core.h) throw new Error(`${labels.length} buttons do not fit in a ${s.core.h}-tall core`);
  const top = s.core.y + Math.floor((s.core.h - total) / 2);
  const x = s.core.x + COLUMN_INSET;
  const pad = (MIN_HIT - BUTTON_H) / 2;
  return labels.map((label, i) => {
    const y = top + i * MIN_HIT;
    return {
      label,
      hit: { x, y, w: BUTTON_W, h: MIN_HIT },
      visible: { x, y: y + pad, w: BUTTON_W, h: BUTTON_H },
    };
  });
}
