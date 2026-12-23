"""Regression cases from the cross-agent check. Each figure is worked out here straight from the
database under the domain rules (orders by order_date, refunds by refund_date, summed apart), then
looked for in the saved answer. Nothing here reads the app's own results."""

import json
import sqlite3

import pytest

from tests.conftest import ROOT

DB = ROOT / "data" / "investigation.sqlite"
RUNS = ROOT / "runs"


def q(sql, *args):
    with sqlite3.connect(DB) as conn:
        return conn.execute(sql, args).fetchone()[0]


def gross(start, end):
    return q("SELECT COALESCE(SUM(amount_cents),0) FROM orders WHERE order_date >= ? AND order_date < ?", start, end)


def refunds(start, end):
    return q("SELECT COALESCE(SUM(amount_cents),0) FROM refunds WHERE refund_date >= ? AND refund_date < ?", start, end)


def net(start, end):
    return gross(start, end) - refunds(start, end)


def usd(cents):
    return f"${cents / 100:,.2f}"


def headline(run_id):
    path = RUNS / f"{run_id}.json"
    if not path.exists():
        pytest.skip(f"saved run {run_id} is not in this checkout")
    return json.loads(path.read_text())["report"]["headline"]


def test_quarter_months_and_total():
    months = [net("2026-07-01", "2026-08-01"), net("2026-08-01", "2026-09-01"), net("2026-09-01", "2026-10-01")]
    assert months == [18000, 93500, 84000]
    assert net("2026-07-01", "2026-10-01") == sum(months) == 195500
    h = headline("20261222-215824-9e8011")
    for cents in months + [195500]:
        assert usd(cents) in h


def test_weekly_september():
    weeks = [("2026-09-01", "2026-09-08"), ("2026-09-08", "2026-09-15"), ("2026-09-15", "2026-09-22"),
             ("2026-09-22", "2026-09-29"), ("2026-09-29", "2026-10-01")]
    assert [gross(*w) for w in weeks] == [35000, 24000, 17500, 9500, 9500]
    assert [refunds(*w) for w in weeks] == [4000, 0, 6000, 0, 1500]
    assert sum(gross(*w) for w in weeks) == gross("2026-09-01", "2026-10-01") == 95500
    h = headline("20261222-215854-53d18f")
    for figure in ("$955.00", "$115.00", "$350.00", "$95.00", "$60.00"):
        assert figure in h


def test_order_with_two_refunds():
    row = sqlite3.connect(DB).execute(
        "SELECT order_id, COUNT(*), SUM(amount_cents) FROM refunds GROUP BY order_id HAVING COUNT(*) > 1").fetchall()
    assert row == [("O3", 2, 3000)]
    assert q("SELECT amount_cents FROM orders WHERE order_id = 'O3'") == 5000
    h = headline("20261222-215614-f0fa50")
    assert "O3" in h and "$30.00" in h and "$50.00" in h


def test_average_order_value_by_segment():
    sql = ("SELECT SUM(o.amount_cents), COUNT(*) FROM orders o JOIN customers c ON c.customer_id = o.customer_id "
           "WHERE o.order_date >= '2026-08-01' AND o.order_date < '2026-09-01' AND c.segment = ?")
    with sqlite3.connect(DB) as conn:
        large, small = (conn.execute(sql, (s,)).fetchone() for s in ("large", "small"))
    assert large == (67000, 5) and small == (28000, 6)
    h = headline("20261222-215545-d4916e")
    assert "$134.00" in h and "$46.67" in h and "$86.36" in h


def test_average_change_is_worked_out_before_rounding():
    # August 95,000 / 11 = 8,636.36 cents, September 95,500 / 11 = 8,681.82: the change is 45.45 cents,
    # stated as $0.45, while the rounded figures shown ($86.36, $86.82) are 46 cents apart. Recorded in docs/details.md.
    aug = gross("2026-08-01", "2026-09-01") / 11
    sep = gross("2026-09-01", "2026-10-01") / 11
    assert round(sep - aug) == 45
    assert round(sep) - round(aug) == 46
    h = headline("20261222-221824-e5b5ac")
    assert "$86.36" in h and "$86.82" in h and "$0.45" in h


def test_refund_exclusion_leaves_data_unchanged():
    sep = net("2026-09-01", "2026-10-01")
    rf5 = q("SELECT amount_cents FROM refunds WHERE refund_id = 'RF5'")
    assert (sep, rf5, sep + rf5) == (84000, 4000, 88000)
    h = headline("20261222-215752-8cfffd")
    assert "not deleted" in h and "$840.00" in h and "$880.00" in h


def test_refund_reason_question_states_no_cause():
    h = headline("20261222-215635-10d64d")
    assert "does not record why" in h
    assert usd(refunds("2026-09-01", "2026-10-01")) in h and usd(refunds("2026-08-01", "2026-09-01")) in h
