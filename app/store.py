"""Saved investigations (runs/*.json) and the Markdown export."""

from __future__ import annotations

import csv
import io
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNS = ROOT / "runs"
DB = ROOT / "data" / "investigation.sqlite"


def save(run: dict) -> Path:
    RUNS.mkdir(exist_ok=True)
    path = RUNS / f"{run['id']}.json"
    path.write_text(json.dumps(run, indent=2) + "\n")
    return path


def load(run_id: str) -> dict:
    path = RUNS / f"{Path(run_id).name}.json"
    if not path.exists():
        raise FileNotFoundError(run_id)
    return json.loads(path.read_text())


def list_runs() -> list[dict]:
    runs = [json.loads(p.read_text()) for p in sorted(RUNS.glob("*.json"), reverse=True)]
    return [{k: r.get(k) for k in ("id", "parent_id", "replay_of", "question", "created_at", "mode", "status")} for r in runs]


def delete(run_id: str) -> None:
    path = RUNS / f"{Path(run_id).name}.json"
    if not path.exists():
        raise FileNotFoundError(run_id)
    path.unlink()


def _usd(cents: int) -> str:
    return f"{cents / 100:.2f}"


def to_csv(run: dict) -> str:
    """Report figures in dollars, one row per period and per breakdown group, for a spreadsheet."""
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["section", "group", "period", "start", "end_excluded", "gross_usd", "refunds_usd", "net_usd", "source_query"])
    r = run.get("report") or {}
    for p in r.get("periods", []):
        w.writerow(["total", "all", p["label"], p["start"], p["end_exclusive"],
                    _usd(p["gross_cents"]), _usd(p["refunds_cents"]), _usd(p["net_cents"]), p["source_query"]])
    bd = r.get("breakdown") or {}
    for x in bd.get("rows", []):
        w.writerow([bd["dimension"], x["group"], x["period_label"], "", "",
                    _usd(x["gross_cents"]), _usd(x["refunds_cents"]), _usd(x["net_cents"]), bd["source_query"]])
    return out.getvalue()


def _table(columns, rows) -> str:
    lines = ["| " + " | ".join(map(str, columns)) + " |", "|" + " --- |" * len(columns)]
    lines += ["| " + " | ".join(map(str, r)) + " |" for r in rows]
    return "\n".join(lines) + "\n"


def to_markdown(run: dict) -> str:
    r = run.get("report") or {}
    out = [f"# {run['question']}", "",
           f"- Run: `{run['id']}`" + (f" (follow-up to `{run['parent_id']}`)" if run.get("parent_id") else ""),
           f"- Mode: **{run['mode']}**, status: **{run['status']}** ({run.get('stop_reason')})",
           f"- Model: `{run['model_config']['model']}`, effort {run['model_config']['effort']}",
           f"- Created: {run['created_at']}",
           "- Exported from Lucent", "",
           "## Answer", "", r.get("headline", "_No report was submitted._"), ""]
    if r.get("periods"):
        out += ["## Figures (USD)", "",
                _table(["period", "start", "end (excluded)", "gross", "refunds", "net", "source"],
                       [[p["label"], p["start"], p["end_exclusive"], "$" + _usd(p["gross_cents"]), "$" + _usd(p["refunds_cents"]),
                         "$" + _usd(p["net_cents"]), p["source_query"]] for p in r["periods"]])]
    if r.get("breakdown", {}).get("rows"):
        bd = r["breakdown"]
        out += [f"## Breakdown by {bd['dimension']} (source {bd['source_query']})", "",
                _table([bd["dimension"], "period", "gross (USD)", "refunds (USD)", "net (USD)"],
                       [[x["group"], x["period_label"], "$" + _usd(x["gross_cents"]), "$" + _usd(x["refunds_cents"]),
                         "$" + _usd(x["net_cents"])] for x in bd["rows"]])]
    out += ["## Observed facts", ""] + [f"- {f['text']} ({f['source_query']})" for f in r.get("facts", [])] + [""]
    out += ["## Cannot be established from this data", ""] + [f"- {m}" for m in r.get("missing_evidence", [])] + [""]
    out += ["## Assumptions", ""] + [f"- {a}" for a in r.get("assumptions", [])] + [""]
    out += ["## Metric definitions given to the model", ""] + [f"- {d}" for d in run["definitions"]] + [""]
    out += ["## Checks", ""] + [f"- {'PASS' if c['passed'] else 'FAIL'}: {c['check']}"
                                + (f" ({c['detail']})" if c.get("detail") else "") for c in run["checks"]] + [""]
    out += [f"## Queries ({len(run['attempts'])} of {run['max_attempts']} attempts)", ""]
    for a in run["attempts"]:
        out += [f"### {a['id']}: {a['purpose']} [{a['status']}]", "", "```sql", a["sql"], "```", ""]
        out += [f"Error: {a['error']}", ""] if a["error"] else [_table(a["columns"], a["rows"])]
    return "\n".join(out)
