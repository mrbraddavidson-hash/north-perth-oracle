"""Build a real 3D Tiles 1.1 hierarchy (tileset.json + compact GLB tiles) for Listowel, ON.

Zero external 3D CLI dependencies — writes valid binary glTF 2.0 (.glb) directly from
NRCan 1m LiDAR DEM, Ontario LIO orthophoto, Overture + OSM buildings, and LiDAR canopy.
"""
import io
import json
import math
import os
import struct
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC_DATA = ROOT / "public" / "listowel-world" / "data"
OUT_DIR = ROOT / "public" / "listowel-tiles"
TILES_DIR = OUT_DIR / "tiles"

GRID_N = 4  # 4x4 = 16 spatial LOD child tiles (approx 995m x 905m each)


def load_dem():
    d = json.loads((SRC_DATA / "listowel-dem.json").read_text(encoding="utf-8"))
    gw, gh = d["gridW"], d["gridH"]
    h = np.array(d["heights"], dtype=np.float32).reshape(gh, gw) - float(d["refElev"])
    return d["minX"], d["maxX"], d["minZ"], d["maxZ"], gw, gh, h


def sample_h(dem, x, z):
    minX, maxX, minZ, maxZ, gw, gh, h = dem
    u = max(0.0, min(1.0, (x - minX) / (maxX - minX)))
    v = max(0.0, min(1.0, (z - minZ) / (maxZ - minZ)))
    fx, fz = u * (gw - 1), v * (gh - 1)
    ix = min(gw - 2, int(fx))
    iz = min(gh - 2, int(fz))
    tx, tz = fx - ix, fz - iz
    h00, h10 = h[iz, ix], h[iz, ix + 1]
    h01, h11 = h[iz + 1, ix], h[iz + 1, ix + 1]
    return float((h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz)


def write_glb(dest: Path, primitives: list[dict]) -> int:
    """Write a minimal valid glTF 2.0 binary (.glb) from a list of mesh primitives.

    Each primitive dict has:
      positions: (N,3) float32
      normals:   (N,3) float32
      indices:   (M,) uint32
      uvs:       optional (N,2) float32
      colors:    optional (N,3) float32
      jpeg:      optional bytes (embedded JPEG texture for baseColorTexture)
      base_color: optional [r,g,b,a]
    """
    buf = bytearray()
    buffer_views = []
    accessors = []
    images = []
    textures = []
    materials = []
    gltf_prims = []

    def push_bytes(raw: bytes, target: int | None = None) -> int:
        # 4-byte align
        pad = (4 - (len(buf) % 4)) % 4
        if pad:
            buf.extend(b"\x00" * pad)
        offset = len(buf)
        buf.extend(raw)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    def push_vec3(arr: np.ndarray, with_minmax=False) -> int:
        a = np.ascontiguousarray(arr, dtype=np.float32)
        bv = push_bytes(a.tobytes(), 34962)
        acc = {
            "bufferView": bv,
            "componentType": 5126,
            "count": int(len(a)),
            "type": "VEC3",
        }
        if with_minmax:
            acc["min"] = [float(x) for x in a.min(axis=0)]
            acc["max"] = [float(x) for x in a.max(axis=0)]
        idx = len(accessors)
        accessors.append(acc)
        return idx

    def push_vec2(arr: np.ndarray) -> int:
        a = np.ascontiguousarray(arr, dtype=np.float32)
        bv = push_bytes(a.tobytes(), 34962)
        idx = len(accessors)
        accessors.append({
            "bufferView": bv,
            "componentType": 5126,
            "count": int(len(a)),
            "type": "VEC2",
        })
        return idx

    def push_indices(arr: np.ndarray) -> int:
        a = np.ascontiguousarray(arr, dtype=np.uint32)
        bv = push_bytes(a.tobytes(), 34963)
        idx = len(accessors)
        accessors.append({
            "bufferView": bv,
            "componentType": 5125,
            "count": int(len(a)),
            "type": "SCALAR",
        })
        return idx

    for p in primitives:
        pos = p["positions"]
        if len(pos) == 0:
            continue
        attrs = {
            "POSITION": push_vec3(pos, with_minmax=True),
            "NORMAL": push_vec3(p["normals"]),
        }
        if p.get("uvs") is not None:
            attrs["TEXCOORD_0"] = push_vec2(p["uvs"])
        if p.get("colors") is not None:
            attrs["COLOR_0"] = push_vec3(p["colors"])
        idx_acc = push_indices(p["indices"])

        mat = {
            "pbrMetallicRoughness": {
                "baseColorFactor": p.get("base_color", [1.0, 1.0, 1.0, 1.0]),
                "metallicFactor": 0.0,
                "roughnessFactor": p.get("roughness", 0.92),
            },
            "doubleSided": bool(p.get("double_sided", False)),
        }
        if p.get("jpeg") is not None:
            img_bv = push_bytes(p["jpeg"])
            img_idx = len(images)
            images.append({"bufferView": img_bv, "mimeType": "image/jpeg"})
            tex_idx = len(textures)
            textures.append({"source": img_idx})
            mat["pbrMetallicRoughness"]["baseColorTexture"] = {"index": tex_idx}
        mat_idx = len(materials)
        materials.append(mat)
        gltf_prims.append({
            "attributes": attrs,
            "indices": idx_acc,
            "material": mat_idx,
            "mode": 4,
        })

    gltf = {
        "asset": {"version": "2.0", "generator": "NorthPerthOracle-3DTiles"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": gltf_prims}],
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(buf)}],
    }
    if images:
        gltf["images"] = images
    if textures:
        gltf["textures"] = textures

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    while len(buf) % 4 != 0:
        buf.extend(b"\x00")

    total_len = 12 + 8 + len(json_bytes) + 8 + len(buf)
    with open(dest, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(buf), 0x004E4942))
        f.write(buf)
    return total_len


