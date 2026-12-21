# Data

All rows are fictional. `starter/` holds the supplied pack files, unchanged (pack version 2026-10-02).

## Files

| File | What it is |
| --- | --- |
| `starter/` | Supplied schema, seed rows, seed database, rules (`domain.md`) and seed-only expected results |
| `additions.json` | Handwritten rows added on top of the seed (8 customers, 26 orders, 5 refunds) |
| `build_dataset.py` | Builds `investigation.sqlite` from the starter schema + seed + additions and validates it |
| `investigation.sqlite` | The expanded database the application reads (10 customers, 30 orders, 8 refunds) |
| `compute_expected.py` | Computes expected totals in plain Python from the JSON rows. No SQL, no app code |
| `expected-results.json` | Output of `compute_expected.py` |
| `reference-cases.json` | The five reference cases used for the minimum demonstration |

Rebuild everything:

```bash
python data/build_dataset.py && python data/compute_expected.py
```

## Generation method

The additions were written by hand with Claude Code's help, not randomly generated, so there is no random seed. Each group of rows has a purpose.

- **Gross sales stay flat.** August gross is 95,000 and September gross is 95,500, so the net-sales change comes from refunds, as in the seed's worked example.
- **Refunds rise in September.** August has 1,500 in refunds and September has 11,500.
- **The seed's multi-refund order stays.** O3 has RF2 + RF3. No other order has more than one refund.
- **Both seed segments are used.** `small` has C1, C3, C4, C5, C8 and C10. `large` has C2, C6, C7 and C9. No new segment was added.
- **Period boundaries are tested.** O5 is on Aug 1, O13 on Aug 31, O14 on Sep 1, O22 and RF7 on Sep 30, and O25 and RF8 on Oct 1.
- **Refund date vs. order date.** RF5 refunds an August order (O13) but is dated Sep 3, so it counts as a September refund and belongs to the `large` segment.
- **A full refund.** RF6 refunds all of O18 (3,000 of 3,000). That's the upper limit the rules allow.
- **July and October rows.** These give the app other periods to choose from.

`build_dataset.py` refuses to write the database if any of these checks fail: duplicate IDs, unknown customer or order references, non-ISO dates, non-integer or negative cents, or refunds above an order's amount. It also confirms that the supplied `seed.sqlite` matches `seed.json`. The checks were tested by adding bad rows on purpose, and all four kinds were caught.

## Expected results, checked by hand

`compute_expected.py` first re-derives the starter's seed-only expectations and stops if they don't match `starter/expected-seed-results.json`. The expanded totals below were also added by hand.

| Period | Gross (orders) | Refunds | Net |
| --- | --- | --- | --- |
| Aug 2026 | O1 5,000 + O2 5,000 + O5 4,000 + O6 6,000 + O7 20,000 + O8 15,000 + O9 3,500 + O10 18,000 + O11 2,500 + O12 7,000 + O13 9,000 = **95,000** | RF1 1,000 + RF4 500 = **1,500** | **93,500** |
| Sep 2026 | O3 5,000 + O4 5,000 + O14 4,500 + O15 6,500 + O16 19,000 + O17 16,000 + O18 3,000 + O19 17,500 + O20 2,000 + O21 7,500 + O22 9,500 = **95,500** | RF2 2,000 + RF3 1,000 + RF5 4,000 + RF6 3,000 + RF7 1,500 = **11,500** | **84,000** |

From August to September, gross rose by 500, refunds rose by 10,000 and net fell by 9,500.

September by segment:
- small: gross 28,500, refunds 7,500 (RF2, RF3, RF6, RF7), net 21,000
- large: gross 67,000, refunds 4,000 (RF5), net 63,000

If refund rows are joined to orders before summing, September gross comes out as 100,500, because O3's 5,000 is counted twice.

## Assumptions and open questions

These are recorded instead of being turned into new rules.

1. **Segment is fixed.** `customers.segment` has no history, so each customer is treated as always having their current segment.
2. **Dates are already UTC.** The columns hold dates with no time or zone, so they're taken as UTC calendar dates, as the rules say.
3. **Refunds can fall in a later month than their order.** RF5 lowers September net even though its order was placed in August. That follows rule 2, but it means a month's net mixes refunds on orders from different months. The report will say so when it matters.
4. **No refund reasons.** The data has amounts and dates only. Any question about why customers asked for refunds can't be answered from this data.
5. **Unnamed periods.** If a question doesn't name the periods, the app will need a default or will have to ask. That's decided in the app stage and documented there.
