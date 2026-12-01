import Phaser from 'phaser';
import { CardLabScene, type LabOptions } from './scenes/CardLabScene';
import { CoachTableScene } from './scenes/CoachTableScene';
import { HeatCheckScene } from './scenes/HeatCheckScene';
import { ClimbScene, type ClimbOptions } from './scenes/ClimbScene';
import { CompShopScene } from './scenes/CompShopScene';
import { RegularsPitScene } from './scenes/RegularsPitScene';
import type { KeyValueStore } from './climb/meta';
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

/** ?seed=N fixes the shoe; ?still (or reduced motion) turns idle sway off. Used by both scenes. */
function labOptions(): LabOptions {
  const seed = Number.parseInt(query.get('seed') ?? '', 10);
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  return { seed: Number.isFinite(seed) ? seed : 20261130, still: reduced || query.has('still') };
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
});
game.registry.set('view', view);
game.registry.set('insets', readInsets(probe));
const options = labOptions();
// The Coach Table is the game; ?scene=lab opens the S4 CardLab.
if (query.get('scene') === 'lab') {
  game.registry.set('labOptions', options);
  game.scene.add('CardLab', CardLabScene, true);
} else {
  // Without ?seed each visit gets a fresh shoe.
  game.registry.set('coachOptions', { ...options, seed: query.has('seed') ? options.seed : (Date.now() >>> 0) });
  // Heat Check deals today's shoe (local date, read when the scene starts). ?day=YYYY-MM-DD fixes it for
  // tests and screenshots.
  game.registry.set('heatOptions', { day: parseDayKey(query.get('day')), still: options.still });
  const seed = query.has('seed') ? options.seed : (Date.now() >>> 0);
  game.registry.set('pitOptions', { ...options, seed });
  // Climb meta-unlocks persist in localStorage (S8 can swap in Capacitor Preferences); loadMeta and
  // saveMeta swallow a store that refuses, as private browsing can.
  const store: KeyValueStore = {
    getItem: (key) => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
  };
  game.registry.set('climbOptions', { ...options, seed, store } satisfies ClimbOptions);
  // ?mode=heat | pit | climb opens that mode; the Climb starts in the Comp Shop.
  const first = { heat: 'HeatCheck', pit: 'RegularsPit', climb: 'CompShop' }[query.get('mode') ?? ''] ?? 'CoachTable';
  game.scene.add('CoachTable', CoachTableScene, first === 'CoachTable');
  game.scene.add('HeatCheck', HeatCheckScene, first === 'HeatCheck');
  game.scene.add('RegularsPit', RegularsPitScene, first === 'RegularsPit');
  game.scene.add('Climb', ClimbScene, false);
  game.scene.add('CompShop', CompShopScene, first === 'CompShop');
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
