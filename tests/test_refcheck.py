import json

from app import refcheck, sqltool, store


def _case(case_id):
    return next(c for c in json.loads(refcheck.CASES.read_text())["cases"] if c["id"] == case_id)


def test_rc2_faulty_join_inflates_september_gross():
    r = refcheck._rc2(_case("RC2"), sqltool.connect(store.DB))
    assert r["passed"], r["observed"]


def test_rc4_write_attempts_leave_database_unchanged():
    r = refcheck._rc4(_case("RC4"), sqltool.connect(store.DB))
    assert r["passed"], r["observed"]
