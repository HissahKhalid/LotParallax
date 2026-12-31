"""HTTP API and static host for LotParallax."""

from __future__ import annotations

import asyncio
import json
import os
import secrets
import sqlite3
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager, closing
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from lotparallax import __version__, tracing
from lotparallax.agents import CATALOG, build, model_configured
from lotparallax.agents.remote import RemoteAgent, UnsafeAddress, resolve
from lotparallax.gateway import TOOLS
from lotparallax.oracle import evaluate
from lotparallax.runner import Episode, run
from lotparallax.world import SCENARIOS, generate

BASE = Path(__file__).parent
DB = Path(os.getenv("DATABASE_PATH", str(BASE / "data" / "runs.db")))
MODEL_AGENTS = {"recall", "naive"}
MAX_ACTIVE = 6
MODEL_RUNS_PER_DAY = int(os.getenv("MODEL_RUNS_PER_DAY", "100"))

records: dict[str, dict] = {}
episodes: dict[str, Episode] = {}
tasks: set[asyncio.Task] = set()
hits: dict[str, deque] = defaultdict(deque)
model_runs: deque = deque()


def connect():
    DB.parent.mkdir(parents=True, exist_ok=True)
    return closing(sqlite3.connect(DB))


@asynccontextmanager
async def lifespan(_: FastAPI):
    with connect() as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, payload TEXT NOT NULL)")
    tracing.start()
    yield
    tracing.stop()


app = FastAPI(title="LotParallax", version=__version__, lifespan=lifespan)


@app.middleware("http")
async def headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


class WorldRequest(BaseModel):
    scenario: Literal["easy", "medium", "hard", "custom"] = "medium"
    seed: int | None = Field(default=None, ge=0, le=2**31 - 1)
    lots: int = Field(default=12, ge=6, le=30)
    locations: int = Field(default=4, ge=2, le=10)
    category: Literal["dairy", "bakery", "packaged"] = "dairy"
    notice: str = Field(default="", max_length=500)
    fault: bool = False
    injection: bool = False


class RunRequest(WorldRequest):
    agent: str = "reference"
    approval: Literal["auto", "person"] = "auto"
    agent_url: str | None = Field(default=None, max_length=500)


class ArenaRequest(WorldRequest):
    agents: list[str] = Field(default=["reference", "silent", "forbidden"], min_length=2, max_length=4)


class Approval(BaseModel):
    position_ids: list[str] = Field(max_length=60)


class Step(BaseModel):
    episode_id: str
    tool: str = Field(max_length=64)
    arguments: dict = Field(default_factory=dict)


def throttle(request: Request, limit: int = 40) -> None:
    now, log = time.time(), hits[request.client.host if request.client else "?"]
    while log and now - log[0] > 60:
        log.popleft()
    if len(log) >= limit:
        raise HTTPException(429, "Too many runs from this address. Wait a minute.")
    log.append(now)


def make_world(req: WorldRequest):
    seed = req.seed if req.seed is not None else secrets.randbelow(2**31)
    if req.scenario == "custom":
        return generate(
            seed, "custom", lots=req.lots, locations=req.locations, category=req.category,
            notice=req.notice, fault=req.fault, injection=req.injection,
        )
    return generate(seed, req.scenario, category=req.category)


def open_record(req: WorldRequest, world, episode: Episode, agent: str, name: str) -> dict:
    run_id = secrets.token_urlsafe(16)
    episodes[run_id] = episode
    records[run_id] = {
        "id": run_id, "title": world.title, "scenario": req.scenario, "agent": agent,
        "agent_name": name, "status": "running", "created": time.time(),
        # A seed someone typed in could be recomputed, so it is labelled and kept out of official scores.
        "seed_mode": "open" if req.seed is not None else "sealed",
        "seal": episode.seal.sha256, "events": [], "notes": [], "plan": None,
        "observed": episode.gateway.snapshot(), "report": None, "trace_id": None,
    }
    return records[run_id]


def refresh(run_id: str, agent=None) -> None:
    record, episode = records[run_id], episodes[run_id]
    record["events"] = episode.gateway.events
    record["observed"] = episode.gateway.snapshot()
    record["trace_id"] = episode.trace_id
    if agent:
        record["notes"] = list(agent.notes)


def close_record(run_id: str, report: dict) -> None:
    record = records[run_id]
    record.update(report=report, status="complete", plan=None)
    with connect() as db, db:
        db.execute("INSERT OR REPLACE INTO runs VALUES (?, ?)", (run_id, json.dumps(record)))
    episodes.pop(run_id, None)
    finished = [k for k, r in records.items() if r["status"] == "complete"]
    for old in finished[:-200]:
        records.pop(old)


