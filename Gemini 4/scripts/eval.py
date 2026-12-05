"""Phase 7: 8-scenario evaluation benchmark for Closet Kaki.

Runs the full plan -> Rule Checker (+ Python auto-fix) -> 3 Critics -> Fixer pipeline
across 8 varied Singapore & travel scenarios (including a 5-day 3°C winter trip that
triggers gemini-4-carbon and verifies honest winter-gap flagging).

Outputs: data/eval_results.md (judge-ready markdown table + summary metrics).
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.main import load_wardrobe_items
from app.pipeline import run_plan_pipeline

SCENARIOS = [
    ("CBD client meeting + hawker", "Client meeting in the CBD, then hawker dinner"),
    ("Tokyo 4D April + meeting", "4 days in Tokyo in April, 1 work meeting, cabin bag only"),
    ("Brunch + wedding dinner", "Saturday brunch and a wedding dinner"),
    ("Rainy SG office commute", "Rainy weekday commute to the office in Singapore"),
    ("Hokkaido 5D 3°C winter (gap)", "5 days in Hokkaido in January at 3°C, snow sightseeing"),
    ("Marina Bay job interview", "Job interview at a tech company in Marina Bay"),
    ("Bali 3D beach weekend", "3 days beach weekend in Bali, carry-on only"),
    ("Gym then office (SG)", "Morning gym session then casual office afternoon in Singapore"),
]


def _active_pass_rate(checks: list[dict]) -> tuple[int, int]:
    active = [c for c in checks if c.get("status") != "skip"]
    passed = sum(1 for c in active if c.get("status") in ("pass", "fixed"))
    return passed, len(active)


def _planner_model(timings: list[dict]) -> str:
    for t in timings:
        if t.get("step") == "Outfit Planner":
            return t.get("model", "-")
    return "-"


def main() -> None:
    wardrobe = load_wardrobe_items()
    print(f"Running 8-scenario eval with {len(wardrobe)} wardrobe items...\n")

    rows: list[dict] = []
    t_all = time.perf_counter()

    for label, prompt in SCENARIOS:
        print(f"--- Running: {label} ---", flush=True)
        res = run_plan_pipeline(prompt, wardrobe, use_cache=False)

        rounds = res.get("rounds") or []
        before_checks = rounds[0]["checks"] if rounds else res["checks"]
        after_checks = res["checks"]

        b_pass, b_tot = _active_pass_rate(before_checks)
        a_pass, a_tot = _active_pass_rate(after_checks)

        before_score = (
            res["before_critics"]["overall"]
            if res.get("before_critics")
            else res["critics"]["overall"]
        )
        after_score = res["critics"]["overall"]
        gaps = res["plan"].get("gaps") or []
        latency_s = res["total_latency_ms"] / 1000.0
        model = _planner_model(res["timings"])

        row = {
            "label": label,
            "model": model,
            "before_checks": f"{b_pass}/{b_tot}",
            "after_checks": f"{a_pass}/{a_tot}",
            "b_pass": b_pass,
            "b_tot": b_tot,
            "a_pass": a_pass,
            "a_tot": a_tot,
            "before_score": before_score,
            "after_score": after_score,
            "rounds": res["repaired_rounds"],
            "gap_flagged": "Yes" if gaps else "—",
            "latency_s": latency_s,
        }
        rows.append(row)
        print(
            f"DONE {label} | model={model} | checks {row['before_checks']} -> {row['after_checks']} | "
            f"score {before_score} -> {after_score} | rounds={row['rounds']} | gap={row['gap_flagged']} | {latency_s:.1f}s\n",
            flush=True,
        )

    tot_b_pass = sum(r["b_pass"] for r in rows)
    tot_b_tot = sum(r["b_tot"] for r in rows)
    tot_a_pass = sum(r["a_pass"] for r in rows)
    tot_a_tot = sum(r["a_tot"] for r in rows)
    pct_before = round(100.0 * tot_b_pass / max(1, tot_b_tot))
    pct_after = round(100.0 * tot_a_pass / max(1, tot_a_tot))
    avg_score = round(sum(r["after_score"] for r in rows) / max(1, len(rows)), 2)
    avg_lat = round(sum(r["latency_s"] for r in rows) / max(1, len(rows)), 1)

    lines = [
        "# Closet Kaki — Evaluation Results (8 Scenarios)",
        "",
        f"- **Hard rule checks passed:** **{pct_before}% → {pct_after}%** after repair (`{tot_b_pass}/{tot_b_tot}` → `{tot_a_pass}/{tot_a_tot}`)",
        f"- **Average 3-critic score (final):** **{avg_score}/10**",
        f"- **Average end-to-end latency:** **{avg_lat}s**",
        f"- **Total eval runtime:** `{time.perf_counter() - t_all:.1f}s`",
        "",
        "| Scenario | Planner Model | Checks Before | Checks After | Critic Score | Repair Rounds | Gap Flagged | Latency |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for r in rows:
        score_str = (
            f"{r['before_score']} → {r['after_score']}"
            if r["before_score"] != r["after_score"]
            else f"{r['after_score']}"
        )
        lines.append(
            f"| {r['label']} | `{r['model']}` | {r['before_checks']} | {r['after_checks']} | "
            f"{score_str}/10 | {r['rounds']} | {r['gap_flagged']} | {r['latency_s']:.1f}s |"
        )

    out_path = ROOT_DIR / "data" / "eval_results.md"
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Saved evaluation report to {out_path}")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
