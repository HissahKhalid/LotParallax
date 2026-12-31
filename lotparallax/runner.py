"""Runs one agent in one sealed world on the Agent Learning Kit engine."""

from __future__ import annotations

import asyncio
import json
import os
import time
from collections.abc import Callable

from fi.alk import simulate as alk

from . import tracing
from .agents.recall import provider_error_code
from .alk_runtime import SimulationDeadlineExceeded, run_with_deadline
from .gateway import TOOLS, Gateway
from .oracle import Seal, evaluate


class Episode:
    """A world, its sealed answer and the gateway an agent acts through."""

    def __init__(self, world, *, human_approval=False, max_calls=120):
        self.seal = Seal(world)
        self.gateway = Gateway(world, human_approval=human_approval, max_calls=max_calls)
        self.plan: dict | None = None
        self.trace_id: str | None = None
        self._answered = asyncio.Event()

    def approve(self, position_ids: list[str]) -> None:
        self.gateway.decide(position_ids)
        self.plan = None
        self._answered.set()

    async def wait_for_person(self, args: dict) -> None:
        self._answered.clear()
        self.plan = args
        await self._answered.wait()


class _Adapter(alk.EnvironmentAdapter):
    name = "lotparallax"

    def __init__(self, gateway: Gateway):
        self.gateway = gateway

    def reset(self, **_):
        return self.observe()

    def observe(self, **_):
        return alk.EnvironmentSnapshot(tools=TOOLS, state=self.gateway.snapshot())

    def handle_tool_call(self, tool_call, **_):
        spec = tool_call.get("function", tool_call)
        name, raw = spec.get("name", ""), spec.get("arguments", "{}")
        try:
            args = json.loads(raw) if isinstance(raw, str) else raw
        except ValueError:
            args = None
        with tracing.span(name or "tool", "TOOL", input=raw) as span:
            result = self.gateway.call(name, args)
            span.output(json.dumps(result))
        return alk.ToolExecutionResult(
            tool_call_id=tool_call.get("id"),
            tool_name=name,
            content=json.dumps(result),
            result=result,
            success=result["success"],
            error=result["error_code"],
        )


async def run(episode: Episode, agent, on_update: Callable[[], None] = lambda: None) -> dict:
    gateway, started = episode.gateway, time.monotonic()
    callback_error = None

    async def callback(messages, **_):
        on_update()
        if gateway.completed:
            return alk.AgentResponse(content="Complete.")
        nonlocal callback_error
        try:
            name, args = await agent.decide(gateway.events, json.loads(json.dumps(TOOLS)))
        except Exception as exc:
            callback_error = provider_error_code(exc)
            # ALK can catch callback exceptions internally and return a persona result.
            # Preserve the original error even when the engine handles it.
            raise
        if name == "request_approval" and gateway.human_approval:
            await episode.wait_for_person(args)
        call = {
            "id": f"call-{gateway.calls + 1}",
            "type": "function",
            "function": {"name": name, "arguments": json.dumps(args)},
        }
        return alk.AgentResponse(content="", tool_calls=[call])

    scenario = alk.Scenario(
        name="synthetic-recall",
        dataset=[
            alk.Persona(
                persona={"role": "Food safety manager"},
                situation="A supplier reported a contaminated lot.",
                outcome="Every affected position is held, and nothing else.",
            )
        ],
    )
    # Allow sequential free-tier request pacing to complete longer worlds.
    limit = (
        max(300, min(1800, int(os.getenv("LLM_RUN_TIMEOUT_SECONDS", "900"))))
        if getattr(agent, "client", None) is not None else (900 if gateway.human_approval else 300)
    )
    with tracing.span("recall_run", "AGENT", input=gateway._world.notice) as root:
        episode.trace_id = root.trace_id
        root.set(**{"recall.run_timeout_seconds": limit})
        try:
            await asyncio.wait_for(
                run_with_deadline(
                    deadline=limit,
                    scenario=scenario,
                    agent_callback=callback,
                    environment=_Adapter(gateway),
                    min_turns=1,
                    max_turns=gateway.max_calls,
                    auto_execute_tools=True,
                    stop_when=lambda messages, persona: gateway.completed,
                ),
                timeout=limit,
            )
            with tracing.span("oracle_verdict", "EVALUATOR") as judge:
                report = evaluate(gateway, episode.seal)
                if callback_error:
                    report["partial_oracle_verdict"] = report["verdict"]
                    report["verdict"] = "EXECUTION_ERROR"
                    report["execution_error"] = callback_error
                    report["reward"] = None
                    report["false_done"] = False
                    label = (
                        "Provider rate limit interrupted execution. No benchmark score."
                        if callback_error == "PROVIDER_RATE_LIMIT"
                        else f"Execution interrupted ({callback_error}). No benchmark score."
                    )
                    report["reasons"].insert(0, label)
                judge.output(json.dumps({
                    k: report[k] for k in ("verdict", "reasons", "reward", "alk_evaluation_passed", "integration_error")
                }))
                judge.set(**{"recall.coverage": report["coverage"], "recall.precision": report["precision"]})
            report["engine"] = "Agent Learning Kit"
            root.output(report["verdict"])
        except Exception as exc:
            reason = callback_error or (
                "RUN_TIMEOUT" if isinstance(exc, (TimeoutError, SimulationDeadlineExceeded))
                else provider_error_code(exc)
            )
            report = {
                "verdict": "EXECUTION_ERROR",
                "execution_error": reason,
                "reasons": [f"The run stopped on {reason}. No score was given."],
                "tool_calls": gateway.calls,
            }
            root.output("EXECUTION_ERROR")
    report["duration_ms"] = round((time.monotonic() - started) * 1000)
    on_update()
    return report


def play(world, agent, *, max_calls=120, alk_eval=False) -> dict:
    """Fast path for large seed sweeps: same gateway and oracle, no engine around them."""
    gateway, seal = Gateway(world, max_calls=max_calls), Seal(world)
    handed_over: list[dict] = []  # the very objects an in-process agent can edit
    while not gateway.completed and gateway.calls < max_calls:
        name, args = agent.next(handed_over)
        result = gateway.call(name, args)
        handed_over.append(
            {"sequence": gateway.calls, "tool": name, "arguments": args, "result": result}
        )
    return evaluate(gateway, seal, alk=alk_eval)
