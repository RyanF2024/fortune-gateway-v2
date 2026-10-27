# Build 07 — Outcome Intelligence: Phase 1 prerequisite findings

Date: 2026-10-27. Spec: owner-uploaded `FORTUNE_GATEWAY_V3_-_BUILD_07_pasted.md` §4. Source/schema review only; no database, runtime or flag changes.

## Prerequisites (actual state)

| Build | State | Evidence |
|---|---|---|
| 01 Intelligence Fabric | Implemented; mocked node only | registries present; no real machine check-in |
| 02 Execution Fabric | Verified (live shadow test, test-only) | docs/roadmap Build 02 |
| 03 Local-first execution | Owner-accepted with gaps; no real dispatch | mem build03-safety; switches off |
| 04 Cutover | Owner-accepted with gaps; canary blocked (no approvals/permit/ready target) | docs/build04-report.md |
| 05 Context | Accepted; metadata-only, `supplied=false`, no delivery | docs/build05-report.md |
| 06 Trace | Implemented (migration 0070, evidence check, 137 tests); live read-back, concurrency and cancellation not exercised | roadmap.md |

## Evaluation infrastructure

- **`evaluation_runs` does not exist** in the schema or source. The spec's reuse target is absent.
- Existing outcome-adjacent records: `run_feedback` (human/API rating + correction per task, no attempt link, no dimension or version), `assure_results` (test-suite pass/fail per ASSURE run, not linked to production tasks), `replay_runs` / `shadow_runs` (experiment outputs), `improvement_candidates` (IMPROVE proposals with deterministic diagnosis rules).
- None stores evaluation-definition version, method, status vs conclusion, per-dimension results or attempt linkage.

## Economics

- Cost sources: `ai_tasks.cost_amount`, `ai_executions.actual_cost`, `billing_usage_records`. Values are measured from provider usage at fixed rates; there is no verified-vs-estimated flag. Fabric reservations are estimates, held separately.

## Consequence

A reliable canonical outcome model cannot be built by reuse alone: there is no evaluation record to extend. Per §4/§17 the smallest safe option is one additive, append-only evaluation-result table linked to `ai_tasks`/`ai_executions`, keyed by evaluation-definition version, with separate status and conclusion and per-dimension JSON. `run_feedback` stays as one source (human method). This needs owner authorisation before any migration.

## Can proceed without the new record

- Deterministic outcome classification from existing records (technical status ≠ outcome; cancelled/blocked ≠ quality failure; missing evaluation = UNKNOWN).
- Cost-per-success computed only over tasks with a positive human rating, reporting population, denominator and coverage.

**Build 07 implementation: HOLD pending owner decision.**
