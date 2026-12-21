"""Headless Blender 5.2 optimizer for Meshy vehicle GLBs.

Normalizes scale (target real-world length in meters), centers X/Y, sits tires at Z=0,
caps triangle count if high, downscales embedded textures to 1024px max, and exports clean .glb.

Usage:
  blender --background --python scripts/optimize_meshy_glb.py -- <input.glb> <output.glb> <target_length_m>
"""
import sys
import bpy
from mathutils import Vector

argv = sys.argv
if "--" not in argv:
    raise SystemExit("Pass -- <input.glb> <output.glb> <target_length_m>")
in_path, out_path, target_len_str = argv[argv.index("--") + 1 :]
target_len = float(target_len_str)

# Clear scene
bpy.ops.wm.read_factory_settings(use_empty=True)

# Import GLB
bpy.ops.import_scene.gltf(filepath=in_path)

meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
if not meshes:
    raise SystemExit("No meshes found in imported GLB")

# Select all and compute combined world bounding box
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
print(f"Original bbox size (X,Y,Z): {size.x:.3f}, {size.y:.3f}, {size.z:.3f}")

# Rotate 90 deg around Z if longest horizontal axis is X (want vehicle length along Y in Blender -> Z in glTF)
if size.x > size.y * 1.15:
    bpy.ops.transform.rotate(value=1.57079632679, orient_axis="Z")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    mins, maxs = get_bounds(meshes)
    size = maxs - mins
    print(f"Rotated 90deg Z -> size (X,Y,Z): {size.x:.3f}, {size.y:.3f}, {size.z:.3f}")

# Scale so length (Y) matches target_len
longest = max(size.x, size.y)
scale_factor = target_len / longest
bpy.ops.transform.resize(value=(scale_factor, scale_factor, scale_factor))
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

# Recompute bounds & move center X/Y to 0 and bottom Z to 0
mins, maxs = get_bounds(meshes)
center = (mins + maxs) * 0.5
shift = Vector((-center.x, -center.y, -mins.z))
bpy.ops.transform.translate(value=shift)
bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

# Decimate lightly if total tris > 14000
total_tris = sum(len(m.data.polygons) for m in meshes)
print(f"Total polygons before decimate: {total_tris}")
if total_tris > 14000:
    ratio = max(0.25, 12000.0 / total_tris)
    for m in meshes:
        mod = m.modifiers.new("Decimate", "DECIMATE")
        mod.ratio = ratio
        bpy.context.view_layer.objects.active = m
        bpy.ops.object.modifier_apply(modifier=mod.name)
    total_tris = sum(len(m.data.polygons) for m in meshes)
    print(f"Total polygons after decimate: {total_tris}")

# Cap embedded image textures to 1024px max
for img in bpy.data.images:
    w, h = img.size[0], img.size[1]
    if max(w, h) > 1024:
        factor = 1024.0 / max(w, h)
        nw, nh = max(1, int(w * factor)), max(1, int(h * factor))
        print(f"Resizing image {img.name}: {w}x{h} -> {nw}x{nh}")
        img.scale(nw, nh)
        img.pack()

# Export clean GLB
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
print(f"Exported optimized GLB to {out_path}")
