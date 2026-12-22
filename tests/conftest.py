import json
from pathlib import Path

import pytest

from app import sqltool

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "data" / "investigation.sqlite"


@pytest.fixture
def conn():
    c = sqltool.connect(DB)
    yield c
    c.close()


@pytest.fixture(scope="session")
def expected():
    return json.loads((ROOT / "data" / "expected-results.json").read_text())


@pytest.fixture(scope="session")
def cases():
    data = json.loads((ROOT / "data" / "reference-cases.json").read_text())
    return {c["id"]: c for c in data["cases"]}
