"""Convert the open-source CC BY-SA 4.0 Wikimedia Commons photo of Listowel's Main & Wallace block
into a real 3D PBR GLB via Meshy Pro Image-to-3D API.
"""
import base64
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env.local"
REF_IMG = ROOT / "scripts" / "meshy_raw" / "wiki-main-block-ref.jpg"
RAW_OUT = ROOT / "scripts" / "meshy_raw" / "wiki-main-block.glb"
API_BASE = "https://api.meshy.ai/openapi/v1/image-to-3d"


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
    headers = {"Authorization": f"Bearer {key}", "User-Agent": "ListowelWorld/1.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code} on {url}: {e.read().decode('utf-8', 'replace')}") from e


def main() -> None:
    key = load_api_key()
    b64 = base64.b64encode(REF_IMG.read_bytes()).decode("ascii")
    data_uri = f"data:image/jpeg;base64,{b64}"

    print("1) Sending CC BY-SA 4.0 Wikimedia Listowel block photo to Meshy Image-to-3D...", flush=True)
    res = api_req("POST", API_BASE, key, {
        "image_url": data_uri,
        "enable_pbr": True,
        "should_remesh": True,
        "should_texture": True,
        "target_polycount": 12000,
    })
    tid = res["result"]
    print(f"   Task ID: {tid}", flush=True)

    while True:
        st_res = api_req("GET", f"{API_BASE}/{tid}", key)
        st = st_res.get("status", "UNKNOWN")
        prog = st_res.get("progress", 0)
        print(f"   [image-to-3d] {st} ({prog}%)", flush=True)
        if st == "SUCCEEDED":
            glb_url = st_res["model_urls"]["glb"]
            req = urllib.request.Request(glb_url, headers={"User-Agent": "ListowelWorld/1.0"})
            with urllib.request.urlopen(req, timeout=180) as r:
                RAW_OUT.write_bytes(r.read())
            print(f"Saved {RAW_OUT} ({RAW_OUT.stat().st_size / 1024:.1f} KB)", flush=True)
            break
        if st in ("FAILED", "CANCELED", "EXPIRED"):
            raise RuntimeError(f"Meshy Image-to-3D failed: {st} {st_res.get('task_error')}")
        time.sleep(8)


if __name__ == "__main__":
    main()
