# Build 10: trusted renderers and version evaluation

- Registered `decisionMatrix` and `metricGrid` v1 in the static renderer registry; removed them from the draft registry. Existing strict evidence, numeric-domain, coverage and byte limits remain enforced.
- Added `DecisionMatrixView` and `MetricGridView` to the Experience renderer. Standalone views validate the same contracts before display. Evidence disclosure is local-only; links remain restricted to internal app paths.
- Connected both views to the existing agent Versions panel at `/app/agents/$id`. The matrix initially compares the newest two versions (or live and latest), and follows the existing selected version diff.
- The matrix projects recorded version-bound ASSURE decisions only. Missing/loading evidence, grandfathered decisions, manual review and inconclusive verdicts remain UNKNOWN. Run outcomes and current release eligibility are UNKNOWN because this comparison does not load or authorise them.
- Metrics show the actual caller-visible version count and explicitly unknown cost per successful outcome. No new ledger, backend operation, inference, release action or billing changes.

## Verification

- 41 focused Experience/ASSURE tests passed; latest preview build OK.
- Signed-in browser inspected the genuine Hybrid Canary agent: two recorded versions, v1 recorded ASSURE APPROVE displayed as PASS, v2 missing evidence displayed as UNKNOWN, outcome/release states UNKNOWN, outcome cost Unknown.
- Opened the recorded ASSURE evidence disclosure; decision link present. No runtime errors. Desktop and 390px phone screenshots inspected; no page-level horizontal overflow. The matrix scrolls horizontally within its comparison region on narrow screens.
- No live execution or approval was performed. Successful run-bound ASSURE action verification remains blocked by the previously documented missing run/version linkage.