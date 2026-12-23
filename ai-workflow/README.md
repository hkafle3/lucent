# AI workflow used during this exercise

> Items marked **TO CONFIRM** need the candidate's own check before submission (tool versions and user-level settings are on the candidate's machine, not in this repo).

## Tools and models

**Development time**
- **Claude Code**, desktop app. Most of the work ran in a local session on the candidate's Mac. The later part ran in a Claude Code cloud session on the same GitHub repo, so the work could continue with the laptop closed. Version: **TO CONFIRM**.
- Model: the Claude model set in Claude Code (named in `docs/prompts/02-ui-redesign.md`). No temperature or output settings were changed. Exact ID: **TO CONFIRM**.
- **prompt-master** skill: used once, to write the UI redesign prompt (`docs/prompts/02-ui-redesign.md`).
- Browser preview: `.claude/launch.json` serves the static page so Claude Code's preview pane could show it.

- **OpenAI Codex**, given access to the project folder on the candidate's Mac, as a second agent to verify the work (see "Cross-agent verification" below). Version, access mode and instructions given: **TO CONFIRM**.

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

**Second check (Codex):** the candidate gave Codex access to the local project folder. Instructions given and findings: **TO CONFIRM**.

**Tried and dropped:** a temporary view-only public link (through localhost.run) and a GitHub Pages snapshot branch. Both were removed in the same session. Pages was never turned on.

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
