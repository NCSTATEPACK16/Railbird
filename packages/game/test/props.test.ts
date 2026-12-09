import { describe, expect, it } from 'vitest';
import { glintSequence, propAtlas, propFrames, propPlacement } from '../src/art/props';
import { SPOTS } from '../src/view/spots';
import watchAtlas from '../public/assets/prop_watch.json' with { type: 'json' };

describe('Blender table props', () => {
  it('names the packed atlas', () => {
    expect(propAtlas('prop_watch')).toEqual({
      key: 'prop-prop_watch', png: 'assets/prop_watch.png', json: 'assets/prop_watch.json',
    });
  });

  it('places the watch from props.json, at the packed frame size, inside the 640 core', () => {
    const p = propPlacement('prop_watch');
    const frames = watchAtlas.frames;
    expect(Object.keys(frames).sort()).toEqual(propFrames('prop_watch'));
    for (const f of Object.values(frames)) expect(f.frame).toMatchObject({ w: p.w, h: p.h });
    expect(p.x).toBeGreaterThanOrEqual(160);
    expect(p.x + p.w).toBeLessThanOrEqual(800);
    expect(p.y + p.h).toBeLessThanOrEqual(360);
  });

  it('sweeps the glint and ends on the rest pose', () => {
    expect(glintSequence('prop_watch')).toEqual([
      'prop_watch_1', 'prop_watch_2', 'prop_watch_3', 'prop_watch_4', 'prop_watch_0',
    ]);
  });

  it('keeps the watch off the betting spots', () => {
    const p = propPlacement('prop_watch');
    for (const s of Object.values(SPOTS.spots)) {
      const apart = p.x >= s.cx + s.rx || p.x + p.w <= s.cx - s.rx || p.y >= s.cy + s.ry || p.y + p.h <= s.cy - s.ry;
      expect(apart).toBe(true);
    }
  });
});
