"""Re-render the S3b table layers and re-export spots.json from table.blend.

Run inside Blender with table.blend open:
    Scripting workspace -> open this file -> Run Script
or from a shell:
    blender -b art/blender/table.blend --python art/blender/render_layers.py

Layers are collections named L_<layer>. Flat layers use Workbench with flat
lighting, material colours, the Standard view transform and no anti-aliasing,
so every pixel is an exact part colour. The lamp pass uses EEVEE with a white
diffuse override on black. Coordinates are projected from the scene camera
with world_to_camera_view; nothing is placed by eye.
"""
import json
import math
import os

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

HERE = os.path.dirname(bpy.data.filepath) if bpy.data.filepath else os.path.dirname(os.path.abspath(__file__))
RENDERS = os.path.join(HERE, "renders")
W, H = 960, 360
INK = "#1a1626"


def srgb_to_linear(hex_color):
    h = hex_color.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def setup(scene):
    scene.render.resolution_x, scene.render.resolution_y = W, H
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    s = scene.render.image_settings
    s.file_format, s.color_mode, s.color_depth = "PNG", "RGBA", "8"


def show_only(view_layer, names):
    for lc in view_layer.layer_collection.children:
        lc.exclude = lc.name[2:] not in names


def render_flat(scene, view_layer, names, filename, transparent=True):
    scene.render.engine = "BLENDER_WORKBENCH"
    sh = scene.display.shading
    sh.light, sh.color_type = "FLAT", "MATERIAL"
    sh.show_shadows = sh.show_cavity = sh.show_object_outline = sh.show_specular_highlight = False
    scene.display.render_aa = "OFF"
    scene.render.film_transparent = transparent
    scene.world.color = srgb_to_linear(INK)
    show_only(view_layer, names)
    scene.render.filepath = os.path.join(RENDERS, filename)
    bpy.ops.render.render(write_still=True)


def render_lamp(scene, view_layer):
    try:
        scene.render.engine = "BLENDER_EEVEE"
    except TypeError:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    world = scene.world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0, 0, 0, 1)
    bg.inputs[1].default_value = 0
    scene.render.film_transparent = False
    show_only(view_layer, {"felt", "rail", "tray_shoe", "lamp"})
    view_layer.material_override = bpy.data.materials["M_lamp_override"]
    scene.render.filepath = os.path.join(RENDERS, "lamp.png")
    try:
        bpy.ops.render.render(write_still=True)
    finally:
        view_layer.material_override = None


def project(scene, cam, p):
    v = world_to_camera_view(scene, cam, Vector(p))
    return v.x * W, (1 - v.y) * H


def export_spots(scene):
    bpy.context.view_layer.update()
    cam = scene.camera
    r1 = lambda v: round(v, 1)

    spots = {}
    for key in ("trips", "ante", "blind", "play"):
        ob = bpy.data.objects["Spot_" + key]
        c, r = Vector(ob["center_world"]), ob["radius"]
        pts = [project(scene, cam, (c.x + r * math.cos(a), c.y + r * math.sin(a), c.z))
               for a in (2 * math.pi * i / 720 for i in range(720))]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        spots[key] = {"cx": r1((min(xs) + max(xs)) / 2), "cy": r1((min(ys) + max(ys)) / 2),
                      "rx": r1((max(xs) - min(xs)) / 2), "ry": r1((max(ys) - min(ys)) / 2)}

    def pt(name):
        x, y = project(scene, cam, bpy.data.objects[name].matrix_world.translation)
        return {"x": r1(x), "y": r1(y)}

    shoe = bpy.data.objects["Shoe"]
    mx, my = project(scene, cam, shoe.matrix_world @ Vector((0, -0.07, 0.0225)))  # card-face centre

    data = {
        "canvas": {"w": W, "h": H},
        "core": {"x": 160, "y": 0, "w": 640, "h": 360},
        "card": {"w": 52, "h": 72},
        "bust": {"w": 96, "h": 96},
        "spots": spots,
        "anchors": {
            "dealerCards": [pt(f"Anchor_dealer_card_{i}") for i in range(2)],
            "board": [pt(f"Anchor_board_{i}") for i in range(5)],
            "playerCards": [pt(f"Anchor_player_card_{i}") for i in range(2)],
            "dealerBust": pt("Anchor_dealer_bust"),
            "artieBust": pt("Anchor_artie_bust"),
            "shoe": {"x": r1(mx), "y": r1(my)},
        },
        "source": {
            "blend": "art/blender/table.blend",
            "camera": cam.name,
            "lensMm": cam.data.lens,
            "pitchDeg": round(90 - math.degrees(cam.rotation_euler.x), 2),
            "note": "Projected from the Blender scene with world_to_camera_view. "
                    "Spots are the outer edge of each ring (bounding ellipse); anchors are centres.",
        },
    }
    with open(os.path.join(HERE, "spots.json"), "w") as f:
        f.write(json.dumps(data, indent=2) + "\n")
    return data


def main():
    scene, view_layer = bpy.context.scene, bpy.context.view_layer
    os.makedirs(RENDERS, exist_ok=True)
    setup(scene)
    render_flat(scene, view_layer, {"felt"}, "felt.png")
    render_flat(scene, view_layer, {"rail"}, "rail.png")
    render_flat(scene, view_layer, {"spots"}, "spots.png")
    render_flat(scene, view_layer, {"tray_shoe"}, "tray_shoe.png")
    render_flat(scene, view_layer, {"felt", "rail", "spots", "tray_shoe"}, "composite.png", transparent=False)
    render_lamp(scene, view_layer)
    for lc in view_layer.layer_collection.children:
        lc.exclude = False
    return export_spots(scene)


if __name__ == "__main__":
    main()
