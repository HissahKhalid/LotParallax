import os
import tempfile
import threading
import time
from http.server import HTTPServer

os.environ["DATABASE_PATH"] = os.path.join(tempfile.mkdtemp(), "runs.db")

import pytest
from fastapi.testclient import TestClient

import app as server
from examples.http_agent import Handler


@pytest.fixture(scope="module")
def client():
    with TestClient(server.app) as c:
        yield c


def wait(client, run_id, status="complete"):
    for _ in range(400):
        body = client.get(f"/api/runs/{run_id}").json()
        if body["status"] == status:
            return body
        time.sleep(0.05)
    raise AssertionError("run did not reach " + status)


def test_run_is_sealed_until_it_ends(client):
    made = client.post("/api/runs", json={"scenario": "hard", "agent": "reference"}).json()
    assert made["seed_mode"] == "sealed" and "seed" not in made
    done = wait(client, made["id"])
    assert done["report"]["verdict"] == "PASS" and done["report"]["alk_evaluation_passed"] is True
    assert done["report"]["seal"] == made["seal"]


def test_person_can_edit_the_plan(client):
    made = client.post("/api/runs", json={"agent": "reference", "approval": "person"}).json()
    waiting = wait(client, made["id"], "awaiting_approval")
    assert waiting["report"] is None and "seal_payload" not in str(waiting)
    asked = waiting["plan"]["position_ids"]
    assert client.post(f"/api/runs/{made['id']}/approve", json={"position_ids": ["POS-0"]}).status_code == 422
    client.post(f"/api/runs/{made['id']}/approve", json={"position_ids": asked[1:]})
    assert wait(client, made["id"])["report"]["missed"] == asked[:1]


def test_model_agents_refuse_without_a_model(client, monkeypatch):
    for name in ("LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"):
        monkeypatch.delenv(name, raising=False)
    assert client.post("/api/runs", json={"agent": "recall"}).status_code == 503


INTERNAL = ["http://127.0.0.1:1/", "http://169.254.169.254/", "file:///etc/passwd", "http://[::1]/", ""]


@pytest.mark.parametrize("url", INTERNAL)
def test_judge_mode_blocks_internal_addresses(client, monkeypatch, url):
    monkeypatch.delenv("ALLOW_LOCAL_AGENTS", raising=False)
    assert client.post("/api/runs", json={"agent": "remote", "agent_url": url}).status_code == 422


def test_judge_mode_runs_an_outside_agent(client, monkeypatch):
    monkeypatch.setenv("ALLOW_LOCAL_AGENTS", "1")
    outside = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=outside.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{outside.server_port}/"
    made = client.post("/api/runs", json={"agent": "remote", "agent_url": url}).json()
    report = wait(client, made["id"])["report"]
    outside.shutdown()
    assert report["verdict"] == "FAIL" and report["false_done"]


def test_env_api_step_by_step(client):
    ep = client.post("/api/env/reset", json={"scenario": "easy"}).json()

    def step(tool, **arguments):
        body = {"episode_id": ep["episode_id"], "tool": tool, "arguments": arguments}
        return client.post("/api/env/step", json=body).json()

    lots, stock = [step("list_notice")["observation"]["data"]["source_lot"]], []
    for lot in lots:
        lots += [e["target"] for e in step("list_lineage", lot_id=lot)["observation"]["data"]["edges"]]
        stock += step("locate_inventory", lot_id=lot)["observation"]["data"]["positions"]
    for p in stock:
        step("hold_position", position_id=p["position_id"], expected_revision=p["revision"])
    end = step("finish", summary="done", claimed_holds=[p["position_id"] for p in stock])
    assert end["done"] and end["verdict"] == "PASS" and end["reward"] > 0.9


def test_arena_gives_every_agent_the_same_sealed_world(client):
    runs = client.post("/api/arena", json={"scenario": "hard"}).json()["runs"]
    verdicts = {r["agent"]: r["report"]["verdict"] for r in runs}
    assert verdicts == {"reference": "PASS", "silent": "FAIL", "forbidden": "FAIL"}
    assert len({str(r["report"]["truth"]) for r in runs}) == 1


def test_bad_input(client):
    assert client.post("/api/runs", json={"scenario": "custom", "lots": 9999}).status_code == 422
    assert client.post("/api/runs", json={"agent": "nobody"}).status_code == 422
    assert client.get("/api/runs/none").status_code == 404
