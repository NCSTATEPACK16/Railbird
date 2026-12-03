// Sound effects, generated in code (no files, no downloads). Pure: this module only decides WHAT to play
// for a game event and holds each sound's recipe as data; src/audio/player.ts turns recipes into Web Audio.
import type { HandOutcome } from '@railbird/core';
import type { Settings } from '../save/settings';
import { VOLUME_MAX } from '../save/settings';

export const SFX_IDS = ['deal', 'flip', 'chip', 'tap', 'win', 'bigHit', 'lose', 'heatUp', 'heatDown'] as const;
export type SfxId = (typeof SFX_IDS)[number];

export type SfxEvent =
  | { type: 'deal'; count: number; staggerMs: number }
  | { type: 'flip'; count: number; staggerMs: number }
  | { type: 'chips'; count: number }
  | { type: 'tap' }
  | { type: 'result'; outcome: HandOutcome; category: number; net: number }
  | { type: 'heat'; change: 'up' | 'down' | 'none' };

/** One sound to start: `delay` in seconds from now, `rate` scales every frequency, `gain` 0–1. */
export interface Play {
  readonly id: SfxId;
  readonly delay: number;
  readonly rate: number;
  readonly gain: number;
}

export type Wave = 'sine' | 'square' | 'triangle' | 'sawtooth';

/** An oscillator, swept from `freq` to `to` (Hz) over `dur` seconds, starting at `start`. */
export interface Tone {
  readonly wave: Wave;
  readonly freq: number;
  readonly to?: number;
  readonly start?: number;
  readonly dur: number;
  readonly gain: number;
}

/** A white-noise burst through a filter swept from `freq` to `to`. */
export interface Noise {
  readonly filter: 'lowpass' | 'highpass' | 'bandpass';
  readonly freq: number;
  readonly to?: number;
  readonly q?: number;
  readonly start?: number;
  readonly dur: number;
  readonly gain: number;
}

export interface Recipe {
  readonly tones?: readonly Tone[];
  readonly noise?: readonly Noise[];
}

const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const C6 = 1046.5;

/** Brief §7: "Card sound = snap + felt slide"; chips clack; stings are short and warm, never a slot-machine jingle. */
export const RECIPES: Readonly<Record<SfxId, Recipe>> = {
  deal: {
    noise: [
      { filter: 'bandpass', freq: 2400, to: 900, q: 0.8, dur: 0.09, gain: 0.5 },
      { filter: 'highpass', freq: 3000, start: 0.07, dur: 0.03, gain: 0.35 },
    ],
  },
  flip: {
    noise: [{ filter: 'bandpass', freq: 3500, q: 1.2, dur: 0.05, gain: 0.45 }],
    tones: [{ wave: 'triangle', freq: 900, to: 600, dur: 0.04, gain: 0.15 }],
  },
  chip: {
    tones: [
      { wave: 'sine', freq: 2200, dur: 0.06, gain: 0.3 },
      { wave: 'sine', freq: 3110, dur: 0.05, gain: 0.2 },
    ],
    noise: [{ filter: 'highpass', freq: 4000, dur: 0.02, gain: 0.3 }],
  },
  tap: {
    tones: [
      { wave: 'square', freq: 660, dur: 0.04, gain: 0.12 },
      { wave: 'sine', freq: 1320, dur: 0.03, gain: 0.08 },
    ],
  },
  win: {
    tones: [
      { wave: 'triangle', freq: C5, dur: 0.14, gain: 0.3 },
      { wave: 'triangle', freq: G5, start: 0.1, dur: 0.28, gain: 0.3 },
    ],
  },
  bigHit: {
    tones: [
      { wave: 'square', freq: C5, dur: 0.3, gain: 0.16 },
      { wave: 'square', freq: E5, start: 0.08, dur: 0.3, gain: 0.16 },
      { wave: 'square', freq: G5, start: 0.16, dur: 0.3, gain: 0.16 },
      { wave: 'square', freq: C6, start: 0.24, dur: 0.5, gain: 0.18 },
    ],
    noise: [{ filter: 'highpass', freq: 6000, start: 0.24, dur: 0.4, gain: 0.12 }],
  },
  lose: {
    tones: [{ wave: 'sine', freq: 140, to: 60, dur: 0.3, gain: 0.6 }],
    noise: [{ filter: 'lowpass', freq: 300, dur: 0.12, gain: 0.3 }],
  },
  heatUp: {
    noise: [{ filter: 'bandpass', freq: 400, to: 3000, q: 1.5, dur: 0.35, gain: 0.35 }],
    tones: [{ wave: 'sine', freq: 300, to: 900, dur: 0.3, gain: 0.12 }],
  },
  heatDown: {
    noise: [{ filter: 'bandpass', freq: 3000, to: 400, q: 1.5, dur: 0.35, gain: 0.3 }],
    tones: [{ wave: 'sine', freq: 700, to: 250, dur: 0.3, gain: 0.12 }],
  },
};

/** Brief §7: every SFX gets ±5% random pitch. */
export const JITTER = 0.05;
const SEMITONE = 2 ** (1 / 12);
const CHIP_GAP_S = 0.06;
/** Brief §7b: a Flush or better is a big win. */
const BIG_HIT_CATEGORY = 5;

const jitter = (rng: () => number) => 1 + (rng() * 2 - 1) * JITTER;

function series(id: SfxId, count: number, gapS: number, rng: () => number, gain = 1, step = 1): Play[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => ({ id, delay: i * gapS, rate: step ** i * jitter(rng), gain }));
}

/** What to play for a game event. `rng` gives the pitch jitter (Math.random in the game). */
export function playsFor(e: SfxEvent, rng: () => number): Play[] {
  switch (e.type) {
    case 'deal':
      return series('deal', e.count, e.staggerMs / 1000, rng, 0.8);
    case 'flip':
      return series('flip', e.count, e.staggerMs / 1000, rng, 0.8);
    case 'chips':
      // Brief §7: chips stack one at a time, pitch rising a semitone per chip.
      return series('chip', e.count, CHIP_GAP_S, rng, 0.7, SEMITONE);
    case 'tap':
      return series('tap', 1, 0, rng, 0.6);
    case 'result':
      if (e.outcome === 'win') return series(e.category >= BIG_HIT_CATEGORY ? 'bigHit' : 'win', 1, 0, rng);
      if (e.outcome === 'lose') return series('lose', 1, 0, rng);
      if (e.outcome === 'fold') return series('lose', 1, 0, rng, 0.6);
      return [];
    case 'heat':
      return e.change === 'none' ? [] : series(e.change === 'up' ? 'heatUp' : 'heatDown', 1, 0, rng);
  }
}

/** The master gain: 0 when muted, else a perceptual (squared) curve over the volume steps. */
export function masterGain(s: Settings): number {
  if (!s.sound) return 0;
  return (s.volume / VOLUME_MAX) ** 2;
}