def build_terrain_prim(dem, aerial_img: Image.Image, x0, x1, z0, z1, seg_x, seg_z, tex_px, jpeg_q):
    minX, maxX, minZ, maxZ, _, _, _ = dem
    xs = np.linspace(x0, x1, seg_x + 1, dtype=np.float32)
    zs = np.linspace(z0, z1, seg_z + 1, dtype=np.float32)
    pos = np.zeros(((seg_z + 1) * (seg_x + 1), 3), dtype=np.float32)
    uv = np.zeros(((seg_z + 1) * (seg_x + 1), 2), dtype=np.float32)
    idx = 0
    for iz, z in enumerate(zs):
        v = iz / seg_z
        for ix, x in enumerate(xs):
            u = ix / seg_x
            y = sample_h(dem, float(x), float(z))
            pos[idx] = (x, y, z)
            uv[idx] = (u, v)
            idx += 1

    # Compute smooth normals
    grid = pos.reshape(seg_z + 1, seg_x + 1, 3)
    normals = np.zeros_like(grid)
    normals[:, :, 1] = 1.0
    dx = np.gradient(grid, axis=1)
    dz = np.gradient(grid, axis=0)
    nrm = np.cross(dz, dx)
    ln = np.linalg.norm(nrm, axis=2, keepdims=True)
    normals = np.where(ln > 1e-6, nrm / np.maximum(ln, 1e-6), normals)
    # Ensure pointing up (+Y)
    flip = normals[:, :, 1] < 0
    normals[flip] *= -1
    normals = normals.reshape(-1, 3).astype(np.float32)

    indices = []
    stride = seg_x + 1
    for iz in range(seg_z):
        for ix in range(seg_x):
            a = iz * stride + ix
            b = a + 1
            c = a + stride
            d = c + 1
            indices.extend([a, c, b, b, c, d])

    # Crop exact matching Ontario LIO aerial tile slice
    W, H = aerial_img.size
    px0 = max(0, int(round((x0 - minX) / (maxX - minX) * W)))
    px1 = min(W, int(round((x1 - minX) / (maxX - minX) * W)))
    py0 = max(0, int(round((z0 - minZ) / (maxZ - minZ) * H)))
    py1 = min(H, int(round((z1 - minZ) / (maxZ - minZ) * H)))
    crop = aerial_img.crop((px0, py0, max(px0 + 1, px1), max(py0 + 1, py1)))
    crop = crop.resize((tex_px, tex_px), Image.Resampling.LANCZOS)
    bio = io.BytesIO()
    crop.save(bio, format="JPEG", quality=jpeg_q, optimize=True)

    return {
        "positions": pos,
        "normals": normals,
        "uvs": uv,
        "indices": np.array(indices, dtype=np.uint32),
        "jpeg": bio.getvalue(),
        "roughness": 0.96,
        "double_sided": False,
    }


