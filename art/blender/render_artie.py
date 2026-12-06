"""Pilot C: render the low-poly 3D Artie trial to 96x96 art-pixel bust frames.

Run inside Blender with artie_trial.blend open (Scripting -> Run Script), or:
    blender -b art/blender/artie_trial.blend --python art/blender/render_artie.py

The bust is rigid parts bone-parented to ArtieRig (spine, neck, head, both arms). Three short
motions are keyed on the timeline: idle bob (frames 1-4), nod (11-14) and point down-right (21-24).
ArtieCam is a fixed orthographic front camera; one art pixel is 1/96 of its 1.0 m frame, and the
rail line (the bust's bottom row) is z = 0. Materials are toon ramps of palette colours.

Each frame renders at SS x, is reduced to 96x96 with render_props.downsample (commonest colour per
block), despeckled and given a 1 px ink outline, then written to art/raw/g3d-artie/ at SS x nearest.
That folder has no manifest entry, so art:ingest skips it: this is a trial, not a shipped asset.
Palette-lock it with the pipeline's quantize (see the pilot notes) into art/clean/g3d-artie/.
"""
import os
import shutil
import sys
import tempfile

import bpy

HERE = os.path.dirname(bpy.data.filepath) if bpy.data.filepath else os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import render_props as rp  # noqa: E402  (same folder; shares the pixel steps)

OUT = os.path.join(rp.REPO, "art", "raw", "g3d-artie")
N = 96
MOTIONS = {"idle": (1, 2, 3, 4), "nod": (11, 12, 13, 14), "point": (21, 22, 23, 24)}


def main():
    scene = bpy.context.scene
    r = scene.render
    saved = {k: getattr(r, k) for k in ("resolution_x", "resolution_y", "resolution_percentage",
                                        "film_transparent", "filter_size", "filepath")}
    saved_taa, saved_frame = scene.eevee.taa_render_samples, scene.frame_current
    saved_view = (scene.view_settings.view_transform, scene.view_settings.look)
    tmp = tempfile.mkdtemp(prefix="rb-artie-")
    os.makedirs(OUT, exist_ok=True)
    written = []
    try:
        r.resolution_x = r.resolution_y = N * rp.SS
        r.resolution_percentage = 100
        r.film_transparent = True
        r.filter_size = 0.0
        scene.eevee.taa_render_samples = 1
        scene.view_settings.view_transform, scene.view_settings.look = "Standard", "None"
        for motion, frames in MOTIONS.items():
            for i, f in enumerate(frames):
                scene.frame_set(f)
                px = rp.render_rgba(scene, os.path.join(tmp, f"{motion}_{i}.png"))
                art = rp.outline(rp.despeckle(rp.downsample(px)))
                name = f"artie3d_{motion}_{i + 1}.png"
                rp.write_png(os.path.join(OUT, name), art, scale=rp.SS)
                written.append(name)
    finally:
        for k, v in saved.items():
            setattr(r, k, v)
        scene.eevee.taa_render_samples = saved_taa
        scene.view_settings.view_transform, scene.view_settings.look = saved_view
        scene.frame_set(saved_frame)
        shutil.rmtree(tmp, ignore_errors=True)
    print(written)
    return written


if __name__ == "__main__":
    main()
