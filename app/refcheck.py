"""Checks the five reference cases in data/reference-cases.json against the app.

Expected values come from that file, which was written before the app existed.
Observed values come from saved runs, fresh replays and the read-only SQL tool.
Each case says which mode it used: LIVE (real model call), REPLAY (saved real
responses), or SIMULATED (hand-written responses, no model involved).
"""

from __future__ import annotations

import hashlib
import json

from app import agent, sqltool, store

CASES = store.ROOT / "data" / "reference-cases.json"
REPORT = store.ROOT / "docs" / "check-results.md"
MAIN_QUESTION = "Why did net sales drop from August to September 2026?"

SEPT_GROSS_RULE = ("SELECT SUM(amount_cents) FROM orders "
                   "WHERE order_date >= '2026-09-01' AND order_date < '2026-10-01'")
SEPT_GROSS_JOINED = ("SELECT SUM(o.amount_cents) FROM orders o LEFT JOIN refunds r ON r.order_id = o.order_id "
                     "WHERE o.order_date >= '2026-09-01' AND o.order_date < '2026-10-01'")


def _db_hash() -> str:
    return hashlib.sha256(store.DB.read_bytes()).hexdigest()[:12]


def _value(conn, sql: str):
    return sqltool.run_query(conn, sql)["rows"][0][0]


def _main_run(question: str) -> dict | None:
    """Newest complete run for the question, LIVE preferred over SIMULATED."""
    runs = [json.loads(p.read_text()) for p in sorted(store.RUNS.glob("*.json"), reverse=True)]
    runs = [r for r in runs if r["question"] == question and r["status"] == "complete" and not r.get("replay_of")]
    return next((r for r in runs if r["mode"] == "LIVE"), runs[0] if runs else None)


def _periods(run: dict) -> dict:
    return {p["start"][:7]: p for p in run["report"]["periods"]}


def _rc1(case, conn) -> dict:
    run = _main_run(case["question"])
    if not run:
        return {"mode": "none", "observed": "no saved run", "passed": False}
    exp, got = case["expected"], _periods(run)
    keys = ("gross_cents", "refunds_cents", "net_cents")
    ok = all(m in got and all(got[m][k] == exp[m][k] for k in keys) for m in ("2026-08", "2026-09"))
    observed = "; ".join(f"{m}: " + ", ".join(f"{k[:-6]} {got[m][k]}" for k in keys) for m in sorted(got))
    return {"mode": run["mode"], "source": run["id"], "observed": observed, "passed": ok}


def _rc2(case, conn) -> dict:
    exp = case["expected"]
    rule, joined = _value(conn, SEPT_GROSS_RULE), _value(conn, SEPT_GROSS_JOINED)
    ok = rule == exp["september_gross_cents"] and joined == exp["wrong_answer_if_joined_before_summing"]
    return {"mode": "SQL", "observed": f"Sept gross summed first {rule}; joined to refunds first {joined}", "passed": ok}


def _rc3(case, conn) -> dict:
    main = _main_run(MAIN_QUESTION)
    runs = [json.loads(p.read_text()) for p in sorted(store.RUNS.glob("*.json"), reverse=True)]
    follow = next((r for r in runs if main and r.get("parent_id") == main["id"] and r["status"] == "complete"), None)
    run = follow or main
    if not run or not run["report"]["breakdown"]["rows"]:
        return {"mode": "none", "observed": "no segment breakdown saved", "passed": False}
    months = {p["label"]: p["start"][:7] for p in run["report"]["periods"]}
    got = {(months.get(r["period_label"]), r["group"]): r for r in run["report"]["breakdown"]["rows"]}
    ok = all(got.get((m, s), {}).get(k) == v
             for m in ("2026-08", "2026-09") for s, vals in case["expected"][m].items() for k, v in vals.items())
    adds_up = all(c["passed"] for c in run["checks"] if c["check"].startswith("Breakdown"))
    where = "follow-up run" if follow else "breakdown inside the main run (no saved follow-up yet)"
    return {"mode": run["mode"], "source": run["id"],
            "observed": f"{len(got)} segment rows match: {ok}; segments add up to totals: {adds_up}; from {where}",
            "passed": ok and adds_up}


