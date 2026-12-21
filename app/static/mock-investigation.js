// Mock investigation for the UI skeleton. Figures match data/expected-results.json.
// Query attempts are illustrative: they show the shape the backend will return,
// but no model produced them. The real app replaces this with API responses.
window.MOCK_INVESTIGATION = {
  id: "inv-aug-sep-net",
  status: "MOCKUP",
  question: "Why did net sales drop from August to September 2026?",
  created_at: "2026-12-21",
  model: "not called (mockup)",
  periods: [
    { key: "2026-08", label: "Aug 2026", start: "2026-08-01", end_exclusive: "2026-09-01", gross_cents: 95000, refunds_cents: 1500, net_cents: 93500, source: "Q1" },
    { key: "2026-09", label: "Sep 2026", start: "2026-09-01", end_exclusive: "2026-10-01", gross_cents: 95500, refunds_cents: 11500, net_cents: 84000, source: "Q1" }
  ],
  segments: {
    source: "Q3",
    rows: [
      { segment: "small", "2026-08": { gross_cents: 28000, refunds_cents: 1500, net_cents: 26500 }, "2026-09": { gross_cents: 28500, refunds_cents: 7500, net_cents: 21000 } },
      { segment: "large", "2026-08": { gross_cents: 67000, refunds_cents: 0, net_cents: 67000 }, "2026-09": { gross_cents: 67000, refunds_cents: 4000, net_cents: 63000 } }
    ]
  },
  facts: [
    { text: "Gross sales were almost unchanged: $950.00 in August and $955.00 in September.", source: "Q1" },
    { text: "Refunds rose from $15.00 to $115.00, which accounts for more than the whole $95.00 drop in net sales.", source: "Q1" },
    { text: "Small-segment customers account for $75.00 of September refunds; large-segment customers for $40.00.", source: "Q3" },
    { text: "Order O3 has two refunds (RF2, RF3) and is counted once in gross sales.", source: "Q4" },
    { text: "RF5 ($40.00) refunds an August order but is dated September 3, so it counts in September.", source: "Q4" }
  ],
  gaps: [
    "Why customers requested refunds. The data records amounts and dates, not reasons.",
    "Whether refunds will stay high. One month of elevated refunds is not a trend.",
    "Whether segment labels changed over time. Segments have no history in the data."
  ],
  definitions: [
    "Gross sales: sum of orders.amount_cents by order_date.",
    "Refunds: sum of refunds.amount_cents by refund_date.",
    "Net sales = gross sales - refunds.",
    "Periods are UTC calendar months, start included, end excluded.",
    "Orders and refunds are totalled separately before combining.",
    "A refund belongs to the segment of the customer on its original order."
  ],
  max_attempts: 6,
  attempts: [
    {
      id: "Q1", status: "ok", ms: 3, purpose: "Totals by period",
      sql: "WITH g AS (\n  SELECT substr(order_date,1,7) AS period, SUM(amount_cents) AS gross_cents\n  FROM orders WHERE order_date >= '2026-08-01' AND order_date < '2026-10-01'\n  GROUP BY 1),\nr AS (\n  SELECT substr(refund_date,1,7) AS period, SUM(amount_cents) AS refunds_cents\n  FROM refunds WHERE refund_date >= '2026-08-01' AND refund_date < '2026-10-01'\n  GROUP BY 1)\nSELECT g.period, gross_cents, COALESCE(refunds_cents,0) AS refunds_cents,\n       gross_cents - COALESCE(refunds_cents,0) AS net_cents\nFROM g LEFT JOIN r USING (period) ORDER BY 1;",
      columns: ["period", "gross_cents", "refunds_cents", "net_cents"],
      rows: [["2026-08", 95000, 1500, 93500], ["2026-09", 95500, 11500, 84000]]
    },
    {
      id: "Q2", status: "error", ms: 1, purpose: "Refunds by segment (first try)",
      sql: "SELECT c.segment, SUM(r.refund_amount)\nFROM refunds r JOIN orders o USING (order_id) JOIN customers c USING (customer_id)\nGROUP BY 1;",
      error: "no such column: r.refund_amount"
    },
    {
      id: "Q3", status: "ok", ms: 4, purpose: "Gross and refunds by segment and period",
      sql: "WITH g AS (\n  SELECT c.segment, substr(o.order_date,1,7) AS period, SUM(o.amount_cents) AS gross_cents\n  FROM orders o JOIN customers c USING (customer_id)\n  WHERE o.order_date >= '2026-08-01' AND o.order_date < '2026-10-01' GROUP BY 1,2),\nr AS (\n  SELECT c.segment, substr(r.refund_date,1,7) AS period, SUM(r.amount_cents) AS refunds_cents\n  FROM refunds r JOIN orders o USING (order_id) JOIN customers c USING (customer_id)\n  WHERE r.refund_date >= '2026-08-01' AND r.refund_date < '2026-10-01' GROUP BY 1,2)\nSELECT g.segment, g.period, gross_cents, COALESCE(refunds_cents,0) AS refunds_cents\nFROM g LEFT JOIN r USING (segment, period) ORDER BY 1,2;",
      columns: ["segment", "period", "gross_cents", "refunds_cents"],
      rows: [["large", "2026-08", 67000, 0], ["large", "2026-09", 67000, 4000], ["small", "2026-08", 28000, 1500], ["small", "2026-09", 28500, 7500]]
    },
    {
      id: "Q4", status: "ok", ms: 2, purpose: "September refunds with their original orders",
      sql: "SELECT r.refund_id, r.refund_date, r.amount_cents, o.order_id, o.order_date, c.segment\nFROM refunds r JOIN orders o USING (order_id) JOIN customers c USING (customer_id)\nWHERE r.refund_date >= '2026-09-01' AND r.refund_date < '2026-10-01'\nORDER BY r.refund_date;",
      columns: ["refund_id", "refund_date", "amount_cents", "order_id", "order_date", "segment"],
      rows: [["RF5", "2026-09-03", 4000, "O13", "2026-08-31", "large"], ["RF6", "2026-09-16", 3000, "O18", "2026-09-14", "small"], ["RF2", "2026-09-20", 2000, "O3", "2026-09-05", "small"], ["RF3", "2026-09-21", 1000, "O3", "2026-09-05", "small"], ["RF7", "2026-09-30", 1500, "O20", "2026-09-23", "small"]]
    }
  ],
  saved: [
    { id: "inv-aug-sep-net", title: "Aug → Sep net sales drop", status: "MOCKUP" }
  ]
};