def build_buildings_prim(dem, bldgs):
    pos, nrm, col, idx = [], [], [], []
    base = 0
    res_walls = [(0.84, 0.80, 0.74), (0.78, 0.69, 0.60), (0.72, 0.64, 0.58), (0.79, 0.76, 0.71), (0.73, 0.56, 0.48)]
    com_walls = [(0.68, 0.52, 0.44), (0.62, 0.48, 0.40), (0.58, 0.56, 0.52)]
    roof_cols = [(0.30, 0.30, 0.31), (0.37, 0.33, 0.30), (0.26, 0.29, 0.32), (0.41, 0.36, 0.32)]

    for bi, b in enumerate(bldgs):
        pts = b.get("pts")
        if not pts or len(pts) < 3:
            continue
        cx = sum(p[0] for p in pts) / len(pts)
        cz = sum(p[1] for p in pts) / len(pts)
        gy = sample_h(dem, cx, cz)
        h = max(3.0, min(24.0, float(b.get("h") or 5.4)))
        y0 = gy - 1.5
        y1 = gy + h
        cls = (b.get("c") or b.get("t") or "").lower()
        pal = com_walls if any(k in cls for k in ("com", "ind", "ret", "ware")) else res_walls
        wr, wg, wb = pal[bi % len(pal)]
        rr, rg, rb = roof_cols[bi % len(roof_cols)]

        n = len(pts)
        for i in range(n):
            x1, z1 = pts[i]
            x2, z2 = pts[(i + 1) % n]
            dx, dz = x2 - x1, z2 - z1
            ln = math.hypot(dx, dz)
            if ln < 0.2:
                continue
            nx, nz = dz / ln, -dx / ln
            pos.extend([(x1, y0, z1), (x2, y0, z2), (x2, y1, z2), (x1, y1, z1)])
            nrm.extend([(nx, 0.0, nz)] * 4)
            col.extend([(wr * 0.72, wg * 0.72, wb * 0.72), (wr * 0.72, wg * 0.72, wb * 0.72), (wr, wg, wb), (wr, wg, wb)])
            idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])
            base += 4

        # Flat roof fan
        x0, z0 = pts[0]
        for i in range(1, n - 1):
            x1, z1 = pts[i]
            x2, z2 = pts[i + 1]
            pos.extend([(x0, y1, z0), (x1, y1, z1), (x2, y1, z2)])
            nrm.extend([(0.0, 1.0, 0.0)] * 3)
            col.extend([(rr, rg, rb)] * 3)
            idx.extend([base, base + 1, base + 2])
            base += 3

    if not pos:
        return None
    return {
        "positions": np.array(pos, dtype=np.float32),
        "normals": np.array(nrm, dtype=np.float32),
        "colors": np.array(col, dtype=np.float32),
        "indices": np.array(idx, dtype=np.uint32),
        "roughness": 0.88,
        "double_sided": True,
    }


def build_trees_prim(dem, trees):
    """Low-poly solid-shaded LiDAR trees (fast mobile early-Z culling, zero alphaTest!)."""
    pos, nrm, col, idx = [], [], [], []
    base = 0
    greens = [(0.24, 0.44, 0.20), (0.28, 0.50, 0.22), (0.20, 0.38, 0.17), (0.31, 0.48, 0.21)]
    segs = 6
    for ti, (tx, tz, th) in enumerate(trees):
        gy = sample_h(dem, tx, tz)
        trunk_h = th * 0.38
        crn_r = max(1.8, min(5.8, th * 0.27))
        crn_h = th * 0.68
        # Tapered cone crown (1 simple fast primitive per tree)
        gr, gg, gb = greens[ti % len(greens)]
        tip_y = gy + trunk_h + crn_h
        bot_y = gy + trunk_h
        tip_idx = base
        pos.append((tx, tip_y, tz))
        nrm.append((0.0, 1.0, 0.0))
        col.append((gr * 1.25, gg * 1.25, gb * 1.20))
        base += 1
        ring_start = base
        for k in range(segs):
            a = (k / segs) * math.pi * 2.0
            ca, sa = math.cos(a), math.sin(a)
            pos.append((tx + ca * crn_r, bot_y, tz + sa * crn_r))
            nrm.append((ca * 0.85, 0.52, sa * 0.85))
            col.append((gr * 0.72, gg * 0.72, gb * 0.72))
            base += 1
        for k in range(segs):
            a = ring_start + k
            b = ring_start + ((k + 1) % segs)
            idx.extend([tip_idx, b, a])
    if not pos:
        return None
    return {
        "positions": np.array(pos, dtype=np.float32),
        "normals": np.array(nrm, dtype=np.float32),
        "colors": np.array(col, dtype=np.float32),
        "indices": np.array(idx, dtype=np.uint32),
        "roughness": 0.92,
        "double_sided": False,
    }


