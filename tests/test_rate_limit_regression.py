"""Test doubles for provider outages; never call the real model."""
import asyncio
from types import SimpleNamespace
from unittest.mock import patch

from lotparallax.agents import recall
from lotparallax.runner import Episode, run
from lotparallax.world import generate


def test_redacted_provider_error_is_not_scored():
    class Agent:
        async def decide(self, events, tools):
            if not events:
                return "list_notice", {"why": "Read source", "evidence": []}
            raise RuntimeError("RateLimitError: details redacted")

    report = asyncio.run(run(Episode(generate(2, "easy")), Agent()))
    assert report["verdict"] == "EXECUTION_ERROR"
    assert report["execution_error"] == "PROVIDER_RATE_LIMIT"
    assert report["partial_oracle_verdict"] == "FAIL"
    assert report["tool_calls"] == 1
    assert report["reward"] is None


def test_request_recovers_after_one_rate_limit():
    attempts = []
    pauses = []

    async def create(**kwargs):
        attempts.append(kwargs)
        if len(attempts) == 1:
            raise RuntimeError("RateLimitError: details redacted")
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(
            tool_calls=[SimpleNamespace(function=SimpleNamespace(name="list_notice", arguments="{}"))]
        ))])

    async def pace():
        pass

    async def sleep(seconds):
        pauses.append(seconds)

    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    with (
        patch.dict("os.environ", {"LLM_MODEL": "test"}),
        patch.object(recall, "_pace", pace),
        patch.object(recall.asyncio, "sleep", sleep),
    ):
        assert asyncio.run(recall._ask(client, [], [])) == ("list_notice", {})
    assert len(attempts) == 2
    assert pauses == [60]


def test_request_stops_on_persistent_quota():
    attempts = []

    async def create(**kwargs):
        attempts.append(kwargs)
        raise RuntimeError("RateLimitError: details redacted")

    async def noop(*args):
        pass

    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    with (
        patch.dict("os.environ", {"LLM_MODEL": "test"}),
        patch.object(recall, "_pace", noop),
        patch.object(recall.asyncio, "sleep", noop),
    ):
        try:
            asyncio.run(recall._ask(client, [], []))
        except recall.ProviderRateLimited:
            pass
        else:
            raise AssertionError("Quota must interrupt")
    assert len(attempts) == 2
