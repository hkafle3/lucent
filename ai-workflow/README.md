# AI workflow used during this exercise

> Items marked **TO CONFIRM** need the candidate's own check before submission.

## Tools and models

**Development time**
- **Claude Code**, desktop app. Most of the work ran in a local session on the candidate's Mac. The later part ran in a Claude Code cloud session on the same GitHub repo, so the work could continue with the laptop closed. Version: 2.1.296 on the Mac. The cloud session ran Claude Code 2.1.357.
- Model: the Claude model set in Claude Code (named in `docs/prompts/02-ui-redesign.md`). No temperature or output settings were changed. Exact ID: **TO CONFIRM**.
- **prompt-master** skill: used once, to write the UI redesign prompt (`docs/prompts/02-ui-redesign.md`).
- Browser preview: `.claude/launch.json` serves the static page so Claude Code's preview pane could show it.

- **generate-assignment-data** skill from the starter pack: **not used**. The candidate read it but didn't install it or paste it into a prompt. The extra rows were written by hand with Claude Code (`data/README.md`), following the same rules from `domain.md`.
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
| `ai-workflow/claude-settings.local.json` | Copy of the project's local Claude Code permissions: the commands it could run without asking. No secrets. The original lives at `.claude/settings.local.json`, which Git ignores. |
| `app/prompt.py` | The application's system prompt and tool schemas (this is product code, listed because it shapes model behavior). |

All of these are at their normal paths and in Git history, so earlier versions can be restored with `git log -- <path>` and `git checkout <commit> -- <path>`.

**User-level configuration:** checked by the candidate in the Claude Code desktop settings. Nothing was copied, since none of it holds exercise rules.
- Permission mode auto in the cloud session. Bypass permissions mode off. Local sandbox off.
- Remote Control on, with the Desktop folder (which holds this project) shared, so the cloud session could run commands on the Mac. Cloud sessions are allowed to use the computer.
- A cloud environment named `provectus-data-investigator` with limited network access. Its one added host, `ocor.ai`, let the session read the slide design guide the candidate chose.
- Personal instructions hold general preferences on how Claude should respond, not exercise rules, so they are not copied.
- Claude Code memory was on. One note was saved during the exercise, that the candidate wants simplicity in the UI and docs, with a short document first and the detail in a separate file. That shaped the short README with `docs/details.md` beside it.
- Personal connectors on the account (Gmail, Google Drive, Docs, Sheets, Slides) were available but **not used**.
- User-level hooks: none applied to this project, checked by the candidate.

No hooks, subagent definitions or MCP servers were written for this project.

## One workflow example

**Instruction:** build the answer page so a sales lead sees the result at once.

**Configuration that shaped it:** `CLAUDE.md` says to work in stages and stop after each one for the candidate to review. `docs/design-notes.md` holds the simplicity principles the page was cut against.

**How it was checked:** the candidate reviewed screenshots of the running app after each change.

**Correction:** the candidate saw that the answer used blue throughout and nothing stood out. Their instruction was to "only color the part that is the most impactful... if it fell make it red, if it grew make it green" (`c3c75e2`). They then made it a rule for every answer: "growth is green, decline is red, default is blue", with more than one figure coloured where needed (`23940c4`, `7a6926d`). The saved runs were reviewed against that rule in testing, and the Codex audit later found one case still grey, which was fixed (`2fd73aa`).

[`corrections.md`](corrections.md) lists the candidate's other corrections, each with its commit.

**A correction Claude Code made itself:** in the data stage, its first hand total for all orders in RC4 was 162,500 cents. Rechecking against the row list gave 233,500, and `data/reference-cases.json` was fixed before any app code relied on it. `python -m app.cli check` now confirms that figure against the database (`docs/check-results.md`, RC4).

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

**The candidate's part:** the requirements and their order, every design decision (what to cut, the colour rules, keeping the monthly report), screenshot reviews at each stage of beta testing, the live runs on their own account, and the choice to bring in a second agent. [`corrections.md`](corrections.md) lists each correction and the commit that made it.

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
