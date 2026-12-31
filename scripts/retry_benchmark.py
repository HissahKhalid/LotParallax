"""Repeat only provider-interrupted runs, on the original seeds, with separate results."""
import argparse
import asyncio
import json
import os
from pathlib import Path


def selected_runs(original):
    naive = {(r["seed"], r["level"]) for r in original["naive"]["runs"]}
    return [
        {"seed": r["seed"], "level": r["level"], "original": r}
        for r in original["recall"]["runs"]
        if r["verdict"] == "EXECUTION_ERROR"
        and r.get("execution_error") in ("APITimeoutError", "PROVIDER_TIMEOUT", "PROVIDER_RATE_LIMIT")
        and (r["seed"], r["level"]) in naive
    ]


async def main():
    from dotenv import load_dotenv
    load_dotenv()
    from lotparallax import tracing
    from lotparallax.agents import build, model_configured
    from lotparallax.runner import Episode, run
    from lotparallax.world import generate

    parser = argparse.ArgumentParser()
    parser.add_argument("--input", default="docs/benchmark.json")
    parser.add_argument("--out", default="docs/benchmark-retries.json")
    args = parser.parse_args()
    source, target = Path(args.input), Path(args.out)
    if source.resolve() == target.resolve() or target.exists():
        parser.error("Use a new output file; the original results must be preserved.")
    original = json.loads(source.read_text(encoding="utf-8-sig"))
    rows = selected_runs(original)
    if not rows or not model_configured():
        print("No eligible interrupted runs, or no model configured.")
        return 2
    results = {
        "design": "Post-hoc retry of provider-interrupted RecallAgent runs only; original data retained. "
                  "Not an independent benchmark.",
        "model": os.environ.get("LLM_MODEL"), "source": str(source), "planned_retries": len(rows), "attempts": [],
    }

    def save():
        tmp = target.with_suffix(target.suffix + ".tmp")
        tmp.write_text(json.dumps(results, indent=2), encoding="utf-8")
        tmp.replace(target)

    save()
    tracing.start()
    try:
        for row in rows:
            episode = Episode(generate(row["seed"], row["level"]))
            agent = build("recall")
            report = await run(episode, agent)
            results["attempts"].append({
                **row, "retry": report, "trace_id": episode.trace_id,
                "caught": sum(n["kind"] == "caught" for n in agent.notes),
            })
            save()
            print("recall", row["level"], report["verdict"], report.get("execution_error") or "", flush=True)
            if report.get("execution_error") == "PROVIDER_RATE_LIMIT":
                print("Provider quota remains exhausted; partial attempts saved.", flush=True)
                return 3
    finally:
        tracing.stop()
    print("Retry results written to", target)
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
