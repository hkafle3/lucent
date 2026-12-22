# Prompt: restyle the investigation page after the reference dashboard

Target: Claude Code (Opus 5.5) in this repository. Written with the prompt-master skill
from the request "get the interface more like this [screenshot], and define the primary end user".

```
<context>
Repo: provectus-data-investigator (Provectus take-home, Task D). FastAPI serves one plain
HTML/JS page from app/static/ (index.html, app.css, app.js). The page renders a saved run
from GET /api/runs/{id}. Every figure on the page must come from the run's report or query
results and link to its query (Q1, Q2...). A SIMULATED demo run is in runs/.
</context>

<primary_end_user>
The sales operations lead at the fictional company. Owns the monthly sales report, has to
explain a change to leadership the same day, reads spreadsheets fluently, does not write
SQL. Needs, in order: the answer in one sentence, figures safe to repeat, proof one click
away, and a clear line between what the data shows and what it can't tell us.
Secondary user: a data analyst who audits the SQL. Their material stays on the page, lower down.
</primary_end_user>

<task>
Restyle the page to match the reference screenshot's layout and visual language:
1. Sidebar: small logo mark, workspace line ("Sales data", read-only), a Jump field that
   filters saved investigations, icon nav (Investigation, Evidence, Definitions as in-page
   anchors), saved investigations listed like the reference's Projects with a tinted square.
2. Header: mono eyebrow "INVESTIGATION", the report headline as the large title with the
   key figure in an accent gradient, then a row of mono pill controls: Ask, Replay, Export.
3. KPI strip without cards, hairline rules above and below: Gross, Refunds, Net (latest
   period, change vs prior), Queries (n of 6), Checks (n of m passed).
4. Two-column row: left the net sales bridge with gradient bars and the biggest mover
   highlighted; right two stacked bars with legends, "Report checks" (pass/fail) and
   "Query outcomes" (ok/error/rejected).
5. "Breakdown map": tinted cards sized by each group's share of the net change, replacing
   the first view of the segment table (keep the table below for exact figures).
6. Keep facts vs gaps, evidence, follow-up and exports, restyled to match.
</task>

<constraints>
- Edit only app/static/index.html, app/static/app.css, app/static/app.js.
- No new dependencies, no build step, no charting library. Inline SVG and CSS only.
- Never show a number the run does not contain or cannot be summed from it.
- Do not add dark mode or other features not listed. Accessibility refinements come next.
- Do not copy the reference's logo, product names or text.
</constraints>

<done_when>
- The demo run renders with no console errors at 1280px and 375px with no sideways scroll.
- KPI, bridge and breakdown figures equal the run's report (Sep net 84,000, change -9,500).
- Replay and both exports still work. pytest still passes.
- Commit in Mitchell style, no co-author, do not push.
</done_when>
```
