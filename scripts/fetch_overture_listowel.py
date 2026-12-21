"""Fetch Overture Maps 2026-12-16.0 building footprints and civic addresses for Listowel, Ontario.

Reads the Overture STAC GeoParquet index to locate the exact Parquet partitions
overlapping the Listowel bounding box, queries them via PyArrow anonymous S3,
projects coordinates to local meters centered on Listowel, deduplicates buildings
against existing OSM building centroids (within 7.0 m), and writes compact JSON:
  - public/listowel-world/data/overture-buildings.json
  - public/listowel-world/data/overture-addresses.json
"""

from __future__ import annotations

import io
import json
import math
import struct
import urllib.request
from pathlib import Path

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as pafs
import pyarrow.parquet as pq

RELEASE = "2026-12-16.0"
STAC_INDEX_URL = f"https://stac.overturemaps.org/{RELEASE}/collections.parquet"

SOUTH = 43.7155
WEST = -80.9775
NORTH = 43.7480
EAST = -80.9280

CENTER_LAT = 43.7316
CENTER_LON = -80.9529
M_LAT = 111320.0
M_LON = 111320.0 * math.cos(math.radians(CENTER_LAT))

DEDUP_RADIUS_M = 7.0
DEFAULT_HEIGHT_M = 5.2

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "public" / "listowel-world" / "data"
OSM_JSON = DATA_DIR / "osm-listowel.json"
OUT_BUILDINGS = DATA_DIR / "overture-buildings.json"
OUT_ADDRESSES = DATA_DIR / "overture-addresses.json"


def project_xz(lon: float, lat: float) -> tuple[float, float]:
    """Project WGS84 lon/lat to local meters (x east, z south)."""
    x = round((lon - CENTER_LON) * M_LON, 1)
    z = round(-(lat - CENTER_LAT) * M_LAT, 1)
    return x, z


def polygon_centroid(pts: list[list[float]]) -> tuple[float, float]:
    """Compute area-weighted centroid of a 2D polygon (fallback to vertex mean)."""
    n = len(pts)
    if n == 0:
        return (0.0, 0.0)
    if n < 3:
        return (sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n)
    area2 = 0.0
    cx = 0.0
    cz = 0.0
    for i in range(n):
        x0, z0 = pts[i]
        x1, z1 = pts[(i + 1) % n]
        cross = x0 * z1 - x1 * z0
        area2 += cross
        cx += (x0 + x1) * cross
        cz += (z0 + z1) * cross
    if abs(area2) < 1e-9:
        return (sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n)
    return (cx / (3.0 * area2), cz / (3.0 * area2))


def _read_ring(buf: bytes, offset: int, endian: str) -> tuple[list[tuple[float, float]], int]:
    """Read one WKB linear ring of (x, y) coordinates."""
    (num_pts,) = struct.unpack_from(endian + "I", buf, offset)
    offset += 4
    coords = struct.unpack_from(endian + f"{num_pts * 2}d", buf, offset)
    offset += num_pts * 16
    pts = [(coords[i], coords[i + 1]) for i in range(0, len(coords), 2)]
    return pts, offset


def parse_wkb_point(buf: bytes) -> tuple[float, float]:
    """Parse a 2D WKB Point into (lon, lat)."""
    endian = "<" if buf[0] == 1 else ">"
    (gtype,) = struct.unpack_from(endian + "I", buf, 1)
    if (gtype & 0xFF) != 1:
        raise ValueError(f"Expected WKB Point (1), got {gtype}")
    lon, lat = struct.unpack_from(endian + "2d", buf, 5)
    return lon, lat


