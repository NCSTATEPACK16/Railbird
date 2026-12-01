// Artie's lines for the Regulars' Pit. This game only: no real casinos, no real money.
import type { WatchReport } from './pit';
import { REGULARS } from './regulars';

export const PIT_MISC = {
  welcome: "The regulars' pit. Same dealer hand for every seat. Watch what each style costs.",
  watching: 'I will play your seat by the book. Watch the banks move.',
} as const;

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** After WATCH: everyone's chip change over the watched hands. */
export function watchLine(w: WatchReport): string {
  const seats = REGULARS.map((r, i) => `${r.name} ${signed(w.seats[i]!)}`).join(', ');
  return `${w.hands} hands: you ${signed(w.you)}, ${seats}.`;
}

export function allPitLines(): string[] {
  return [...Object.values(PIT_MISC), ...REGULARS.map((r) => r.style), watchLine({ hands: 25, you: -12345, seats: [-12345, -12345, -12345] })];
}
