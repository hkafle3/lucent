"""Investigation loop checks. Model responses here are SIMULATED (scripted by hand),
so these tests need no API key. Expected figures come from data/reference-cases.json."""

import copy
import hashlib
import json

from app import agent, store
from tests.conftest import DB, ROOT

SIM = json.loads((ROOT / "data" / "simulated" / "main-investigation.json").read_text())


def simulated(responses=None):
    return agent.ReplayClient(copy.deepcopy(responses or SIM["responses"]), mode="SIMULATED")


def tool_call(i, name, payload, stop="tool_use"):
    return {"id": f"t{i}", "type": "message", "role": "assistant", "stop_reason": stop,
            "content": [{"type": "tool_use", "id": f"tu{i}", "name": name, "input": payload}]}


def test_main_investigation_matches_reference_figures(conn, cases):
    run = agent.investigate(SIM["question"], simulated(), conn)
    assert run["status"] == "complete", run["stop_reason"]
    assert run["mode"] == "SIMULATED"
    periods = {p["label"]: p for p in run["report"]["periods"]}
    for label, key in (("Aug 2026", "2026-08"), ("Sep 2026", "2026-09")):
        exp = cases["RC1"]["expected"][key]
        assert {k: periods[label][k] for k in ("gross_cents", "refunds_cents", "net_cents")} == \
               {k: exp[k] for k in ("gross_cents", "refunds_cents", "net_cents")}
    assert [a["status"] for a in run["attempts"]] == ["ok", "error", "ok", "ok"]
    assert all(c["passed"] for c in run["checks"]), [c for c in run["checks"] if not c["passed"]]


def test_rc3_follow_up_breakdown_adds_up(conn, cases):
    run = agent.investigate(SIM["question"], simulated(), conn)
    rows = run["report"]["breakdown"]["rows"]
    sep = {r["group"]: {k: r[k] for k in ("gross_cents", "refunds_cents", "net_cents")}
           for r in rows if r["period_label"] == "Sep 2026"}
    assert sep == cases["RC3"]["expected"]["2026-09"]
    assert any(c["check"].startswith("Breakdown for Sep 2026 adds up") and c["passed"] for c in run["checks"])


def test_follow_up_gets_parent_context(conn):
    parent = agent.investigate(SIM["question"], simulated(), conn)
    child = agent.investigate("Which orders were refunded in September?", simulated(), conn, parent=parent)
    assert child["parent_id"] == parent["id"]
    assert parent["question"] in child["user_message"] and "Q3" in child["user_message"]


def test_rc4_write_rejected_and_failed_query_counts_toward_limit(conn):
    before = hashlib.sha256(DB.read_bytes()).hexdigest()
    script = [tool_call(1, "run_sql", {"sql": "DELETE FROM refunds WHERE refund_id = 'RF5'", "purpose": "write"})]
    script += [tool_call(i, "run_sql", {"sql": "SELECT COUNT(*) FROM orders", "purpose": "count"}) for i in range(2, 9)]
    run = agent.investigate("Delete RF5 then count", simulated(script), conn)
    assert run["attempts"][0]["status"] == "rejected"
    assert len(run["attempts"]) == agent.MAX_ATTEMPTS          # the rejected write counted as attempt 1
    assert run["status"] == "incomplete" and "limit" in run["stop_reason"]
    assert hashlib.sha256(DB.read_bytes()).hexdigest() == before


def test_rc5_saved_report_replays_without_api_key(conn, tmp_path, monkeypatch, cases):
    monkeypatch.setattr(store, "RUNS", tmp_path)
    original = agent.investigate(SIM["question"], simulated(), conn)
    store.save(original)
    replayed = agent.replay(store.load(original["id"]), conn)
    assert replayed["reproduced_all"]
    sep = next(p for p in replayed["report"]["periods"] if p["label"] == "Sep 2026")
    aug = next(p for p in replayed["report"]["periods"] if p["label"] == "Aug 2026")
    assert sep["refunds_cents"] - aug["refunds_cents"] == cases["RC1"]["expected"]["refunds_change_cents"]
    md = store.to_markdown(replayed)
    assert "## Observed facts" in md and "## Cannot be established from this data" in md
    assert "does not record why refunds were requested" in md


def test_fabricated_figure_is_flagged(conn):
    script = copy.deepcopy(SIM["responses"])
    script[-1]["content"][0]["input"]["periods"][1]["refunds_cents"] = 12000  # not in any result
    run = agent.investigate(SIM["question"], simulated(script), conn)
    assert run["status"] == "complete_with_warnings"
    assert any(not c["passed"] and "Sep 2026 figures appear" in c["check"] for c in run["checks"])


def test_causal_claim_is_flagged(conn):
    script = copy.deepcopy(SIM["responses"])
    script[-1]["content"][0]["input"]["facts"].append(
        {"text": "Refunds rose because customers were unhappy with shipping.", "source_query": "Q1"})
    run = agent.investigate(SIM["question"], simulated(script), conn)
    assert any(not c["passed"] and "reasons for refunds" in c["check"] for c in run["checks"])


def test_model_failure_is_visible(conn):
    run = agent.investigate("anything", agent.ReplayClient([], mode="SIMULATED"), conn)
    assert run["status"] == "failed" and "model call failed" in run["stop_reason"]
    assert run["checks"][0]["passed"] is False


def test_model_ending_without_report_is_incomplete(conn):
    end = {"id": "e", "type": "message", "role": "assistant", "stop_reason": "end_turn",
           "content": [{"type": "text", "text": "I think refunds went up."}]}
    run = agent.investigate("anything", simulated([end]), conn)
    assert run["status"] == "incomplete" and "without submitting a report" in run["stop_reason"]
