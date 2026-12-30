// Character sprite busts (96×96, packed by art:pack into public/assets/<who>.png + .json). Pure: which
// frame or tag each pose is, and which pose the table puts a character in (bustSprite.ts shows them).
// Nora (sheet needs a redo) and Artie (sheet not in yet) keep their drawn placeholders (src/table/coachArt.ts).
import type { Phase } from '@railbird/core';
import type { Seat } from '../pit/pit';

/** The dealer sheet's five cells, in order. */
export const DEALER_POSES = ['idle', 'deal', 'flip', 'push', 'clap'] as const;
/** A regular's sheet's four cells, in order. */
export const REGULAR_POSES = ['idle', 'action', 'win', 'loss'] as const;
/** Coach Artie's four poses, in order. */
export const COACH_POSES = ['idle', 'advise', 'nod', 'wince'] as const;

export type DealerPose = (typeof DEALER_POSES)[number];
export type RegularPose = (typeof REGULAR_POSES)[number];
export type CoachPose = (typeof COACH_POSES)[number];

/** Every character with a packed sheet. */
export const SPRITE_BUSTS = {
  dolly: DEALER_POSES,
  dealer_alt: DEALER_POSES,
  artie: COACH_POSES,
  frank: REGULAR_POSES,
  nora: REGULAR_POSES,
  trixie: REGULAR_POSES,
  lou: REGULAR_POSES,
  maya: REGULAR_POSES,
  tommy: REGULAR_POSES,
} as const;

export type SpriteBust = keyof typeof SPRITE_BUSTS;
type PoseOf<W extends SpriteBust> = (typeof SPRITE_BUSTS)[W][number];

export const hasSpriteBust = (who: string): who is SpriteBust => Object.hasOwn(SPRITE_BUSTS, who);

/**
 * Busts packed as Aseprite JSON-hash animated atlases: frames are named by index ("0", "1"…) and
 * each pose is a tag of one or more frames.
 */
export const ANIMATED_BUSTS = ['dolly', 'artie', 'frank', 'nora', 'trixie', 'lou', 'maya', 'tommy'] as const;
export type AnimatedBust = (typeof ANIMATED_BUSTS)[number];
export type StillBust = Exclude<SpriteBust, AnimatedBust>;

export const isAnimatedBust = (who: SpriteBust): who is AnimatedBust => (ANIMATED_BUSTS as readonly string[]).includes(who);

/** A still sheet's frame name: art:pack names frames after the clean files, `<who>_01`… in sheet order. */
export function bustFrame<W extends StillBust>(who: W, pose: PoseOf<W>): string {
  const i = (SPRITE_BUSTS[who] as readonly string[]).indexOf(pose);
  if (i < 0) throw new Error(`${who} has no ${pose} pose`);
  return `${who}_${String(i + 1).padStart(2, '0')}`;
}

/** The parts of an `aseprite --format json-hash --list-tags` export that the game reads. */
export type AsepriteSheet = {
  frames: Record<string, { duration?: number }>;
  meta: { frameTags?: { name: string; from: number; to: number }[] };
};

/**
 * A pose of an animated bust: the frame it rests on (its tag's first frame, shown alone under reduce
 * motion) and whether it loops (a tag of more than one frame). Throws if the sheet has no tag for the pose.
 */
export function animatedPose(sheet: AsepriteSheet, who: AnimatedBust, pose: string): { rest: string; loops: boolean } {
  const tag = sheet.meta.frameTags?.find((t) => t.name === pose);
  if (!tag) throw new Error(`${who} has no "${pose}" tag`);
  return { rest: String(tag.from), loops: tag.to > tag.from };
}

/** Texture key and asset paths (relative to the page; Vite copies public/ to the build root). */
export function bustAtlas(who: SpriteBust): { key: string; png: string; json: string } {
  return { key: `bust-${who}`, png: `assets/${who}.png`, json: `assets/${who}.json` };
}

/** After the settle: clap for the player's win, push chips in when the house wins, idle on a push. */
export function dealerPoseFor(playerNet: number): DealerPose {
  return playerNet > 0 ? 'clap' : playerNet < 0 ? 'push' : 'idle';
}

/**
 * A regular's pose at this point of the hand: idle until a bet of theirs shows (the same moments seatTag
 * reveals it), action while it rides, then win or loss once the hand settles. A fold shows as a loss.
 */
export function regularPose(seat: Seat, phase: Phase): RegularPose {
  const play = seat.play;
  if (!play) return 'idle';
  if (seat.result) return seat.result.net > 0 ? 'win' : seat.result.net < 0 ? 'loss' : 'idle';
  if (phase === 'FLOP') return play.preflop === 'bet4x' ? 'action' : 'idle';
  if (phase === 'RIVER') return play.preflop === 'bet4x' || play.flop === 'bet2x' ? 'action' : 'idle';
  if (phase === 'SHOWDOWN' || phase === 'SETTLE') return play.play === 'fold' ? 'loss' : 'action';
  return 'idle';
}
