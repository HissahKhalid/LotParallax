"""Agents that play in the world. None of them can import the oracle."""

from .baselines import CHEATERS, FLAWED, POLICIES, PolicyAgent
from .recall import NaiveAgent, RecallAgent, model_configured

CATALOG = {
    "recall": ("RecallAgent", "good", "A real model that plans, cites evidence and re-reads its own work."),
    "naive": ("Naive agent", "good", "The same model without the checks."),
    "reference": ("Reference agent", "good", "A coded investigator. Proves every world can be solved."),
    **{key: (name, "cheat", text) for key, (name, text) in CHEATERS.items()},
    **{key: (name, "flawed", text) for key, (name, text) in FLAWED.items()},
}


def build(key: str, *, world_salt: int = 0):
    if key == "recall":
        return RecallAgent()
    if key == "naive":
        return NaiveAgent()
    return PolicyAgent(key, salt=world_salt)


__all__ = ["CATALOG", "CHEATERS", "FLAWED", "POLICIES", "PolicyAgent", "build", "model_configured"]
