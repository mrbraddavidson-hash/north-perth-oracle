"""Batch-optimize all 20 Meshy Pro building GLBs in Blender 5.2 for web speed.

- Resizes embedded PBR textures to 512x512 (keeps crisp detail, ~400-700 KB per GLB!)
- Normalizes each model to unit footprint (max X/Y = 1.0) OR real base centered at (0,0) with min Z = 0
- Exports clean glTF 2.0 binary (.glb) into public/listowel-world/models/kit20/
"""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "scripts" / "meshy_raw" / "kit20"
OUT_DIR = ROOT / "public" / "listowel-world" / "models" / "kit20"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def get_bounds(objs):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for obj in objs:
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, wc.x)
            mins.y = min(mins.y, wc.y)
            mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x)
            maxs.y = max(maxs.y, wc.y)
            maxs.z = max(maxs.z, wc.z)
    return mins, maxs


glbs = sorted(RAW_DIR.glob("*.glb"))
print(f"Found {len(glbs)} raw building GLBs in {RAW_DIR}")

for src in glbs:
    dst = OUT_DIR / src.name
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src))

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        print(f"SKIP {src.name}: no mesh")
        continue

    # Align longest horizontal axis to X so Three.js footprint fitting is uniform
    mins, maxs = get_bounds(meshes)
    size = maxs - mins
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if size.y > size.x * 1.15:
        bpy.ops.transform.rotate(value=1.57079632679, orient_axis="Z")
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
        mins, maxs = get_bounds(meshes)
        size = maxs - mins

    # Normalize so max horizontal span = 1.0, centered in X/Y, base flush on Z=0
    horiz = max(size.x, size.y, 1e-4)
    sc = 1.0 / horiz
    bpy.ops.transform.resize(value=(sc, sc, sc))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mins, maxs = get_bounds(meshes)
    cx = (mins.x + maxs.x) * 0.5
    cy = (mins.y + maxs.y) * 0.5
    bpy.ops.transform.translate(value=(-cx, -cy, -mins.z))
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # Light decimation if > 4500 tris for silky smooth 3,000-building instancing
    for m in meshes:
        tris = sum(len(p.vertices) - 2 for p in m.data.polygons)
        if tris > 4200:
            ratio = max(0.35, 3800.0 / tris)
            mod = m.modifiers.new(name="Dec", type="DECIMATE")
            mod.ratio = ratio
            bpy.context.view_layer.objects.active = m
            bpy.ops.object.modifier_apply(modifier=mod.name)

    # Downscale embedded textures to 512px for fast web download
    for img in bpy.data.images:
        if img.size[0] > 512 or img.size[1] > 512:
            img.scale(min(512, img.size[0]), min(512, img.size[1]))
            img.pack()

    bpy.ops.export_scene.gltf(
        filepath=str(dst),
        export_format="GLB",
        export_image_format="JPEG",
        export_jpeg_quality=80,
        export_yup=True,
    )
    print(f"OK {dst.name}: {dst.stat().st_size // 1024} KB", flush=True)
