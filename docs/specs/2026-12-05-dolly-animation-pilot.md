# Dolly animation pilot spec: a scripted Aseprite master

**Goal.** Prove the 96×96 busts can be animated by scripting Aseprite (compiled locally for personal use, never
committed or shipped). Dolly is the pilot. Frank, Trixie and the alternate dealer stay still sheets.
Calls made here that the brief doesn't settle are marked *(Claude's call)*.

## The master
- `art/src/dolly.aseprite` is built by `packages/tools/art/aseprite/dolly-master.lua` from
  `art/clean/dolly/dolly_01..05.png`, in pose order. The script stops on any pixel off the 31-colour palette or
  with partial alpha.
- **Frame-4 fix.** The push pose's open smile was a flat 6-px white bar over a speckle of two near-blacks. The
  end teeth go grey, there is one dark under the teeth, the corners are softened, and the rust lower lip stays.
- **In-betweens** are pixel edits of the key poses, not new drawings:
  - breathing bob: the whole bust 1 px lower; the bottom row stays on the rail line;
  - a two-frame blink over idle: lids half down, then shut;
  - clap: the clap pose and its bob, for a small bounce *(Claude's call)*.
- **Tags** are the pose names in `busts.ts`: `idle` (rest 1.2 s, breathe 0.8 s, rest, breathe, blink 60 + 120 ms,
  about 4.2 s a loop), `clap` (2 × 200 ms), and one frame each for `deal`, `flip` and `push`.

## Packing
`art:pack` already exports `.aseprite` masters with `--filename-format {frame} --list-tags`. Dolly's manifest
entry goes from 5 to 11 frames.

## In the game
- `busts.ts` (pure) lists `ANIMATED_BUSTS = ['dolly']`. `bustFrame` is for still sheets only.
  `animatedPose(sheet, who, pose)` gives the frame a pose rests on and whether it loops.
- `bustSprite.ts` loads animated sheets with `load.aseprite` and still ones with `load.atlas`. It makes the tags
  sprite-local animations, so plain pose names can't clash between characters *(Claude's call: no prefix)*.
  It shows a pose by playing its tag (looping a multi-frame tag, carrying on if already playing) or by setting
  the frame.
- **Reduce motion** and `?still`: no loops; a pose rests on its tag's first frame.

## Tests
- Unit: Dolly's packed JSON has one tag per dealer pose covering every frame once, 96×96 frames with durations,
  an idle loop of at least 3 s with two short blink frames, and a clap loop. A missing tag throws.
- e2e: Dolly's idle plays with full motion and holds still under reduce motion (`dealerAnimating` on the hook).