def make_box(x0, x1, y0, y1, z0, z1):
    cx, cy, cz = (x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5
    hx, hy, hz = (x1 - x0) * 0.5, (y1 - y0) * 0.5, (z1 - z0) * 0.5
    return [cx, cy, cz, hx, 0, 0, 0, hy, 0, 0, 0, hz]


def main():
    TILES_DIR.mkdir(parents=True, exist_ok=True)
    dem = load_dem()
    minX, maxX, minZ, maxZ, _, _, h_arr = dem
    minY, maxY = float(h_arr.min()) - 2.0, float(h_arr.max()) + 30.0
    aerial_img = Image.open(SRC_DATA / "listowel-aerial.jpg").convert("RGB")

    # Load all real buildings (Overture + OSM)
    ov = json.loads((SRC_DATA / "overture-buildings.json").read_text(encoding="utf-8"))
    osm = json.loads((SRC_DATA / "osm-listowel.json").read_text(encoding="utf-8"))
    all_bldgs = list(ov) + list(osm.get("buildings", []))
    canopy = json.loads((SRC_DATA / "lidar-canopy.json").read_text(encoding="utf-8")).get("trees", [])

    # 1. Root LOD tile (entire town terrain + low-res aerial, loads instantly!)
    root_prim = build_terrain_prim(dem, aerial_img, minX, maxX, minZ, maxZ, 32, 32, 512, 76)
    root_sz = write_glb(TILES_DIR / "root.glb", [root_prim])
    print(f"root.glb: {root_sz / 1024:.1f} KB")

    # 2. 4x4 = 16 high-detail spatial LOD child tiles
    children = []
    total_bytes = root_sz
    tile_w = (maxX - minX) / GRID_N
    tile_d = (maxZ - minZ) / GRID_N

    for rz in range(GRID_N):
        for cx in range(GRID_N):
            x0 = minX + cx * tile_w
            x1 = x0 + tile_w
            z0 = minZ + rz * tile_d
            z1 = z0 + tile_d

            t_bldgs = []
            for b in all_bldgs:
                pts = b.get("pts")
                if not pts:
                    continue
                bx = sum(p[0] for p in pts) / len(pts)
                bz = sum(p[1] for p in pts) / len(pts)
                if x0 <= bx < x1 and z0 <= bz < z1:
                    t_bldgs.append(b)
            t_trees = [t for t in canopy if x0 <= t[0] < x1 and z0 <= t[1] < z1]

            prims = [build_terrain_prim(dem, aerial_img, x0, x1, z0, z1, 24, 24, 512, 80)]
            bp = build_buildings_prim(dem, t_bldgs)
            if bp:
                prims.append(bp)
            tp = build_trees_prim(dem, t_trees)
            if tp:
                prims.append(tp)

            fn = f"t_{rz}_{cx}.glb"
            sz = write_glb(TILES_DIR / fn, prims)
            total_bytes += sz
            print(f"  {fn}: {sz / 1024:.1f} KB  ({len(t_bldgs)} bldgs, {len(t_trees)} trees)")
            children.append({
                "boundingVolume": {"box": make_box(x0, x1, minY, maxY, z0, z1)},
                "geometricError": 0.0,
                "content": {"uri": f"tiles/{fn}"},
            })

    tileset = {
        "asset": {"version": "1.1", "generator": "NorthPerthOracle-3DTiles"},
        "geometricError": 180.0,
        "root": {
            "boundingVolume": {"box": make_box(minX, maxX, minY, maxY, minZ, maxZ)},
            "geometricError": 120.0,
            "refine": "REPLACE",
            "content": {"uri": "tiles/root.glb"},
            "children": children,
        },
    }
    (OUT_DIR / "tileset.json").write_text(json.dumps(tileset, indent=2), encoding="utf-8")
    print(f"DONE! 3D Tiles 1.1 saved to {OUT_DIR} | Total all-tiles size: {total_bytes / 1024 / 1024:.2f} MB (avg {total_bytes / 17 / 1024:.0f} KB/tile)")


if __name__ == "__main__":
    main()
