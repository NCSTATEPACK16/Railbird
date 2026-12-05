import { describe, expect, it } from 'vitest';
import { EMPTY_META, loadMeta, META_KEY, MemoryStore, saveMeta, type KeyValueStore } from '../src/climb/meta';
import {
  DEFAULT_SETTINGS,
  defaultSettings,
  loadSettings,
  motionSpeed,
  parseSettings,
  saveSettings,
  SETTINGS_KEY,
  VOLUME_MAX,
} from '../src/save/settings';
import { DEFAULT_PROFILE, loadProfile, parseProfile, PROFILE_KEY, resetProgress, saveProfile } from '../src/save/profile';
import { readJson, writeJson } from '../src/save/store';

/** A store whose every call throws, as Safari private browsing can. */
const refusing: KeyValueStore = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('quota');
  },
};

describe('store helpers', () => {
  it('round-trips JSON', () => {
    const s = new MemoryStore();
    writeJson(s, 'k', { a: 1 });
    expect(readJson(s, 'k')).toEqual({ a: 1 });
  });

  it('returns undefined for missing, unparsable or refused reads, and swallows refused writes', () => {
    const s = new MemoryStore();
    expect(readJson(s, 'missing')).toBeUndefined();
    s.setItem('bad', '{not json');
    expect(readJson(s, 'bad')).toBeUndefined();
    expect(readJson(refusing, 'k')).toBeUndefined();
    expect(() => writeJson(refusing, 'k', 1)).not.toThrow();
  });
});

describe('settings', () => {
  it('defaults: sound on, volume 8 of 10, normal deal, full motion unless the OS asks for less', () => {
    expect(DEFAULT_SETTINGS).toEqual({ sound: true, volume: 8, dealSpeed: 'normal', reduceMotion: false, xray: false, autoHint: false });
    expect(defaultSettings(true).reduceMotion).toBe(true);
    expect(VOLUME_MAX).toBe(10);
  });

  it('parses a good save as is', () => {
    const good = { sound: false, volume: 3, dealSpeed: 'fast', reduceMotion: true, xray: true, autoHint: true };
    expect(parseSettings(good, DEFAULT_SETTINGS)).toEqual(good);
  });

  it('recovers field by field from a corrupt or partial save', () => {
    expect(parseSettings(undefined, DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(null, DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('loud', DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings([1, 2], DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ sound: 'yes', volume: 'max', dealSpeed: 'warp', reduceMotion: 1 }, DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ sound: false }, DEFAULT_SETTINGS)).toEqual({ ...DEFAULT_SETTINGS, sound: false });
  });

  it('clamps and rounds the volume', () => {
    expect(parseSettings({ volume: 42 }, DEFAULT_SETTINGS).volume).toBe(10);
    expect(parseSettings({ volume: -3 }, DEFAULT_SETTINGS).volume).toBe(0);
    expect(parseSettings({ volume: 4.6 }, DEFAULT_SETTINGS).volume).toBe(5);
    expect(parseSettings({ volume: Number.NaN }, DEFAULT_SETTINGS).volume).toBe(8);
  });

  it('saves and loads through the store, falling back to the given defaults', () => {
    const s = new MemoryStore();
    expect(loadSettings(s, DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    const next = { ...DEFAULT_SETTINGS, volume: 2, dealSpeed: 'fast' as const };
    saveSettings(s, next);
    expect(JSON.parse(s.getItem(SETTINGS_KEY)!)).toEqual(next);
    expect(loadSettings(s, DEFAULT_SETTINGS)).toEqual(next);
    s.setItem(SETTINGS_KEY, '}}}');
    expect(loadSettings(s, defaultSettings(true))).toEqual(defaultSettings(true));
    expect(loadSettings(refusing, DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(refusing, next)).not.toThrow();
  });

  it('motion speed: fast deals 1.6x, reduced motion 1.5x more', () => {
    expect(motionSpeed(DEFAULT_SETTINGS)).toBe(1);
    expect(motionSpeed({ ...DEFAULT_SETTINGS, dealSpeed: 'fast' })).toBeCloseTo(1.6);
    expect(motionSpeed({ ...DEFAULT_SETTINGS, reduceMotion: true })).toBeCloseTo(1.5);
    expect(motionSpeed({ ...DEFAULT_SETTINGS, dealSpeed: 'fast', reduceMotion: true })).toBeCloseTo(2.4);
  });
});

describe('profile (save/resume)', () => {
  it('starts with 1,000 practice chips, no best streak and the tour unseen', () => {
    expect(DEFAULT_PROFILE).toEqual({ chips: 1000, bestStreak: 0, tourSeen: false });
  });

  it('recovers field by field: chips and streaks must be whole and not negative', () => {
    expect(parseProfile({ chips: 2540, bestStreak: 7, tourSeen: true })).toEqual({ chips: 2540, bestStreak: 7, tourSeen: true });
    expect(parseProfile('x')).toEqual(DEFAULT_PROFILE);
    expect(parseProfile({ chips: -5, bestStreak: 2.5, tourSeen: 'yes' })).toEqual(DEFAULT_PROFILE);
    expect(parseProfile({ chips: Infinity })).toEqual(DEFAULT_PROFILE);
    expect(parseProfile({ chips: 0 }).chips).toBe(0);
  });

  it('round-trips through the store and survives a refusing one', () => {
    const s = new MemoryStore();
    expect(loadProfile(s)).toEqual(DEFAULT_PROFILE);
    saveProfile(s, { chips: 1230, bestStreak: 4, tourSeen: true });
    expect(loadProfile(s)).toEqual({ chips: 1230, bestStreak: 4, tourSeen: true });
    expect(s.getItem(PROFILE_KEY)).toBeTruthy();
    expect(loadProfile(refusing)).toEqual(DEFAULT_PROFILE);
    expect(() => saveProfile(refusing, DEFAULT_PROFILE)).not.toThrow();
  });

  it('reset progress erases chips, best streak and the Climb meta; keeps settings and the tour flag', () => {
    const s = new MemoryStore();
    saveProfile(s, { chips: 55, bestStreak: 9, tourSeen: true });
    saveMeta(s, { bestFloor: 1, bestReached: 2, runs: 3, clears: 1, unlocks: ['atlanticCity'] });
    const settings = { ...DEFAULT_SETTINGS, volume: 1 };
    saveSettings(s, settings);
    resetProgress(s);
    expect(loadProfile(s)).toEqual({ ...DEFAULT_PROFILE, tourSeen: true });
    expect(loadMeta(s)).toEqual(EMPTY_META);
    expect(s.getItem(META_KEY)).toBeTruthy();
    expect(loadSettings(s, DEFAULT_SETTINGS)).toEqual(settings);
    expect(() => resetProgress(refusing)).not.toThrow();
  });
});
