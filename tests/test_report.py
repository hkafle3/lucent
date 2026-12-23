from app import report, sqltool, store


def _totals(rows):
    out = {}
    for r in rows:
        t = out.setdefault(r["month"], [0, 0, 0])
        t[0] += r["gross_cents"]; t[1] += r["refunds_cents"]; t[2] += r["net_cents"]
    return out


def _run(**kw):
    return report.monthly(sqltool.connect(store.DB), "2026-08", "2026-09", **kw)


def test_rules_match_reference_totals():
    r = _run()
    assert r["follows_rules"]
    assert _totals(r["rows"]) == {"2026-08": [95000, 1500, 93500], "2026-09": [95500, 11500, 84000]}


def test_refunds_by_order_month_moves_rf5_into_august():
    t = _totals(_run(refunds_by="order_date")["rows"])
    assert (t["2026-08"][1], t["2026-09"][1]) == (5500, 9500)
    assert (t["2026-08"][2], t["2026-09"][2]) == (89500, 86000)


def test_joined_gross_counts_o3_twice():
    r = _run(gross="joined")
    assert _totals(r["rows"])["2026-09"][0] == 100500
    assert _totals(r["rule_rows"])["2026-09"][0] == 95500
    assert not r["follows_rules"]


def test_report_sql_goes_through_read_only_tool():
    assert "refunds" in report.build_sql("refund_date", "separate")
    assert report.months_available(sqltool.connect(store.DB)) == ["2026-07", "2026-08", "2026-09", "2026-10"]
