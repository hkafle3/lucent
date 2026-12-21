"""Build data/investigation.sqlite from the starter seed plus data/additions.json.

Run:  python data/build_dataset.py

Deterministic: no random numbers. The starter schema is used unchanged. The script
validates the combined rows and refuses to write the database if any check fails.
"""

from __future__ import annotations

import datetime as dt
import json
import sqlite3
import sys
from collections import Counter, defaultdict
from pathlib import Path

DATA = Path(__file__).resolve().parent
STARTER = DATA / "starter"
OUT = DATA / "investigation.sqlite"
TABLES = ("customers", "orders", "refunds")


def load_rows() -> dict[str, list[dict]]:
    seed = json.loads((STARTER / "seed.json").read_text())
    additions = json.loads((DATA / "additions.json").read_text())
    return {t: seed[t] + additions[t] for t in TABLES}


def check_seed_db_matches_json(seed: dict[str, list[dict]]) -> None:
    """The supplied seed.sqlite and seed.json must describe the same rows."""
    db = sqlite3.connect(f"file:{STARTER / 'seed.sqlite'}?mode=ro", uri=True)
    try:
        for t in TABLES:
            from_json = sorted(tuple(r.values()) for r in seed[t])
            from_db = sorted(db.execute(f"SELECT * FROM {t}").fetchall())
            if from_json != from_db:
                raise ValueError(f"seed.sqlite and seed.json differ in {t}")
    finally:
        db.close()


def validate(rows: dict[str, list[dict]]) -> list[str]:
    errors: list[str] = []

    def is_date(s: str) -> bool:
        try:
            return dt.date.fromisoformat(s).isoformat() == s
        except (TypeError, ValueError):
            return False

    for t, key in (("customers", "customer_id"), ("orders", "order_id"), ("refunds", "refund_id")):
        dupes = [k for k, n in Counter(r[key] for r in rows[t]).items() if n > 1]
        if dupes:
            errors.append(f"duplicate {key}: {dupes}")

    customers = {c["customer_id"]: c for c in rows["customers"]}
    orders = {o["order_id"]: o for o in rows["orders"]}

    for c in rows["customers"]:
        if not isinstance(c["segment"], str) or not c["segment"]:
            errors.append(f"{c['customer_id']}: empty segment")

    for o in rows["orders"]:
        if o["customer_id"] not in customers:
            errors.append(f"{o['order_id']}: unknown customer {o['customer_id']}")
        if not is_date(o["order_date"]):
            errors.append(f"{o['order_id']}: bad order_date {o['order_date']!r}")
        a = o["amount_cents"]
        if not isinstance(a, int) or isinstance(a, bool) or a < 0:
            errors.append(f"{o['order_id']}: amount_cents must be a non-negative integer, got {a!r}")

    refunded = defaultdict(int)
    for r in rows["refunds"]:
        if r["order_id"] not in orders:
            errors.append(f"{r['refund_id']}: unknown order {r['order_id']}")
            continue
        if not is_date(r["refund_date"]):
            errors.append(f"{r['refund_id']}: bad refund_date {r['refund_date']!r}")
        a = r["amount_cents"]
        if not isinstance(a, int) or isinstance(a, bool) or a < 0:
            errors.append(f"{r['refund_id']}: amount_cents must be a non-negative integer, got {a!r}")
            continue
        refunded[r["order_id"]] += a

    for order_id, total in refunded.items():
        if total > orders[order_id]["amount_cents"]:
            errors.append(f"{order_id}: refunds {total} exceed order amount {orders[order_id]['amount_cents']}")

    return errors


def build(rows: dict[str, list[dict]]) -> None:
    tmp = OUT.with_suffix(".sqlite.tmp")
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    try:
        db.execute("PRAGMA foreign_keys = ON")
        db.executescript((STARTER / "schema.sql").read_text())
        for t in TABLES:
            cols = list(rows[t][0].keys())
            db.executemany(
                f"INSERT INTO {t} ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})",
                [tuple(r[c] for c in cols) for r in rows[t]],
            )
        db.commit()
        bad_fk = db.execute("PRAGMA foreign_key_check").fetchall()
        if bad_fk:
            raise ValueError(f"foreign key check failed: {bad_fk}")
    finally:
        db.close()
    tmp.replace(OUT)


def main() -> int:
    seed = json.loads((STARTER / "seed.json").read_text())
    check_seed_db_matches_json(seed)
    rows = load_rows()
    errors = validate(rows)
    if errors:
        print("Validation failed; database not written:", *errors, sep="\n  ")
        return 1
    build(rows)
    counts = {t: len(rows[t]) for t in TABLES}
    print(f"Wrote {OUT.relative_to(DATA.parent)}: {counts}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
