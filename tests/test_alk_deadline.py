"""Verify policy propagation without contacting the provider or running the SDK."""
import asyncio
import sys
import types
import unittest
from unittest.mock import patch

from lotparallax.alk_runtime import SimulationDeadlineExceeded, run_with_deadline


class DeadlineTests(unittest.TestCase):
    def invoke(self, failure=None):
        captured = {}
        class FakeRunner:
            async def run(self, spec, **kwargs):
                captured["spec"] = spec
                captured["kwargs"] = kwargs
                return types.SimpleNamespace(failure=failure)

        def fields(**kwargs):
            return types.SimpleNamespace(**kwargs)

        module = types.ModuleType("fi.simulate.simulation.engines.local_text")
        for name in ("SimulationSpec", "EnvironmentSpec", "AgentEndpointSpec", "SimulatorPolicySpec", "EvidencePolicy"):
            setattr(module, name, fields)
        module.SimulationRunner = FakeRunner
        parent = types.ModuleType("fi.simulate.simulation.engines")
        parent.local_text = module
        spec = types.ModuleType("fi.simulate.runtime.spec")
        spec.ExecutionPolicy = spec.TimeoutPolicy = fields
        with patch.dict(sys.modules, {parent.__name__: parent, module.__name__: module, spec.__name__: spec}):
            asyncio.run(run_with_deadline(scenario="world", agent_callback="agent",
                environment="gateway", min_turns=1, max_turns=120, auto_execute_tools=True,
                stop_when="finish", deadline=1800))
        return captured

    def test_deadline_and_gateway_preserved(self):
        data = self.invoke()
        self.assertEqual(data["spec"].execution.timeout.run_seconds, 1800)
        self.assertEqual(data["spec"].environment.config["max_turns"], 120)
        self.assertEqual(data["kwargs"]["environment"], "gateway")
        self.assertEqual(data["kwargs"]["target"], "agent")

    def test_sdk_timeout_classified(self):
        with self.assertRaises(SimulationDeadlineExceeded):
            self.invoke(types.SimpleNamespace(message="Run timed out"))

if __name__ == "__main__":
    unittest.main()
