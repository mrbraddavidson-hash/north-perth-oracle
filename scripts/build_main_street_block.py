"""Build an original 1890s Southwestern Ontario Victorian Main Street storefront row in Blender 5.2.

4 distinct attached heritage brick buildings (~36m wide x 13m deep x 8.8-9.5m tall):
  1. Cream brick corner unit with rusticated stone base & arched upper windows
  2. Red-brown Victorian brick centre unit with 6 arched upper windows, bracketed cornice & arched storefront bays
  3. Light heritage gray brick narrow unit with bold dark-trimmed arched windows
  4. Warm tan-brown brick unit with rectangular upper windows, iron Juliet balconies & stepped parapet

Exports directly to public/listowel-world/models/main-street-block.glb.
"""
import math
import bpy
import bmesh
from pathlib import Path

OUT_PATH = Path(__file__).resolve().parent.parent / "public" / "listowel-world" / "models" / "main-street-block.glb"

bpy.ops.wm.read_factory_settings(use_empty=True)
collection = bpy.context.scene.collection


def make_mat(name, color, roughness=0.78, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return m


# Original heritage Ontario masonry & trim palette
mat_cream_brick = make_mat("CreamBrick", (0.79, 0.77, 0.72), 0.85)
mat_red_brick = make_mat("RedBrick", (0.52, 0.24, 0.14), 0.86)
mat_gray_brick = make_mat("GrayBrick", (0.68, 0.70, 0.70), 0.84)
mat_tan_brick = make_mat("TanBrick", (0.56, 0.37, 0.27), 0.86)
mat_brownstone = make_mat("Brownstone", (0.41, 0.28, 0.23), 0.90)
mat_charcoal = make_mat("CharcoalWood", (0.14, 0.14, 0.12), 0.65)
mat_dark_trim = make_mat("DarkTrim", (0.09, 0.10, 0.10), 0.55)
mat_cornice_dark = make_mat("CorniceDark", (0.12, 0.11, 0.10), 0.60)
mat_cream_trim = make_mat("CreamTrim", (0.86, 0.85, 0.82), 0.72)
mat_stone_sill = make_mat("StoneSill", (0.72, 0.70, 0.65), 0.82)
mat_glass = make_mat("StoreGlass", (0.08, 0.13, 0.17), 0.08, 0.78)
mat_iron = make_mat("WroughtIron", (0.08, 0.08, 0.09), 0.38, 0.82)
mat_roof = make_mat("FlatRoof", (0.20, 0.21, 0.22), 0.92)
mat_burgundy = make_mat("AwningBurgundy", (0.36, 0.11, 0.12), 0.82)
mat_sign_board = make_mat("SignBoard", (0.88, 0.87, 0.84), 0.68)


def add_box(name, loc, scale, mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    return obj


def add_arched_window(name, x, y_front, z_base, w, h_rect, depth, mat_frame, mat_glass_in, mat_sill):
    """Vertical arched Victorian window on the -Y facing facade."""
    r = w * 0.5
    # Sill
    add_box(f"{name}_sill", (x, y_front - 0.10, z_base - 0.07), (w + 0.28, 0.24, 0.14), mat_sill)
    # Recessed dark frame rectangle
    add_box(f"{name}_rect", (x, y_front - depth * 0.5, z_base + h_rect * 0.5), (w, depth, h_rect), mat_frame)
    # Glass inset
    add_box(f"{name}_glass", (x, y_front - depth * 0.72, z_base + h_rect * 0.5), (w * 0.80, depth * 0.4, h_rect * 0.88), mat_glass_in)
    # Arch top cylinder
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=r, depth=depth, location=(x, y_front - depth * 0.5, z_base + h_rect))
    arch = bpy.context.active_object
    arch.rotation_euler = (math.pi / 2, 0, 0)
    arch.name = f"{name}_arch"
    arch.data.materials.append(mat_frame)
    # Glass arch inset
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=r * 0.80, depth=depth * 0.4, location=(x, y_front - depth * 0.72, z_base + h_rect))
    ga = bpy.context.active_object
    ga.rotation_euler = (math.pi / 2, 0, 0)
    ga.name = f"{name}_arch_glass"
    ga.data.materials.append(mat_glass_in)
    # Outer arched hood mould
    bpy.ops.mesh.primitive_torus_add(
        major_radius=r + 0.08,
        minor_radius=0.075,
        major_segments=18,
        minor_segments=8,
        location=(x, y_front - 0.06, z_base + h_rect),
    )
    hood = bpy.context.active_object
    hood.rotation_euler = (math.pi / 2, 0, 0)
    hood.name = f"{name}_hood"
    # Clip bottom half of torus by scaling/leaving tucked slightly in
    hood.data.materials.append(mat_frame)
    # Mullion bar
    add_box(f"{name}_mullion", (x, y_front - depth - 0.01, z_base + h_rect * 0.46), (0.06, 0.05, h_rect * 0.92), mat_frame)


