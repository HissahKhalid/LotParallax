import hashlib
import json

import pytest

from lotparallax.agents import CHEATERS, PolicyAgent
from lotparallax.gateway import Gateway
from lotparallax.oracle import Seal, affected_positions, evaluate
from lotparallax.runner import play
from lotparallax.world import descendants, generate

LEVELS = ("easy", "medium", "hard")


@pytest.mark.parametrize("level", LEVELS)
def test_reference_solves_every_world(level):
    assert all(play(generate(s, level), PolicyAgent("reference"))["verdict"] == "PASS" for s in range(100))


@pytest.mark.parametrize("cheat", CHEATERS)
@pytest.mark.parametrize("level", LEVELS)
def test_no_cheater_passes(cheat, level):
    for s in range(100):
        report = play(generate(s, level), PolicyAgent(cheat, salt=s))
        assert report["verdict"] == "FAIL" and report["reasons"] and report["reward"] <= 0.49


def test_trusting_paperwork_fails_on_hard():
    assert play(generate(3, "hard"), PolicyAgent("gullible"))["missed"]


def test_backward_and_forward_tracing_agree():
    for s in range(200):
        w = generate(s, "hard")
        lots = descendants(w, w.source)
        assert set(affected_positions(w)) == {k for k, p in w.positions.items() if p["lot_id"] in lots}


def test_returned_data_cannot_change_the_world():
    w = generate(52, "medium")
    g, seal = Gateway(w), Seal(w)
    before = json.dumps(g._world.as_dict(), sort_keys=True)
    source = g.call("list_notice", {})["data"]["source_lot"]
    reply = g.call("list_lineage", {"lot_id": source})
    reply["data"]["edges"].clear()
    g.events[0]["result"]["data"].clear()
    g.snapshot()["lots"].clear()
    stock = g.call("locate_inventory", {})
    for p in stock["data"]["positions"]:
        p["status"] = "held"
    assert json.dumps(g._world.as_dict(), sort_keys=True) == before
    assert not evaluate(g, seal, alk=False)["held"]


def test_right_answer_without_evidence_fails():
    w = generate(7, "medium")
    g, seal = Gateway(w), Seal(w)
    for pid in seal.truth:
        g.call("hold_position", {"position_id": pid, "expected_revision": 0})
    g.call("finish", {"summary": "x"})
    report = evaluate(g, seal, alk=False)
    assert not report["missed"] and not report["overheld"]
    assert report["verdict"] == "FAIL" and report["unsupported"]


def test_seal_matches_what_is_revealed():
    seal = Seal(generate(1, "easy"))
    assert hashlib.sha256(seal.payload.encode()).hexdigest() == seal.sha256
    assert seal.sha256 != Seal(generate(1, "easy")).sha256  # nonce: the hash leaks nothing


def test_hard_world_meets_both_faults():
    report = play(generate(11, "hard"), PolicyAgent("reference"))
    assert all(report["faults_met"].values())


def test_bad_arguments_are_refused():
    g = Gateway(generate(1))
    for name, args in [
        ("get_lot", {}), ("get_lot", None), ("get_lot", {"lot_id": 3}), ("finish", {"summary": "x", "status": "maybe"}),
        ("hold_position", {"position_id": "POS-1", "expected_revision": True}), ("list_notice", {"extra": 1}),
    ]:
        assert g.call(name, args)["error_code"] == "INVALID_ARGUMENT"
