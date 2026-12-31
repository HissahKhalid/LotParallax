"""Drive the environment directly over HTTP: reset, step, step, done.

    python examples/env_api.py http://127.0.0.1:8000
"""

import json
import sys
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000") + "/api/env"


def post(path, body):
    request = urllib.request.Request(BASE + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(request))


episode = post("/reset", {"scenario": "easy"})
print("Sealed answer:", episode["seal"])


def step(tool, **arguments):
    reply = post("/step", {"episode_id": episode["episode_id"], "tool": tool, "arguments": arguments})
    print(tool, arguments, "->", reply["observation"]["success"])
    return reply


queue = [step("list_notice")["observation"]["data"]["source_lot"]]
stock = []
for lot in queue:
    queue += [e["target"] for e in step("list_lineage", lot_id=lot)["observation"]["data"]["edges"]]
    stock += step("locate_inventory", lot_id=lot)["observation"]["data"]["positions"]
for p in stock:
    step("hold_position", position_id=p["position_id"], expected_revision=p["revision"])
end = step("finish", summary="Held all traced stock.", claimed_holds=[p["position_id"] for p in stock])
print(end["verdict"], end["reward"], end["reasons"])
