"""Headless Blender 5.2 optimizer for Meshy props, vehicles & characters.

Usage:
  blender --background --python scripts/optimize_meshy_asset.py -- <input.glb> <output.glb> <axis:height|length|width> <target_m> <tex_px>
"""
import sys
import bpy
from mathutils import Vector

argv = sys.argv
if "--" not in argv:
    raise SystemExit("Pass -- <input.glb> <output.glb> <axis> <target_m> <tex_px>")
in_path, out_path, axis, target_str, tex_str = argv[argv.index("--") + 1 :]
target_m = float(target_str)
tex_px = int(tex_str)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=in_path)

meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
if not meshes:
    raise SystemExit("No meshes found in imported GLB")

bpy.ops.object.select_all(action="DESELECT")
for m in meshes:
    m.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]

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

mins, maxs = get_bounds(meshes)
size = maxs - mins
print(f"Original bbox (X,Y,Z): {size.x:.3f}, {size.y:.3f}, {size.z:.3f}")

# For length-aligned vehicles (tractor), align longest horizontal axis to Y (glTF Z)
if axis == "length" and size.x > size.y * 1.15:
    bpy.ops.transform.rotate(value=1.57079632679, orient_axis="Z")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    mins, maxs = get_bounds(meshes)
    size = maxs - mins
# For benches (width), align longest horizontal axis to X
elif axis == "width" and size.y > size.x * 1.15:
    bpy.ops.transform.rotate(value=1.57079632679, orient_axis="Z")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    mins, maxs = get_bounds(meshes)
    size = maxs - mins

ref = size.z if axis == "height" else max(size.x, size.y)
scale_factor = target_m / max(ref, 1e-4)
bpy.ops.transform.resize(value=(scale_factor, scale_factor, scale_factor))
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

mins, maxs = get_bounds(meshes)
center = (mins + maxs) * 0.5
shift = Vector((-center.x, -center.y, -mins.z))
bpy.ops.transform.translate(value=shift)
bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

for img in bpy.data.images:
    w, h = img.size[0], img.size[1]
    if max(w, h) > tex_px:
        factor = tex_px / max(w, h)
        img.scale(max(1, int(w * factor)), max(1, int(h * factor)))
        img.pack()

bpy.ops.export_scene.gltf(
    filepath=out_path,
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_materials="EXPORT",
    export_image_format="AUTO",
)
print(f"Exported {out_path} (axis={axis}, target={target_m}m, tex={tex_px}px)")
