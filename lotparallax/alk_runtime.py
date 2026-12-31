"""Use the ALK runtime with an explicit execution deadline (SDK 0.3.x)."""
from uuid import uuid4


class SimulationDeadlineExceeded(RuntimeError):
    pass


async def run_with_deadline(*, scenario, agent_callback, environment, min_turns,
                            max_turns, auto_execute_tools, stop_when, deadline):
    # The LocalTextEngine convenience method creates a SimulationSpec with the
    # default 300-second timeout. Use its underlying official runner instead.
    from fi.simulate.simulation.engines import local_text as sdk
    from fi.simulate.runtime.spec import ExecutionPolicy, TimeoutPolicy

    spec = sdk.SimulationSpec(
        run_id=uuid4().hex,
        environment=sdk.EnvironmentSpec(
            adapter="chat", world_kind="conversation",
            config={"min_turns": min_turns, "max_turns": max_turns, "modality": "text"},
        ),
        target=sdk.AgentEndpointSpec(adapter="callable"),
        simulator=sdk.SimulatorPolicySpec(adapter="synthetic_user"),
        scenario=scenario,
        evidence=sdk.EvidencePolicy(),
        execution=ExecutionPolicy(timeout=TimeoutPolicy(run_seconds=float(deadline))),
    )
    report = await sdk.SimulationRunner().run(
        spec,
        target=agent_callback,
        result_sink=None,
        artifacts=None,
        events=None,
        environment=environment,
        auto_execute_tools=auto_execute_tools,
        stop_when=stop_when,
        agent_wrapper_kwargs=None,
    )
    if report.failure is not None:
        message = str(report.failure.message).lower()
        if any(word in message for word in ("timeout", "timed out", "time out", "deadline", "time limit")):
            raise SimulationDeadlineExceeded("ALK execution deadline reached")
        raise RuntimeError("ALK simulation failed")
    return report
