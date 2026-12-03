// App-wide state the scenes share through the Phaser registry: the save store and the settings.
import type Phaser from 'phaser';
import { MemoryStore, type KeyValueStore } from '../climb/meta';
import { DEFAULT_SETTINGS, saveSettings, type Settings } from '../save/settings';

const fallback = new MemoryStore();

export function appStore(scene: Phaser.Scene): KeyValueStore {
  return (scene.registry.get('store') as KeyValueStore | undefined) ?? fallback;
}

export function appSettings(scene: Phaser.Scene): Settings {
  return (scene.registry.get('settings') as Settings | undefined) ?? DEFAULT_SETTINGS;
}

/** Changes settings, saves them, and publishes them (the audio player reads them on every play). */
export function updateSettings(scene: Phaser.Scene, patch: Partial<Settings>): Settings {
  const next = { ...appSettings(scene), ...patch };
  scene.registry.set('settings', next);
  saveSettings(appStore(scene), next);
  return next;
}
