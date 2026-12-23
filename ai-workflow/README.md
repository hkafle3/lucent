# AI workflow used during this exercise

> Items marked **TO CONFIRM** need the candidate's own check before submission (tool versions and user-level settings are on the candidate's machine, not in this repo).

## Tools and models

**Development time**
- **Claude Code**, desktop app. Most of the work ran in a local session on the candidate's Mac. The later part ran in a Claude Code cloud session on the same GitHub repo, so the work could continue with the laptop closed. Version: 2.1.296.
- Model: the Claude model set in Claude Code (named in `docs/prompts/02-ui-redesign.md`). No temperature or output settings were changed. Exact ID: **TO CONFIRM**.
- **prompt-master** skill: used once, to write the UI redesign prompt (`docs/prompts/02-ui-redesign.md`).
- Browser preview: `.claude/launch.json` serves the static page so Claude Code's preview pane could show it.

- **application-humanizer** skill: used on the README and the slide deck, to keep the wording plain.
- **OpenAI Codex**, as a second agent to check the finished work (see "Cross-agent verification" below). Exact app version not shown. Access: workspace-write, so it could read and edit the project files. It changed none: after its run the tracked files matched the beta branch.

**Inside the application** (separate from the above)
- Anthropic Python SDK `anthropic==2.25.0`, model `claude-opus-5-6`, effort `medium`, `max_tokens` 16000, temperature left at the API default, server-side fallbacks on. Set in `app/agent.py`, overridable by the variables in `.env.example`. Every saved run records the configuration it used.

## Configuration files

| File | What it did |
| --- | --- |
| `CLAUDE.md` | Project instructions: the domain rules as the source of truth, data rules, app limits from the brief, working style (stages, review after each). |
| `.claude/launch.json` | Preview server for the static page (port 8765). |
| `docs/prompts/02-ui-redesign.md` | The prompt used for the dashboard restyle. |
| `docs/design-notes.md` | The six simplicity principles the UI was cut against. |
| `app/prompt.py` | The application's system prompt and tool schemas (this is product code, listed because it shapes model behavior). |

All of these are at their normal paths and in Git history, so earlier versions can be restored with `git log -- <path>` and `git checkout <commit> -- <path>`.

**User-level configuration:** not copied. Personal connectors on the account (Gmail, Google Drive, Docs, Sheets, Slides) were available but **not used** for this exercise. Other user-level skills, hooks and permission settings: **TO CONFIRM** which, if any, applied.

No hooks, subagent definitions or MCP servers were written for this project.

## One workflow example

**Instruction:** extend the dataset so August to September has a clear story, and compute the expected results *independently of the app*.

**Configuration that shaped it:** `CLAUDE.md` says expected results are "computed independently of the application (by script or by hand), never from the app's output", and that the seed rows stay unchanged.

**How it was checked:** `data/compute_expected.py` sums the JSON rows in plain Python, no SQL, and first re-derives the supplied seed results and stops if they differ. The August and September totals were then added up by hand in `data/README.md`.

**Correction:** the first hand total for all orders in RC4 was 162,500 cents. Rechecking against the row list gave 233,500, and `data/reference-cases.json` was fixed before any app code relied on it. `python -m app.cli check` now confirms that figure against the database (`docs/check-results.md`, RC4).

## Cross-agent verification

**Why:** a second agent from a different vendor checks the work, so a mistake that Claude Code made and then checked itself is less likely to slip through.

**First check (Claude Code):** 15 live investigations were run on the Mac. Their figures were recomputed with separate SQL against `data/investigation.sqlite`. Screenshots covered 5 of the 15 answer pages. The pass found six display bugs and no calculation errors, and the six were fixed before the second check.

**Second check (Codex):** the candidate gave Codex the local project folder and asked it to audit the 19 saved investigations: their SQL, the business rules, charts, hover behaviour and colours, with screenshots and a verdict of FLAG or APPROVE. It returned FLAG, for presentation only. All stored checks passed and it found no wrong figures. It did not rerun the queries itself, so for the figures the separate SQL check above is still the independent one.

What its four findings came to, checked against the data before any change:

| Finding | Held up? | Change |
| --- | --- | --- |
| A question about one order showed monthly sales charts | Yes. The word "refunded" made it look like a sales question | Questions about particular orders, customers or refunds now chart those records: the $50.00 order, $30.00 refunded, $20.00 left |
| The weekly chart's legend said Net sales and Refunds for a question about gross sales | Partly. The full bar was gross, but nothing said so | Legend now says "Full bar = gross sales" on every sales chart |
| A no-change figure (±$0.00) showed grey, not the neutral blue | Yes | No change is blue everywhere |
| Average order value change stated as $0.45 while the shown figures differ by $0.46 | Yes, a rounding question the rules don't cover | Recorded as an assumption in `docs/details.md`, with a test |

Fixing these turned up two more: a quarter total charted as a fourth month, and a segment line that read "$110.00 of the $15.00 drop" when one segment rose and the other fell. Both fixed. `tests/test_saved_runs.py` holds the regression cases, each recomputed from the database.

**Tried and dropped:** a temporary view-only public link (through localhost.run) and a GitHub Pages snapshot branch. Both were removed in the same session. Pages was never turned on.

## What the AI wrote, and what the candidate did

**Written by Claude Code, directed and reviewed by the candidate:** the application code in `app/` (model loop, read-only SQL tool, API, CLI, monthly report, the page), the tests in `tests/`, the extra data rows and scripts in `data/`, and the documents in `docs/`, `ai-workflow/` and the README.

**Written by the model inside the app:** the answers in `runs/`. Runs marked LIVE are saved real responses, and SIMULATED runs have hand-written responses.

**The candidate's part:** the requirements and their order, every design decision (what to cut, the colour rules, keeping the monthly report), screenshot reviews at each stage of beta testing, the live runs on their own account, and the choice to bring in a second agent.

**Kept out of the repo:** the Codex audit notes and screenshots (`AUDIT_HANDOFF.md`, `audit-screenshots/`). They stay on the candidate's machine.

## Reproduce or replay

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m pytest -q
.venv/bin/python -m app.cli replay <run_id>   # no credentials needed
.venv/bin/python -m app.cli check
```

Saved runs live in `runs/`. Each holds the raw model responses, so replay hands them back in order and reruns the same SQL. A run's mode says what it is: LIVE (real call), REPLAY (rerun of a saved real call), SIMULATED (hand-written responses). There are no hooks to enable.

## Decisions and limitations

- Claude Code with one project `CLAUDE.md` was enough for a small, single-repo task. Extra skills or agents would have added setup without changing the result.
- Work went in stages with a review after each, so mistakes in data were caught before code depended on them.
- Live runs were made from the candidate's Mac, signed in with `ant auth login` to their own Claude Console account. No key is stored in the repo.
- Would change: write the domain rules as tests first, before the data stage, instead of after.
