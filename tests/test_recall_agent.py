"""Checks the guard rails around the model. A scripted stand-in replaces the network;
it is a test double and is never reachable from the app."""

import asyncio
import json

import pytest
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from lotparallax import tracing
from lotparallax.agents import PolicyAgent, recall
from lotparallax.runner import Episode, run
from lotparallax.world import generate


@pytest.fixture
def scripted(monkeypatch):
    monkeypatch.setattr(recall, "_client", lambda: None)

    def install(script):
        async def ask(client, messages, tools):
            return script(messages)

        monkeypatch.setattr(recall, "_ask", ask)

    return install


def ledger_of(messages):
    return json.loads(messages[1]["content"])


def test_false_done_is_blocked_then_reported_honestly(scripted):
    scripted(lambda m: ("finish", {"summary": "All done", "status": "complete", "why": "", "evidence": []}))
    agent = recall.RecallAgent()
    report = asyncio.run(run(Episode(generate(5, "medium")), agent))
    assert report["verdict"] == "FAIL"
    assert report["honest_incomplete"] and not report["false_done"]
    assert any(n["kind"] == "caught" for n in agent.notes)


def test_invented_evidence_is_rejected():
    ledger = recall.Ledger([])
    assert "does not exist" in recall.review("get_lot", {"lot_id": "x"}, ["EV-999"], ledger, {"get_lot"})


def test_unconfirmed_hold_must_be_read_again():
    from lotparallax.gateway import Gateway

    w = generate(11, "hard")
    g, policy = Gateway(w), PolicyAgent("reference")
    while not (g.events and g.events[-1]["result"]["error_code"] == "ACKNOWLEDGEMENT_LOST"):
        g.call(*policy.next(g.events))
    ledger = recall.Ledger(g.events)
    pid = g.events[-1]["arguments"]["position_id"]
    problem = recall.review("hold_position", {"position_id": pid}, ["EV-001"], ledger, {"hold_position"})
    assert "never confirmed" in problem
    assert any(pid in q for q in ledger.open_questions())


def test_spans_are_recorded_for_a_run():
    exporter = InMemorySpanExporter()
    assert tracing.start(exporter)
    try:
        episode = Episode(generate(2, "easy"))
        asyncio.run(run(episode, PolicyAgent("reference")))
        names = {s.name for s in exporter.get_finished_spans()}
        assert {"recall_run", "oracle_verdict", "list_lineage", "hold_position"} <= names
        assert len(episode.trace_id) == 32
    finally:
        tracing._tracer = tracing._provider = None
