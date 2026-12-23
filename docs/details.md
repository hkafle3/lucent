# Lucent: details

The full reference, for a reviewer or an LLM reading the repo. The short version is the [README](../README.md).

Lucent is a local app for Provectus Alternative D (Business Data Investigator). You ask why net sales changed, a Claude model answers by running up to six read-only SQL queries, and the page shows the answer next to every query and result behind it. All data is fictional.

> **Saved runs:** the main question (`20261222-171921-16eb9b`) and the segment follow-up (`20261222-171952-3e12a9`) are LIVE runs from the real model. `20261222-172021-001757` replays the main run with no credentials and reproduces it exactly. Runs marked SIMULATED use hand-written responses: the write-attempt demo for RC4, and an early demo of the main question.

## Run it

Python 3.10 or later (tested on 3.13).

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m pytest -q                       # 45 tests, no API key needed
.venv/bin/python -m uvicorn app.main:app --port 8000
```

Open http://localhost:8000. The newest saved investigation opens first.

### Without an API key

These need no credentials:

```bash
.venv/bin/python -m app.cli replay <run_id>   # reruns a saved investigation from its saved responses
.venv/bin/python -m app.cli simulate          # saves the hand-written demo runs in data/simulated/
.venv/bin/python -m app.cli check             # checks the five reference cases, writes docs/check-results.md
```

On the page, **Re-check this answer** does the same as `replay`. The **Monthly report** and **Data and rules** pages use no model at all. Export offers Markdown, a CSV of the figures in dollars, a summary to paste into email or Slack, and the full run as JSON.

### With credentials

Sign in with `ant auth login` ([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)), or copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY`. Then ask in the page, or:

```bash
.venv/bin/python -m app.cli ask "Why did net sales drop from August to September 2026?"
.venv/bin/python -m app.cli ask "Break that down by customer segment." --parent <run_id>
```

Each run is saved to `runs/<id>.json` with every raw model response, so it can be replayed later without a key. Without credentials, the app says so and saves nothing.

## How it works

```
question ─▶ agent.py ──(prompt.py: rules, schema, tools)──▶ Claude
               ▲                                              │ run_sql / submit_report
               │ result or error                              ▼
            sqltool.py (read-only, 6 attempts, time and row limits) ─▶ investigation.sqlite
               │
               ▼
            check_report() ─▶ runs/<id>.json ─▶ page, Markdown and JSON export, replay
```

| File | What it does |
| --- | --- |
| `app/sqltool.py` | The only way to the database. Read-only three ways: SQLite read-only mode, `PRAGMA query_only`, and an authorizer that allows only SELECT on `customers`, `orders`, `refunds`. 2 s time limit, 200 row limit. |
| `app/prompt.py` | System prompt, metric definitions and tool schemas sent to the model. Every run stores the exact text it used. |
| `app/agent.py` | The loop. Counts every query attempt, failures included, and stops at 6. Saves raw responses. `check_report` ties every reported figure to the rows of the query it cites, checks net = gross − refunds and that segments add up, and flags stated reasons for refunds. |
| `app/datainfo.py` | The Data and rules page: the connected source, the company rules given to the model, each table with rows and dates, data checks, and what the data cannot answer. |
| `app/report.py` | Monthly report from fixed SQL, with two switches that break a rule on purpose to show what moves. |
| `app/refcheck.py` | The five reference cases, run against the app. |
| `app/store.py`, `app/main.py`, `app/cli.py` | Saved runs and Markdown export, web API, command line. |
| `app/static/` | One HTML page, plain JS, no build step. |

## Model configuration

Set in `app/agent.py`, overridable by environment variable:

| Setting | Default | Variable |
| --- | --- | --- |
| Model | `claude-opus-5-6` | `INVESTIGATOR_MODEL` |
| Effort | `medium` | `INVESTIGATOR_EFFORT` |
| Max output tokens | 16000 | none |
| Server-side fallbacks | on | `INVESTIGATOR_FALLBACKS=""` turns them off |
| Temperature | API default | none |

Every saved run records the configuration it ran with.

## Data and rules

`data/starter/` is the supplied pack, unchanged. `data/additions.json` adds handwritten rows so that the August to September change has a clear story: gross sales flat (+500 cents), refunds up (+10,000), net down (−9,500). Expected results were computed in plain Python before the app existed (`data/compute_expected.py`) and checked by hand. Details, boundary rows and open questions: [`data/README.md`](../data/README.md).

The rules in `data/starter/domain.md` are followed as written: gross by `order_date`, refunds by `refund_date`, UTC dates, half-open periods, integer cents, orders and refunds summed separately before combining, refunds belong to the segment of the original order's customer.

### Assumptions where the rules are silent

1. A customer's segment has no history, so the current segment applies to all periods.
2. Dates have no time or zone, so they are taken as UTC calendar dates.
3. A refund can land in a later month than its order (RF5). The rule puts it in the refund month. The Monthly report shows what changes if it went by order month instead.
4. The data has no refund reasons. Reports must list this as missing evidence and must not state a cause.
5. The rules say nothing about rounding averages. Averages are kept unrounded in the queries, and a change between two averages is worked out before rounding. So a stated change can differ by a cent from the gap between the two rounded figures: August to September average order value is $86.36 to $86.82, and the change is stated as +$0.45 (45.45 cents), not $0.46.

## Reference cases

`python -m app.cli check` writes [`docs/check-results.md`](check-results.md). Each row says whether its numbers came from a live call, a replay, a simulated run or plain SQL.

| Case | What it shows |
| --- | --- |
| RC1 | Gross, refunds and net for August and September match the hand-checked values |
| RC2 | Summing first gives Sept gross 95,500; joining refunds first gives the wrong 100,500 |
| RC3 | The segment breakdown matches and adds up to the totals |
| RC4 | Three writes are rejected, a syntax error counts as an attempt, the 7th query does not run, the database hash is unchanged |
| RC5 | A saved run replays with no key, matches RC1, and lists the missing refund reasons instead of guessing |

## Limitations

- RC4 uses a scripted run, because a well-behaved model does not try to change data. It tests the tool's guards, not the model.
- Only one live run per question is saved. A second run may word the answer differently. The checks test the figures, not the wording.
- The check for stated refund reasons is a keyword list. It catches the obvious cases and will miss rewordings.
- Figure checks confirm that each number appears in the cited query's rows. They do not confirm it came from the right column.
- The six-query limit is per question. A follow-up gets its own six and sees the earlier queries and report.
- One local SQLite file, one user, no login. Not built for concurrent use.
- The model is pinned to one ID. Another model may need prompt changes.

## What a real version would add

- **A real connection.** A read-only login to the company's database or warehouse, or a CSV upload, in place of the local file. The read-only guards in `app/sqltool.py` would stay.
- **The company's own rules.** Each company defines net sales its own way. The rules in `app/prompt.py` would become a file the company writes and reviews, shown on the Data and rules page.
- **More tables.** Products, prices, inventory, fulfillment and salespeople would answer questions analysts ask every week (product mix, pricing effects, backorders, rep performance). None are in this dataset.

## Time spent

460 minutes of the candidate's time, from the logged clock and the session's timestamps. The method and each stretch of work: [`docs/time-log.md`](time-log.md).

## AI use

How Claude Code was used to build this, and the configuration that shaped it: [`ai-workflow/`](../ai-workflow/).
