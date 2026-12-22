# Project instructions for Claude Code

Take-home for Provectus (Junior AI Engineer, Alternative D: Business Data Investigator).
The app is called Lucent. All data is fictional.

## Source of truth
- `data/starter/domain.md` defines the metrics. Never substitute general accounting knowledge.
- Gross sales: sum `orders.amount_cents` by `order_date`. Refunds: sum `refunds.amount_cents` by `refund_date`. Net = gross - refunds.
- UTC dates, half-open periods (start included, end excluded). Integer USD cents only.
- Aggregate orders and refunds separately before combining. Never join raw refund rows to orders and then sum order amounts.
- Refunds belong to the segment of the customer on the original order.
- The data shows amounts and dates only. Never claim why customers requested refunds.
- If a rule is unclear, record the ambiguity in the README instead of inventing a policy.

## Data
- Keep the seed IDs, rows and `data/starter/expected-seed-results.json` unchanged.
- Expected results for the expanded data are computed independently of the application (by script or by hand), never from the app's output.

## Application constraints (from the brief)
- Read-only SQL tool limited to `customers`, `orders`, `refunds`. Reject writes at the database level.
- At most 6 query attempts per question, including errors. Enforce time and row limits.
- Log every query with its result or error, linked to the question.
- Save real model responses for replay without an API key. Label cached and simulated responses.

## Working style
- Python 3, FastAPI, one plain HTML/JS page, SQLite, pytest.
- Work in stages and stop after each one for the candidate to review.
- No secrets in the repo. The API key lives in a local `.env` (gitignored).
