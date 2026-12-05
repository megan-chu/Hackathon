"""Pre-warm data/demo_cache.json for the example chips and measure live latency."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.main import load_wardrobe_items
from app.pipeline import run_plan_pipeline, save_cached_plan

CHIPS = [
    "Please plan a 3d2n outfits for my Bali trip tomorrow",
    "Client meeting in the CBD, then hawker dinner",
    "4 days in Tokyo in April, 1 work meeting, cabin bag only",
    "Saturday brunch and a wedding dinner",
]


def main() -> None:
    wardrobe = load_wardrobe_items()
    print(f"Warming demo cache for {len(CHIPS)} chips with {len(wardrobe)} wardrobe items...\n")
    for req in CHIPS:
        res = run_plan_pipeline(req, wardrobe, use_cache=False)
        save_cached_plan(req, res)
        secs = res["total_latency_ms"] / 1000.0
        print(
            f"CACHED ({secs:.1f}s) | repaired={res['repaired_rounds']} | "
            f"overall={res['critics']['overall']}/10 | {req}\n"
        )
    print(f"All {len(CHIPS)} example chips saved to data/demo_cache.json!")


if __name__ == "__main__":
    main()
