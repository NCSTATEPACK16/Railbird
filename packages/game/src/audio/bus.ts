// The tiny event hook between scenes and sound: a scene says what happened (emitSfx / emitVoice / setHotStreak),
// and whoever listens (main.ts wires the Web Audio player) decides what to play. No Phaser, no audio here.
import type { SfxEvent } from './sfx';

export const VOICE_IDS = [
  'artie_hmm',
  'artie_nice',
  'artie_tough',
  'artie_chuckle',
  'dolly_luck',
  'dolly_nice',
  'dolly_house',
  'frank_win',
  'nora_fold',
  'trixie_win',
  'lou_win',
  'maya_hmm',
  'tommy_tilt',
  'tommy_win',
] as const;

export type VoiceId = (typeof VOICE_IDS)[number];

type Listener = (e: SfxEvent) => void;
type VoiceListener = (id: VoiceId) => void;
type HotStreakListener = (active: boolean) => void;

const listeners = new Set<Listener>();
const voiceListeners = new Set<VoiceListener>();
const hotListeners = new Set<HotStreakListener>();

export function emitSfx(e: SfxEvent): void {
  for (const l of listeners) l(e);
}

/** Subscribes to SFX events; returns the unsubscribe. */
export function onSfx(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function emitVoice(id: VoiceId): void {
  for (const l of voiceListeners) l(id);
}

/** Subscribes to character voice bark events; returns the unsubscribe. */
export function onVoice(l: VoiceListener): () => void {
  voiceListeners.add(l);
  return () => voiceListeners.delete(l);
}

export function setHotStreak(active: boolean): void {
  for (const l of hotListeners) l(active);
}

/** Subscribes to hot-streak music layer toggles; returns the unsubscribe. */
export function onHotStreak(l: HotStreakListener): () => void {
  hotListeners.add(l);
  return () => hotListeners.delete(l);
}
