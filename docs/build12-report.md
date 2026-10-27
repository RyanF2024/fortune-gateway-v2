# Build 12 — Advanced Governance & Assurance (first vertical slice)

## Implemented
- Decision evidence reconstruction per run (`/app/runs/$id` → "Decision evidence"). Pure function `reconstructDecision`; read-only server function `getDecisionEvidence` under caller RLS. No migration, no new tables, no writes.
- Answers: request/requester, policy + version, configuration (exact agent version), ACCEPT permit, ASSURE evidence valid *at run time*, actual attempts vs routing decision (model/target/decision link), trace events, outcome.
- Contradictions: governed attempt without permit; permit for other agent/version or invalid at run time; governed run without ASSURE APPROVE at run time; target/model/decision mismatch; ended run without attempts.
- Later changes: policy version bumped or disabled, live version changed, permit revoked/expired, newer ASSURE verdict.
- Vocabulary VERIFIED / CONDITIONAL / UNTESTED / BLOCKED / INSUFFICIENT EVIDENCE; no composite percentage; compliance is a labelled derived conclusion.

## Checklist
| Item | Status |
|---|---|
| Reuses ACCEPT/ASSURE/Fabric/outcome records, no parallel system | PASS |
| Reconstruction rules (9 unit tests) | PASS |
| Signed-in read-back on a real run (standard managed path) | PASS |
| Read-back on a governed (policy + permit) run | BLOCKED — no such runs exist |
| Governance overview (13.1): pending ACCEPT requests, failed runs, failed ASSURE checks, rule changes (admin-only audit), Refresh | PASS (signed-in read-back) |
| Permitted-runs view: attempts with a recorded permit + execution/ACCEPT rule versions at run time | PASS (rules tested); live rows BLOCKED — no permitted runs exist |
| Drift monitoring/outcomes (11) | NOT BUILT — later changes are detected on view only, not scheduled |
| Policy change impact (5.3), assurance contracts (7.2) | NOT BUILT |
| Cross-tenant read test against live data | UNTESTED (relies on existing RLS) |
| Tamper-proof evidence | NOT CLAIMED — append-only triggers only |
