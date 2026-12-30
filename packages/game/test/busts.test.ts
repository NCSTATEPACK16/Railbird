// The character sprite busts: which atlas frame each state shows, and which state the table puts them in.
import { describe, expect, it } from 'vitest';
import { deckWithout, parseCards, type Card } from '@railbird/core';
import { decision } from '../src/coach/session';
import { newPit, pitAdvance, pitDecide, startPitHand, type Pit, type Seat } from '../src/pit/pit';
import {
  animatedPose,
  bustAtlas,
  bustFrame,
  isAnimatedBust,
  DEALER_POSES,
  dealerPoseFor,
  hasSpriteBust,
  REGULAR_POSES,
  regularPose,
  SPRITE_BUSTS,
} from '../src/art/busts';
import DOLLY from '../public/assets/dolly.json';
import DEALER_ALT from '../public/assets/dealer_alt.json';
import ARTIE from '../public/assets/artie.json';
import FRANK from '../public/assets/frank.json';
import NORA from '../public/assets/nora.json';
import TRIXIE from '../public/assets/trixie.json';
import LOU from '../public/assets/lou.json';
import MAYA from '../public/assets/maya.json';
import TOMMY from '../public/assets/tommy.json';

const STILL_ATLASES = { dealer_alt: DEALER_ALT } as const;
const ANIMATED_ATLASES = {
  dolly: DOLLY,
  artie: ARTIE,
  frank: FRANK,
  nora: NORA,
  trixie: TRIXIE,
  lou: LOU,
  maya: MAYA,
  tommy: TOMMY,
} as const;

describe('sprite bust atlases', () => {
  it('all 8 active characters are animated; dealer_alt stays a still sheet', () => {
    expect(Object.keys(SPRITE_BUSTS).filter((w) => isAnimatedBust(w as never))).toEqual([
      'dolly',
      'artie',
      'frank',
      'nora',
      'trixie',
      'lou',
      'maya',
      'tommy',
    ]);
  });

  it('every still pose names a 96×96 frame that the packed atlas has, in sheet order', () => {
    for (const [who, poses] of Object.entries(SPRITE_BUSTS).filter(([w]) => !isAnimatedBust(w as never)) as [
      keyof typeof STILL_ATLASES,
      readonly string[],
    ][]) {
      const frames = STILL_ATLASES[who].frames as Record<string, { sourceSize: { w: number; h: number } }>;
      expect(Object.keys(frames).length, who).toBe(poses.length);
      poses.forEach((pose, i) => {
        const name = bustFrame(who, pose as never);
        expect(name).toBe(`${who}_0${i + 1}`);
        expect(frames[name]?.sourceSize, `${who} ${pose}`).toEqual({ w: 96, h: 96 });
      });
    }
  });

  it('every animated v2 bust has valid 96×96 frames with durations and a tag for every pose', () => {
    for (const [who, sheet] of Object.entries(ANIMATED_ATLASES)) {
      const poses = SPRITE_BUSTS[who as keyof typeof SPRITE_BUSTS];
      expect(sheet.meta.frameTags.map((t) => t.name).sort(), who).toEqual([...poses].sort());
      for (const f of Object.values(sheet.frames)) {
        expect(f.sourceSize, who).toEqual({ w: 96, h: 96 });
        expect(f.duration, who).toBeGreaterThan(0);
      }
    }
  });

  it('dealers have the five dealer poses, regulars the four table poses', () => {
    expect(SPRITE_BUSTS.dolly).toEqual(DEALER_POSES);
    expect(SPRITE_BUSTS.dealer_alt).toEqual(DEALER_POSES);
    expect(DEALER_POSES).toEqual(['idle', 'deal', 'flip', 'push', 'clap']);
    expect(SPRITE_BUSTS.frank).toEqual(REGULAR_POSES);
    expect(SPRITE_BUSTS.nora).toEqual(REGULAR_POSES);
    expect(SPRITE_BUSTS.trixie).toEqual(REGULAR_POSES);
    expect(REGULAR_POSES).toEqual(['idle', 'action', 'win', 'loss']);
  });

  it('the atlas paths are relative to the page (the build uses base ./)', () => {
    expect(bustAtlas('frank')).toEqual({ key: 'bust-frank', png: 'assets/frank.png', json: 'assets/frank.json' });
  });

  it('Nora, Artie, and all new regulars now ship real sprite sheets', () => {
    expect(hasSpriteBust('frank')).toBe(true);
    expect(hasSpriteBust('trixie')).toBe(true);
    expect(hasSpriteBust('nora')).toBe(true);
    expect(hasSpriteBust('artie')).toBe(true);
    expect(hasSpriteBust('lou')).toBe(true);
    expect(hasSpriteBust('maya')).toBe(true);
    expect(hasSpriteBust('tommy')).toBe(true);
  });
});

