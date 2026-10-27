# Build 08 — Evidence-first ELI foundation

## Findings and safe scope

The existing 149 tests pass. Builds 01–07 have reusable implementations, but real dispatch/canary checks and signed-in trace/outcome verification remain incomplete. Context is inspection-only, and existing replay word overlap does not establish task-specific outcome preservation.

Build a bounded, advisory ELI foundation inside **Improve**, not an automatic optimiser. Keep production prompts, routing, cache, retries, budgets, billing and Context delivery unchanged. No inference experiments or production activation in this build.

## What to build

1. **Evidence inventory and opportunity analysis**
   - Read a bounded recent population of canonical tasks, attempts and outcomes, with explicit retrieval errors/truncation and cost/evaluation coverage.
   - Identify exact repeated work as a review opportunity, not confirmed waste. Never infer safe removal from similarity, expense, output length or missing citations.
   - Reuse actor-private Context inspection evidence separately; do not copy private sources or source bodies into team-visible candidates.

2. **Versioned candidates in existing IMPROVE**
   - Record scope, canonical baseline/evaluation references, deterministic type/risk, proposed change, uncertainty, missing dependencies, validation status and rollback prerequisites.
   - Server-derived evidence and risk; Developer+ creation; no client-provided approval/savings/activation authority.
   - No prompt-halving suggestions. Unsupported context/cache/strategy changes remain blocked rather than being translated into unsafe production proposals.

3. **Outcome and economics checks**
   - Require explicit comparable baseline/candidate criteria, unchanged rubric/version, safety/reliability evidence and sufficient population before any outcome-preserving claim.
   - Missing criteria, quality or permissions yield INCONCLUSIVE/BLOCKED. Existing replay ACCEPT alone is insufficient.
   - Report configured-rate attributed cost separately from provider-actual cost, estimates and unknowns. Compute net benefit only with comparable measured baseline, candidate and incremental overhead; reject net losses. Reuse the existing cost-per-success calculation and disclose its denominator.

4. **Governance boundary and operator view**
   - Add ELI evidence/status within Improve using existing controls and visual language.
   - Enforce ELI guards in existing experiment/version-save paths so detection or validation cannot bypass ASSURE, ACCEPT or rollouts.
   - Do not provide an ELI activation path, cache switch or production routing control. Existing authorised rollback mechanisms remain unchanged.
   - Record only actual candidate/validation actions through canonical audit/event conventions, with minimal metadata.

5. **Verification and report**
   - Test concrete boundaries: mandatory context preserved, actor/tenant isolation, exact versus semantic duplicates, incompatible rubrics, missing outcomes/cost/overhead, net losses, bounded analysis, unsupported changes and production disabled.
   - Rerun all existing tests; inspect current harness results.
   - Exercise signed-in candidate creation and read-back with existing real evidence, without billable inference; never seed fake savings or present an empty/demo check as end-to-end verification.
   - Produce the complete A–J checklist with PASS/FAIL/UNTESTED/BLOCKED/NOT APPLICABLE, and stop after Build 08.

## Technical changes

- Reuse improvement_candidates, replay_experiments/replay_runs, outcome_evaluations and canonical execution/audit records; no new subsystem or public API.
- Proposed minimum additive schema: nullable typed/versioned ELI metadata on improvement_candidates. Keep evidence separate from the executable proposal allowlist.
- Correct the existing candidate lifecycle constraint to support the ACCEPTED/REJECTED states already written by current evaluation code; preserve existing rows/states and use trusted server transitions.
- Define unsupported ELI operations explicitly; existing generic IMPROVE entry points must not accidentally run or deploy them.
- Bounded, on-demand analysis only; no generation/stream hook, background scan, extra provider call or production-changing flag. If implementation exposes experimentation controls, enforce a default-off server gate; production application remains unavailable.
- Do not add a parallel rubric/scoring engine. If the actual task-specific outcome contract cannot be established using canonical records, deliver the advisory candidate foundation and report validation as blocked.

## Not claimed or authorised

Verified savings, production context reduction/cache reuse, cheaper-target equivalence and full operational acceptance require evidence that is currently absent. They remain blocked, not invented or silently enabled. The plan does not authorise paid experiments, production configuration changes, publishing or Build 09.