"""Lucent command line.

  python -m app.cli ask "Why did net sales drop from August to September 2026?" [--parent RUN_ID]
  python -m app.cli replay RUN_ID      # no API key needed
  python -m app.cli simulate           # saves the hand-scripted SIMULATED runs in data/simulated/
  python -m app.cli check              # checks the five reference cases, writes docs/check-results.md
"""

from __future__ import annotations

import argparse
import json

from dotenv import load_dotenv

from app import agent, refcheck, sqltool, store


def _summary(run: dict, path) -> None:
    print(f"{run['mode']} run {run['id']}: {run['status']} ({run['stop_reason']})")
    if run.get("report"):
        print(run["report"]["headline"])
    for c in run["checks"]:
        print(f"  {'PASS' if c['passed'] else 'FAIL'} {c['check']} {c.get('detail') or ''}")
    if "reproduced_all" in run:
        print(f"Reproduced saved run exactly: {run['reproduced_all']}")
    print(f"Saved to {path}")


def main() -> None:
    load_dotenv(store.ROOT / ".env")
    p = argparse.ArgumentParser(prog="python -m app.cli", description="Lucent, the sales investigator.")
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("ask")
    a.add_argument("question")
    a.add_argument("--parent")
    sub.add_parser("replay").add_argument("run_id")
    sub.add_parser("simulate")
    sub.add_parser("check")
    args = p.parse_args()

    if args.cmd == "check":
        results = refcheck.run_all()
        refcheck.REPORT.write_text(refcheck.to_markdown(results))
        for r in results:
            print(f"{'PASS' if r['passed'] else 'FAIL'} {r['id']} [{r['mode']}] {r['observed']}")
        print(f"Saved to {refcheck.REPORT}")
        return
    conn = sqltool.connect(store.DB)
    if args.cmd == "simulate":
        for path in sorted((store.ROOT / "data" / "simulated").glob("*.json")):
            sim = json.loads(path.read_text())
            run = agent.investigate(sim["question"], agent.ReplayClient(sim["responses"], mode="SIMULATED"), conn)
            _summary(run, store.save(run))
        return
    if args.cmd == "ask":
        parent = store.load(args.parent) if args.parent else None
        run = agent.investigate(args.question, agent.LiveClient(), conn, parent=parent)
    else:
        run = agent.replay(store.load(args.run_id), conn)
    _summary(run, store.save(run))


if __name__ == "__main__":
    main()