describe("Dolly's animated sheet (art/src/dolly.aseprite)", () => {
  const frames = DOLLY.frames as Record<string, { duration: number; sourceSize: { w: number; h: number } }>;
  const tags = DOLLY.meta.frameTags;
  const tag = (name: string) => tags.find((t) => t.name === name)!;
  const ms = (name: string) => Array.from({ length: tag(name).to - tag(name).from + 1 }, (_, i) => frames[String(tag(name).from + i)]!.duration);

  it('frames are named by index, every one 96×96 with a duration', () => {
    expect(Object.keys(frames)).toEqual(Object.keys(frames).map((_, i) => String(i)));
    for (const f of Object.values(frames)) {
      expect(f.sourceSize).toEqual({ w: 96, h: 96 });
      expect(f.duration).toBeGreaterThan(0);
    }
  });

  it('has exactly one tag per dealer pose, covering every frame once', () => {
    expect(tags.map((t) => t.name).sort()).toEqual([...DEALER_POSES].sort());
    const covered = tags.flatMap((t) => Array.from({ length: t.to - t.from + 1 }, (_, i) => t.from + i)).sort((a, b) => a - b);
    expect(covered).toEqual(Object.keys(frames).map(Number));
  });

  it('idle loops for a few seconds with a quick blink; clap bounces; deal, flip and push hold one frame', () => {
    const idle = ms('idle');
    expect(idle.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(3000);
    expect(idle.filter((d) => d <= 150)).toHaveLength(2); // the two blink frames
    expect(animatedPose(DOLLY, 'dolly', 'idle')).toEqual({ rest: String(tag('idle').from), loops: true });
    expect(animatedPose(DOLLY, 'dolly', 'clap').loops).toBe(true);
    for (const p of ['deal', 'flip', 'push']) expect(animatedPose(DOLLY, 'dolly', p)).toEqual({ rest: String(tag(p).from), loops: false });
  });

  it('a pose with no tag is an error, not a blank frame', () => {
    expect(() => animatedPose(DOLLY, 'dolly', 'wave')).toThrow('dolly has no "wave" tag');
  });
});

describe('dealer pose after the hand', () => {
  it('claps when the player comes out ahead, pushes chips when the house wins, idles on a push', () => {
    expect(dealerPoseFor(40)).toBe('clap');
    expect(dealerPoseFor(-20)).toBe('push');
    expect(dealerPoseFor(0)).toBe('idle');
  });
});

describe('regular poses through a Pit hand', () => {
  /** Player, dealer, board, then Frank, Nora and Trixie, then the rest. */
  const deckOf = (text: string): Card[] => {
    const top = parseCards(text);
    return [...top, ...deckWithout(top)];
  };
  // Frank 4x (any ace) and wins with aces; Nora checks then folds; Trixie 4x (pair of fives) and loses to the dealer's.
  const HAND = deckOf('As Kd  Qc Qd  9h 4s 2c 7d 3h  Ac Ad  Tc 6d  5s 5h');
  const pose = (p: Pit, i: number) => regularPose(p.seats[i]!, p.session.hand?.phase ?? 'BET');
  const runOut = (p: Pit) => {
    while (!decision(p.session) && p.session.hand && p.session.hand.phase !== 'SETTLE') p = pitAdvance(p);
    return p;
  };

  it('idle before the deal, action once a bet shows, then win or loss at the settle', () => {
    let p = newPit({ seed: 1, deck: () => HAND });
    expect([0, 1, 2].map((i) => pose(p, i))).toEqual(['idle', 'idle', 'idle']);
    p = startPitHand(p, { trips: false });
    expect([0, 1, 2].map((i) => pose(p, i))).toEqual(['idle', 'idle', 'idle']); // nobody's call shows yet
    p = runOut(pitDecide(p, 'check').pit);
    expect(p.session.hand!.phase).toBe('FLOP');
    expect([0, 1, 2].map((i) => pose(p, i))).toEqual(['action', 'idle', 'action']); // Frank and Trixie bet 4x
    p = runOut(pitDecide(p, 'check').pit);
    p = runOut(pitDecide(p, 'fold').pit);
    expect(p.session.hand!.phase).toBe('SETTLE');
    const nets = p.seats.map((s) => s.result!.net);
    expect(nets[0]).toBeGreaterThan(0);
    expect(nets[1]).toBeLessThan(0);
    expect(nets[2]).toBeLessThan(0);
    expect([0, 1, 2].map((i) => pose(p, i))).toEqual(['win', 'loss', 'loss']);
  });

  it('a regular sitting out, or pushing, stays idle', () => {
    const out: Seat = { id: 'frank', bank: 0, history: [0], hole: null, play: null, result: null };
    expect(regularPose(out, 'RIVER')).toBe('idle');
  });
});
