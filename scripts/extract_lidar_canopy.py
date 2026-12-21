"""Extract real tree canopy points for Listowel, Ontario from NRCan 1m LiDAR COGs.

Reads a cropped window around Listowel from NRCan HRDEM 1m DSM and DTM Cloud
Optimized GeoTIFFs via /vsicurl/, computes nDSM = DSM - DTM, masks out OSM
building footprints (+2m buffer), road corridors (+4m buffer), and water
polygons, applies a local canopy texture filter to suppress unmapped flat/gable
roofs and thin utility lines, and samples well-spaced tree canopy peaks on a
40m grid.

Outputs compact JSON to public/listowel-world/data/lidar-canopy.json:
    {"source":"NRCan ON-Lake_Huron_2022-1m","trees":[[x,z,h],...]}
"""
import json
import math
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.windows import from_bounds
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
OSM_JSON = ROOT / "public" / "listowel-world" / "data" / "osm-listowel.json"
OUT_JSON = ROOT / "public" / "listowel-world" / "data" / "lidar-canopy.json"

DSM_URL = "/vsicurl/https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-lidar/ON-Lake_Huron_2022-1m-dsm.tif"
DTM_URL = "/vsicurl/https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-lidar/ON-Lake_Huron_2022-1m-dtm.tif"

SOUTH = 43.7155
WEST = -80.9775
NORTH = 43.7480
EAST = -80.9280

CENTER_LAT = 43.7316
CENTER_LON = -80.9529
M_LAT = 111320.0
M_LON = 111320.0 * math.cos(math.radians(CENTER_LAT))

MIN_HEIGHT_M = 3.5
MAX_HEIGHT_M = 28.0
GRID_STEP_M = 40
CROWN_SNAP_RADIUS_M = 2


def xz_to_3979(pts: list[list[float]], tr_to_3979: Transformer) -> list[tuple[float, float]]:
    """Convert local (x, z) meter coordinates to EPSG:3979 (easting, northing)."""
    lons = [CENTER_LON + p[0] / M_LON for p in pts]
    lats = [CENTER_LAT - p[1] / M_LAT for p in pts]
    xs, ys = tr_to_3979.transform(lons, lats)
    return list(zip(xs, ys))


def circular_kernel(radius_px: int) -> np.ndarray:
    """Create a boolean disk structuring element of the given pixel radius."""
    yy, xx = np.ogrid[-radius_px : radius_px + 1, -radius_px : radius_px + 1]
    return (xx * xx + yy * yy) <= (radius_px * radius_px)


def build_exclusion_masks(
    osm: dict,
    shape: tuple[int, int],
    transform: rasterio.Affine,
    tr_to_3979: Transformer,
) -> np.ndarray:
    """Rasterize buildings (+2m), roads (+4m), and water polygons into a boolean mask."""
    bld_geoms = []
    for bld in osm.get("buildings", []):
        pts = bld.get("pts") or []
        if len(pts) >= 3:
            ring = xz_to_3979(pts, tr_to_3979)
            if ring[0] != ring[-1]:
                ring.append(ring[0])
            bld_geoms.append(({"type": "Polygon", "coordinates": [ring]}, 1))

    excluded = np.zeros(shape, dtype=bool)
    if bld_geoms:
        bld_mask = rasterize(
            bld_geoms, out_shape=shape, transform=transform, fill=0, dtype=np.uint8, all_touched=True
        )
        excluded |= ndimage.binary_dilation(bld_mask > 0, structure=circular_kernel(2))

    road_geoms = []
    for rd in osm.get("roads", []):
        pts = rd.get("pts") or []
        if len(pts) >= 2:
            line = xz_to_3979(pts, tr_to_3979)
            road_geoms.append(({"type": "LineString", "coordinates": line}, 1))

    if road_geoms:
        rd_mask = rasterize(
            road_geoms, out_shape=shape, transform=transform, fill=0, dtype=np.uint8, all_touched=True
        )
        excluded |= ndimage.binary_dilation(rd_mask > 0, structure=circular_kernel(4))

    water_geoms = []
    for wp in osm.get("waterPolys", []):
        pts = wp.get("pts") or []
        if len(pts) >= 3:
            ring = xz_to_3979(pts, tr_to_3979)
            if ring[0] != ring[-1]:
                ring.append(ring[0])
            water_geoms.append(({"type": "Polygon", "coordinates": [ring]}, 1))

    if water_geoms:
        water_mask = rasterize(
            water_geoms, out_shape=shape, transform=transform, fill=0, dtype=np.uint8, all_touched=True
        )
        excluded |= water_mask > 0

    return excluded


