# selftaxlab-math

The arithmetic behind [selftaxlab.com](https://selftaxlab.com) — published so you can check it, not just trust it.

The calculators on the site are zero-dependency single-file HTML pages. This repo holds the Python reference implementation of the same formulas and the test vectors both sides are checked against. If a number on the site is wrong, the bug should be reproducible here — that is the point.

Full methodology, sources, and the worked examples: **https://selftaxlab.com/methodology.html**

## What's here

- `sitecalc.py` — reference implementation. Pure arithmetic, no third-party packages, standard library only. Run `python sitecalc.py` to print every test vector.
- `test_vectors.md` — the vectors, in a readable table, with the discriminating cases called out.
- `verify_pages.js` — the cross-language check: executes the inline JS from each site page in a fake DOM and compares its output to the vectors. Run `node verify_pages.js` from the site source directory (see header for the path).

## Formulas (2026 tax year)

- SE factor: net earnings = profit × 0.9235
- Social Security: 12.4% up to the wage base ($184,500 in 2026), reduced by W-2 wages already covered
- Medicare: 2.9%, no cap
- Additional Medicare Tax: 0.9% above the filing-status threshold — single/HoH $200k, MFJ $250k, MFS $125k (statutory, not indexed)
- Federal income tax: 2026 brackets from Rev. Proc. 2025-32, minus the standard deduction
- QBI (§199A): simplified — full 20% deduction, no phase-out, no wage limit

Sources are linked on the methodology page. Constants are keyed by tax year; 2027 carries only the SSA wage base ($192,300) so far. A partial year is deliberately incomplete: the loader raises rather than silently borrowing last year's numbers.

## Why the vectors look the way they do

The first version of the test table had five rows, all self-employment tax. A reader pointed out that those rows could never catch a bug in the income-tax half — specifically, reading the Head of Household standard deduction from the Single column. He was right. SE tax runs off net earnings and never touches the standard deduction.

So the vectors were rebuilt. Each filing status now has a boundary row where taxable income sits exactly at the standard deduction ($0 tax) and another one dollar above it (first dollar of tax). If a status reads the wrong column, that row jumps — HoH would show $805 instead of $0, MFJ $1,610. The deduction boundary is also where the original bug lived, so the test now sits on the fault line.

Additional Medicare Tax got the same treatment: a row per threshold, sitting just past it. Misreading MFJ as Single turns $77.22 into $527.22 — loud, not silent.

## Limitations (stated plainly)

- MFS and Single share the same standard deduction ($16,100), so that boundary row cannot distinguish the two. It's there to complete the status grid, not to prove anything about MFS specifically.
- QBI is the simple 20% deduction. Real §199A has phase-outs, wage/property limits, and a specified-service carve-out. This model does not implement them.
- No state tax, no itemized deductions, no AMT, no dependents, no credits.
- Educational arithmetic, not tax advice. Check the sources and your own numbers.

## Tax-year discipline

Constants are keyed by year. The site's pre-deploy check fails if today's year is past the last fully-populated year in the table — a stale calculator should be a red build, not a quiet wrong number. (The site is static, so "build" here means the pre-upload verification script.)

## License

Do whatever you want with the arithmetic. If you use it in something that files numbers for real, verify against the primary sources yourself.
