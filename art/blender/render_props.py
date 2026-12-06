"""Render the v2 table props from the locked S3b camera onto the table's art-pixel grid.

Run inside Blender with table.blend open:
    Scripting workspace -> open this file -> Run Script
or from a shell:
    blender -b art/blender/table.blend --python art/blender/render_props.py

Each prop lives in its own collection P_<prop> (render_layers.py never shows P_ collections, and
this script never shows L_ ones). The camera, resolution and the L_ layers are not changed.

Pipeline per prop:
1. EEVEE at SS x the 960x360 table frame (render border around the prop), no anti-aliasing, with
   toon materials whose colour ramps already hold palette colours (see the M_prop_* materials).
   The gold material sweeps a glint band; the band position is the view-layer property 'glint_u'.
2. Each SS x SS block becomes one art pixel: opaque if most of the block is, coloured by the
   block's most common colour. So the prop lands on the same pixel grid as the table renders.
   Lone pixels walled in by one other colour are then merged into it (ink details are kept).
3. The drop shadow (Prop_shadow, flat felt-dark) is rendered on its own and goes under the prop.
4. A 1 px ink outline (#191526) goes round the prop's silhouette (not round the shadow).
5. Frames (<asset>_0 rest, _1.. glint) are cropped to one shared box and written to art/raw/<asset>/ at SS x nearest-neighbour
   (a true pixel grid, so art:ingest snaps it exactly); props.json records where the box sits
   in the 960x360 frame.
Then:  pnpm art:ingest <asset> && pnpm art:pack <asset>
"""
import json
import os
import shutil
import tempfile

import bpy
import numpy as np

HERE = os.path.dirname(bpy.data.filepath) if bpy.data.filepath else os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, "..", ".."))
RAW = os.path.join(REPO, "art", "raw")
W, H = 960, 360
SS = 4  # supersampling factor; one art pixel = SS x SS render pixels
INK = (0x19, 0x15, 0x26)

PROPS = {
    # asset name: collection, shadow object, glint band positions (u = x - 0.6*y, world metres).
    # Frame 0 is the rest pose (band parked off the prop); frames 1.. are the glint sweep.
    "prop_watch": {
        "collection": "P_watch",
        "shadow": "Prop_shadow",
        "glint": [-1.0, 0.708, 0.726, 0.744, 0.762],
    },
}


def bbox_px(scene, objs, margin=3):
    """The objects' bounding box in 960x360 art pixels, padded by margin."""
    from bpy_extras.object_utils import world_to_camera_view
    from mathutils import Vector
    xs, ys = [], []
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in objs:
        ev = ob.evaluated_get(dg)
        for corner in ev.bound_box:
            v = world_to_camera_view(scene, scene.camera, ev.matrix_world @ Vector(corner))
            xs.append(v.x * W)
            ys.append((1 - v.y) * H)
    x0, x1 = max(0, int(min(xs)) - margin), min(W, int(max(xs)) + 1 + margin)
    y0, y1 = max(0, int(min(ys)) - margin), min(H, int(max(ys)) + 1 + margin)
    return x0, y0, x1, y1


class Saved:
    """Restores every render and layer setting this script touches."""

    def __init__(self, scene, view_layer):
        r = scene.render
        self.scene, self.vl = scene, view_layer
        self.render = {k: getattr(r, k) for k in (
            "engine", "resolution_x", "resolution_y", "resolution_percentage", "film_transparent",
            "use_border", "use_crop_to_border", "border_min_x", "border_max_x", "border_min_y",
            "border_max_y", "filter_size", "filepath")}
        self.view = (scene.view_settings.view_transform, scene.view_settings.look)
        self.taa = scene.eevee.taa_render_samples
        self.exclude = {lc.name: lc.exclude for lc in view_layer.layer_collection.children}
        self.glint = view_layer.get("glint_u")

    def restore(self):
        for k, v in self.render.items():
            setattr(self.scene.render, k, v)
        self.scene.view_settings.view_transform, self.scene.view_settings.look = self.view
        self.scene.eevee.taa_render_samples = self.taa
        for lc in self.vl.layer_collection.children:
            lc.exclude = self.exclude.get(lc.name, lc.exclude)
        # with no saved value, park the band off the prop (the rest pose)
        self.vl["glint_u"] = self.glint if self.glint is not None else -1.0


def render_rgba(scene, path):
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path, check_existing=False)
    try:
        w, h = img.size
        px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1]  # top row first
    finally:
        bpy.data.images.remove(img)
    return np.round(px * 255).astype(np.uint8)


def downsample(rgba):
    """SS x SS blocks -> one pixel: opaque if most of the block is, coloured by its commonest opaque colour."""
    h, w = rgba.shape[0] // SS, rgba.shape[1] // SS
    out = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        for x in range(w):
            block = rgba[y * SS:(y + 1) * SS, x * SS:(x + 1) * SS].reshape(-1, 4)
            solid = block[block[:, 3] >= 128]
            if len(solid) * 2 < SS * SS:
                continue
            keys, counts = np.unique(solid[:, :3], axis=0, return_counts=True)
            out[y, x, :3] = keys[np.argmax(counts)]
            out[y, x, 3] = 255
    return out


