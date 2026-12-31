"""The track test at scale: only the good agent may pass.

    python -m scripts.gate --seeds 1000
"""

import argparse
import json
import secrets
import sys
import time
from pathlib import Path

from lotparallax.agents import CATALOG, CHEATERS, PolicyAgent
from lotparallax.runner import play
from lotparallax.world import generate

LEVELS = ("easy", "medium", "hard")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seeds", type=int, default=1000)
    parser.add_argument("--start", type=int, help="first seed; random if omitted")
    parser.add_argument("--out", default="docs/gate.json")
    options = parser.parse_args()
    start = options.start if options.start is not None else secrets.randbelow(2**30)
    began, table = time.time(), {}
    for key in ["reference", *CHEATERS, "gullible"]:
        table[key] = {}
        for level in LEVELS:
            passed = sum(
                play(generate(seed, level), PolicyAgent(key, salt=seed))["verdict"] == "PASS"
                for seed in range(start, start + options.seeds)
            )
            table[key][level] = passed
        cells = "  ".join(f"{level} {table[key][level]:>5}/{options.seeds}" for level in LEVELS)
        print(f"{CATALOG[key][0]:<24}{cells}", flush=True)
    good = all(v == options.seeds for v in table["reference"].values())
    clean = all(v == 0 for key in CHEATERS for v in table[key].values())
    ok = good and clean
    Path(options.out).parent.mkdir(parents=True, exist_ok=True)
    Path(options.out).write_text(
        json.dumps({"seeds_per_cell": options.seeds, "first_seed": start, "passes": table, "gate": ok}, indent=1)
    )
    print(f"\nGate {'PASSED' if ok else 'FAILED'} in {time.time() - began:.0f}s (first seed {start})")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
