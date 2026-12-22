# Lucent

A sales investigator. Ask why net sales changed. A Claude model answers by running at most six read-only SQL queries, and every figure links to the query behind it. All data is fictional.

## Run it

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m uvicorn app.main:app --port 8000
```

Open http://localhost:8000.

- **No API key?** Open a saved investigation and press **Re-check this answer**. It reruns the saved answer with no API key.
- **To ask new questions,** sign in with `ant auth login` ([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)) or set `ANTHROPIC_API_KEY` in `.env`.

## Limitations

- The write-attempt demo is scripted by hand (marked SIMULATED), since a well-behaved model does not try to change data.
- The check that stops the report from guessing refund reasons is a keyword list.
- One user, one local SQLite file with three tables: customers, orders and refunds. Products, inventory, pricing, fulfillment and salespeople are not in the data, and Lucent says so instead of guessing.

## More

[`docs/details.md`](docs/details.md) has the architecture, model settings, rules, assumptions and reference cases. [`ai-workflow/`](ai-workflow/) records how AI was used to build it.
