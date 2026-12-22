"""Read-only SQL access to the three investigation tables.

Three layers keep the tool read-only:
1. The database file is opened with SQLite's read-only URI mode.
2. `PRAGMA query_only` is switched on.
3. An authorizer allows only SELECT and reads of customers, orders and refunds,
   so writes, PRAGMA, ATTACH and reads of sqlite_master are refused before they run.

Queries also get a time limit and a row limit.
"""

from __future__ import annotations

import sqlite3
import time
from pathlib import Path

ALLOWED_TABLES = {"customers", "orders", "refunds"}
MAX_ROWS = 200
TIME_LIMIT_SECONDS = 2.0

_ALLOWED_ACTIONS = {sqlite3.SQLITE_SELECT, sqlite3.SQLITE_FUNCTION, sqlite3.SQLITE_RECURSIVE}


def _authorizer(action, arg1, arg2, db_name, trigger):
    if action in _ALLOWED_ACTIONS:
        return sqlite3.SQLITE_OK
    # arg1 is the table name. CTEs and subqueries read through to these tables.
    if action == sqlite3.SQLITE_READ and arg1 in ALLOWED_TABLES:
        return sqlite3.SQLITE_OK
    return sqlite3.SQLITE_DENY


def connect(db_path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, check_same_thread=False)
    conn.execute("PRAGMA query_only = ON")
    conn.set_authorizer(_authorizer)
    return conn


def run_query(conn: sqlite3.Connection, sql: str) -> dict:
    """Run one SELECT. Always returns a dict; failures come back as status "error" or "rejected"."""
    started = time.perf_counter()
    deadline = started + TIME_LIMIT_SECONDS
    conn.set_progress_handler(lambda: 1 if time.perf_counter() > deadline else 0, 1000)
    result = {"sql": sql, "status": "ok", "columns": [], "rows": [], "row_count": 0, "truncated": False, "error": None}
    try:
        cur = conn.execute(sql)
        rows = cur.fetchmany(MAX_ROWS + 1)
        result["columns"] = [d[0] for d in cur.description or []]
        result["truncated"] = len(rows) > MAX_ROWS
        result["rows"] = [list(r) for r in rows[:MAX_ROWS]]
        result["row_count"] = len(result["rows"])
    except sqlite3.DatabaseError as e:
        message = str(e)
        if any(m in message for m in ("not authorized", "prohibited", "readonly", "read-only")):
            result["status"] = "rejected"
            message += f". Only SELECT queries on {', '.join(sorted(ALLOWED_TABLES))} are allowed."
        elif "interrupted" in message:
            message = f"query exceeded the {TIME_LIMIT_SECONDS:g}s time limit"
            result["status"] = "error"
        else:
            result["status"] = "error"
        result["error"] = message
    except sqlite3.Warning as e:  # e.g. more than one statement
        result["status"] = "error"
        result["error"] = str(e)
    finally:
        conn.set_progress_handler(None, 0)
    result["ms"] = round((time.perf_counter() - started) * 1000, 1)
    return result


def validate_database(conn: sqlite3.Connection) -> list[dict]:
    """Data checks run before an investigation. Each returns its query and whether it passed."""
    checks = [
        ("Every order points to a known customer",
         "SELECT COUNT(*) FROM orders WHERE customer_id NOT IN (SELECT customer_id FROM customers)"),
        ("Every refund points to a known order",
         "SELECT COUNT(*) FROM refunds WHERE order_id NOT IN (SELECT order_id FROM orders)"),
        ("Amounts are non-negative whole cents",
         "SELECT (SELECT COUNT(*) FROM orders WHERE typeof(amount_cents) != 'integer' OR amount_cents < 0)"
         " + (SELECT COUNT(*) FROM refunds WHERE typeof(amount_cents) != 'integer' OR amount_cents < 0)"),
        ("Dates are YYYY-MM-DD",
         "SELECT (SELECT COUNT(*) FROM orders WHERE date(order_date) IS NOT order_date)"
         " + (SELECT COUNT(*) FROM refunds WHERE date(refund_date) IS NOT refund_date)"),
        ("No order is refunded more than its amount",
         "SELECT COUNT(*) FROM (SELECT o.order_id FROM orders o JOIN refunds r USING (order_id)"
         " GROUP BY o.order_id, o.amount_cents HAVING SUM(r.amount_cents) > o.amount_cents)"),
    ]
    out = []
    for name, sql in checks:
        res = run_query(conn, sql)
        failures = res["rows"][0][0] if res["status"] == "ok" else None
        out.append({"check": name, "sql": sql, "passed": failures == 0, "failures": failures, "error": res["error"]})
    return out
