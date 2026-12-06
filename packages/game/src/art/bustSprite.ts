// Shows a character bust in a scene. Still sheets swap frames; animated busts (an Aseprite master, see
// busts.ts) play their pose's tag, looping the multi-frame ones, or rest on its first frame when `animate`
// is off (reduce motion, or a still scene).
import Phaser from 'phaser';
import { animatedPose, bustAtlas, bustFrame, isAnimatedBust, type AsepriteSheet, type SpriteBust } from './busts';

/** Queue a bust's sheet once per game. Animated sheets go through the Aseprite loader, which keeps the JSON. */
export function loadBust(scene: Phaser.Scene, who: SpriteBust): void {
  const a = bustAtlas(who);
  if (scene.textures.exists(a.key)) return;
  if (isAnimatedBust(who)) scene.load.aseprite(a.key, a.png, a.json);
  else scene.load.atlas(a.key, a.png, a.json);
}

/** A bust at (x, y), top-left origin, showing `pose`. Its pose tags become the sprite's own animations. */
export function addBust(scene: Phaser.Scene, x: number, y: number, who: SpriteBust, pose: string, animate: boolean): Phaser.GameObjects.Sprite {
  const sprite = scene.add.sprite(x, y, bustAtlas(who).key).setOrigin(0, 0);
  // Sprite-local, so the plain tag names (idle, deal…) can't clash with another character's.
  if (isAnimatedBust(who)) scene.anims.createFromAseprite(bustAtlas(who).key, undefined, sprite);
  setBustPose(sprite, who, pose, animate);
  return sprite;
}

/** Show `pose`. A looping pose that is already playing carries on rather than restarting. */
export function setBustPose(sprite: Phaser.GameObjects.Sprite, who: SpriteBust, pose: string, animate: boolean): void {
  if (!isAnimatedBust(who)) {
    sprite.setFrame(bustFrame(who, pose as never));
    return;
  }
  const sheet = sprite.scene.cache.json.get(bustAtlas(who).key) as AsepriteSheet;
  const { rest, loops } = animatedPose(sheet, who, pose);
  if (animate) {
    sprite.play({ key: pose, repeat: loops ? -1 : 0 }, true);
  } else {
    sprite.stop();
    sprite.setFrame(rest);
  }
}
