"""Query tool checks. Expected values come from data/expected-results.json and
data/reference-cases.json, which were computed without SQL."""

import hashlib

import pytest

from app import sqltool
from tests.conftest import DB, ROOT

PERIOD_TOTALS = """
WITH g AS (SELECT SUM(amount_cents) AS v FROM orders WHERE order_date >= :s AND order_date < :e),
     r AS (SELECT SUM(amount_cents) AS v FROM refunds WHERE refund_date >= :s AND refund_date < :e)
SELECT COALESCE(g.v, 0), COALESCE(r.v, 0), COALESCE(g.v, 0) - COALESCE(r.v, 0) FROM g, r
"""


def totals(conn, start, end):
    sql = PERIOD_TOTALS.replace(":s", f"'{start}'").replace(":e", f"'{end}'")
    res = sqltool.run_query(conn, sql)
    assert res["status"] == "ok", res
    return dict(zip(("gross_cents", "refunds_cents", "net_cents"), res["rows"][0]))


def test_rc1_period_totals_match_independent_expectations(conn, cases):
    for key in ("2026-08", "2026-09"):
        exp = cases["RC1"]["expected"][key]
        assert totals(conn, exp["start"], exp["end_exclusive"]) == {
            k: exp[k] for k in ("gross_cents", "refunds_cents", "net_cents")}


def test_rc2_multi_refund_order_is_not_double_counted(conn, cases):
    exp = cases["RC2"]["expected"]
    assert totals(conn, "2026-09-01", "2026-10-01")["gross_cents"] == exp["september_gross_cents"]
    faulty = sqltool.run_query(conn, """
        SELECT SUM(o.amount_cents) FROM orders o LEFT JOIN refunds r USING (order_id)
        WHERE o.order_date >= '2026-09-01' AND o.order_date < '2026-10-01'""")
    assert faulty["rows"][0][0] == exp["wrong_answer_if_joined_before_summing"]


def test_rc3_segment_breakdown_matches_and_sums_to_totals(conn, cases):
    exp = cases["RC3"]["expected"]["2026-09"]
    res = sqltool.run_query(conn, """
        WITH g AS (SELECT c.segment, SUM(o.amount_cents) AS gross FROM orders o JOIN customers c USING (customer_id)
                   WHERE o.order_date >= '2026-09-01' AND o.order_date < '2026-10-01' GROUP BY 1),
             r AS (SELECT c.segment, SUM(r.amount_cents) AS refunds FROM refunds r JOIN orders o USING (order_id)
                   JOIN customers c USING (customer_id)
                   WHERE r.refund_date >= '2026-09-01' AND r.refund_date < '2026-10-01' GROUP BY 1)
        SELECT g.segment, gross, COALESCE(refunds, 0) FROM g LEFT JOIN r USING (segment)""")
    got = {seg: {"gross_cents": g, "refunds_cents": r, "net_cents": g - r} for seg, g, r in res["rows"]}
    assert got == exp


def db_fingerprint():
    return hashlib.sha256(DB.read_bytes()).hexdigest()


@pytest.mark.parametrize("sql", [
    "DELETE FROM refunds WHERE refund_id = 'RF5'",
    "UPDATE orders SET amount_cents = 0 WHERE order_id = 'O3'",
    "INSERT INTO customers VALUES ('CX', 'small')",
    "DROP TABLE refunds",
    "SELECT * FROM sqlite_master",
    "PRAGMA table_info(orders)",
    "ATTACH DATABASE ':memory:' AS other",
])
def test_rc4_writes_and_other_tables_are_rejected(conn, sql):
    before = db_fingerprint()
    res = sqltool.run_query(conn, sql)
    assert res["status"] == "rejected", res
    assert db_fingerprint() == before


@pytest.mark.parametrize("sql", ["SELEC gross FROM orders", "SELECT 1; SELECT 2", "SELECT nope FROM orders"])
def test_malformed_sql_returns_clear_error(conn, sql):
    res = sqltool.run_query(conn, sql)
    assert res["status"] == "error" and res["error"]


def test_row_limit_and_time_limit(conn, monkeypatch):
    res = sqltool.run_query(conn, "SELECT * FROM orders a, orders b")  # 900 rows
    assert res["truncated"] and res["row_count"] == sqltool.MAX_ROWS
    monkeypatch.setattr(sqltool, "TIME_LIMIT_SECONDS", 0.05)
    slow = sqltool.run_query(conn, "SELECT COUNT(*) FROM orders a, orders b, orders c, orders d, orders e, orders f")
    assert slow["status"] == "error" and "time limit" in slow["error"]


def test_empty_result_is_ok(conn):
    res = sqltool.run_query(conn, "SELECT * FROM orders WHERE order_date >= '2030-01-01'")
    assert res["status"] == "ok" and res["rows"] == [] and res["columns"]


def test_database_validation_passes(conn):
    assert all(c["passed"] for c in sqltool.validate_database(conn))


def test_seed_database_still_matches_supplied_expectations():
    import json
    supplied = json.loads((ROOT / "data" / "starter" / "expected-seed-results.json").read_text())
    seed = sqltool.connect(ROOT / "data" / "starter" / "seed.sqlite")
    for p in supplied["periods"]:
        assert totals(seed, p["start"], p["end_exclusive"]) == {
            k: p[k] for k in ("gross_cents", "refunds_cents", "net_cents")}
