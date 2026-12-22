# Sales Investigator

Ask why net sales changed. A Claude model answers by running at most six read-only SQL queries, and every figure links to the query behind it. All data is fictional.

## Run it

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m uvicorn app.main:app --port 8000
```

Open http://localhost:8000.

- **No API key?** Open a saved investigation and press **Replay without an API key**.
- **Have a key?** Put `ANTHROPIC_API_KEY` in `.env` and ask a question.

## Limitations

- **No real model run is saved yet.** The saved runs were written by hand to show the flow.
- The check that stops the report from guessing refund reasons is a keyword list.
- One user, one local SQLite file.

## More

[`docs/details.md`](docs/details.md) has the architecture, model settings, rules, assumptions and reference cases. [`ai-workflow/`](ai-workflow/) records how AI was used to build it.
