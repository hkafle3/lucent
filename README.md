# Lucent

Ask why sales changed. Lucent answers in plain words and shows the chart and the SQL behind every figure. All data is fictional.

![An answer to why net sales fell $95.00 from August to September 2026](docs/images/answer.png)

## What it does

- You ask a question in plain English. A Claude model answers it by running read-only SQL on three tables (customers, orders and refunds), with at most six queries per question.
- The answer comes first, in one sentence. Red marks a fall, green a rise and blue the figure that answers the question. A rise in refunds is bad news, so it shows red.
- Every answer gets a chart. Sales questions get gross sales, refunds and net sales by period. A question about particular orders or customers gets a chart of those records. You can switch between bars, a pie and a table, and the app remembers your choice.
- Each figure is tagged with the query it came from. "How we got this" lists every query with its rows and the checks the answer passed.
- You can follow up on any answer, and the follow-up keeps the context of the first question.

![A question about one order gets a chart of that order, $50.00 ordered, $30.00 refunded and $20.00 left](docs/images/record-question.png)

## Run it

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m uvicorn app.main:app --port 8000
```

Then open http://localhost:8000.

- Without an API key, open a saved investigation and press **Re-check this answer**. It reruns the saved answer from its saved model responses.
- To ask new questions, sign in with `ant auth login` ([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)) or set `ANTHROPIC_API_KEY` in `.env`.

## How the numbers are checked

![How we got this, with each query, its rows and the checks the answer passed](docs/images/evidence.png)

- Lucent follows the company rules in [`data/starter/domain.md`](data/starter/domain.md) as written. Gross sales go by order date and refunds by refund date. Net sales are gross sales minus refunds, in whole cents, and orders and refunds are summed separately before they're combined.
- The database connection is read-only, so any write fails. Each question gets six queries at most, with time and row limits, and every query is saved with its result or error.
- There are 45 tests and five reference cases (`python -m app.cli check`). 15 test investigations were also recomputed with separate SQL. After that, a second agent (OpenAI Codex) audited every saved investigation. Its findings and the fixes are in [`ai-workflow/`](ai-workflow/README.md#cross-agent-verification).

## Limitations

- The write-attempt demo is scripted by hand and marked SIMULATED, since a well-behaved model doesn't try to change data.
- The check that stops a report from guessing refund reasons is a keyword list.
- It's built for one user and one local SQLite file with three tables. Products, inventory, pricing, fulfillment and salespeople aren't in the data, and Lucent says so instead of guessing.

## More

[`SUBMISSION.md`](SUBMISSION.md) maps each item the brief asks for to its files. [`docs/details.md`](docs/details.md) covers the architecture, model settings, rules, assumptions and reference cases. [`docs/time-log.md`](docs/time-log.md) shows the time spent, and [`ai-workflow/`](ai-workflow/) records how AI was used to build it.
