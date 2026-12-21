"""Compute expected results for the expanded dataset, independently of the application.

Run:  python data/compute_expected.py

This reads the JSON rows (data/starter/seed.json + data/additions.json) and sums them in
plain Python loops. It never opens a database or runs SQL, so it shares no code path with
the application it is used to check. Rules applied (data/starter/domain.md):

  R2  gross by order_date, refunds by refund_date, net = gross - refunds,
      UTC dates, half-open periods [start, end).
  R3  integer cents; orders and refunds totalled separately (no row join).
  R4  refunds take the segment of the customer on the original order.

It also recomputes the starter's seed-only expectations and checks them against
data/starter/expected-seed-results.json before writing anything.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent
STARTER = DATA / "starter"
OUT = DATA / "expected-results.json"

PERIODS = {
    "2026-07": ("2026-07-01", "2026-08-01"),
    "2026-08": ("2026-08-01", "2026-09-01"),
    "2026-09": ("2026-09-01", "2026-10-01"),
    "2026-10": ("2026-10-01", "2026-11-01"),
}


def in_period(date: str, start: str, end: str) -> bool:
    # ISO dates (YYYY-MM-DD) compare correctly as strings. Start included, end excluded.
    return start <= date < end


def totals(rows: dict, start: str, end: str, segment: str | None = None) -> dict:
    seg_of_customer = {c["customer_id"]: c["segment"] for c in rows["customers"]}
    order_by_id = {o["order_id"]: o for o in rows["orders"]}

    gross = 0
    for o in rows["orders"]:
        if in_period(o["order_date"], start, end):
            if segment is None or seg_of_customer[o["customer_id"]] == segment:
                gross += o["amount_cents"]

    refunds = 0
    for r in rows["refunds"]:
        if in_period(r["refund_date"], start, end):
            original = order_by_id[r["order_id"]]
            if segment is None or seg_of_customer[original["customer_id"]] == segment:
                refunds += r["amount_cents"]

    return {"gross_cents": gross, "refunds_cents": refunds, "net_cents": gross - refunds}


def naive_join_gross(rows: dict, start: str, end: str) -> int:
    """The faulty pattern the rules warn about: one output row per (order, refund) pair,
    then summing the order amount. Kept only to document the wrong answer."""
    total = 0
    for o in rows["orders"]:
        if not in_period(o["order_date"], start, end):
            continue
        n_refunds = sum(1 for r in rows["refunds"] if r["order_id"] == o["order_id"])
        total += o["amount_cents"] * max(n_refunds, 1)
    return total


def check_seed(seed: dict) -> None:
    supplied = json.loads((STARTER / "expected-seed-results.json").read_text())
    for p in supplied["periods"]:
        got = totals(seed, p["start"], p["end_exclusive"])
        want = {k: p[k] for k in ("gross_cents", "refunds_cents", "net_cents")}
        if got != want:
            raise AssertionError(f"seed period {p['start']}: computed {got}, supplied {want}")
    aug, sep = supplied["periods"]
    if sep["net_cents"] - aug["net_cents"] != supplied["net_change_cents"]:
        raise AssertionError("seed net change mismatch")
    for seg, want in supplied["september_segments"].items():
        got = totals(seed, "2026-09-01", "2026-10-01", seg)
        if got != want:
            raise AssertionError(f"seed September {seg}: computed {got}, supplied {want}")


def main() -> int:
    seed = json.loads((STARTER / "seed.json").read_text())
    additions = json.loads((DATA / "additions.json").read_text())
    check_seed(seed)

    rows = {t: seed[t] + additions[t] for t in ("customers", "orders", "refunds")}
    segments = sorted({c["segment"] for c in rows["customers"]})

    periods = {}
    for name, (start, end) in PERIODS.items():
        periods[name] = {"start": start, "end_exclusive": end, **totals(rows, start, end)}
        periods[name]["by_segment"] = {s: totals(rows, start, end, s) for s in segments}

    aug, sep = periods["2026-08"], periods["2026-09"]
    multi = [o for o in rows["orders"]
             if sum(1 for r in rows["refunds"] if r["order_id"] == o["order_id"]) > 1]

    result = {
        "scope": "expanded dataset: data/starter/seed.json + data/additions.json",
        "method": "plain Python over JSON rows (data/compute_expected.py); no SQL, no application code",
        "units": "integer USD cents; UTC dates; half-open periods [start, end_exclusive)",
        "seed_expectations_rechecked": True,
        "periods": periods,
        "aug_to_sep": {
            "gross_change_cents": sep["gross_cents"] - aug["gross_cents"],
            "refunds_change_cents": sep["refunds_cents"] - aug["refunds_cents"],
            "net_change_cents": sep["net_cents"] - aug["net_cents"],
        },
        "multi_refund_orders": [
            {
                "order_id": o["order_id"],
                "order_amount_cents": o["amount_cents"],
                "refund_ids": [r["refund_id"] for r in rows["refunds"] if r["order_id"] == o["order_id"]],
                "refunds_total_cents": sum(r["amount_cents"] for r in rows["refunds"] if r["order_id"] == o["order_id"]),
            }
            for o in multi
        ],
        "faulty_join_gross_cents": {
            "2026-08": naive_join_gross(rows, *PERIODS["2026-08"]),
            "2026-09": naive_join_gross(rows, *PERIODS["2026-09"]),
            "note": "Wrong on purpose: joining refund rows to orders before summing repeats order amounts.",
        },
    }

    # Internal consistency: segments must add up to the period totals.
    for name, p in periods.items():
        for k in ("gross_cents", "refunds_cents", "net_cents"):
            if sum(s[k] for s in p["by_segment"].values()) != p[k]:
                raise AssertionError(f"{name}: segments do not sum to total {k}")

    OUT.write_text(json.dumps(result, indent=2) + "\n")
    print(f"Seed expectations match the supplied file. Wrote {OUT.relative_to(DATA.parent)}")
    print(json.dumps({k: {kk: v[kk] for kk in ('gross_cents', 'refunds_cents', 'net_cents')}
                      for k, v in periods.items()}, indent=1))
    print("aug_to_sep:", result["aug_to_sep"])
    print("faulty join:", result["faulty_join_gross_cents"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
