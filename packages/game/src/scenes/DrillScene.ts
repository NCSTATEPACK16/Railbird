// Shared base for the drill screens: the menu backdrop and buttons (MenuScene), face-up cards drawn from the
// card textures, the seeded RNG (?seed fixes the draws) and the saved drill stats.
import { cardToString, FULL_DECK, mulberry32, type Card, type Rng } from '@railbird/core';
import type Phaser from 'phaser';
import { CARD_H, CARD_W } from '../cards/cardArt';
import { ensureCardTextures, faceKey, SHADOW_KEY } from '../cards/textures';
import { loadDrills, saveDrills, type DrillStats } from '../save/drills';
import { UI } from '../ui/colours';
import { appStore } from './app';
import { MenuScene } from './MenuScene';

const CARD_GAP = 4;

export abstract class DrillScene extends MenuScene {
  private cardImages: Phaser.GameObjects.Image[] = [];
  /** Draws for this visit; a fresh stream every visit unless ?seed fixes it. */
  protected rng!: Rng;

  override create(): void {
    this.cardImages = [];
    const seed = (this.registry.get('coachOptions') as { seed: number } | undefined)?.seed ?? 1;
    const visits = ((this.registry.get('drillVisits') as number | undefined) ?? 0) + 1;
    this.registry.set('drillVisits', visits);
    this.rng = mulberry32((seed + visits * 7919) >>> 0);
    ensureCardTextures(this, FULL_DECK);
    super.create();
  }

  /** A row of face-up cards, centred on x, top at y. */
  protected cardRow(cards: readonly Card[], centreX: number, y: number): void {
    const total = cards.length * CARD_W + (cards.length - 1) * CARD_GAP;
    const left = Math.round(centreX - total / 2);
    cards.forEach((c, i) => {
      const x = left + i * (CARD_W + CARD_GAP);
      this.cardImages.push(this.add.image(x + 2, y + 2, SHADOW_KEY).setOrigin(0, 0).setAlpha(0.35));
      this.cardImages.push(this.add.image(x, y, faceKey(c)).setOrigin(0, 0));
    });
  }

  /** Lines centred one by one on the core (MenuScene.centredText centres the block, not each line). */
  protected centredLines(lines: readonly string[], y: number, colour: string, shadow = true): void {
    lines.forEach((l, i) => this.centredText([l], y + i * 9, colour, 1, shadow ? UI.shadow : undefined));
  }

  protected clearCards(): void {
    for (const im of this.cardImages) im.destroy();
    this.cardImages = [];
  }

  protected stats(): DrillStats {
    return loadDrills(appStore(this));
  }

  protected saveStats(patch: (d: DrillStats) => DrillStats): DrillStats {
    const next = patch(this.stats());
    saveDrills(appStore(this), next);
    return next;
  }
}

export const cardNames = (cards: readonly Card[]): string[] => cards.map(cardToString);
export const CARD_SIZE = { w: CARD_W, h: CARD_H } as const;