def main() -> None:
    with open(OSM_JSON, encoding="utf-8") as fh:
        osm = json.load(fh)

    tr_to_3979 = Transformer.from_crs("EPSG:4326", "EPSG:3979", always_xy=True)
    tr_to_4326 = Transformer.from_crs("EPSG:3979", "EPSG:4326", always_xy=True)

    xs_b, ys_b = tr_to_3979.transform([WEST, EAST, WEST, EAST], [SOUTH, SOUTH, NORTH, NORTH])
    left, right = min(xs_b), max(xs_b)
    bottom, top = min(ys_b), max(ys_b)

    print("Reading Listowel window from NRCan 1m DSM & DTM COGs via /vsicurl/...", flush=True)
    with rasterio.open(DSM_URL) as dsm:
        win = from_bounds(left, bottom, right, top, dsm.transform).round_offsets().round_lengths()
        dsm_arr = dsm.read(1, window=win)
        dsm_nodata = dsm.nodata
        win_transform = dsm.window_transform(win)

    with rasterio.open(DTM_URL) as dtm:
        dtm_arr = dtm.read(1, window=win)
        dtm_nodata = dtm.nodata

    valid_data = np.isfinite(dsm_arr) & np.isfinite(dtm_arr)
    if dsm_nodata is not None:
        valid_data &= dsm_arr != dsm_nodata
    if dtm_nodata is not None:
        valid_data &= dtm_arr != dtm_nodata

    ndsm = np.where(valid_data, dsm_arr - dtm_arr, np.nan).astype(np.float32)
    ndsm_zero = np.where(valid_data, ndsm, 0.0).astype(np.float32)

    print(f"Loaded {ndsm.shape[0]}x{ndsm.shape[1]}m window; building masks...", flush=True)
    excluded = build_exclusion_masks(osm, ndsm.shape, win_transform, tr_to_3979)

    # Local canopy texture & support checks distinguish foliage crowns from
    # unmapped planar roofs and thin overhead utility lines.
    mean3 = ndimage.uniform_filter(ndsm_zero, size=3)
    std3 = np.sqrt(np.maximum(0.0, ndimage.uniform_filter(ndsm_zero * ndsm_zero, size=3) - mean3 * mean3))
    lap_mean3 = ndimage.uniform_filter(np.abs(ndimage.laplace(ndsm_zero)), size=3)
    support3 = ndimage.uniform_filter((ndsm_zero >= 3.0).astype(np.float32), size=3) * 9.0

    canopy_mask = (
        valid_data
        & (ndsm >= MIN_HEIGHT_M)
        & (ndsm <= MAX_HEIGHT_M)
        & (~excluded)
        & (std3 >= 0.7)
        & (lap_mean3 >= 0.7)
        & (support3 >= 5.0)
    )
    smooth_ndsm = ndimage.gaussian_filter(ndsm_zero, sigma=1.2)

    rows_idx, cols_idx = [], []
    height_px, width_px = canopy_mask.shape
    for r in range(GRID_STEP_M // 2, height_px, GRID_STEP_M):
        for c in range(GRID_STEP_M // 2, width_px, GRID_STEP_M):
            if not canopy_mask[r, c]:
                continue
            r0 = max(0, r - CROWN_SNAP_RADIUS_M)
            r1 = min(height_px, r + CROWN_SNAP_RADIUS_M + 1)
            c0 = max(0, c - CROWN_SNAP_RADIUS_M)
            c1 = min(width_px, c + CROWN_SNAP_RADIUS_M + 1)
            sub_mask = canopy_mask[r0:r1, c0:c1]
            sub_score = np.where(sub_mask, smooth_ndsm[r0:r1, c0:c1], -1.0)
            best = int(np.argmax(sub_score))
            dr, dc = divmod(best, c1 - c0)
            rows_idx.append(r0 + dr)
            cols_idx.append(c0 + dc)

    rows_arr = np.array(rows_idx, dtype=np.int64)
    cols_arr = np.array(cols_idx, dtype=np.int64)
    e3979 = win_transform.c + (cols_arr + 0.5) * win_transform.a + (rows_arr + 0.5) * win_transform.b
    n3979 = win_transform.f + (cols_arr + 0.5) * win_transform.d + (rows_arr + 0.5) * win_transform.e
    lons, lats = tr_to_4326.transform(e3979, n3979)

    trees = []
    for lon, lat, r, c in zip(lons, lats, rows_idx, cols_idx):
        if not (WEST <= lon <= EAST and SOUTH <= lat <= NORTH):
            continue
        x = round((lon - CENTER_LON) * M_LON, 1)
        z = round(-(lat - CENTER_LAT) * M_LAT, 1)
        h = round(float(ndsm[r, c]), 1)
        trees.append([x, z, h])

    payload = {
        "source": "NRCan ON-Lake_Huron_2022-1m",
        "trees": trees,
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, separators=(",", ":"))

    size_bytes = OUT_JSON.stat().st_size
    print(f"Wrote {len(trees)} trees to {OUT_JSON} ({size_bytes} bytes)")


if __name__ == "__main__":
    main()
