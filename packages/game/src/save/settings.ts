// Player settings: sound, volume, deal speed, reduce motion, and the Coach Table's X-Ray Felt and auto hint. Pure; saved through a KeyValueStore.
import { fields, readJson, writeJson, type KeyValueStore } from './store';

export const SETTINGS_KEY = 'railbird.settings.v1';
export const VOLUME_MAX = 10;

export type DealSpeed = 'normal' | 'fast';

export interface Settings {
  readonly sound: boolean;
  /** 0–VOLUME_MAX, whole steps. */
  readonly volume: number;
  readonly dealSpeed: DealSpeed;
  /** Shorter card motion and no idle sway (brief §7b). */
  readonly reduceMotion: boolean;
  /** Coach Table: tint the betting spots by exact EV at each decision (brief §5b). */
  readonly xray: boolean;
  /** Coach Table: Artie says the hint as each decision comes up (brief §6). */
  readonly autoHint: boolean;
}

export const DEFAULT_SETTINGS: Settings = Object.freeze({
  sound: true,
  volume: 8,
  dealSpeed: 'normal',
  reduceMotion: false,
  xray: false,
  autoHint: false,
});

/** The defaults, with reduce motion following the OS setting (prefers-reduced-motion). */
export function defaultSettings(prefersReducedMotion: boolean): Settings {
  return { ...DEFAULT_SETTINGS, reduceMotion: prefersReducedMotion };
}

const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

/** Any saved value to valid settings: each bad or missing field falls back to `defaults`. */
export function parseSettings(raw: unknown, defaults: Settings): Settings {
  const f = fields(raw);
  const volume =
    typeof f.volume === 'number' && Number.isFinite(f.volume)
      ? Math.min(VOLUME_MAX, Math.max(0, Math.round(f.volume)))
      : defaults.volume;
  return {
    sound: bool(f.sound, defaults.sound),
    volume,
    dealSpeed: f.dealSpeed === 'normal' || f.dealSpeed === 'fast' ? f.dealSpeed : defaults.dealSpeed,
    reduceMotion: bool(f.reduceMotion, defaults.reduceMotion),
    xray: bool(f.xray, defaults.xray),
    autoHint: bool(f.autoHint, defaults.autoHint),
  };
}

export function loadSettings(store: KeyValueStore, defaults: Settings): Settings {
  return parseSettings(readJson(store, SETTINGS_KEY), defaults);
}

export function saveSettings(store: KeyValueStore, s: Settings): void {
  writeJson(store, SETTINGS_KEY, s);
}

const FAST = 1.6;
const REDUCED = 1.5;

/** How much faster card motion runs: the tables scale tweens, timers and springs by this. */
export function motionSpeed(s: Settings): number {
  return (s.dealSpeed === 'fast' ? FAST : 1) * (s.reduceMotion ? REDUCED : 1);
}
