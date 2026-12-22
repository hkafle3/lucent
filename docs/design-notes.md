# Design notes

## Primary end user

The sales operations lead at the fictional company. They own the monthly sales report, have to
explain a change to leadership the same day, read spreadsheets fluently and do not write SQL.
They need, in order: the answer in one sentence, figures safe to repeat, proof one click away,
and a clear line between what the data shows and what it can't tell us.

The secondary user is a data analyst who checks the SQL. Their material stays on the page,
lower down and collapsed.

## Simplicity pass

Based on Figma's "Simplicity in design" article
(figma.com/resource-library/simplicity-design-principles). Each principle was applied as
its own commit and checked in the browser before moving on.

| Principle | What changed |
| --- | --- |
| Show what the user came for, move the rest away | The top of the page holds the answer, three money figures, the bridge and where the change came from. Query and check counts, the process bars, model details and Replay moved down to the evidence. The sidebar section links went. |
| Reveal complex information in steps | Exact segment table, assumptions, report checks and definitions are collapsed. Queries start closed. A source link such as Q4 opens that query and anything around it. |
| Reduce fear, uncertainty and doubt | A line under the answer says whether all checks passed and links to the evidence. The run label explains itself ("Demo run with hand-written model responses"). Captions read "up from $950.00 in Aug". The "stopped" note only shows when a run really stopped. |
| Use familiar conventions | New investigation is a solid button at the top of the sidebar. Search is labelled Search. Buttons use normal text with icons. One Export menu names each file. |
| White space | Larger gaps between sections and inside cards, shorter title and findings lines. |
| Don't oversimplify (3 to 5 taps) | Checked by clicking through, below. |

## Clicks for the common tasks

| Task | Clicks |
| --- | --- |
| Ask a new question | New question, type, Ask: 3 (an example chip and Ask: 2) |
| Ask a follow-up | Follow up, type, Follow up: 3 |
| See the SQL and rows behind a figure | Its source link (Q1 and so on): 1 |
| See exact figures by segment | Show table: 1 |
| Export the report | Export, Markdown report: 2 |
| Open a saved investigation | Click it in the sidebar: 1, or search then click: 2 |
| Replay a run without an API key | See how we got this, Replay: 2 |

Every brief requirement for the page is still present: question input, explanation, chart and
table, inspectable SQL and results, follow-up, and export.

## Second pass

- The four-bar bridge became one bar per period: gross sales split into net (bottom) and refunds
  (top). The change is written on the chart as a short sum, "Gross rose $5.00, Refunds rose
  $100.00, Net fell $95.00", so no caption is needed. Phones get their own chart layout.
- Labels and captions use Figtree instead of the system monospace font. Only SQL stays monospaced,
  in IBM Plex Mono.
- Repeated labels were cut: page and section labels, the sidebar workspace line, colour squares,
  keyboard hints, tile from-to lines, query timings and the totals note (now shown only on a
  mismatch).

Accessibility work (colour contrast, not relying on colour alone, keyboard and screen reader
checks) is the next pass.
