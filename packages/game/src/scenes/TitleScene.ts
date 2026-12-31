// The Title: the game's name (one constant, src/gameTitle.ts), the saved progress, and the way into every mode.
// Upgraded with a 6-frame animated late-night lounge parlor backdrop, shimmering 3D brass RAILBIRD marquee,
// and animated Dolly & Artie busts welcoming the player at the mahogany rail.
import { addBust, loadBust } from '../art/bustSprite';
import type { ClimbRun } from '../climb/climb';
import { GAME_TITLE, TITLE_LINES } from '../gameTitle';
import { loadProfile } from '../save/profile';
import { UI } from '../ui/colours';
import { CENTRE_X, TITLE_MENU, titleSlots, type TitleTarget } from '../ui/menuLayout';
import { appSettings, appStore } from './app';
import { MenuScene } from './MenuScene';
import { sceneFor } from './modes';

const NAME_SCALE = 5;
const LOUNGE_FRAMES = ['title-bg-0', 'title-bg-1', 'title-bg-2', 'title-bg-3', 'title-bg-4', 'title-bg-5'] as const;

export class TitleScene extends MenuScene {
  constructor() {
    super('Title');
  }

  preload(): void {
    LOUNGE_FRAMES.forEach((key, i) => {
      if (!this.textures.exists(key)) {
        this.load.image(key, `assets/menus/title_lounge_0${i}.png`);
      }
    });
    if (!this.textures.exists('title-marquee')) {
      this.load.spritesheet('title-marquee', 'assets/menus/title_marquee.png', { frameWidth: 360, frameHeight: 64 });
    }
    loadBust(this, 'dolly');
    loadBust(this, 'artie');
  }

  protected override addBackdrop(): void {
    if (!this.textures.exists(LOUNGE_FRAMES[0])) {
      super.addBackdrop();
      return;
    }
    const bg = this.add.image(0, 0, LOUNGE_FRAMES[0]).setOrigin(0, 0);
    const animate = !appSettings(this).reduceMotion;
    if (animate) {
      let frameIdx = 0;
      const timer = this.time.addEvent({
        delay: 280,
        loop: true,
        callback: () => {
          frameIdx = (frameIdx + 1) % LOUNGE_FRAMES.length;
          const nextKey = LOUNGE_FRAMES[frameIdx]!;
          if (this.textures.exists(nextKey)) bg.setTexture(nextKey);
        },
      });
      this.events.once('shutdown', () => timer.remove(false));
    }
  }

  protected layout(labels: string[]) {
    return titleSlots(labels);
  }

  protected build(): void {
    const animate = !appSettings(this).reduceMotion;

    // Shimmering 3D brass RAILBIRD marquee (falls back to pixel title text if unavailable)
    if (this.textures.exists('title-marquee')) {
      if (!this.anims.exists('title-marquee-shimmer')) {
        this.anims.create({
          key: 'title-marquee-shimmer',
          frames: this.anims.generateFrameNumbers('title-marquee', { start: 0, end: 5 }),
          frameRate: 4,
          repeat: -1,
          repeatDelay: 1800,
        });
      }
      const marquee = this.add.sprite(CENTRE_X, 42, 'title-marquee', 0).setOrigin(0.5, 0.5);
      if (animate) marquee.play('title-marquee-shimmer');
    } else {
      this.centredText([GAME_TITLE], 30, UI.title, NAME_SCALE, UI.shadow);
    }

    this.centredText([TITLE_LINES.subtitle], 76, UI.label, 1, UI.shadow);
    const p = loadProfile(appStore(this));
    this.centredText([`PRACTICE CHIPS ${p.chips}   BEST STREAK ${p.bestStreak}`], 93, UI.muted, 1, UI.shadow);
    this.centredText([TITLE_LINES.footer], 338, UI.muted, 1, UI.shadow);

    // Animated Dolly (left) and Artie (right) welcoming the player behind the mahogany rail
    if (this.textures.exists('bust-dolly')) {
      addBust(this, 168, 256, 'dolly', 'idle', animate);
    }
    if (this.textures.exists('bust-artie')) {
      addBust(this, 696, 256, 'artie', 'idle', animate);
    }

    this.setButtons(TITLE_MENU.map((m, i) => ({ label: m.label, primary: i === 0, act: () => this.go(m.target) })));
  }

  private go(target: TitleTarget): void {
    if (target === 'Climb') this.scene.start(sceneFor('Climb', this.registry.get('climbRun') as ClimbRun | undefined));
    else if (target === 'Drills') this.scene.start('Drills', { from: 'Title' });
    else this.scene.start(target);
  }
}
