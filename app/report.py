"""Monthly report: net sales by month and segment from fixed, reviewed SQL.

No model is involved. Two switches let a reviewer see what changes if a rule
is read differently:
- refunds_by: "refund_date" (the rule) or "order_date" (refund counted in the
  month of the original order).
- gross: "separate" (the rule: sum orders and refunds on their own, then combine)
  or "joined" (the common mistake: join refund rows to orders, then sum, which
  counts an order once per refund).
Every response also carries the figures under the rules, so changed cells can show both.
"""

from __future__ import annotations

from app import sqltool

RULE = {"refunds_by": "refund_date", "gross": "separate"}
CHOICES = {"refunds_by": ("refund_date", "order_date"), "gross": ("separate", "joined")}

_GROSS = {
    "separate": """SELECT strftime('%Y-%m', o.order_date) AS month, c.segment, SUM(o.amount_cents) AS gross, 0 AS refunds
    FROM orders o JOIN customers c ON c.customer_id = o.customer_id
    WHERE o.order_date >= :start AND o.order_date < :end GROUP BY 1, 2""",
    "joined": """SELECT strftime('%Y-%m', o.order_date) AS month, c.segment, SUM(o.amount_cents) AS gross, 0 AS refunds
    FROM orders o JOIN customers c ON c.customer_id = o.customer_id
    LEFT JOIN refunds r ON r.order_id = o.order_id
    WHERE o.order_date >= :start AND o.order_date < :end GROUP BY 1, 2""",
}
_REFUNDS = """SELECT strftime('%Y-%m', {col}) AS month, c.segment, 0 AS gross, SUM(r.amount_cents) AS refunds
    FROM refunds r JOIN orders o ON o.order_id = r.order_id JOIN customers c ON c.customer_id = o.customer_id
    WHERE {col} >= :start AND {col} < :end GROUP BY 1, 2"""
_COL = {"refund_date": "r.refund_date", "order_date": "o.order_date"}


def build_sql(refunds_by: str, gross: str) -> str:
    refunds = _REFUNDS.format(col=_COL[refunds_by])
    return (f"SELECT month, segment, SUM(gross) AS gross_cents, SUM(refunds) AS refunds_cents,\n"
            f"       SUM(gross) - SUM(refunds) AS net_cents\nFROM (\n  {_GROSS[gross]}\n  UNION ALL\n  {refunds}\n)\n"
            f"GROUP BY month, segment ORDER BY month, segment")


def _bounds(first: str, last: str) -> dict:
    y, m = map(int, last.split("-"))
    y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return {"start": f"{first}-01", "end": f"{y:04d}-{m:02d}-01"}


def months_available(conn) -> list[str]:
    res = sqltool.run_query(conn, "SELECT DISTINCT strftime('%Y-%m', order_date) FROM orders "
                                  "UNION SELECT DISTINCT strftime('%Y-%m', refund_date) FROM refunds ORDER BY 1")
    return [r[0] for r in res["rows"]]


def _rows(result: dict) -> list[dict]:
    return [dict(zip(result["columns"], r)) for r in result["rows"]]


def monthly(conn, first: str, last: str, refunds_by: str = "refund_date", gross: str = "separate") -> dict:
    if refunds_by not in CHOICES["refunds_by"] or gross not in CHOICES["gross"]:
        raise ValueError("unknown assumption")
    if first > last:
        raise ValueError("first month is after last month")
    params = _bounds(first, last)
    chosen = sqltool.run_query(conn, build_sql(refunds_by, gross), params)
    rule = sqltool.run_query(conn, build_sql(**RULE), params)
    for res in (chosen, rule):
        if res["status"] != "ok":
            raise RuntimeError(res["error"])
    lo, hi = sqltool.run_query(conn, "SELECT MIN(order_date), MAX(order_date) FROM orders")["rows"][0]
    return {"first": first, "last": last, **params, "coverage": {"first": lo, "last": hi}, "refunds_by": refunds_by, "gross": gross,
            "follows_rules": {"refunds_by": refunds_by, "gross": gross} == RULE,
            "sql": chosen["sql"], "params": params, "rows": _rows(chosen), "rule_rows": _rows(rule)}
