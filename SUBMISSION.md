# Submission checklist

Where each item from the brief's Submission list lives in this repository.

## 1. Solution, dependencies, sample and replay files

| What | Where |
| --- | --- |
| The app | `app/` (API, model loop, read-only SQL tool, page in `app/static/`) |
| Dependencies | `requirements.txt` |
| Tests | `tests/` (45 tests, no API key needed) |
| Saved investigations for replay | `runs/` (24 runs, each labelled LIVE, REPLAY or SIMULATED) |
| Sample inputs for scripted runs | `data/simulated/` |

No credentials, tokens or personal account details are in the repository. `.env` is gitignored.

## 2. Dataset and starter material

| What | Where |
| --- | --- |
| Supplied seeds and rules, unchanged | `data/starter/` (`domain.md`, `seed.json`, `seed.sqlite`, `schema.sql`, `expected-seed-results.json`) |
| Added rows | `data/additions.json` |
| Generation method | `data/README.md` and `data/build_dataset.py` (no random seed, the rows were written by hand) |
| Final database | `data/investigation.sqlite` |
| Expected results, computed without the app | `data/compute_expected.py` and `data/expected-results.json` |
| Five reference cases | `data/reference-cases.json` |
| Assumptions | `docs/details.md`, "Assumptions where the rules are silent" |

## 3. README

`README.md` covers setup, running and limitations, and links to `docs/details.md` for the rest.

| Brief asks for | Where |
| --- | --- |
| Setup and run instructions | `README.md`, "Run it" |
| Architecture | `docs/details.md`, "How it works" |
| Model configuration | `docs/details.md`, "Model configuration" |
| Data assumptions | `docs/details.md`, "Data and rules" |
| Time spent | `docs/time-log.md` |
| Known limitations | `README.md`, "Limitations" |
| Replay without an API key | `README.md`, "Run it", and `docs/details.md`, "Without an API key" |

## 4. Presentation

`presentation/lucent-deck.pdf`, and `presentation/lucent-deck.html` with speaker notes (press N).

## 5. LLM usage note

`ai-workflow/README.md`. It lists the tools and models, what the AI wrote, one workflow with its correction, and the cross-agent check. `ai-workflow/corrections.md` lists the candidate's other corrections, each with its commit.

## 6. AI configuration

| What | Where |
| --- | --- |
| Manifest and notes | `ai-workflow/manifest.json`, `ai-workflow/README.md` |
| Agent instructions | `CLAUDE.md` |
| Prompts and rules | `docs/prompts/02-ui-redesign.md`, `docs/design-notes.md`, `app/prompt.py` |
| Tool settings | `.claude/launch.json` |
| Permissions | `ai-workflow/claude-settings.local.json` (copy of the project's local settings) |
| Environment variable names | `.env.example`, `ai-workflow/.env.example` |
| Unused components | Marked `not-used` in the manifest (plugins, hooks) |

## 7. Check results

`docs/check-results.md`, expected and observed for all five cases, with no unresolved failures. Run `python -m app.cli check` to regenerate it.
