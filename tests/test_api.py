"""API checks. No API key is used: the live endpoint is tested only for its
missing-credentials message, and replay runs from saved responses."""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import agent, sqltool, store
from app.main import app
from tests.conftest import ROOT


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "RUNS", tmp_path)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    sim = json.loads((ROOT / "data" / "simulated" / "main-investigation.json").read_text())
    conn = sqltool.connect(store.DB)
    store.save(agent.investigate(sim["question"], agent.ReplayClient(sim["responses"], "SIMULATED"), conn))
    return TestClient(app)


def test_list_get_export_and_replay(client):
    runs = client.get("/api/runs").json()
    rid = runs[0]["id"]
    assert client.get(f"/api/runs/{rid}").json()["status"] == "complete"
    assert "## Observed facts" in client.get(f"/api/runs/{rid}/export.md").text
    assert client.get(f"/api/runs/{rid}/export.json").json()["id"] == rid
    replayed = client.post(f"/api/runs/{rid}/replay").json()
    assert replayed["reproduced_all"] and replayed["replay_of"] == rid
    assert len(client.get("/api/runs").json()) == 2


def test_bad_requests_are_clear(client):
    assert client.post("/api/runs", json={"question": "  "}).status_code == 400
    assert client.get("/api/runs/does-not-exist").status_code == 404


@pytest.mark.skipif((Path.home() / ".config" / "anthropic").exists(),
                    reason="an ant sign-in exists, so this would make a real, billed call")
def test_missing_credentials_message_and_nothing_saved(client):
    before = len(client.get("/api/runs").json())
    r = client.post("/api/runs", json={"question": "Why did net sales drop?"})
    assert r.status_code == 502 and "credentials" in r.json()["detail"]
    assert len(client.get("/api/runs").json()) == before


def test_monthly_report_endpoint(client):
    r = client.get("/api/report", params={"first": "2026-08", "last": "2026-09", "refunds_by": "order_date"})
    assert r.status_code == 200 and r.json()["months_available"][0] == "2026-07"
    assert client.get("/api/report", params={"first": "2025-01"}).status_code == 400
    assert client.get("/api/report", params={"gross": "made-up"}).status_code == 400


def test_csv_export_is_in_dollars(client):
    run_id = client.get("/api/runs").json()[0]["id"]
    lines = client.get(f"/api/runs/{run_id}/export.csv").text.splitlines()
    assert lines[0].startswith("section,group,period")
    assert any(",950.00,15.00,935.00," in line for line in lines)  # August: gross, refunds, net


def test_delete_run_removes_its_file(client):
    from app import store
    src = next(store.RUNS.glob("*.json"))
    copy = store.RUNS / "test-delete-me.json"
    copy.write_text(src.read_text())
    try:
        assert client.delete("/api/runs/test-delete-me").status_code == 204
        assert not copy.exists()
        assert client.delete("/api/runs/test-delete-me").status_code == 404
    finally:
        copy.unlink(missing_ok=True)
