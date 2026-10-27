# ELI outcome criteria and Improve recommendations

Implemented 2026-10-27. Advisory only; no inference, model switch, agent-version creation, rollout or production activation.

## Criteria

Admins can append a per-agent outcome-criteria version within ELI on Improve. Reuses acceptance_policies as the policy store; previous ELI criteria versions cannot be overwritten. Existing non-ELI acceptance settings are unchanged.

Each version specifies an explicit objective, canonical outcome evaluation definition key/version, required dimensions (task_fulfilment mandatory), minimum evaluated runs, token-reduction target and maximum acceptable latency increase. Suggested form values are editable starting values, not proof of suitability or silently applied requirements. No criteria are seeded. Existing outcome_evaluations remains the evaluation store; creating criteria does not manufacture evaluations or register a scoring engine.

Baseline PASS requires every scoped run completed, all required dimensions PASS under the exact selected definition/version, sufficient runs and no recorded critical failure. Missing/wrong-version/partial outcomes remain INCONCLUSIVE; any critical failure wins. Baseline PASS is not candidate validation. Candidate comparisons still require identical criteria, independent ASSURE/reliability evidence, measured costs/overhead and existing release authorities.

## Recommendations

- TOKEN_SAVINGS: review optional context against the explicit reduction target while preserving mandatory context. No automatic trimming or production Context integration. Target is not a measured saving.
- MODEL_SWITCH: at most two active registered alternatives whose declared capabilities contain the baseline model's tags and whose configured-rate estimate over recorded tokens is lower. Tool-bound baselines and ambiguous baseline models produce no model suggestion. Capability matching is not Execution Fabric target eligibility; privacy, residency, exact requirements, provider readiness and outcome equivalence remain blockers.
- AGENT_VERSION: suggest lowering an explicitly higher reasoning level by one step while keeping prompts and tools unchanged; otherwise propose a constraints-preserving review. No draft version is created.

Each type requires a saved criteria version and real agent-version workload. Developer+ “Add to Improve” re-reads and derives all trusted metadata, records a v2 advisory snapshot in canonical improvement_candidates, preserves the executable baseline proposal, and uses existing canonical audit. Unique detection identity prevents duplicate submissions for the same recommendation/population. Candidate displays show recommendation, criteria version and baseline references. Existing ELI replay, approval, version-save and production guards remain enforced in server and database.

## Limits and verification

Migration 0074 adds append-only ELI policy history and expands advisory candidate types without allowing executable states. Live column existence confirmed. First migration attempt failed syntax validation and rolled back completely; corrected migration applied successfully. Generated types refreshed.

180 automated tests pass in 13 files, including 11 criteria/recommendation tests and every previous 169 check. Current harness build OK after resolving serialisable recommendation types. Signed-in Improve analysis re-run; screenshot inspected and no page errors: 4 real runs, no agents/versions, no criteria or recommendations fabricated. No paid inference or new production data.

**Operational save/feed read-back remains BLOCKED** by no actual agent/version workload. Full hostile actor/tenant tests and paired candidate outcome validation remain UNTESTED. Defining criteria removes the missing-definition capability but does not supply missing evaluation results, measured overhead or production permission. Do not label this empty-state browser check a successful criteria-save or candidate-feed end-to-end test.