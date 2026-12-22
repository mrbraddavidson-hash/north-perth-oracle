"""Generate bicycle.glb & cessna-plane.glb in parallel via Meshy Pro v2 API."""
import concurrent.futures
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env.local"
RAW_DIR = ROOT / "scripts" / "meshy_raw"
API_BASE = "https://api.meshy.ai/openapi/v2/text-to-3d"

ASSETS = {
    "bicycle": {
        "prompt": (
            "Realistic classic hybrid commuter bicycle in matte forest green frame, "
            "dark rubber tires with spoked silver rims, brown leather saddle and handlebar grips, "
            "pedals and chain, upright standing straight on tires, game-ready PBR 3D asset, no text, no logos"
        ),
        "negative_prompt": "text, watermark, logo, rider, person, cartoon, floating, broken wheels, bent frame, extra wheels",
        "polycount": 8000,
    },
    "cessna-plane": {
        "prompt": (
            "Realistic small high-wing single-engine propeller bush airplane Cessna 172 style, "
            "clean white fuselage with classic deep forest green and gold racing stripe, "
            "fixed tricycle landing gear, tinted cockpit windshield, front propeller, "
            "game-ready PBR 3D aircraft asset, centered, level, no text, no tail number, no logos"
        ),
        "negative_prompt": "text, letters, numbers, logo, watermark, jet, fighter, military, cartoon, broken wings, blurry",
        "polycount": 10000,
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


def api_req(method: str, url: str, key: str, payload: dict | None = None) -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Authorization": f"Bearer {key}", "User-Agent": "NorthPerthOracle/1.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code} on {url}: {e.read().decode('utf-8', 'replace')}") from e


def wait_for(task_id: str, key: str, label: str) -> dict:
    url = f"{API_BASE}/{task_id}"
    while True:
        res = api_req("GET", url, key)
        st = res.get("status", "UNKNOWN")
        prog = res.get("progress", 0)
        print(f"  [{label}] {st} ({prog}%)", flush=True)
        if st == "SUCCEEDED":
            return res
        if st in ("FAILED", "CANCELED", "EXPIRED"):
            raise RuntimeError(f"{label} failed: {st} {res.get('task_error')}")
        time.sleep(8)


def generate_one(name: str, cfg: dict, key: str) -> str:
    raw_out = RAW_DIR / f"{name}.glb"
    print(f"[{name}] Starting preview...", flush=True)
    prev = api_req("POST", API_BASE, key, {
        "mode": "preview",
        "prompt": cfg["prompt"],
        "negative_prompt": cfg["negative_prompt"],
        "art_style": "realistic",
        "should_remesh": True,
        "target_polycount": cfg["polycount"],
    })
    prev_id = prev["result"]
    wait_for(prev_id, key, f"{name}:preview")

    print(f"[{name}] Starting PBR refine...", flush=True)
    ref = api_req("POST", API_BASE, key, {
        "mode": "refine",
        "preview_task_id": prev_id,
        "enable_pbr": True,
    })
    ref_id = ref["result"]
    result = wait_for(ref_id, key, f"{name}:refine")
    glb_url = result["model_urls"]["glb"]
    req = urllib.request.Request(glb_url, headers={"User-Agent": "NorthPerthOracle/1.0"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        raw_out.write_bytes(resp.read())
    kb = raw_out.stat().st_size / 1024
    print(f"[{name}] Saved {raw_out.name} ({kb:.1f} KB)", flush=True)
    return name


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    key = load_api_key()
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        futs = [ex.submit(generate_one, name, cfg, key) for name, cfg in ASSETS.items()]
        for f in concurrent.futures.as_completed(futs):
            print(f"COMPLETED: {f.result()}", flush=True)


if __name__ == "__main__":
    main()