def parse_wkb_outer_ring(buf: bytes) -> list[tuple[float, float]]:
    """Parse a WKB Polygon or MultiPolygon and return its outer ring (lon, lat) vertices."""
    endian = "<" if buf[0] == 1 else ">"
    (gtype,) = struct.unpack_from(endian + "I", buf, 1)
    base_type = gtype & 0xFF
    offset = 5

    if base_type == 3:  # Polygon
        (num_rings,) = struct.unpack_from(endian + "I", buf, offset)
        offset += 4
        if num_rings == 0:
            return []
        ring, _ = _read_ring(buf, offset, endian)
        return ring

    if base_type == 6:  # MultiPolygon: pick the largest polygon's outer ring
        (num_polys,) = struct.unpack_from(endian + "I", buf, offset)
        offset += 4
        best_ring: list[tuple[float, float]] = []
        best_area = -1.0
        for _ in range(num_polys):
            sub_endian = "<" if buf[offset] == 1 else ">"
            (sub_type,) = struct.unpack_from(sub_endian + "I", buf, offset + 1)
            if (sub_type & 0xFF) != 3:
                raise ValueError(f"Expected Polygon inside MultiPolygon, got {sub_type}")
            offset += 5
            (num_rings,) = struct.unpack_from(sub_endian + "I", buf, offset)
            offset += 4
            outer: list[tuple[float, float]] = []
            for r_idx in range(num_rings):
                ring, offset = _read_ring(buf, offset, sub_endian)
                if r_idx == 0:
                    outer = ring
            if outer:
                # Approximate area in deg^2 to choose primary polygon
                area = abs(
                    sum(
                        outer[i][0] * outer[(i + 1) % len(outer)][1]
                        - outer[(i + 1) % len(outer)][0] * outer[i][1]
                        for i in range(len(outer))
                    )
                )
                if area > best_area:
                    best_area = area
                    best_ring = outer
        return best_ring

    raise ValueError(f"Unsupported WKB geometry type: {gtype}")


def find_matching_s3_paths(collections: set[str]) -> dict[str, list[str]]:
    """Use Overture's STAC GeoParquet index to find S3 paths intersecting our bbox."""
    print(f"Fetching STAC index: {STAC_INDEX_URL} ...", flush=True)
    with urllib.request.urlopen(STAC_INDEX_URL, timeout=60) as resp:
        index_bytes = resp.read()
    tbl = pq.read_table(io.BytesIO(index_bytes), columns=["collection", "bbox", "assets"])
    cols = tbl.to_pydict()

    matches: dict[str, list[str]] = {c: [] for c in collections}
    for i in range(tbl.num_rows):
        col = cols["collection"][i]
        if col not in matches:
            continue
        bb = cols["bbox"][i]
        if bb["xmax"] >= WEST and bb["xmin"] <= EAST and bb["ymax"] >= SOUTH and bb["ymin"] <= NORTH:
            s3_href = cols["assets"][i]["aws"]["alternate"]["s3"]["href"]
            # Strip s3:// prefix for PyArrow S3FileSystem
            matches[col].append(s3_href.removeprefix("s3://"))
    return matches


def bbox_filter() -> ds.Expression:
    """Build PyArrow dataset filter overlapping the Listowel bbox."""
    return (
        (pc.struct_field(ds.field("bbox"), "xmax") >= WEST)
        & (pc.struct_field(ds.field("bbox"), "xmin") <= EAST)
        & (pc.struct_field(ds.field("bbox"), "ymax") >= SOUTH)
        & (pc.struct_field(ds.field("bbox"), "ymin") <= NORTH)
    )


def load_osm_centroids() -> list[tuple[float, float]]:
    """Load existing OSM building centroids in local (x, z) meters."""
    with OSM_JSON.open("r", encoding="utf-8") as f:
        osm = json.load(f)
    centroids: list[tuple[float, float]] = []
    for b in osm.get("buildings", []):
        pts = b.get("pts") or []
        if len(pts) >= 3:
            centroids.append(polygon_centroid(pts))
    return centroids


def is_near_any(cx: float, cz: float, targets: list[tuple[float, float]], radius_sq: float) -> bool:
    """Return True if (cx, cz) is within sqrt(radius_sq) meters of any target centroid."""
    for tx, tz in targets:
        dx = cx - tx
        dz = cz - tz
        if dx * dx + dz * dz <= radius_sq:
            return True
    return False


