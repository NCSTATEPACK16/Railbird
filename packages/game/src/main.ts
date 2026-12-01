import Phaser from 'phaser';
import { CardLabScene, type LabOptions } from './scenes/CardLabScene';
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

function labOptions(): LabOptions {
  const q = new URLSearchParams(window.location.search);
  const seed = Number.parseInt(q.get('seed') ?? '', 10);
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  return { seed: Number.isFinite(seed) ? seed : 20261130, still: reduced || q.has('still') };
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
game.registry.set('labOptions', labOptions());
game.scene.add('CardLab', CardLabScene, true);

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
