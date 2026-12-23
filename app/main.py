"""Lucent web API and page. Run: uvicorn app.main:app --port 8000"""

from __future__ import annotations

import json

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app import agent, datainfo, report, sqltool, store

load_dotenv(store.ROOT / ".env")
app = FastAPI(title="Lucent")


@app.middleware("http")
async def no_stale_pages(request, call_next):
    """Make the browser check for a newer page, script or style on every load, so edits show at once."""
    response = await call_next(request)
    if not request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-cache"
    return response


class Ask(BaseModel):
    question: str
    parent_id: str | None = None


def _load(run_id: str) -> dict:
    try:
        return store.load(run_id)
    except FileNotFoundError:
        raise HTTPException(404, f"No saved investigation {run_id}")


@app.get("/api/runs")
def list_runs():
    return store.list_runs()


@app.get("/api/runs/{run_id}")
def get_run(run_id: str):
    return _load(run_id)


@app.delete("/api/runs/{run_id}", status_code=204)
def delete_run(run_id: str):
    try:
        store.delete(run_id)
    except FileNotFoundError:
        raise HTTPException(404, f"no saved investigation {run_id}")
    return Response(status_code=204)


@app.post("/api/runs")
def ask(body: Ask):
    question = body.question.strip()
    if not question:
        raise HTTPException(400, "Ask a question first.")
    parent = _load(body.parent_id) if body.parent_id else None
    conn = sqltool.connect(store.DB)
    try:
        run = agent.investigate(question, agent.LiveClient(), conn, parent=parent)
    finally:
        conn.close()
    if not run["responses"]:  # the model never answered, e.g. missing credentials: nothing worth saving
        raise HTTPException(502, run["stop_reason"].removeprefix("model call failed: "))
    store.save(run)
    return run


@app.post("/api/runs/{run_id}/replay")
def replay(run_id: str):
    conn = sqltool.connect(store.DB)
    try:
        run = agent.replay(_load(run_id), conn)
    finally:
        conn.close()
    store.save(run)
    return run


@app.get("/api/runs/{run_id}/export.md", response_class=PlainTextResponse)
def export_md(run_id: str):
    return PlainTextResponse(store.to_markdown(_load(run_id)),
                             headers={"Content-Disposition": f'attachment; filename="{run_id}.md"'})


@app.get("/api/runs/{run_id}/export.csv", response_class=PlainTextResponse)
def export_csv(run_id: str):
    return PlainTextResponse(store.to_csv(_load(run_id)), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="{run_id}.csv"'})


@app.get("/api/runs/{run_id}/export.json")
def export_json(run_id: str):
    return Response(json.dumps(_load(run_id), indent=2), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="{run_id}.json"'})


@app.get("/api/data")
def data_info():
    conn = sqltool.connect(store.DB)
    try:
        return datainfo.describe(conn)
    finally:
        conn.close()


@app.get("/api/report")
def monthly_report(first: str = "2026-08", last: str = "2026-09",
                   refunds_by: str = "refund_date", gross: str = "separate"):
    conn = sqltool.connect(store.DB)
    try:
        months = report.months_available(conn)
        if first not in months or last not in months:
            raise HTTPException(400, f"Months must be between {months[0]} and {months[-1]}.")
        try:
            out = report.monthly(conn, first, last, refunds_by, gross)
        except ValueError as e:
            raise HTTPException(400, str(e))
    finally:
        conn.close()
    return out | {"months_available": months}


app.mount("/", StaticFiles(directory=store.ROOT / "app" / "static", html=True), name="static")
