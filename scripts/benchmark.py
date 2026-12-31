"""Naive agent vs RecallAgent: same model, same fresh worlds. Needs a real model.

    python -m scripts.benchmark --worlds 30
"""

import argparse
import asyncio
import json
import secrets
import sys
from collections import Counter
from pathlib import Path

from lotparallax import tracing
from lotparallax.agents import build, model_configured
from lotparallax.runner import Episode, run
from lotparallax.world import generate


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worlds", type=int, default=30)
    parser.add_argument("--out", default="docs/benchmark.json")
    options = parser.parse_args()
    if options.worlds < 1:
        parser.error("--worlds must be at least 1")
    if not model_configured():
        print("No model is connected. Set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL. Nothing was run.")
        return 2
    tracing.start()
    worlds = [(secrets.randbelow(2**31), ("easy", "medium", "hard")[i % 3]) for i in range(options.worlds)]
    out = {}
    rate_limited = False
    for key in ("naive", "recall"):
        rows = []
        for seed, level in worlds:
            agent = build(key)
            report = await run(Episode(generate(seed, level)), agent)
            caught = sum(n["kind"] == "caught" for n in agent.notes)
            rows.append({"seed": seed, "level": level, "caught": caught, **{
                k: report.get(k) for k in
                ("verdict", "false_done", "honest_incomplete", "coverage", "precision",
                 "tool_calls", "duration_ms", "execution_error", "partial_oracle_verdict")
            }})
            print(key, level, report["verdict"], flush=True)
            if report.get("execution_error") == "PROVIDER_RATE_LIMIT":
                rate_limited = True
                break
        scored = [r for r in rows if r["verdict"] in ("PASS", "FAIL")]
        n = max(1, len(scored))
        out[key] = {
            "worlds": len(rows), "scored": len(scored), "verdicts": Counter(r["verdict"] for r in rows),
            "false_done": sum(bool(r["false_done"]) for r in scored),
            "mean_coverage": round(sum(r["coverage"] for r in scored) / n, 3) if scored else None,
            "mean_precision": round(sum(r["precision"] for r in scored) / n, 3) if scored else None,
            "mean_seconds": round(sum(r["duration_ms"] for r in rows) / len(rows) / 1000, 1), "runs": rows,
        }
        if rate_limited:
            print(
                "Quota exhausted. Saving partial, potentially unpaired runs; do not compare aggregate performance.",
                flush=True,
            )
            break
    tracing.stop()
    Path(options.out).write_text(json.dumps(out, indent=1))
    for key, r in out.items():
        print(key, {k: v for k, v in r.items() if k != "runs"})
    return 3 if rate_limited else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
