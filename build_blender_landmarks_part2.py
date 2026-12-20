"""
Headless Blender 5.2 architectural generator (Part 2) for real Listowel, Ontario hero landmarks.
Uses real measured OSM footprints and NRCan 1m airborne LiDAR eave/ridge heights:
  1. municipal-office.glb   (North Perth Municipal Office, ~52m x 26m, flat civic parapet + portico + flagpoles)
  2. knox-presbyterian.glb  (Knox Presbyterian Church, eave=11.76m, ridge=15.80m, buff brick + slate spire)
  3. trinity-united.glb     (Trinity United Church, eave=8.53m, ridge=14.22m, red brick + corner spire)
  4. amphitheatre.glb       (Listowel Memorial Park Amphitheatre, curved cedar bandshell + stone stage)
"""
import math
import os
import bpy

OUT_DIR = r"C:\Users\Total\Downloads\north-perth-pythia\public\listowel-world\models"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.82, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_box(name, loc, scale, mat, bevel=0.04, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
    obj.data.materials.append(mat)
    return obj


def add_cyl(name, loc, radius, depth, verts, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_gable_prism(name, width, depth, height, loc, mat, rot_z=0.0):
    hw, hd = width / 2.0, depth / 2.0
    verts = [(-hw, -hd, 0), (hw, -hd, 0), (0, -hd, height), (-hw, hd, 0), (hw, hd, 0), (0, hd, height)]
    faces = [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (0, 2, 5, 3), (1, 4, 5, 2)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = (0, 0, rot_z)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


def add_win(name, loc, w, h, frame_mat, glass_mat, rot_z=0.0):
    g = bpy.data.objects.new(name + "_g", None)
    g.location = loc
    g.rotation_euler = (0, 0, rot_z)
    bpy.context.collection.objects.link(g)
    for p in (
        add_box(name + "_gl", (0, 0.04, 0), (w, 0.14, h), glass_mat, 0),
        add_box(name + "_sl", (0, 0.14, -h / 2 - 0.12), (w + 0.3, 0.3, 0.2), frame_mat, 0.02),
        add_box(name + "_ln", (0, 0.12, h / 2 + 0.12), (w + 0.3, 0.26, 0.22), frame_mat, 0.02),
        add_box(name + "_mv", (0, 0.11, 0), (0.09, 0.08, h), frame_mat, 0),
    ):
        p.parent = g


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", export_yup=True,
        export_apply=True, export_texcoords=True, export_normals=True, export_materials="EXPORT",
    )
    print(f"Exported {path} ({os.path.getsize(path)/1024:.1f} KB)")


def build_municipal_office():
    clear_scene()
    brick = make_mat("CivicBrick", (0.71, 0.66, 0.58), roughness=0.86)
    base_stone = make_mat("CivicBase", (0.50, 0.49, 0.47), roughness=0.9)
    trim = make_mat("CivicTrim", (0.84, 0.82, 0.77), roughness=0.76)
    roof = make_mat("CivicRoof", (0.32, 0.34, 0.36), roughness=0.88)
    glass = make_mat("CivicGlass", (0.14, 0.22, 0.28), roughness=0.1, metallic=0.72, emission=(1.0, 0.84, 0.58), emission_strength=0.18)
    metal = make_mat("FlagPole", (0.76, 0.78, 0.80), roughness=0.32, metallic=0.88)
    flag_red = make_mat("FlagRed", (0.76, 0.16, 0.14), roughness=0.82)
    flag_grn = make_mat("FlagGrn", (0.13, 0.39, 0.27), roughness=0.82)

    add_box("Base", (0, 0, 0.75), (52.4, 26.4, 1.5), base_stone, 0.05)
    add_box("Body", (0, 0, 4.4), (51.6, 25.6, 6.2), brick, 0.05)
    add_box("Cornice", (0, 0, 7.7), (52.8, 26.8, 0.5), trim, 0.05)
    add_box("Roof", (0, 0, 7.98), (51.8, 25.8, 0.25), roof, 0.02)

    # Rooftop HVAC mechanical units
    for hx in (-15.0, 2.0, 16.0):
        add_box(f"HVAC_{hx}", (hx, -2.0, 8.75), (4.6, 3.2, 1.3), metal, 0.04)

    # Projecting front portico entrance
    add_box("PorticoDeck", (0, 14.5, 0.5), (14.5, 4.2, 1.0), base_stone, 0.04)
    add_box("PorticoRoof", (0, 14.6, 5.2), (14.8, 4.4, 0.55), trim, 0.05)
    for cx in (-5.6, -2.0, 2.0, 5.6):
        add_cyl(f"PCol_{cx}", (cx, 16.1, 2.9), 0.28, 4.2, 12, trim)
    add_box("EntryGlass", (0, 12.82, 2.6), (6.8, 0.2, 4.2), glass, 0)

    # Regular window bays front & rear
    for wx in (-21, -16.5, -12, 12, 16.5, 21):
        add_win(f"WF_{wx}", (wx, 12.82, 4.5), 2.4, 2.8, trim, glass, 0)
        add_win(f"WR_{wx}", (wx, -12.82, 4.5), 2.4, 2.8, trim, glass, math.pi)
    for wy in (-7.5, -2.5, 2.5, 7.5):
        add_win(f"WL_{wy}", (-25.82, wy, 4.5), 2.4, 2.8, trim, glass, math.pi / 2)
        add_win(f"WE_{wy}", (25.82, wy, 4.5), 2.4, 2.8, trim, glass, -math.pi / 2)

    # Three civic flagpoles
    for idx, fx in enumerate((-8.0, 0.0, 8.0)):
        add_cyl(f"Pole_{fx}", (fx, 19.8, 6.2), 0.11, 12.4, 10, metal)
        add_box(f"Flag_{fx}", (fx + 1.4, 19.8, 11.4), (2.7, 0.09, 1.45), flag_red if idx == 1 else flag_grn, 0.01)

    export_glb("municipal-office.glb")


def build_church(filename, brick_rgb, eave_h, ridge_h, width, depth):
    clear_scene()
    brick = make_mat("ChurchBrick", brick_rgb, roughness=0.88)
    trim = make_mat("ChurchTrim", (0.81, 0.78, 0.71), roughness=0.8)
    slate = make_mat("ChurchSlate", (0.19, 0.22, 0.25), roughness=0.72)
    glass = make_mat("ChurchGlass", (0.20, 0.30, 0.44), roughness=0.14, metallic=0.55, emission=(0.98, 0.68, 0.36), emission_strength=0.22)
    door = make_mat("ChurchDoor", (0.24, 0.14, 0.08), roughness=0.7)

    add_box("Nave", (0, 0, eave_h / 2), (width, depth, eave_h), brick, 0.06)
    add_gable_prism("NaveRoof", width + 1.4, depth + 1.2, ridge_h - eave_h + 1.2, (0, 0, eave_h - 0.1), slate)

    # Corner square bell tower + stone cornice + octagonal slate spire
    tw = 5.4
    th = eave_h + 6.4
    tx = width * 0.34
    ty = depth * 0.38
    add_box("Tower", (tx, ty, th / 2), (tw, tw, th), brick, 0.06)
    add_box("TowerCap", (tx, ty, th + 0.25), (tw + 0.65, tw + 0.65, 0.5), trim, 0.04)
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=2.45, radius2=0.08, depth=13.0, location=(tx, ty, th + 6.9))
    bpy.context.active_object.data.materials.append(slate)

    # Stepped buttresses along both sides
    for side in (-1, 1):
        for i in range(4):
            by = -depth * 0.34 + i * (depth * 0.22)
            add_box(f"But_{side}_{i}", (side * (width / 2 + 0.35), by, eave_h * 0.36), (0.85, 0.95, eave_h * 0.72), brick, 0.03)
            add_box(f"ButCap_{side}_{i}", (side * (width / 2 + 0.35), by, eave_h * 0.73), (1.0, 1.1, 0.24), trim, 0.02)
            add_win(f"W_{side}_{i}", (side * (width / 2 + 0.04), by + 1.9, eave_h * 0.52), 1.35, min(4.2, eave_h * 0.44), trim, glass, math.pi / 2 if side < 0 else -math.pi / 2)

    add_win("FrontWin", (-width * 0.14, depth / 2 + 0.04, eave_h * 0.6), 2.8, min(4.8, eave_h * 0.46), trim, glass, 0)
    add_box("EntryDoor", (-width * 0.14, depth / 2 + 0.06, 2.0), (2.5, 0.28, 3.8), door, 0.03)
    export_glb(filename)


def build_amphitheatre():
    clear_scene()
    stone = make_mat("AmpStone", (0.76, 0.74, 0.68), roughness=0.88)
    cedar = make_mat("AmpCedar", (0.52, 0.34, 0.19), roughness=0.8)
    roof = make_mat("AmpRoof", (0.20, 0.24, 0.26), roughness=0.72)
    glow = make_mat("StageLight", (1.0, 0.92, 0.72), roughness=0.2, emission=(1.0, 0.85, 0.55), emission_strength=1.5)

    # Raised concrete semicircle stage
    add_cyl("StageBase", (0, 0, 0.55), 11.2, 1.1, 24, stone)
    # Curved bandshell arches
    for i in range(9):
        ang = math.pi * 0.15 + (i / 8.0) * math.pi * 0.70
        x = math.cos(ang) * 9.8
        y = math.sin(ang) * 9.8
        add_box(f"Wall_{i}", (x, y, 4.5), (3.4, 0.65, 7.2), cedar, 0.04, rot=(0, 0, ang - math.pi / 2))
    add_cyl("ShellRoof", (0, 0, 8.2), 11.5, 0.55, 24, roof)
    for lx in (-4.5, 0.0, 4.5):
        add_box(f"Light_{lx}", (lx, 2.2, 7.82), (0.9, 0.4, 0.22), glow, 0)
    export_glb("amphitheatre.glb")


if __name__ == "__main__":
    build_municipal_office()
    build_church("knox-presbyterian.glb", (0.72, 0.64, 0.52), 11.76, 15.80, 16.0, 28.0)
    build_church("trinity-united.glb", (0.54, 0.24, 0.18), 8.53, 14.22, 14.5, 24.0)
    build_amphitheatre()
    print("Part 2 Blender 5.2 hero GLBs exported!")
