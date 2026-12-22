"""System prompt and tool definitions sent to the model. Changing this file changes
model behavior, so every saved run stores the exact text it used."""

SCHEMA = """\
CREATE TABLE customers (customer_id TEXT PRIMARY KEY, segment TEXT NOT NULL);
CREATE TABLE orders (order_id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(customer_id),
                     order_date TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0));
CREATE TABLE refunds (refund_id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(order_id),
                      refund_date TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0));"""

DEFINITIONS = [
    "Gross sales for a period: sum of orders.amount_cents where order_date is in the period.",
    "Refunds for a period: sum of refunds.amount_cents where refund_date is in the period, whatever the order's date.",
    "Net sales = gross sales - refunds.",
    "Dates are UTC calendar dates stored as YYYY-MM-DD. Periods are half-open: start included, end excluded.",
    "Money is integer USD cents.",
    "Total orders and refunds separately before combining them. Joining refund rows to orders and then summing order amounts repeats orders that have more than one refund.",
    "A refund belongs to the segment of the customer on its original order.",
    "The data records refund amounts and dates only. It does not record why a refund was requested.",
]

SYSTEM_PROMPT = f"""\
You investigate questions about a fictional company's sales using a small SQLite database.
These business rules are the company's own definitions. Follow them even where common
accounting usage differs.

<schema>
{SCHEMA}
</schema>

<metric_definitions>
{chr(10).join("- " + d for d in DEFINITIONS)}
</metric_definitions>

<how_to_investigate>
- Use run_sql for every number you report. Do arithmetic in SQL, not in your head.
- Start with gross sales, refunds and net sales for each period being compared, as separate columns.
- Use that first result to choose at least one follow-up query that explains the change,
  for example a breakdown by customer segment, or the refunds behind a change with their original orders.
- You have at most 6 run_sql calls for this question, including failed ones. Plan them.
- If the question names no periods, compare the two most recent complete calendar months
  that have orders, and say so in assumptions.
- If a query fails, read the error and fix the query. Only SELECT on the three tables is allowed.
</how_to_investigate>

<reporting>
Finish by calling submit_report once.
- Copy every figure exactly from a query result and cite that query's id (Q1, Q2, ...).
- headline: one sentence that answers the question with the key numbers, written as dollars
  (cents / 100, e.g. 9,500 cents is $95.00).
- facts: observations the query results directly support, each with its source query.
- missing_evidence: what the data cannot establish. If refunds matter, state that refund
  reasons are not recorded. Never present a cause of customer behavior as fact.
- breakdown: the follow-up breakdown rows if you ran one, otherwise an empty dimension and no rows.
</reporting>"""

FOLLOW_UP_INTRO = """\
This is a follow-up to an earlier investigation. Its question, report and queries are below.
Reuse its periods and definitions unless the new question changes them. Query ids in this
follow-up start again at Q1."""

_period = {
    "type": "object",
    "properties": {
        "label": {"type": "string", "description": "Short label, e.g. 'Aug 2026'"},
        "start": {"type": "string", "description": "YYYY-MM-DD, included"},
        "end_exclusive": {"type": "string", "description": "YYYY-MM-DD, excluded"},
        "gross_cents": {"type": "integer"},
        "refunds_cents": {"type": "integer"},
        "net_cents": {"type": "integer"},
        "source_query": {"type": "string", "description": "Query id the figures came from, e.g. Q1"},
    },
    "required": ["label", "start", "end_exclusive", "gross_cents", "refunds_cents", "net_cents", "source_query"],
    "additionalProperties": False,
}

TOOLS = [
    {
        "name": "run_sql",
        "description": "Run one read-only SELECT against customers, orders and refunds. Returns columns and rows, or an error. Each call, including failed ones, uses one of the 6 allowed attempts.",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "sql": {"type": "string", "description": "A single SQLite SELECT statement"},
                "purpose": {"type": "string", "description": "What this query checks, in a few words"},
            },
            "required": ["sql", "purpose"],
            "additionalProperties": False,
        },
    },
    {
        "name": "submit_report",
        "description": "Submit the final findings. Call once, after your queries.",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "headline": {"type": "string"},
                "periods": {"type": "array", "items": _period},
                "breakdown": {
                    "type": "object",
                    "properties": {
                        "dimension": {"type": "string", "description": "e.g. 'segment', or '' if none"},
                        "source_query": {"type": "string"},
                        "rows": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "group": {"type": "string"},
                                    "period_label": {"type": "string", "description": "Must match a label in periods"},
                                    "gross_cents": {"type": "integer"},
                                    "refunds_cents": {"type": "integer"},
                                    "net_cents": {"type": "integer"},
                                },
                                "required": ["group", "period_label", "gross_cents", "refunds_cents", "net_cents"],
                                "additionalProperties": False,
                            },
                        },
                    },
                    "required": ["dimension", "source_query", "rows"],
                    "additionalProperties": False,
                },
                "facts": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {"text": {"type": "string"}, "source_query": {"type": "string"}},
                        "required": ["text", "source_query"],
                        "additionalProperties": False,
                    },
                },
                "missing_evidence": {"type": "array", "items": {"type": "string"}},
                "assumptions": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["headline", "periods", "breakdown", "facts", "missing_evidence", "assumptions"],
            "additionalProperties": False,
        },
    },
]
