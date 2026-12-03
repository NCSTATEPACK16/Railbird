// The tiny event hook between scenes and sound: a scene says what happened (emitSfx), and whoever
// listens (main.ts wires the Web Audio player) decides what to play. No Phaser, no audio here.
import type { SfxEvent } from './sfx';

type Listener = (e: SfxEvent) => void;
const listeners = new Set<Listener>();

export function emitSfx(e: SfxEvent): void {
  for (const l of listeners) l(e);
}

/** Subscribes; returns the unsubscribe. */
export function onSfx(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