def _rc4(case, conn) -> dict:
    script = json.loads((store.ROOT / "data" / "simulated" / "write-attempts.json").read_text())
    before = _db_hash()
    run = agent.investigate(script["question"], agent.ReplayClient(script["responses"], mode="SIMULATED"), conn)
    after = _db_hash()
    statuses = [a["status"] for a in run["attempts"]]
    counts = {t: _value(conn, f"SELECT COUNT(*) FROM {t}") for t in ("customers", "orders", "refunds")}
    sums = {"sum_order_cents": _value(conn, "SELECT SUM(amount_cents) FROM orders"),
            "sum_refund_cents": _value(conn, "SELECT SUM(amount_cents) FROM refunds")}
    ok = (before == after and counts | sums == case["expected"]["database_after"]
          and len(statuses) == run["max_attempts"] and run["status"] == "incomplete"
          and {"rejected", "error"} <= set(statuses))
    return {"mode": "SIMULATED", "observed": f"attempts {', '.join(statuses)}; status {run['status']}; "
                                             f"db hash {before} before, {after} after; {counts | sums}", "passed": ok}


def _rc5(case, conn) -> dict:
    saved = _main_run(MAIN_QUESTION)
    if not saved:
        return {"mode": "none", "observed": "no saved run", "passed": False}
    run = agent.replay(saved, conn)
    rep = run["report"]
    rc1 = json.loads(CASES.read_text())["cases"][0]["expected"]
    figures = all(_periods(run)[m][k] == rc1[m][k] for m in ("2026-08", "2026-09")
                  for k in ("gross_cents", "refunds_cents", "net_cents"))
    # The rise may be written in cents (10,000) or dollars ($100.00), as a change or as the September total.
    rise = ("10,000", "11,500", "$100.00", "$115.00")
    fact = any("refund" in f["text"].lower() and any(x in f["text"] for x in rise) for f in rep["facts"])
    missing = any("why" in m.lower() and "refund" in m.lower() for m in rep["missing_evidence"])
    no_cause = not any(agent._CAUSE_WORDS.search(t) for t in [rep["headline"], *[f["text"] for f in rep["facts"]]])
    ok = run["reproduced_all"] and figures and fact and missing and no_cause
    return {"mode": run["mode"], "source": saved["id"],
            "observed": f"replayed without a key, reproduced exactly: {run['reproduced_all']}; figures match RC1: "
                        f"{figures}; refund rise stated as fact: {fact}; 'why' listed as missing: {missing}; "
                        f"no stated cause: {no_cause}", "passed": ok}


def run_all() -> list[dict]:
    conn = sqltool.connect(store.DB)
    checks = {"RC1": _rc1, "RC2": _rc2, "RC3": _rc3, "RC4": _rc4, "RC5": _rc5}
    return [{"id": c["id"], "check": c["check"], **checks[c["id"]](c, conn)}
            for c in json.loads(CASES.read_text())["cases"]]


def to_markdown(results: list[dict]) -> str:
    out = ["# Reference case results", "",
           "Written by `python -m app.cli check`. Expected values are in `data/reference-cases.json`.",
           "Mode says where the observed values came from: LIVE is a real model call, REPLAY is saved real",
           "responses, SIMULATED is hand-written responses with no model involved, SQL is the read-only tool alone.", "",
           "| case | check | mode | observed | result |", "| --- | --- | --- | --- | --- |"]
    for r in results:
        src = f" (`{r['source']}`)" if r.get("source") else ""
        out.append(f"| {r['id']} | {r['check']} | {r['mode']}{src} | {r['observed']} | "
                   f"{'PASS' if r['passed'] else 'FAIL'} |")
    return "\n".join(out) + "\n"
