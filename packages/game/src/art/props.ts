// v2 table props rendered from the S3b Blender scene (art/blender/render_props.py). Each prop is drawn
// from the locked table camera, so it sits where art/blender/props.json says, on the table's pixel grid.
import propsJson from '../../../../art/blender/props.json' with { type: 'json' };
import type { Rect } from '../view/scaling';

export type PropName = keyof typeof propsJson.props;

export interface PropPlacement extends Rect {
  frames: number;
}

/** Top-left and size of the prop's frame in the 960×360 table frame. */
export function propPlacement(name: PropName): PropPlacement {
  return propsJson.props[name];
}

export function propAtlas(name: PropName): { key: string; png: string; json: string } {
  return { key: `prop-${name}`, png: `assets/${name}.png`, json: `assets/${name}.json` };
}

/** Frame names in the packed atlas: `<name>_0` is the rest pose, `<name>_1…` the glint sweep. */
export function propFrames(name: PropName): string[] {
  return Array.from({ length: propPlacement(name).frames }, (_, i) => `${name}_${i}`);
}

/** One glint: sweep across the gold, then settle back on the rest pose. */
export function glintSequence(name: PropName): string[] {
  const [rest, ...sweep] = propFrames(name);
  return [...sweep, rest!];
}
