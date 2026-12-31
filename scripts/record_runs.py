"""Record real engine runs so the page also works where no server can run.

    python -m scripts.record_runs
"""

import asyncio
import json
import secrets
from pathlib import Path

from lotparallax.agents import CATALOG, build
from lotparallax.runner import Episode, run
from lotparallax.world import SCENARIOS, generate

OUT = Path(__file__).parent.parent / "web" / "public" / "recorded.json"


async def main():
    runs = []
    for scenario in SCENARIOS:
        world = generate(secrets.randbelow(2**31), scenario)  # one world per level, so agents compare fairly
        for key, (name, _, _) in CATALOG.items():
            if key in ("recall", "naive"):
                continue
            episode, agent = Episode(world), build(key, world_salt=world.seed)
            report = await run(episode, agent)
            runs.append({
                "id": f"rec-{scenario}-{key.replace('_', '-')}", "title": world.title, "scenario": scenario,
                "agent": key, "agent_name": name, "status": "complete", "seed_mode": "sealed",
                "seal": episode.seal.sha256, "events": episode.gateway.events, "notes": agent.notes, "plan": None,
                "observed": episode.gateway.snapshot(), "report": report, "trace_id": episode.trace_id,
            })
            print(scenario, name, report["verdict"])
    agents = [
        {"key": k, "name": n, "role": role, "about": about, "ready": k not in ("recall", "naive")}
        for k, (n, role, about) in CATALOG.items()
    ]
    OUT.write_text(json.dumps({"agents": agents, "scenarios": SCENARIOS, "runs": runs}, separators=(",", ":")))
    print(OUT, OUT.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    asyncio.run(main())