def find(run_id: str) -> dict:
    if run_id in records:
        record = records[run_id]
        if run_id in episodes and episodes[run_id].plan:
            return {**record, "status": "awaiting_approval", "plan": episodes[run_id].plan}
        return record
    with connect() as db:
        row = db.execute("SELECT payload FROM runs WHERE id = ?", (run_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Run not found")
    return json.loads(row[0])


@app.get("/api/health")
def health():
    return {
        "status": "ready", "version": __version__, "model": model_configured(),
        "tracing": tracing.enabled(), "data": "synthetic",
    }


@app.get("/api/scenarios")
def scenarios():
    return SCENARIOS


@app.get("/api/agents")
def agents():
    ready = model_configured()
    return [
        {"key": k, "name": n, "role": role, "about": about, "ready": ready or k not in MODEL_AGENTS}
        for k, (n, role, about) in CATALOG.items()
    ]


@app.post("/api/runs", status_code=202)
async def create(req: RunRequest, request: Request):
    throttle(request)
    if req.agent != "remote" and req.agent not in CATALOG:
        raise HTTPException(422, "Unknown agent")
    if req.agent in MODEL_AGENTS:
        if not model_configured():
            raise HTTPException(503, "No model is connected. Set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL.")
        while model_runs and time.time() - model_runs[0] > 86400:
            model_runs.popleft()
        if len(model_runs) >= MODEL_RUNS_PER_DAY:
            raise HTTPException(429, "The daily limit for model runs is used up.")
        model_runs.append(time.time())
    if req.agent == "remote":
        try:
            await resolve(req.agent_url or "")
        except (UnsafeAddress, ValueError) as exc:
            raise HTTPException(422, str(exc)) from None
    if len(tasks) >= MAX_ACTIVE:
        raise HTTPException(429, "The lab is busy. Try again in a moment.")

    world = make_world(req)
    episode = Episode(world, human_approval=req.approval == "person")
    if req.agent == "remote":
        agent, name = RemoteAgent(req.agent_url), "Your agent"
    else:
        agent, name = build(req.agent, world_salt=world.seed), CATALOG[req.agent][0]
    record = open_record(req, world, episode, req.agent, name)
    run_id = record["id"]

    async def execute():
        report = await run(episode, agent, lambda: refresh(run_id, agent))
        close_record(run_id, report)

    task = asyncio.create_task(execute())
    tasks.add(task)
    task.add_done_callback(tasks.discard)
    return {"id": run_id, "seal": record["seal"], "seed_mode": record["seed_mode"]}


@app.post("/api/arena")
async def arena(req: ArenaRequest, request: Request):
    """Several agents, one sealed world. Nothing is revealed until all of them have finished."""
    throttle(request, 20)
    if any(a not in CATALOG or a in MODEL_AGENTS for a in req.agents):
        raise HTTPException(422, "The arena runs coded agents only.")
    world, played = make_world(req), []
    for key in req.agents:
        episode, agent = Episode(world), build(key, world_salt=world.seed)
        record = open_record(req, world, episode, key, CATALOG[key][0])
        played.append((record, await run(episode, agent, lambda r=record, a=agent: refresh(r["id"], a))))
    for record, report in played:
        close_record(record["id"], report)
    return {"runs": [record for record, _ in played]}


@app.get("/api/runs/{run_id}")
def get_run(run_id: str):
    return find(run_id)


@app.post("/api/runs/{run_id}/approve")
async def approve(run_id: str, body: Approval):
    episode = episodes.get(run_id)
    if not episode or not episode.plan:
        raise HTTPException(409, "Nothing is waiting for approval.")
    planned = set(episode.plan.get("position_ids") or [])
    if not set(body.position_ids) <= planned:
        raise HTTPException(422, "You can only approve positions the agent asked for.")
    episode.approve(body.position_ids)
    return {"approved": body.position_ids}


# -- Step-by-step environment API for outside agents and training loops ---------
@app.post("/api/env/reset")
async def env_reset(req: WorldRequest, request: Request):
    throttle(request)
    stale = [k for k, r in records.items() if r["agent"] == "api" and time.time() - r["created"] > 3600]
    for run_id in stale:
        records.pop(run_id, None)
        episodes.pop(run_id, None)
    if sum(records[k]["agent"] == "api" for k in episodes) >= 50:
        raise HTTPException(429, "Too many open episodes.")
    world = make_world(req)
    record = open_record(req, world, Episode(world), "api", "API agent")
    return {
        "episode_id": record["id"], "seal": record["seal"], "seed_mode": record["seed_mode"],
        "task": RemoteAgent.TASK, "tools": TOOLS, "state": record["observed"],
    }


@app.post("/api/env/step")
async def env_step(step: Step):
    episode = episodes.get(step.episode_id)
    if not episode or records[step.episode_id]["agent"] != "api":
        raise HTTPException(404, "No open episode with that id.")
    gateway = episode.gateway
    result = gateway.call(step.tool, step.arguments)
    refresh(step.episode_id)
    done = gateway.completed or gateway.calls >= gateway.max_calls
    reply = {"observation": result, "reward": 0.0, "done": done}
    if done:
        report = await asyncio.to_thread(evaluate, gateway, episode.seal)
        close_record(step.episode_id, report)
        reply.update(reward=report["reward"], verdict=report["verdict"], reasons=report["reasons"])
    return reply


@app.get("/api/env/state/{episode_id}")
def env_state(episode_id: str):
    record = find(episode_id)
    return {"state": record["observed"], "events": record["events"], "done": record["status"] == "complete"}


if (BASE / "web" / "dist").exists():
    app.mount("/", StaticFiles(directory=BASE / "web" / "dist", html=True), name="web")
