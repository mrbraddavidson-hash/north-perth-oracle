"""Generate a cohesive 20-model Listowel Ontario building kit via Meshy v2 API.

Runs up to 4 concurrent preview->refine tasks and resumes cleanly if interrupted.
Never prints API keys.
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env.local"
RAW_DIR = ROOT / "scripts" / "meshy_raw" / "kit20"
API_BASE = "https://api.meshy.ai/openapi/v2/text-to-3d"

STYLE = (
    ", consistent realistic small-town Ontario architectural diorama style, clean PBR materials, "
    "game-ready exterior building, solid watertight base resting flat on the ground, "
    "no surrounding lawn or road plane, no trees, no cars, no people, no text, no logos, no signs"
)
NEG = (
    "text, watermark, logo, letters, signs, people, cars, trees, bushes, ground plane, lawn, "
    "road, floating, broken, hollow, cartoon, anime, distorted, ruins, interior cutaway"
)

BUILDINGS = [
    # 5 Downtown Heritage Storefronts
    ("storefront-brick-red", "2-storey Victorian red brick Ontario downtown storefront with arched upper windows, cream stone lintels, dark recessed ground-floor shopfront, molded dark cornice, flat roof", 6000),
    ("storefront-brick-buff", "2-storey warm buff cream brick Ontario downtown storefront with classic dark green wood window trim, recessed double entry door, molded cornice parapet, flat roof", 6000),
    ("storefront-stone-corner", "2-storey limestone corner commercial building with chamfered corner entrance doorway, dentil stone cornice, tall arched ground-floor display windows, flat roof", 6500),
    ("storefront-row-pair", "Attached pair of narrow 2-storey historic Ontario main street shops, one terracotta brick and one slate-painted brick, stepped parapet roof, recessed glass shopfronts", 6500),
    ("bank-heritage", "Classic small-town Ontario red brick and limestone bank building with subtle stone pilasters, recessed front entry portico, tall clean windows, neat flat parapet roof", 6000),
    # 7 Residential Houses
    ("house-bungalow-cream", "Classic 1-storey Ontario bungalow house with cream horizontal vinyl siding, charcoal gabled asphalt shingle roof, small covered front porch, brick chimney, clean windows", 5500),
    ("house-bungalow-brick", "Classic 1-storey red brick Ontario ranch bungalow with hipped dark slate shingle roof, stone foundation base, wide front picture window, neat front steps", 5500),
    ("house-century-brick", "Historic 1.5-storey red brick Ontario century town house with steep gabled shingle roof, front dormer window, covered wooden front veranda porch, brick chimney", 6000),
    ("house-twostorey-siding", "2-storey small-town Ontario family home with sage-grey clapboard siding, dark shingle gable roof, front porch with white columns, dark shuttered windows", 5500),
    ("house-twostorey-brick", "2-storey warm tan brick Ontario family house with attached double garage, hipped brown shingle roof, stone window sills, clean neat roofline", 6000),
    ("house-victorian-gable", "Charming small-town Ontario Victorian gable-front house with warm taupe brick, crisp white wood trim, deep slate roof, bay window, tall brick chimney", 6000),
    ("house-duplex-modern", "Clean modern small-town Ontario semi-detached duplex with stone veneer lower band, light grey siding upper floor, neat charcoal gable roof, symmetrical front doors", 5500),
    # 4 Commercial Plazas & Civic
    ("plaza-strip-unit", "Low-rise small-town Ontario retail strip plaza building with tan stucco and red brick wainscot, flat parapet roof, continuous dark overhang canopy, clean glass storefront bays", 5500),
    ("retail-bigbox", "Clean modern Ontario retail store building with warm greige stucco walls, stepped architectural parapet entrance tower, broad front canopy, clean simple rear walls", 5000),
    ("civic-hall", "Small-town Ontario municipal civic hall office building in red brick and limestone base, flat parapet roof, symmetrical framed glass entrance lobby, tidy modern windows", 6000),
    ("church-brick", "Small-town Ontario red brick church with steep dark slate gable roof, tall pointed arched windows, modest square bell tower with short spire", 6500),
    # 4 Industrial, Farm & Outbuildings
    ("warehouse-metal", "Modern rural Ontario corrugated steel warehouse building with dark grey lower wainscot, light steel walls, tall roll-up bay door, low-slope metal gable roof", 4500),
    ("barn-ontario", "Classic red painted wood Ontario gambrel-roof barn with crisp white trim, hayloft double doors, stone base foundation, small cupola vent on roof ridge", 5500),
    ("garage-detached", "Neat small-town Ontario detached 2-car garage with light grey horizontal siding, two white paneled roll-up doors, charcoal gable shingle roof", 4000),
    ("shed-workshop", "Compact rural Ontario wood and steel workshop outbuilding with dark metal gable roof, single side entry door, two small service windows", 3500),
]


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
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", errors="replace")
            if e.code in (429, 500, 502, 503, 504) and attempt < 2:
                time.sleep(10 * (attempt + 1))
                continue
            raise RuntimeError(f"HTTP {e.code} on {url}: {body}") from e
        except Exception:
            if attempt < 2:
                time.sleep(8)
                continue
            raise


def wait_task(task_id: str, key: str, name: str, stage: str) -> dict:
    url = f"{API_BASE}/{task_id}"
    while True:
        res = api_req("GET", url, key)
        st = res.get("status", "UNKNOWN")
        if st == "SUCCEEDED":
            return res
        if st in ("FAILED", "CANCELED", "EXPIRED"):
            raise RuntimeError(f"{name} {stage} failed: {st} {res.get('task_error')}")
        time.sleep(10)


def generate_one(item: tuple[str, str, int], key: str) -> str:
    name, prompt_core, poly = item
    dest = RAW_DIR / f"{name}.glb"
    if dest.exists() and dest.stat().st_size > 100_000:
        return f"SKIP {name} (already exists: {dest.stat().st_size // 1024} KB)"

    prev = api_req("POST", API_BASE, key, {
        "mode": "preview",
        "prompt": prompt_core + STYLE,
        "negative_prompt": NEG,
        "art_style": "realistic",
        "should_remesh": True,
        "target_polycount": poly,
    })
    prev_id = prev["result"]
    print(f"[START] {name} preview={prev_id}", flush=True)
    wait_task(prev_id, key, name, "preview")

    ref = api_req("POST", API_BASE, key, {
        "mode": "refine",
        "preview_task_id": prev_id,
        "enable_pbr": True,
    })
    ref_id = ref["result"]
    res = wait_task(ref_id, key, name, "refine")

    glb_url = res["model_urls"]["glb"]
    req = urllib.request.Request(glb_url, headers={"User-Agent": "NorthPerthOracle/1.0"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        dest.write_bytes(resp.read())
    kb = dest.stat().st_size // 1024
    print(f"[DONE]  {name} -> {kb} KB", flush=True)
    return f"DONE {name} ({kb} KB)"


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    key = load_api_key()
    ok = 0
    failed = []
    # Run 4 concurrent Meshy jobs to stay friendly with rate limits while finishing fast
    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = {pool.submit(generate_one, b, key): b[0] for b in BUILDINGS}
        for fut in as_completed(futs):
            nm = futs[fut]
            try:
                msg = fut.result()
                print(msg, flush=True)
                ok += 1
            except Exception as e:
                print(f"[FAIL]  {nm}: {e}", flush=True)
                failed.append((nm, str(e)))
    print(f"\nSUMMARY: {ok}/{len(BUILDINGS)} succeeded, {len(failed)} failed.", flush=True)
    if failed:
        for nm, err in failed:
            print(f"  - {nm}: {err}", flush=True)


if __name__ == "__main__":
    main()
