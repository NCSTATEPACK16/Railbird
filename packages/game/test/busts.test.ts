// The character sprite busts: which atlas frame each state shows, and which state the table puts them in.
import { describe, expect, it } from 'vitest';
import { deckWithout, parseCards, type Card } from '@railbird/core';
import { decision } from '../src/coach/session';
import { newPit, pitAdvance, pitDecide, startPitHand, type Pit, type Seat } from '../src/pit/pit';
import {
  bustAtlas,
  bustFrame,
  DEALER_POSES,
  dealerPoseFor,
  hasSpriteBust,
  REGULAR_POSES,
  regularPose,
  SPRITE_BUSTS,
} from '../src/art/busts';
import DOLLY from '../public/assets/dolly.json';
import DEALER_ALT from '../public/assets/dealer_alt.json';
import FRANK from '../public/assets/frank.json';
import TRIXIE from '../public/assets/trixie.json';

const ATLASES = { dolly: DOLLY, dealer_alt: DEALER_ALT, frank: FRANK, trixie: TRIXIE } as const;

describe('sprite bust atlases', () => {
  it('every pose names a 96×96 frame that the packed atlas has, in sheet order', () => {
    for (const [who, poses] of Object.entries(SPRITE_BUSTS) as [keyof typeof ATLASES, readonly string[]][]) {
      const frames = ATLASES[who].frames as Record<string, { sourceSize: { w: number; h: number } }>;
      expect(Object.keys(frames).length, who).toBe(poses.length);
      poses.forEach((pose, i) => {
        const name = bustFrame(who, pose as never);
        expect(name).toBe(`${who}_0${i + 1}`);
        expect(frames[name]?.sourceSize, `${who} ${pose}`).toEqual({ w: 96, h: 96 });
      });
    }
  });

  it('dealers have the five dealer poses, regulars the four table poses', () => {
    expect(SPRITE_BUSTS.dolly).toEqual(DEALER_POSES);
    expect(SPRITE_BUSTS.dealer_alt).toEqual(DEALER_POSES);
    expect(DEALER_POSES).toEqual(['idle', 'deal', 'flip', 'push', 'clap']);
    expect(SPRITE_BUSTS.frank).toEqual(REGULAR_POSES);
    expect(SPRITE_BUSTS.trixie).toEqual(REGULAR_POSES);
    expect(REGULAR_POSES).toEqual(['idle', 'action', 'win', 'loss']);
  });

  it('the atlas paths are relative to the page (the build uses base ./)', () => {
    expect(bustAtlas('frank')).toEqual({ key: 'bust-frank', png: 'assets/frank.png', json: 'assets/frank.json' });
  });

  it('Nora and Artie keep their drawn placeholders until their sheets land', () => {
    expect(hasSpriteBust('frank')).toBe(true);
    expect(hasSpriteBust('trixie')).toBe(true);
    expect(hasSpriteBust('nora')).toBe(false);
    expect(hasSpriteBust('artie')).toBe(false);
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
