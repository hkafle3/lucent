"""What the investigator is connected to: tables, row counts, date ranges and the
company rules the model must follow. Everything is read through the read-only tool."""

from __future__ import annotations

from app import prompt, sqltool

SOURCE = {
    "name": "Demo dataset",
    "kind": "Local SQLite file, opened read-only",
    "path": "data/investigation.sqlite",
    "note": "A real deployment would connect read-only to the company's database, or take a CSV export. "
            "The company's own metric rules would replace the ones below.",
}

TABLES = {
    "customers": {"about": "One row per customer and their segment.", "date": None},
    "orders": {"about": "One row per order, with its customer, date and amount.", "date": "order_date"},
    "refunds": {"about": "One row per refund, linked to its order. An order can have several.", "date": "refund_date"},
}

NOT_IN_DATA = [
    "Products, prices or product mix",
    "Inventory and stock levels",
    "Fulfillment times, backorders or shipping errors",
    "Salespeople or territories",
    "Why a customer asked for a refund",
]


def describe(conn) -> dict:
    tables = []
    for name, meta in TABLES.items():
        cols = sqltool.run_query(conn, f"SELECT * FROM {name} LIMIT 0")["columns"]
        count = sqltool.run_query(conn, f"SELECT COUNT(*) FROM {name}")["rows"][0][0]
        first = last = None
        if meta["date"]:
            first, last = sqltool.run_query(conn, f"SELECT MIN({meta['date']}), MAX({meta['date']}) FROM {name}")["rows"][0]
        tables.append({"name": name, "about": meta["about"], "columns": cols, "rows": count,
                       "first_date": first, "last_date": last})
    return {"source": SOURCE, "rules": prompt.DEFINITIONS, "tables": tables,
            "checks": [{"check": c["check"], "passed": c["passed"]} for c in sqltool.validate_database(conn)],
            "not_in_data": NOT_IN_DATA}
