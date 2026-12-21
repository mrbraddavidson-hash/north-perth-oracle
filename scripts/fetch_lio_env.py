"""Fetch public Ontario GeoHub / LIO environmental vector layers for Listowel, Ontario.

Queries ws.lioservices.lrc.gov.on.ca MapServer layers directly via ArcGIS REST
GeoJSON endpoints, projects lon/lat to local XZ meters centered on Listowel,
and writes compact JSON to public/listowel-world/data/lio-env.json.
"""
import json
import math
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_JSON = ROOT / "public" / "listowel-world" / "data" / "lio-env.json"

BBOX = {
    "west": -80.9775,
    "south": 43.7155,
    "east": -80.9280,
    "north": 43.7480,
}

CENTER_LAT = 43.7316
CENTER_LON = -80.9529
M_LAT = 111320.0
M_LON = 111320.0 * math.cos(math.radians(CENTER_LAT))

BASE_URL = "https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA"

LAYERS = [
    {
        "key": "wetlands",
        "service": "LIO_Open01/MapServer/15",
        "outFields": "WETLAND_TYPE,WETLAND_SIGNIFICANCE",
        "kind": "polygon",
    },
    {
        "key": "woods",
        "service": "LIO_Open07/MapServer/29",
        "outFields": "WOODED_AREA_TYPE",
        "kind": "polygon",
    },
    {
        "key": "soils",
        "service": "LIO_Open05/MapServer/9",
        "outFields": "SOIL_NAME1,DRAINAGE1,ATEXTURE1,CLI1,HYDRO1",
        "kind": "polygon",
    },
    {
        "key": "drains",
        "service": "LIO_Open01/MapServer/7",
        "outFields": "OBJECTID",
        "kind": "polyline",
    },
    {
        "key": "watercourses",
        "service": "LIO_Open01/MapServer/26",
        "outFields": "WATERCOURSE_TYPE,OFFICIAL_NAME_LABEL",
        "maxAllowableOffset": "0.00002",
        "kind": "polyline",
    },
    {
        "key": "waterbodies",
        "service": "LIO_Open01/MapServer/25",
        "outFields": "WATERBODY_TYPE,OFFICIAL_NAME_LABEL",
        "kind": "polygon",
    },
]


def project_pt(lon: float, lat: float) -> list[float]:
    x = round((lon - CENTER_LON) * M_LON, 1)
    z = round(-(lat - CENTER_LAT) * M_LAT, 1)
    return [x, z]


def project_ring(ring: list, dedupe: bool = True) -> list[list[float]]:
    pts: list[list[float]] = []
    for coord in ring:
        if len(coord) < 2:
            continue
        pt = project_pt(coord[0], coord[1])
        if dedupe and pts and pts[-1] == pt:
            continue
        pts.append(pt)
    return pts


def fetch_layer(layer: dict) -> dict | None:
    params = {
        "where": "1=1",
        "geometry": f"{BBOX['west']},{BBOX['south']},{BBOX['east']},{BBOX['north']}",
        "geometryType": "esriGeometryEnvelope",
        "inSR": "4326",
        "spatialRel": "esriSpatialRelIntersects",
        "outFields": layer["outFields"],
        "outSR": "4326",
        "f": "geojson",
    }
    if "maxAllowableOffset" in layer:
        params["maxAllowableOffset"] = layer["maxAllowableOffset"]

    url = f"{BASE_URL}/{layer['service']}/query?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "NorthPerthPythia/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if "error" in data:
            print(f"[{layer['key']}] ArcGIS error: {data['error']}", flush=True)
            return None
        return data
    except (TimeoutError, urllib.error.URLError, Exception) as exc:
        print(f"[{layer['key']}] skipped ({type(exc).__name__}: {exc})", flush=True)
        return None


def convert_features(geojson: dict, layer: dict) -> list[dict]:
    items: list[dict] = []
    fields = [f.strip() for f in layer["outFields"].split(",") if f.strip()]
    for feat in geojson.get("features") or []:
        geom = feat.get("geometry") or {}
        gtype = geom.get("type")
        coords = geom.get("coordinates") or []
        raw_props = feat.get("properties") or {}
        props = {k: raw_props[k] for k in fields if raw_props.get(k) not in (None, "")}

        if gtype == "Polygon":
            rings = [coords]
        elif gtype == "MultiPolygon":
            rings = coords
        elif gtype == "LineString":
            rings = [coords]
        elif gtype == "MultiLineString":
            rings = coords
        else:
            continue

        if layer["kind"] == "polygon":
            for poly_rings in rings:
                if not poly_rings:
                    continue
                outer = project_ring(poly_rings[0])
                if len(outer) < 3:
                    continue
                entry = dict(props)
                entry["pts"] = outer
                holes = [
                    h for h in (project_ring(r) for r in poly_rings[1:]) if len(h) >= 3
                ]
                if holes:
                    entry["holes"] = holes
                items.append(entry)
        else:
            for line_coords in rings:
                pts = project_ring(line_coords)
                if len(pts) < 2:
                    continue
                entry = dict(props)
                entry["pts"] = pts
                items.append(entry)

    return items


def main() -> None:
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    result: dict = {
        "center": {"lat": CENTER_LAT, "lon": CENTER_LON},
        "bounds": BBOX,
        "source": "Ontario GeoHub / LIO (ws.lioservices.lrc.gov.on.ca)",
    }

    for layer in LAYERS:
        key = layer["key"]
        print(f"[{key}] querying {layer['service']} ...", flush=True)
        geojson = fetch_layer(layer)
        if geojson is None:
            result[key] = []
            continue
        raw_count = len(geojson.get("features") or [])
        items = convert_features(geojson, layer)
        result[key] = items
        print(f"[{key}] {raw_count} raw features -> {len(items)} projected parts", flush=True)

    compact = json.dumps(result, separators=(",", ":"), ensure_ascii=False)
    OUT_JSON.write_text(compact, encoding="utf-8")
    size_bytes = OUT_JSON.stat().st_size
    print(f"\nSaved {OUT_JSON} ({size_bytes:,} bytes / {size_bytes / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
