"""Generate vehicle GLBs via Meshy Text-to-3D v2 API and download raw .glb files.

Usage:
  python scripts/generate_meshy_vehicles.py --only pickup-truck
  python scripts/generate_meshy_vehicles.py --all
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env.local"
OUT_DIR = ROOT / "scripts" / "meshy_raw"
API_BASE = "https://api.meshy.ai/openapi/v2/text-to-3d"

VEHICLES = {
    "pickup-truck": {
        "prompt": (
            "Modern North American crew-cab pickup truck, dark metallic charcoal paint, "
            "clean chrome grille, dark tinted windows, realistic black rubber tires on alloy wheels, "
            "open cargo bed, game-ready PBR 3D asset, centered, level on ground, no text, no logos"
        ),
        "negative_prompt": "text, watermark, logo, license plate letters, blurry, distorted, cartoon, floating, broken wheels",
        "target_length_m": 5.4,
    },
    "sedan": {
        "prompt": (
            "Modern 4-door compact sedan passenger car, clean metallic silver paint, "
            "dark tinted windows, realistic black rubber tires on alloy wheels, "
            "game-ready PBR 3D asset, centered, level on ground, no text, no logos"
        ),
        "negative_prompt": "text, watermark, logo, license plate letters, blurry, distorted, cartoon, floating, broken wheels",
        "target_length_m": 4.6,
    },
    "suv": {
        "prompt": (
            "Modern mid-size crossover SUV, deep navy blue metallic paint, black roof rails, "
            "dark tinted windows, realistic black rubber tires on alloy wheels, "
            "game-ready PBR 3D asset, centered, level on ground, no text, no logos"
        ),
        "negative_prompt": "text, watermark, logo, license plate letters, blurry, distorted, cartoon, floating, broken wheels",
        "target_length_m": 4.7,
    },
}


def load_api_key() -> str:
    key = os.environ.get("MESHY_API_KEY", "").strip()
    if key:
        return key
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8-sig").splitlines():
            line = line.strip()
            if line.startswith("MESHY_API_KEY="):
                val = line.split("=", 1)[1].strip().strip('"').strip("'")
                if val:
                    return val
    raise RuntimeError("MESHY_API_KEY not found in environment or .env.local")


def api_request(method: str, url: str, api_key: str, payload: dict | None = None) -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "Authorization": f"Bearer {api_key}",
        "User-Agent": "NorthPerthOracle/1.0",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")[:500]
        raise RuntimeError(f"Meshy HTTP {e.code} on {method} {url}: {body}") from e


def poll_task(task_id: str, api_key: str, label: str) -> dict:
    url = f"{API_BASE}/{task_id}"
    start = time.time()
    while True:
        res = api_request("GET", url, api_key)
        status = res.get("status", "UNKNOWN")
        progress = res.get("progress", 0)
        elapsed = int(time.time() - start)
        print(f"  [{label}] {status} ({progress}%) [{elapsed}s]", flush=True)
        if status == "SUCCEEDED":
            return res
        if status in ("FAILED", "CANCELED", "EXPIRED"):
            raise RuntimeError(f"Meshy task {task_id} ended with {status}: {res.get('task_error')}")
        if elapsed > 900:
            raise RuntimeError(f"Meshy task {task_id} timed out after 15 minutes")
        time.sleep(8)


def download_file(url: str, dest: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "NorthPerthOracle/1.0"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        dest.write_bytes(resp.read())


def generate_one(name: str, api_key: str) -> Path:
    spec = VEHICLES[name]
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_glb = OUT_DIR / f"{name}.glb"

    print(f"\n=== Generating {name} (preview) ===", flush=True)
    preview_payload = {
        "mode": "preview",
        "prompt": spec["prompt"],
        "negative_prompt": spec["negative_prompt"],
        "art_style": "realistic",
        "should_remesh": True,
        "topology": "triangle",
        "target_polycount": 10000,
    }
    created = api_request("POST", API_BASE, api_key, preview_payload)
    preview_id = created.get("result")
    if not preview_id:
        raise RuntimeError(f"No preview task id returned: {created}")
    poll_task(preview_id, api_key, f"{name}:preview")

    print(f"=== Refining {name} (PBR textures) ===", flush=True)
    refine_payload = {
        "mode": "refine",
        "preview_task_id": preview_id,
        "enable_pbr": True,
    }
    created_ref = api_request("POST", API_BASE, api_key, refine_payload)
    refine_id = created_ref.get("result")
    if not refine_id:
        raise RuntimeError(f"No refine task id returned: {created_ref}")
    done = poll_task(refine_id, api_key, f"{name}:refine")

    glb_url = (done.get("model_urls") or {}).get("glb")
    if not glb_url:
        raise RuntimeError(f"No GLB URL in refined result: {done.get('model_urls')}")

    print(f"Downloading {name}.glb ...", flush=True)
    download_file(glb_url, out_glb)
    size_mb = out_glb.stat().st_size / (1024 * 1024)
    print(f"Saved {out_glb} ({size_mb:.2f} MB)", flush=True)
    return out_glb


def main() -> int:
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--only", choices=sorted(VEHICLES.keys()))
    group.add_argument("--all", action="store_true")
    args = parser.parse_args()

    api_key = load_api_key()
    targets = list(VEHICLES.keys()) if args.all else [args.only]
    for name in targets:
        generate_one(name, api_key)
    print("\nAll requested Meshy vehicles completed!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
