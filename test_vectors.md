# Test vectors

All figures computed from the formulas in `sitecalc.py` with 2026 parameters. Both the Python reference and the site's inline JS are checked against these in `verify_pages.js` (cross-language). "Discriminating" rows are the ones designed to fail loudly if a specific bug is present.

## A. Federal income tax (tax-bracket-calculator)

| taxable income | status | tax | marginal | effective | after-tax |
|---:|---|---:|---:|---:|---:|
| 50,000 | single | 5,752.00 | 12% | 11.50% | 44,248.00 |
| 100,000 | mfj | 11,504.00 | 12% | 11.50% | 88,496.00 |
| 200,000 | hoh | 38,787.00 | 24% | 19.39% | 161,213.00 |
| 500,000 | single | 143,769.25 | 35% | 28.75% | 356,230.75 |

## B. 1099 vs W-2 take-home (1099-vs-w2-calculator)

| gross | salary | status | SE tax | 1099 keeps | W-2 keeps | break-even |
|---:|---:|---|---:|---:|---:|---:|
| 80,000 | 80,000 | single | 11,303.64 | 63,352.53 | 65,110.00 | 82,283.95 |
| 120,000 | 120,000 | single | 16,955.46 | 91,538.22 | 93,250.00 | 122,462.50 |
| 200,000 | 200,000 | mfj | 28,234.30 | 155,293.52 | 159,321.00 | 205,037.03 |
| 60,000 | 60,000 | hoh | 8,477.73 | 48,841.60 | 51,462.00 | 63,405.39 |

## D. Standard-deduction boundary — discriminating (added 2026-11-27)

`gross` is chosen so AGI (`gross × 0.9235`) sits exactly at the filing status's standard deduction → income tax $0. One dollar more → first dollar of tax.

| status | gross | income tax | 1099 keeps |
|---|---:|---:|---:|
| single | 17,323.89 | 0.00 | 14,876.10 |
| single | 17,324.89 | 0.07 | 14,876.89 |
| hoh | 25,985.84 | 0.00 | 22,314.16 |
| hoh | 25,986.84 | 0.07 | 22,314.94 |
| mfj | 34,647.79 | 0.00 | 29,752.21 |
| mfj | 34,648.79 | 0.07 | 29,753.00 |
| mfs | 17,323.89 | 0.00 | 14,876.10 |

**Why these catch a real bug:** if the code reads HoH's deduction from the Single column, the first HoH row prints **805.00** instead of 0.00. MFJ misread as Single prints **1,610.00**. MFS and Single are legally the same amount ($16,100), so that row cannot separate them — it's there for grid completeness, stated honestly.

## E. Additional Medicare Tax thresholds — discriminating (added 2026-11-27)

Thresholds are statutory, not indexed: single/HoH 200k, MFJ 250k, MFS 125k. The extra 0.9% applies above the threshold.

| profit (w2=0) | status | threshold | addl. medicare | SE total |
|---:|---|---:|---:|---:|
| 140,000 | mfs | 125,000 | 38.61 | 19,819.98 |
| 280,000 | mfj | 250,000 | 77.22 | 30,454.04 |
| 232,000 | single | 200,000 | 128.27 | 29,219.58 |

**Why these catch a real bug:** the site had a hardcoded threshold expression that was replaced by a per-status table lookup. If a status were misread as Single (200k), the MFS row would print **0.00** instead of 38.61, and the MFJ row **527.22** instead of 77.22. The negative test (inject the old expression) makes both rows fail — verified.

## Cross-year red-light test

The same verification script stubs the system date to 2027-01-05 and confirms all four calculator pages fail with exit code 1 when the table has no complete 2027 constants. Today's date passes with exit code 0. A stale number must stop a deploy, not ship quietly.

## F. Freelance Hourly Rate Calculator (inverse solver) — added 2026-11-28 (#239 approved)

New page `freelance-hourly-rate-calculator.html`: input target take-home + business expenses + billable hours + filing status → solves required 1099 gross (binary search), hourly rate, and the W-2 salary that keeps the same amount. Reuses the same TAX_YEARS[2026] constants as the other pages. Vectors computed with the Python reference implementation (net == target asserted for every row), then locked into `verify_pages.js` section F.

| target keep | expenses | hours | status | 1099 gross | rate | W-2 equiv |
|---:|---:|---:|---|---:|---:|---:|
| 60,000 | 5,000 | 1,600 | single | 80,643.15 | 50.40/hr | 72,736.32 |
| 100,000 | 10,000 | 1,800 | single | 142,172.80 | 78.98/hr | 129,822.97 |
| 80,000 | 8,000 | 1,500 | mfj | 107,303.60 | 71.54/hr | 94,138.15 |
| 50,000 | 3,000 | 1,000 | hoh | 64,505.42 | 64.51/hr | 58,180.46 |
| 500 | 0 | 500 | single | 582.27 | 1.16/hr | 541.42 |
| 350 | 0 | 500 | single | 350.00 | 0.70/hr | 378.99 |

**Why these catch a real bug ($400 threshold pair):** at a $500 target, net SE earnings cross $400 so SE tax applies (82.27); at a $350 target they stay under it, so gross = target exactly and SE tax = 0.00. Negative test: replacing the threshold guard `if (ne >= 400)` with `if (true)` makes the $350 row demand **407.59** of gross instead of 350.00 (3 checks fail, exit code 1). Verified 2026-11-28.

**Known limitation, stated on the page:** QBI uses the simple 20% rule, no Section 199A phase-outs; benefits are not modelled on either side.
