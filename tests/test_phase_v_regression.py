"""Regression tests for planning and exact scoring; model responses are test doubles."""
import asyncio
from unittest.mock import patch

from lotparallax.agents import recall
from lotparallax.gateway import Gateway, TOOLS
from lotparallax.oracle import _alk_equals
from lotparallax.world import generate


def test_plan_is_removed_after_first_use_and_evidence_visible():
    calls = []

    async def mock_ask(client, messages, tools):
        names = {t["name"] for t in tools}
        calls.append(names)
        if len(calls) == 1:
            return "update_plan", {"steps": ["Read notice", "Trace lots"]}
        if len(calls) == 2:
            return "list_notice", {"why": "Read", "evidence": []}
        import json
        ledger = json.loads(messages[1]["content"])["ledger"]
        assert "EV-001" in ledger["evidence_ids"]
        hint = ledger["next_action_hint"]
        return hint["tool"], {**hint["arguments"], "why": "Trace", "evidence": ["EV-001"]}

    with patch.object(recall, "_client", return_value=None), patch.object(recall, "_ask", mock_ask):
        agent = recall.RecallAgent()
        g = Gateway(generate(2, "easy"))
        first = asyncio.run(agent.decide(g.events, TOOLS))
        assert first[0] == "list_notice"
        g.call(*first)
        second = asyncio.run(agent.decide(g.events, TOOLS))
        assert second[0] == "list_lineage"
        assert "update_plan" in calls[0]
        assert all("update_plan" not in names for names in calls[1:])
        assert len([n for n in agent.notes if n["kind"] == "plan"]) == 1


def test_exact_sdk_metric_distinguishes_equal_and_mismatch():
    assert _alk_equals({"A"}, {"A"}) == (True, None)
    assert _alk_equals(set(), {"A"}) == (False, None)
    assert _alk_equals({"a"}, {"A"}) == (False, None)
