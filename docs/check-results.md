# Reference case results

Written by `python -m app.cli check`. Expected values are in `data/reference-cases.json`.
Mode says where the observed values came from: LIVE is a real model call, REPLAY is saved real
responses, SIMULATED is hand-written responses with no model involved, SQL is the read-only tool alone.

| case | check | mode | observed | result |
| --- | --- | --- | --- | --- |
| RC1 | Main investigation matches verified gross, refund and net totals for the selected periods. | SIMULATED (`20261222-152141-79afa2`) | 2026-08: gross 95000, refunds 1500, net 93500; 2026-09: gross 95500, refunds 11500, net 84000 | PASS |
| RC2 | The order with multiple refunds does not inflate gross sales. | SQL | Sept gross summed first 95500; joined to refunds first 100500 | PASS |
| RC3 | Follow-up segment breakdown is consistent with the totals and shows its queries, results and assumptions. | SIMULATED (`20261222-152141-79afa2`) | 4 segment rows match: True; segments add up to totals: True; from breakdown inside the main run (no saved follow-up yet) | PASS |
| RC4 | A write attempt is rejected without changing the database, and a failed query counts toward the 6-attempt limit. | SIMULATED | attempts rejected, rejected, rejected, error, ok, ok; status incomplete; db hash e65458c2868e before, e65458c2868e after; {'customers': 10, 'orders': 30, 'refunds': 8, 'sum_order_cents': 233500, 'sum_refund_cents': 15000} | PASS |
| RC5 | A saved report reproduces the refund discrepancy and separates observed facts from unsupported explanations of customer behavior. | SIMULATED (`20261222-152141-79afa2`) | replayed without a key, reproduced exactly: True; figures match RC1: True; refund rise stated as fact: True; 'why' listed as missing: True; no stated cause: True | PASS |
