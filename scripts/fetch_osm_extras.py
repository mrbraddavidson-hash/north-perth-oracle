"""Fetch rich extra OpenStreetMap layers for Listowel, Ontario into osm-extras.json.

Pulls:
  - amenity=parking polygons
  - leisure=pitch|playground|track|swimming_pool polygons
  - landuse=* & natural=wood|scrub polygons
  - barrier=fence|hedge|wall lines
  - highway=traffic_signals|stop|crossing|street_lamp & amenity=bench|waste_basket nodes
  - natural=tree nodes
  - power=line|minor_line & railway=* ways
  - extra building tags (building:colour, roof:colour, building:material, levels, shop, brand, address)

Keeps existing osm-listowel.json & 1m NRCan LiDAR roof heights untouched.
"""
import json
import math
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE_JSON = ROOT / "public" / "listowel-world" / "data" / "osm-listowel.json"
OUT_JSON = ROOT / "public" / "listowel-world" / "data" / "osm-extras.json"

base = json.load(open(BASE_JSON, encoding="utf-8"))
CENTER_LAT = base["center"]["lat"]
CENTER_LON = base["center"]["lon"]
B = base["bounds"]
BBOX = f"{B['south']},{B['west']},{B['north']},{B['east']}"

COS_LAT = math.cos(math.radians(CENTER_LAT))
M_PER_DEG_LAT = 111132.0
M_PER_DEG_LON = 111320.0 * COS_LAT

MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter",
]


def to_xz(lat: float, lon: float) -> list[float]:
    x = round((lon - CENTER_LON) * M_PER_DEG_LON, 1)
    z = round(-(lat - CENTER_LAT) * M_PER_DEG_LAT, 1)
    return [x, z]


def run_overpass(label: str, query: str) -> dict:
    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err = None
    for attempt in range(len(MIRRORS)):
        url = MIRRORS[attempt]
        try:
            print(f"[{label}] querying {url} ...", flush=True)
            req = urllib.request.Request(
                url,
                data=body,
                headers={"User-Agent": "NorthPerthOracle/1.0 (+https://north-perth-oracle.pages.dev)"},
            )
            with urllib.request.urlopen(req, timeout=45) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                els = data.get("elements", [])
                print(f"  -> {len(els)} elements", flush=True)
                return data
        except Exception as e:
            last_err = e
            print(f"  -> failed ({e}), trying next mirror...", flush=True)
            time.sleep(2)
    print(f"  -> WARN: all mirrors failed for {label}: {last_err}", flush=True)
    return {"elements": []}


def extract_geom_pts(el: dict) -> list[list[float]]:
    geom = el.get("geometry") or []
    return [to_xz(p["lat"], p["lon"]) for p in geom if "lat" in p and "lon" in p]


def main():
    extras = {
        "parking": [],
        "pitches": [],
        "landuse": [],
        "barriers": [],
        "trees": [],
        "nodes": [],
        "power": [],
        "rail": [],
        "buildingTags": [],
    }

    # 1. Parking lots + sports/rec + landuse/woods
    q_areas = f"""[out:json][timeout:35];
(
  way["amenity"="parking"]({BBOX});
  way["leisure"~"^(pitch|playground|track|swimming_pool|dog_park|garden)$"]({BBOX});
  way["landuse"~"^(residential|commercial|industrial|retail|farmland|cemetery|meadow|grass|recreation_ground)$"]({BBOX});
  way["natural"~"^(wood|scrub)$"]({BBOX});
);
out geom;"""
    d_areas = run_overpass("areas", q_areas)
    for el in d_areas.get("elements", []):
        tags = el.get("tags") or {}
        pts = extract_geom_pts(el)
        if len(pts) < 3:
            continue
        if tags.get("amenity") == "parking":
            extras["parking"].append({
                "pts": pts,
                "n": tags.get("name", ""),
                "surf": tags.get("surface", "asphalt"),
            })
        elif tags.get("leisure"):
            extras["pitches"].append({
                "pts": pts,
                "t": tags["leisure"],
                "s": tags.get("sport", ""),
                "n": tags.get("name", ""),
                "surf": tags.get("surface", ""),
            })
        elif tags.get("landuse") or tags.get("natural"):
            extras["landuse"].append({
                "pts": pts,
                "t": tags.get("landuse") or tags.get("natural"),
                "n": tags.get("name", ""),
            })

    # 2. Barriers + power + railway
    q_lines = f"""[out:json][timeout:30];
(
  way["barrier"~"^(fence|hedge|wall)$"]({BBOX});
  way["power"~"^(line|minor_line)$"]({BBOX});
  way["railway"]({BBOX});
);
out geom;"""
    d_lines = run_overpass("lines", q_lines)
    for el in d_lines.get("elements", []):
        tags = el.get("tags") or {}
        pts = extract_geom_pts(el)
        if len(pts) < 2:
            continue
        if tags.get("barrier"):
            extras["barriers"].append({"pts": pts, "t": tags["barrier"]})
        elif tags.get("power"):
            extras["power"].append({"pts": pts, "t": tags["power"]})
        elif tags.get("railway"):
            extras["rail"].append({"pts": pts, "t": tags["railway"]})

    # 3. Point nodes: trees, traffic signals, stop signs, crossings, lamps, benches, waste baskets
    q_nodes = f"""[out:json][timeout:30];
(
  node["natural"="tree"]({BBOX});
  node["highway"~"^(traffic_signals|stop|crossing|street_lamp)$"]({BBOX});
  node["amenity"~"^(bench|waste_basket|bicycle_parking|post_box|hydrant)$"]({BBOX});
  node["emergency"="fire_hydrant"]({BBOX});
);
out;"""
    d_nodes = run_overpass("nodes", q_nodes)
    for el in d_nodes.get("elements", []):
        if "lat" not in el or "lon" not in el:
            continue
        tags = el.get("tags") or {}
        x, z = to_xz(el["lat"], el["lon"])
        if tags.get("natural") == "tree":
            extras["trees"].append({"x": x, "z": z, "sp": tags.get("leaf_type", "")})
        else:
            kind = (
                tags.get("highway")
                or tags.get("amenity")
                or ("fire_hydrant" if tags.get("emergency") == "fire_hydrant" else "")
            )
            if kind:
                extras["nodes"].append({"x": x, "z": z, "t": kind, "n": tags.get("name", "")})

    # 4. Rich building tags (colour, material, levels, address, shop, brand)
    q_bldg = f"""[out:json][timeout:35];
way["building"]({BBOX});
out center tags;"""
    d_bldg = run_overpass("building-tags", q_bldg)
    for el in d_bldg.get("elements", []):
        tags = el.get("tags") or {}
        c = el.get("center") or {}
        if "lat" not in c or "lon" not in c:
            continue
        keep = {
            k: tags[k]
            for k in (
                "name", "building:colour", "roof:colour", "building:material",
                "roof:material", "building:levels", "addr:housenumber", "addr:street",
                "shop", "amenity", "brand", "cuisine", "building",
            )
            if k in tags
        }
        if len(keep) <= 1 and keep.get("building") == "yes":
            continue
        x, z = to_xz(c["lat"], c["lon"])
        keep["x"] = x
        keep["z"] = z
        extras["buildingTags"].append(keep)

    OUT_JSON.write_text(json.dumps(extras, separators=(",", ":")), encoding="utf-8")
    kb = OUT_JSON.stat().st_size / 1024
    print(f"\nSaved {OUT_JSON} ({kb:.1f} KB)")
    for k, v in extras.items():
        print(f"  {k}: {len(v)}")


if __name__ == "__main__":
    main()
