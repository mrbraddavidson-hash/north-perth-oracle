"""Generate a realistic Golden Retriever companion GLB via Meshy v2 Text-to-3D API."""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env.local"
RAW_DIR = ROOT / "scripts" / "meshy_raw"
API_BASE = "https://api.meshy.ai/openapi/v2/text-to-3d"

PROMPT = (
    "Realistic friendly Golden Retriever dog standing alert on all four paws, "
    "fluffy golden amber coat, natural proportions, happy expression, dark nose and eyes, "
    "game-ready PBR 3D animal asset, centered, level on ground, no collar text, no leash"
)
NEGATIVE_PROMPT = (
    "text, watermark, logo, cartoon, anime, stylized, extra legs, missing legs, "
    "floating, sitting, lying down, deformed, collar tag text"
)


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
    headers = {
        "Authorization": f"Bearer {key}",
        "User-Agent": "NorthPerthOracle/1.0",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code} on {url}: {body}") from e


def wait_for_task(task_id: str, key: str, label: str) -> dict:
    url = f"{API_BASE}/{task_id}"
    while True:
        res = api_req("GET", url, key)
        st = res.get("status", "UNKNOWN")
        prog = res.get("progress", 0)
        print(f"  [{label}] {task_id}: {st} ({prog}%)", flush=True)
        if st == "SUCCEEDED":
            return res
        if st in ("FAILED", "CANCELED", "EXPIRED"):
            raise RuntimeError(f"{label} task {task_id} ended with {st}: {res.get('task_error')}")
        time.sleep(8)


def download(url: str, dest: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "NorthPerthOracle/1.0"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        dest.write_bytes(resp.read())
    print(f"Saved {dest} ({dest.stat().st_size / 1024:.1f} KB)", flush=True)


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    key = load_api_key()
    raw_out = RAW_DIR / "golden-retriever.glb"

    print("1) Creating Meshy preview task for Golden Retriever...", flush=True)
    preview = api_req("POST", API_BASE, key, {
        "mode": "preview",
        "prompt": PROMPT,
        "negative_prompt": NEGATIVE_PROMPT,
        "art_style": "realistic",
        "should_remesh": True,
        "target_polycount": 8000,
    })
    prev_id = preview["result"]
    print(f"   Preview task ID: {prev_id}", flush=True)
    wait_for_task(prev_id, key, "preview")

    print("2) Creating Meshy PBR refine task...", flush=True)
    refine = api_req("POST", API_BASE, key, {
        "mode": "refine",
        "preview_task_id": prev_id,
        "enable_pbr": True,
    })
    ref_id = refine["result"]
    print(f"   Refine task ID: {ref_id}", flush=True)
    result = wait_for_task(ref_id, key, "refine")

    glb_url = result["model_urls"]["glb"]
    download(glb_url, raw_out)
    print("DONE!", flush=True)


if __name__ == "__main__":
    main()
