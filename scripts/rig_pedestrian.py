"""Auto-rig pedestrian.glb via Meshy Rigging API to get a real skeletal Walk Cycle GLB!

Uses the already-deployed public URL:
  https://north-perth-oracle.pages.dev/listowel-world/models/pedestrian.glb
Downloads the walking GLB straight to public/listowel-world/models/pedestrian-walk.glb.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env.local"
OUT_GLB = ROOT / "public" / "listowel-world" / "models" / "pedestrian-walk.glb"
MODEL_URL = "https://north-perth-oracle.pages.dev/listowel-world/models/pedestrian.glb"
RIG_API = "https://api.meshy.ai/openapi/v1/rigging"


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
    raise RuntimeError("MESHY_API_KEY not found in .env.local")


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
        body = e.read().decode("utf-8", errors="replace")[:600]
        raise RuntimeError(f"Meshy HTTP {e.code} on {method} {url}: {body}") from e


def main() -> int:
    api_key = load_api_key()
    print(f"Submitting auto-rig request for {MODEL_URL} ...", flush=True)
    created = api_request(
        "POST",
        RIG_API,
        api_key,
        {
            "model_url": MODEL_URL,
            "height_meters": 1.75,
        },
    )
    task_id = created.get("result")
    if not task_id:
        raise RuntimeError(f"No rig task id returned: {created}")
    print(f"Rig task ID: {task_id}", flush=True)

    start = time.time()
    while True:
        res = api_request("GET", f"{RIG_API}/{task_id}", api_key)
        status = res.get("status", "UNKNOWN")
        progress = res.get("progress", 0)
        elapsed = int(time.time() - start)
        print(f"  [rig] {status} ({progress}%) [{elapsed}s]", flush=True)
        if status == "SUCCEEDED":
            break
        if status in ("FAILED", "CANCELED", "EXPIRED"):
            raise RuntimeError(f"Rig failed ({status}): {res.get('task_error')}")
        if elapsed > 600:
            raise RuntimeError("Rig timed out")
        time.sleep(8)

    result_obj = res.get("result") or {}
    anims = result_obj.get("basic_animations") or {}
    walk_url = anims.get("walking_glb_url") or result_obj.get("rigged_character_glb_url")
    if not walk_url:
        raise RuntimeError(f"No walking GLB URL found in result: {json.dumps(result_obj)[:500]}")

    print(f"Downloading walking GLB -> {OUT_GLB} ...", flush=True)
    req = urllib.request.Request(walk_url, headers={"User-Agent": "NorthPerthOracle/1.0"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        OUT_GLB.write_bytes(resp.read())
    print(f"Saved {OUT_GLB} ({OUT_GLB.stat().st_size / (1024 * 1024):.2f} MB)", flush=True)
    print(f"Available basic_animations keys: {list(anims.keys())}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