def despeckle(rgba):
    """An opaque pixel whose four neighbours are all one other opaque colour takes that colour.
    Ink pixels are kept: they are drawn details (watch hands), not render noise."""
    out = rgba.copy()
    h, w = rgba.shape[:2]
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            if rgba[y, x, 3] == 0 or tuple(rgba[y, x, :3]) == INK:
                continue
            n = [rgba[y - 1, x], rgba[y + 1, x], rgba[y, x - 1], rgba[y, x + 1]]
            if all(p[3] > 0 for p in n) and all((p[:3] == n[0][:3]).all() for p in n) \
                    and not (n[0][:3] == rgba[y, x, :3]).all():
                out[y, x] = n[0]
    return out


def outline(rgba):
    """1 px ink on every transparent pixel 4-touching the silhouette."""
    a = rgba[:, :, 3] > 0
    grow = np.zeros_like(a)
    grow[1:, :] |= a[:-1, :]
    grow[:-1, :] |= a[1:, :]
    grow[:, 1:] |= a[:, :-1]
    grow[:, :-1] |= a[:, 1:]
    ring = grow & ~a
    out = rgba.copy()
    out[ring, :3] = INK
    out[ring, 3] = 255
    return out


def over(top, under):
    out = under.copy()
    m = top[:, :, 3] > 0
    out[m] = top[m]
    return out


def write_png(path, rgba, scale=1):
    if scale > 1:
        rgba = rgba.repeat(scale, axis=0).repeat(scale, axis=1)
    h, w = rgba.shape[:2]
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=True)
    try:
        img.pixels[:] = (rgba[::-1].astype(np.float32) / 255).ravel()
        img.filepath_raw = path
        img.file_format = "PNG"
        img.save()
    finally:
        bpy.data.images.remove(img)


def render_prop(asset, spec, scene, vl, tmp):
    col = bpy.data.collections[spec["collection"]]
    shadow = bpy.data.objects[spec["shadow"]]
    meshes = [o for o in col.all_objects if o.type in {"MESH", "CURVE"}]
    x0, y0, x1, y1 = bbox_px(scene, meshes)
    # with the outline, the box needs one more pixel each side
    x0, y0, x1, y1 = max(0, x0 - 1), max(0, y0 - 1), min(W, x1 + 1), min(H, y1 + 1)

    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = W * SS, H * SS, 100
    r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_max_x = x0 / W, x1 / W
    r.border_min_y, r.border_max_y = 1 - y1 / H, 1 - y0 / H

    def crop(px):  # border renders can be off by a pixel; pad/crop to the exact box
        want_h, want_w = (y1 - y0) * SS, (x1 - x0) * SS
        out = np.zeros((want_h, want_w, 4), np.uint8)
        h, w = min(want_h, px.shape[0]), min(want_w, px.shape[1])
        out[:h, :w] = px[:h, :w]
        return out

    shadow.hide_render = False
    others = [o for o in meshes if o is not shadow]
    for o in others:
        o.hide_render = True
    try:
        shadow_px = downsample(crop(render_rgba(scene, os.path.join(tmp, "shadow.png"))))
    finally:
        for o in others:
            o.hide_render = False
    shadow.hide_render = True

    frames = []
    try:
        for i, u in enumerate(spec["glint"]):
            vl["glint_u"] = u
            prop = despeckle(downsample(crop(render_rgba(scene, os.path.join(tmp, f"glint_{i}.png")))))
            frames.append(over(outline(prop), shadow_px))
    finally:
        shadow.hide_render = False

    # one shared box for every frame
    alpha = np.any(np.stack([f[:, :, 3] for f in frames]), axis=0)
    ys, xs = np.nonzero(alpha)
    cy0, cy1, cx0, cx1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    out_dir = os.path.join(RAW, asset)
    os.makedirs(out_dir, exist_ok=True)
    for i, f in enumerate(frames):
        write_png(os.path.join(out_dir, f"{asset}_{i}.png"), f[cy0:cy1, cx0:cx1], scale=SS)
    return {"x": int(x0 + cx0), "y": int(y0 + cy0), "w": int(cx1 - cx0), "h": int(cy1 - cy0),
            "frames": len(frames)}


def main():
    scene, vl = bpy.context.scene, bpy.context.view_layer
    saved = Saved(scene, vl)
    tmp = tempfile.mkdtemp(prefix="rb-props-")
    placements = {}
    try:
        try:
            scene.render.engine = "BLENDER_EEVEE"
        except TypeError:
            scene.render.engine = "BLENDER_EEVEE_NEXT"
        scene.render.film_transparent = True
        scene.render.filter_size = 0.0
        scene.eevee.taa_render_samples = 1
        scene.view_settings.view_transform, scene.view_settings.look = "Standard", "None"
        for asset, spec in PROPS.items():
            for lc in vl.layer_collection.children:
                lc.exclude = lc.name != spec["collection"]
            placements[asset] = render_prop(asset, spec, scene, vl, tmp)
    finally:
        saved.restore()
        shutil.rmtree(tmp, ignore_errors=True)
    path = os.path.join(HERE, "props.json")
    data = {
        "canvas": {"w": W, "h": H},
        "note": "Top-left of each prop's packed frame in the 960x360 table frame (render_props.py).",
        "props": placements,
    }
    with open(path, "w") as f:
        f.write(json.dumps(data, indent=2) + "\n")
    print(json.dumps(placements))
    return placements


if __name__ == "__main__":
    main()