def main() -> None:
    osm_centroids = load_osm_centroids()
    print(f"Loaded {len(osm_centroids)} existing OSM building centroids.", flush=True)

    s3_paths = find_matching_s3_paths({"building", "address"})
    for col, paths in s3_paths.items():
        print(f"STAC matched {len(paths)} partition(s) for {col}: {paths}", flush=True)

    s3 = pafs.S3FileSystem(anonymous=True, region="us-west-2")
    flt = bbox_filter()

    # --- Buildings ---
    b_ds = ds.dataset(s3_paths["building"], filesystem=s3, format="parquet")
    b_tbl = b_ds.to_table(columns=["height", "class", "subtype", "geometry"], filter=flt)
    print(f"Fetched {b_tbl.num_rows} raw Overture building rows in bbox.", flush=True)

    heights_col = b_tbl["height"].to_pylist()
    class_col = b_tbl["class"].to_pylist()
    subtype_col = b_tbl["subtype"].to_pylist()
    geom_col = b_tbl["geometry"].to_pylist()

    radius_sq = DEDUP_RADIUS_M * DEDUP_RADIUS_M
    buildings_out: list[dict] = []
    skipped_osm = 0
    skipped_degenerate = 0

    for h_val, cls_val, sub_val, wkb in zip(heights_col, class_col, subtype_col, geom_col):
        ring = parse_wkb_outer_ring(wkb)
        if not ring:
            skipped_degenerate += 1
            continue

        pts = [[x, z] for lon, lat in ring for x, z in (project_xz(lon, lat),)]
        if len(pts) > 3 and pts[-1] == pts[0]:
            pts.pop()
        if len(pts) < 3:
            skipped_degenerate += 1
            continue

        cx, cz = polygon_centroid(pts)
        if is_near_any(cx, cz, osm_centroids, radius_sq):
            skipped_osm += 1
            continue

        h = (
            round(float(h_val), 1)
            if h_val is not None and not math.isnan(float(h_val))
            else DEFAULT_HEIGHT_M
        )
        c = cls_val if cls_val is not None else (sub_val if sub_val is not None else "")
        buildings_out.append({"pts": pts, "h": h, "c": c})

    print(
        f"Buildings kept: {len(buildings_out)} "
        f"(skipped {skipped_osm} within {DEDUP_RADIUS_M}m of OSM, {skipped_degenerate} degenerate).",
        flush=True,
    )

    # --- Addresses ---
    a_ds = ds.dataset(s3_paths["address"], filesystem=s3, format="parquet")
    a_tbl = a_ds.to_table(columns=["number", "street", "postcode", "geometry"], filter=flt)
    print(f"Fetched {a_tbl.num_rows} raw Overture address rows in bbox.", flush=True)

    num_col = a_tbl["number"].to_pylist()
    street_col = a_tbl["street"].to_pylist()
    post_col = a_tbl["postcode"].to_pylist()
    ageom_col = a_tbl["geometry"].to_pylist()

    addresses_out: list[dict] = []
    for num_val, street_val, post_val, wkb in zip(num_col, street_col, post_col, ageom_col):
        lon, lat = parse_wkb_point(wkb)
        x, z = project_xz(lon, lat)
        addresses_out.append(
            {
                "x": x,
                "z": z,
                "n": num_val or "",
                "s": street_val or "",
                "p": post_val or "",
            }
        )

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with OUT_BUILDINGS.open("w", encoding="utf-8") as f:
        json.dump(buildings_out, f, separators=(",", ":"))
    with OUT_ADDRESSES.open("w", encoding="utf-8") as f:
        json.dump(addresses_out, f, separators=(",", ":"))

    print(
        f"Wrote {OUT_BUILDINGS} ({OUT_BUILDINGS.stat().st_size} bytes, {len(buildings_out)} buildings)",
        flush=True,
    )
    print(
        f"Wrote {OUT_ADDRESSES} ({OUT_ADDRESSES.stat().st_size} bytes, {len(addresses_out)} addresses)",
        flush=True,
    )


if __name__ == "__main__":
    main()
