import Phaser from 'phaser';
import { CardLabScene, type LabOptions } from './scenes/CardLabScene';
import { CoachTableScene } from './scenes/CoachTableScene';
import { HeatCheckScene } from './scenes/HeatCheckScene';
import { ClimbScene, type ClimbOptions } from './scenes/ClimbScene';
import { CompShopScene } from './scenes/CompShopScene';
import { RegularsPitScene } from './scenes/RegularsPitScene';
import { TitleScene } from './scenes/TitleScene';
import { SettingsScene } from './scenes/SettingsScene';
import { ResultsScene } from './scenes/ResultsScene';
import { DrillsScene } from './scenes/DrillsScene';
import { FlashcardsScene } from './scenes/FlashcardsScene';
import { RiverDrillScene } from './scenes/RiverDrillScene';
import { installAudio } from './audio/player';
import { masterGain } from './audio/sfx';
import { displayTitle } from './gameTitle';
import { defaultSettings, loadSettings, type Settings } from './save/settings';
import { browserStore } from './save/store';
import { parseDayKey } from './heat/heat';
import { computeView, INK, type Insets, type View } from './view/scaling';

// PLAN §3: render at device resolution (canvas = gameW·k × 360·k device px), shown at
// exactly 1/dpr CSS px per device px, with the main camera at integer zoom k.

function readInsets(probe: HTMLElement): Insets {
  const cs = getComputedStyle(probe);
  const px = (v: string) => Number.parseFloat(v) || 0;
  return { left: px(cs.paddingLeft), right: px(cs.paddingRight), top: px(cs.paddingTop), bottom: px(cs.paddingBottom) };
}

const app = document.getElementById('app')!;

/** #app is fixed to the viewport (inset 0), so its box is the screen we scale to. */
function currentView(): View {
  const w = app.clientWidth || window.innerWidth;
  const h = app.clientHeight || window.innerHeight;
  return computeView(w, h, window.devicePixelRatio || 1);
}

const query = new URLSearchParams(window.location.search);
document.title = displayTitle();
const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** ?seed=N fixes the shoe; ?still (or reduced motion) turns idle sway off. Used by both scenes. */
function labOptions(): LabOptions {
  const seed = Number.parseInt(query.get('seed') ?? '', 10);
  // The tables take reduce motion from Settings (whose default follows the OS); CardLab keeps the OS flag.
  return { seed: Number.isFinite(seed) ? seed : 20261130, still: query.has('still') };
}

const probe = document.createElement('div');
probe.className = 'safe-probe';
document.body.appendChild(probe);

let view = currentView();
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  width: view.canvasW,
  height: view.canvasH,
  backgroundColor: INK,
  pixelArt: true,
  roundPixels: true,
  scale: { mode: Phaser.Scale.NONE, zoom: view.cssW / view.canvasW },
  scene: [],
  banner: false,
  // One AudioContext for the whole page: our SFX player (src/audio/player.ts), not Phaser's sound manager.
  audio: { noAudio: true },
});
// Saves (settings, Coach Table progress, Climb meta) go through one store: localStorage now, Capacitor
// Preferences later. Every read and write tolerates a store that refuses (private browsing).
const store = browserStore();
game.registry.set('store', store);
game.registry.set('settings', loadSettings(store, defaultSettings(prefersReducedMotion)));
const player = installAudio(() => masterGain(game.registry.get('settings') as Settings));
window.__audio = { state: () => player.state, heard: () => [...player.heard] };
game.registry.set('view', view);
game.registry.set('insets', readInsets(probe));
const options = labOptions();
// The Coach Table is the game; ?scene=lab opens the S4 CardLab.
if (query.get('scene') === 'lab') {
  game.registry.set('labOptions', { ...options, still: options.still || prefersReducedMotion });
  game.scene.add('CardLab', CardLabScene, true);
} else {
  // Without ?seed each visit gets a fresh shoe.
  game.registry.set('coachOptions', { ...options, seed: query.has('seed') ? options.seed : (Date.now() >>> 0) });
  // Heat Check deals today's shoe (local date, read when the scene starts). ?day=YYYY-MM-DD fixes it for
  // tests and screenshots.
  game.registry.set('heatOptions', { day: parseDayKey(query.get('day')), still: options.still });
  const seed = query.has('seed') ? options.seed : (Date.now() >>> 0);
  game.registry.set('pitOptions', { ...options, seed });
  // Climb meta-unlocks persist through the same store (loadMeta and saveMeta swallow a refusing one).
  game.registry.set('climbOptions', { ...options, seed, store } satisfies ClimbOptions);
  // The Title is home. ?mode=coach | heat | pit | climb | drills deep-links into a mode (the Climb starts in the
  // Comp Shop); a deep link never starts the first-run tour, which is for players who came in the front door.
  const first =
    { coach: 'CoachTable', heat: 'HeatCheck', pit: 'RegularsPit', climb: 'CompShop', drills: 'Drills' }[query.get('mode') ?? ''] ?? 'Title';
  game.registry.set('tourAllowed', !query.has('mode'));
  game.scene.add('Title', TitleScene, first === 'Title');
  game.scene.add('Settings', SettingsScene, false);
  game.scene.add('Results', ResultsScene, false);
  game.scene.add('CoachTable', CoachTableScene, first === 'CoachTable');
  game.scene.add('HeatCheck', HeatCheckScene, first === 'HeatCheck');
  game.scene.add('RegularsPit', RegularsPitScene, first === 'RegularsPit');
  game.scene.add('Climb', ClimbScene, false);
  game.scene.add('CompShop', CompShopScene, first === 'CompShop');
  game.scene.add('Drills', DrillsScene, first === 'Drills');
  game.scene.add('Flashcards', FlashcardsScene, false);
  game.scene.add('RiverDrill', RiverDrillScene, false);
}

let pending = 0;
function onResize(): void {
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => {
    const next = currentView();
    game.registry.set('insets', readInsets(probe));
    if (next.canvasW === view.canvasW && next.canvasH === view.canvasH && next.cssW === view.cssW && next.cssH === view.cssH) return;
    view = next;
    game.scale.resize(view.canvasW, view.canvasH);
    game.scale.setZoom(view.cssW / view.canvasW);
    game.registry.set('view', view);
  });
}
new ResizeObserver(onResize).observe(app);
window.addEventListener('resize', onResize); // also catches devicePixelRatio changes (browser zoom)
