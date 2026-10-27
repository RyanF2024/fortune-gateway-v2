# Build 10 — expanded block contracts

Schema-only addition in `src/lib/experience/contracts.ts`; no frontend components, generation, inference, database changes or new persistent actions.

## Decision matrix v1
`decisionMatrixBlockSchema` / `DecisionMatrixBlock`: `kind: decisionMatrix`, `blockVersion: 1`, title, options, criteria and cells.

- At most 12 options and 10 criteria, each with a unique bounded key and label. Criteria include a description and explicit critical flag.
- Exactly one cell for each option/criterion pair, including unknowns; duplicate and dangling references fail validation.
- Cells contain `PASS`, `FAIL`, `UNKNOWN` or `NOT_APPLICABLE`, an explanatory note and up to eight evidence references. PASS/FAIL require at least one VERIFIED reference.
- No composite score, winner, approval, commands or executable expressions. Evidence labels are display metadata, not authorization or independent proof; future builders must resolve canonical evidence under caller access.

## Metric grid v1
`metricGridBlockSchema` / `MetricGridBlock`: `kind: metricGrid`, `blockVersion: 1`, title and up to 16 uniquely keyed metrics.

- Metrics carry label, numeric value or null, unit, evidence state, explanatory note, sample count, coverage percentage and evidence references.
- Units: USD, MS, TOKENS, COUNT, PERCENT, RATIO. Values are finite/nonnegative; percent is 0–100, counts/tokens are integers.
- UNKNOWN requires null, never zero. MEASURED and ESTIMATED require a number; MEASURED requires a VERIFIED reference. A genuine measured zero is valid.
- Coverage is 0–100 or null; sample count is a nonnegative integer or null. No formulas, price/charge mutations or styling payloads.

## Integration boundary
The full experience validator accepts these draft schemas and retains existing spec-byte/block limits. `DRAFT_BLOCK_SCHEMAS` is separate from `RENDERERS`; existing rendering deliberately falls through to its blocked state until explicitly implemented. Existing report generation emits neither draft block.

## Verification
14 new validation tests cover evidence uncertainty, reference integrity, completeness, uniqueness, numeric domains, bounds, command/formula injection, external links and unsupported versions. All 268 project tests pass; latest preview result is build OK. No frontend wiring was requested or performed.