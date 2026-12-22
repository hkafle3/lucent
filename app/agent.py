"""The investigation loop: the model asks for SQL, the app runs it, and the model reports.

Every model response is saved as returned by the API. A saved run can be replayed
later without an API key: the replay client hands back the saved responses in
order, and the app runs the same SQL again against the database.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import uuid

from app import prompt, sqltool

MAX_ATTEMPTS = 6        # query attempts per question, failures included
MAX_MODEL_TURNS = 10    # model calls per question, a backstop for loops

MODEL_CONFIG = {
    "model": os.environ.get("INVESTIGATOR_MODEL", "claude-opus-5-6"),
    "max_tokens": 16000,
    "effort": os.environ.get("INVESTIGATOR_EFFORT", "medium"),
    "fallbacks": os.environ.get("INVESTIGATOR_FALLBACKS", "default"),  # "" turns server-side fallbacks off
}


class ModelError(Exception):
    pass


class LiveClient:
    """Calls the Claude API and returns each response as a plain dict."""

    mode = "LIVE"

    def __init__(self):
        import anthropic  # imported here so replay and tests never need credentials

        self._anthropic = anthropic
        self._client = anthropic.Anthropic(timeout=120.0)

    def create(self, **params) -> dict:
        extra = {}
        if MODEL_CONFIG["fallbacks"]:
            extra = {"betas": ["server-side-fallback-2026-07-01"], "fallbacks": MODEL_CONFIG["fallbacks"]}
        try:
            resp = self._client.beta.messages.create(
                model=MODEL_CONFIG["model"],
                max_tokens=MODEL_CONFIG["max_tokens"],
                output_config={"effort": MODEL_CONFIG["effort"]},
                **extra,
                **params,
            )
        except self._anthropic.AuthenticationError as e:
            raise ModelError(f"authentication failed: {e.message}") from e
        except self._anthropic.RateLimitError as e:
            raise ModelError(f"rate limited after retries: {e.message}") from e
        except self._anthropic.APIStatusError as e:
            raise ModelError(f"API error {e.status_code}: {e.message}") from e
        except self._anthropic.APIConnectionError as e:
            raise ModelError(f"could not reach the API: {e}") from e
        except TypeError as e:  # raised by the SDK when no credentials are configured
            raise ModelError("Lucent can't reach the model yet: no Claude credentials on this computer. "
                             "Open a saved investigation to see how it works, or sign in with "
                             "`ant auth login` and restart the server") from e
        return resp.to_dict()


class ReplayClient:
    """Returns saved responses in order. mode is REPLAY for saved real calls,
    SIMULATED for scripted responses written by hand."""

    def __init__(self, responses: list[dict], mode: str = "REPLAY"):
        self._responses = list(responses)
        self.mode = mode

    def create(self, **params) -> dict:
        if not self._responses:
            raise ModelError("replay ran out of saved responses")
        return self._responses.pop(0)


def _strip_none(value):
    if isinstance(value, dict):
        return {k: _strip_none(v) for k, v in value.items() if v is not None}
    if isinstance(value, list):
        return [_strip_none(v) for v in value]
    return value


def _format_result(qid: str, res: dict, last: bool) -> str:
    if res["status"] != "ok":
        text = f"{qid} {res['status']}: {res['error']}"
    else:
        text = f"{qid} ok. columns: {json.dumps(res['columns'])}\nrows: {json.dumps(res['rows'])}"
        if res["truncated"]:
            text += f"\n(result cut to the first {sqltool.MAX_ROWS} rows)"
        if not res["rows"]:
            text += "\n(no rows matched)"
    if last:
        text += "\nThat was your last allowed query. Call submit_report now with what you have."
    return text


def investigate(question: str, client, conn, parent: dict | None = None) -> dict:
    run = {
        "id": dt.datetime.now().strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:6],
        "parent_id": parent["id"] if parent else None,
        "question": question,
        "created_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "mode": client.mode,
        "model_config": dict(MODEL_CONFIG),
        "system_prompt": prompt.SYSTEM_PROMPT,
        "tools": prompt.TOOLS,
        "definitions": prompt.DEFINITIONS,
        "data_checks": sqltool.validate_database(conn),
        "max_attempts": MAX_ATTEMPTS,
        "user_message": question,
        "responses": [],
        "attempts": [],
        "report": None,
        "status": "incomplete",
        "stop_reason": None,
    }
    if parent:
        queries = [{k: a[k] for k in ("id", "purpose", "sql", "status", "columns")} | {"rows": a["rows"][:20]}
                   for a in parent["attempts"]]
        run["user_message"] = (f"{prompt.FOLLOW_UP_INTRO}\n\n<earlier_question>{parent['question']}</earlier_question>\n"
                               f"<earlier_report>{json.dumps(parent.get('report'))}</earlier_report>\n"
                               f"<earlier_queries>{json.dumps(queries)}</earlier_queries>\n\n{question}")
    messages = [{"role": "user", "content": run["user_message"]}]
    limit_notices = 0

    for _ in range(MAX_MODEL_TURNS):
        try:
            resp = client.create(system=prompt.SYSTEM_PROMPT, tools=prompt.TOOLS, messages=messages)
        except ModelError as e:
            run["status"], run["stop_reason"] = "failed", f"model call failed: {e}"
            break
        run["responses"].append(resp)

        if resp.get("stop_reason") != "tool_use":
            run["stop_reason"] = (f"model stopped ({resp.get('stop_reason')}) without submitting a report"
                                  if resp.get("stop_reason") == "end_turn"
                                  else f"model response stopped with {resp.get('stop_reason')}; its tool calls were not run")
            break

        messages.append({"role": "assistant", "content": _strip_none(resp["content"])})
        results = []
        for block in resp["content"]:
            if block.get("type") != "tool_use":
                continue
            if block["name"] == "submit_report":
                run["report"] = block["input"]
                results.append({"type": "tool_result", "tool_use_id": block["id"], "content": "Report received."})
            elif block["name"] == "run_sql":
                if len(run["attempts"]) >= MAX_ATTEMPTS:
                    limit_notices += 1
                    results.append({"type": "tool_result", "tool_use_id": block["id"], "is_error": True,
                                    "content": f"Not run: the limit of {MAX_ATTEMPTS} queries is used up. Call submit_report now."})
                    continue
                qid = f"Q{len(run['attempts']) + 1}"
                res = sqltool.run_query(conn, block["input"]["sql"])
                run["attempts"].append({"id": qid, "purpose": block["input"].get("purpose", ""), **res})
                results.append({"type": "tool_result", "tool_use_id": block["id"], "is_error": res["status"] != "ok",
                                "content": _format_result(qid, res, last=len(run["attempts"]) == MAX_ATTEMPTS)})
            else:
                results.append({"type": "tool_result", "tool_use_id": block["id"], "is_error": True,
                                "content": f"Unknown tool {block['name']}"})
        messages.append({"role": "user", "content": results})

        if run["report"] is not None:
            run["status"], run["stop_reason"] = "complete", "report submitted"
            break
        if limit_notices >= 2:
            run["stop_reason"] = f"query limit of {MAX_ATTEMPTS} reached and no report was submitted"
            break
    else:
        run["stop_reason"] = f"stopped after {MAX_MODEL_TURNS} model calls without a report"

    run["checks"] = check_report(run)
    if run["status"] == "complete" and not all(c["passed"] for c in run["checks"]):
        run["status"] = "complete_with_warnings"
    return run


# Words that would suggest the report explains why customers asked for refunds.
_CAUSE_WORDS = re.compile(r"\b(because customers|dissatisf|unhappy|defect|quality|shipping|delivery|complain|due to customer)", re.I)


def check_report(run: dict) -> list[dict]:
    """Ties each reported figure to the result rows of the query it cites."""
    report = run.get("report")
    if not report:
        return [{"check": "A report was submitted", "passed": False, "detail": run.get("stop_reason")}]

    by_id = {a["id"]: a for a in run["attempts"]}
    checks = []

    def appears_in(qid: str, value: int) -> bool:
        a = by_id.get(qid)
        return bool(a and a["status"] == "ok" and any(value in row for row in a["rows"]))

    for p in report["periods"]:
        missing = [k for k in ("gross_cents", "refunds_cents", "net_cents") if not appears_in(p["source_query"], p[k])]
        checks.append({"check": f"{p['label']} figures appear in {p['source_query']}", "passed": not missing,
                       "detail": f"not found: {', '.join(missing)}" if missing else ""})
        checks.append({"check": f"{p['label']} net = gross - refunds",
                       "passed": p["net_cents"] == p["gross_cents"] - p["refunds_cents"], "detail": ""})

    bd = report["breakdown"]
    if bd["rows"]:
        # Net can be computed from a row's gross and refunds, so only those two must appear.
        missing = [r["group"] for r in bd["rows"] if not (appears_in(bd["source_query"], r["gross_cents"])
                                                          and appears_in(bd["source_query"], r["refunds_cents"]))]
        checks.append({"check": f"Breakdown figures appear in {bd['source_query']}", "passed": not missing,
                       "detail": f"not found for: {', '.join(missing)}" if missing else ""})
        for p in report["periods"]:
            rows = [r for r in bd["rows"] if r["period_label"] == p["label"]]
            if rows:
                sums = {k: sum(r[k] for r in rows) for k in ("gross_cents", "refunds_cents", "net_cents")}
                ok = all(sums[k] == p[k] for k in sums)
                checks.append({"check": f"Breakdown for {p['label']} adds up to the period totals", "passed": ok,
                               "detail": "" if ok else f"breakdown {sums} vs totals"})

    unknown = sorted({f["source_query"] for f in report["facts"]} - set(by_id))
    checks.append({"check": "Every fact cites a query that ran", "passed": not unknown,
                   "detail": f"unknown: {', '.join(unknown)}" if unknown else ""})
    checks.append({"check": "Missing evidence is stated", "passed": bool(report["missing_evidence"]), "detail": ""})
    flagged = [f["text"] for f in report["facts"] if _CAUSE_WORDS.search(f["text"])] + \
              ([report["headline"]] if _CAUSE_WORDS.search(report["headline"]) else [])
    checks.append({"check": "Facts do not state reasons for refunds (keyword check)", "passed": not flagged,
                   "detail": "; ".join(flagged)})
    return checks


def replay(saved: dict, conn) -> dict:
    """Re-run a saved investigation from its saved responses and compare query results."""
    client = ReplayClient(saved["responses"], mode="SIMULATED" if saved["mode"] == "SIMULATED" else "REPLAY")
    run = investigate(saved["question"], client, conn)
    run["parent_id"], run["user_message"] = saved["parent_id"], saved["user_message"]
    run["replay_of"] = saved["id"]
    run["reproduced"] = [
        {"id": a["id"], "same_result": a["rows"] == b["rows"] and a["status"] == b["status"]}
        for a, b in zip(run["attempts"], saved["attempts"])
    ]
    run["reproduced_all"] = (len(run["attempts"]) == len(saved["attempts"])
                             and all(r["same_result"] for r in run["reproduced"])
                             and run["report"] == saved["report"])
    return run