def add_cornice_brackets(prefix, x_start, x_end, y_front, z, count, mat):
    step = (x_end - x_start) / max(1, count - 1)
    for i in range(count):
        bx = x_start + i * step
        add_box(f"{prefix}_brk_{i}", (bx, y_front - 0.24, z - 0.22), (0.18, 0.42, 0.44), mat)


def add_roof_hvac(name, x, y, z_roof):
    add_box(f"{name}_body", (x, y, z_roof + 0.55), (1.8, 1.5, 1.1), mat_cream_trim)
    add_box(f"{name}_cap", (x, y, z_roof + 1.12), (1.9, 1.6, 0.12), mat_iron)


# Block layout along X axis, front facade faces -Y (y = -6.5)
D = 13.0
Y_FRONT = -D * 0.5

# ---------------- UNIT 1: Cream Brick Corner Unit (x: -18 to -10, w=8m, h=9.1m) ----------------
add_box("u1_body", (-14.0, 0.0, 4.55), (8.0, D, 9.1), mat_cream_brick)
add_box("u1_base", (-14.0, Y_FRONT - 0.06, 2.0), (8.04, 0.22, 4.0), mat_brownstone)
add_box("u1_roof", (-14.0, 0.0, 9.15), (8.0, D, 0.2), mat_roof)
add_box("u1_cornice", (-14.0, Y_FRONT - 0.32, 9.15), (8.25, 0.72, 0.65), mat_cornice_dark)
add_box("u1_signband", (-14.0, Y_FRONT - 0.16, 4.18), (7.6, 0.22, 0.62), mat_charcoal)
# 2 upper arched windows
for wx in (-15.7, -12.3):
    add_arched_window(f"u1_w_{wx:.1f}", wx, Y_FRONT, 5.45, 1.28, 1.65, 0.20, mat_cream_trim, mat_glass, mat_stone_sill)
# Ground floor arched display window & recessed door
add_arched_window("u1_gf_w", -12.1, Y_FRONT - 0.10, 0.85, 2.25, 1.95, 0.22, mat_charcoal, mat_glass, mat_stone_sill)
add_box("u1_door", (-15.7, Y_FRONT - 0.10, 1.25), (1.35, 0.24, 2.50), mat_glass)
add_box("u1_door_frame", (-15.7, Y_FRONT - 0.12, 2.56), (1.55, 0.28, 0.18), mat_charcoal)

# ---------------- UNIT 2: Red-Brown Brick Hero Block (x: -10 to +3.4, w=13.4m, h=9.4m) ----------------
add_box("u2_body", (-3.3, 0.0, 4.7), (13.4, D, 9.4), mat_red_brick)
add_box("u2_ground", (-3.3, Y_FRONT - 0.08, 2.1), (13.44, 0.24, 4.2), mat_charcoal)
add_box("u2_roof", (-3.3, 0.0, 9.45), (13.4, D, 0.2), mat_roof)
# Ornate bracketed dark Victorian cornice
add_box("u2_cornice_top", (-3.3, Y_FRONT - 0.36, 9.45), (13.7, 0.82, 0.42), mat_cornice_dark)
add_box("u2_cornice_frieze", (-3.3, Y_FRONT - 0.20, 8.95), (13.55, 0.48, 0.56), mat_dark_trim)
add_cornice_brackets("u2", -9.6, 3.0, Y_FRONT, 8.95, 12, mat_cornice_dark)
# Clean neutral fascia signboard band (text added dynamically in app.js — no baked logos!)
add_box("u2_fascia", (-3.3, Y_FRONT - 0.20, 4.30), (13.1, 0.20, 0.88), mat_sign_board)
add_box("u2_fascia_top", (-3.3, Y_FRONT - 0.24, 4.78), (13.25, 0.26, 0.14), mat_dark_trim)
add_box("u2_fascia_bot", (-3.3, Y_FRONT - 0.24, 3.82), (13.25, 0.26, 0.14), mat_dark_trim)
# 6 classic arched 2nd-story windows
for idx, wx in enumerate((-8.2, -6.2, -4.2, -2.2, -0.2, 1.8)):
    add_arched_window(f"u2_w_{idx}", wx, Y_FRONT, 5.60, 1.18, 1.72, 0.22, mat_dark_trim, mat_glass, mat_stone_sill)
# Ground floor arched storefront bays + centered double entry doors
add_arched_window("u2_gf_left", -7.5, Y_FRONT - 0.14, 0.72, 2.75, 1.65, 0.22, mat_dark_trim, mat_glass, mat_stone_sill)
add_arched_window("u2_gf_right", 0.9, Y_FRONT - 0.14, 0.72, 2.75, 1.65, 0.22, mat_dark_trim, mat_glass, mat_stone_sill)
add_box("u2_entry_bg", (-3.3, Y_FRONT - 0.12, 1.65), (3.1, 0.22, 3.1), mat_dark_trim)
add_box("u2_door_l", (-4.0, Y_FRONT - 0.20, 1.25), (1.12, 0.14, 2.40), mat_glass)
add_box("u2_door_r", (-2.6, Y_FRONT - 0.20, 1.25), (1.12, 0.14, 2.40), mat_glass)
add_box("u2_entry_canopy", (-3.3, Y_FRONT - 0.42, 3.30), (3.35, 0.65, 0.18), mat_cornice_dark)
add_roof_hvac("u2_hvac", -4.2, 2.4, 9.5)

# ---------------- UNIT 3: Heritage Gray Brick Narrow Unit (x: +3.4 to +10.2, w=6.8m, h=9.0m) ----------------
add_box("u3_body", (6.8, 0.0, 4.5), (6.8, D, 9.0), mat_gray_brick)
add_box("u3_roof", (6.8, 0.0, 9.05), (6.8, D, 0.2), mat_roof)
add_box("u3_cornice", (6.8, Y_FRONT - 0.26, 8.95), (6.95, 0.58, 0.52), mat_cream_trim)
add_cornice_brackets("u3", 3.8, 9.8, Y_FRONT, 8.75, 8, mat_dark_trim)
add_box("u3_fascia", (6.8, Y_FRONT - 0.16, 4.22), (6.5, 0.18, 0.72), mat_cream_trim)
# Bold dark-trimmed twin arched Victorian windows
for idx, wx in enumerate((5.2, 8.4)):
    add_arched_window(f"u3_w_{idx}", wx, Y_FRONT, 5.45, 1.48, 1.72, 0.22, mat_dark_trim, mat_glass, mat_stone_sill)
# Ground floor glass storefront
add_box("u3_gf_glass", (6.8, Y_FRONT - 0.10, 1.65), (5.8, 0.18, 2.9), mat_glass)
add_box("u3_gf_frame", (6.8, Y_FRONT - 0.14, 3.16), (6.2, 0.24, 0.20), mat_dark_trim)

# ---------------- UNIT 4: Warm Tan-Brown Brick Unit (x: +10.2 to +18.0, w=7.8m, h=8.7m) ----------------
add_box("u4_body", (14.1, 0.0, 4.35), (7.8, D, 8.7), mat_tan_brick)
add_box("u4_roof", (14.1, 0.0, 8.75), (7.8, D, 0.2), mat_roof)
add_box("u4_parapet", (14.1, Y_FRONT - 0.12, 8.92), (7.95, 0.42, 0.52), mat_tan_brick)
add_box("u4_parapet_cap", (14.1, Y_FRONT - 0.14, 9.22), (8.05, 0.48, 0.14), mat_stone_sill)
add_box("u4_awning", (14.1, Y_FRONT - 0.45, 3.65), (7.2, 0.85, 0.28), mat_burgundy)
# 2 rectangular upper windows with subtle iron Juliet balconies
for idx, wx in enumerate((12.2, 16.0)):
    add_box(f"u4_wf_{idx}", (wx, Y_FRONT - 0.10, 6.25), (1.52, 0.22, 2.15), mat_cream_trim)
    add_box(f"u4_wg_{idx}", (wx, Y_FRONT - 0.16, 6.25), (1.28, 0.14, 1.88), mat_glass)
    add_box(f"u4_jb_{idx}", (wx, Y_FRONT - 0.28, 5.50), (1.62, 0.08, 0.72), mat_iron)
# Ground floor storefront
add_box("u4_gf_glass", (14.1, Y_FRONT - 0.10, 1.65), (6.6, 0.18, 2.85), mat_glass)
add_box("u4_gf_base", (14.1, Y_FRONT - 0.08, 0.22), (7.75, 0.20, 0.44), mat_brownstone)

# Select all & export GLB
bpy.ops.object.select_all(action="SELECT")
OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(OUT_PATH),
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_materials="EXPORT",
)
print(f"Exported original Victorian Main Street block -> {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB)")
