# Build 09 safety repair

## Implemented boundary

The existing execution policy now supports an explicit ADMIN-authored `hybrid_safety` contract for **supplied plain-text messages only**, listing data-authorised targets and whether managed transfer is permitted. Missing contracts fail closed. LOCAL_ONLY cannot authorise managed transfer. Context assembly remains inspection-only; this is not permission to supply Context sources to inference.

The minimum supported contract deliberately permits **one attempt, zero retries and zero fallback transitions**. This closes unsafe recovery rather than inventing remote idempotency. Unknown failures, cancellation, timeout, invalid usage and post-send persistence failures stop with uncertain/reconciliation evidence. Hybrid retry/fallback implementation still requires a separately verified remote recovery contract.

Spending reserves the full registered model context ceiling plus enforced output budget, rejects missing/nonfinite/negative rates, requires a task ceiling and uses the existing organisation-locked monthly-budget RPC. Permanent cumulative reservations remain exposure even after terminal status/closure. This is conservative budget protection, **not a verified invoice charge**; it may over-reserve until independently evidenced reconciliation is implemented.

Strict managed Fabric calls preserve GPT-6 Astra, use the typed Gateway SDK, enforce `max_output_tokens`, verify completion and usage, and disable SDK transport retries. Existing V2 model selection and adapter defaults remain unchanged; partial-output streaming failures now terminate instead of silently restarting. Policy-bound requests with the new contract cannot escape to the legacy unbounded provider loop.

Critical task, execution, routing and closure persistence failures are checked before claiming completion. No provider request is repeated to repair evidence. The existing generation facade returns reconciliation-required if final task persistence fails.

## Improve / ELI follow-up

Improve's ELI analysis reads bounded tenant-scoped canonical targets, policies and attempts. It displays recorded readiness/freshness, additional attempt counts and explicitly recorded privacy checks. Missing checks remain insufficient evidence; fresh READY metadata remains conditional, never dispatch authority. Existing MODEL_SWITCH and AGENT_VERSION advisory recommendations carry hybrid review options and blockers into their immutable recommendation metadata; no new executable candidate type or approval bypass exists.

## Changes

- Additive migration `0075_fabric_hybrid_safety_exposure.sql`: nullable policy contract and conservative existing reservation RPC accounting. No parallel ledger or task subsystem.
- Existing Fabric resolver/runner and established-path guard hardened.
- Isolated strict managed adapter plus generated SDK declarations; no billable discovery/inference tests.
- Existing partial-stream recovery made terminal; final Fabric task-write errors surfaced.
- ELI canonical evidence helper, analysis and Improve display extended.

## Verification and limitations

Automated tests cover exact destination/privacy constraints, one-attempt/no-fallback bounds, unknown rates, full-ceiling exposure, absolute deadline remainder, partial-output restart prohibition, strict managed cap/completion/uncertainty, historical hybrid evidence and existing cutover regression cases. **201 tests across 16 files passed**; latest preview build is clean. Live catalog read-back confirmed the reservation function change. Signed-in `/app/improve` analysis displayed both real registered managed targets with UNKNOWN readiness, insufficient privacy evidence and zero attempts/policies. Candidate feed remains blocked by missing agents/versions, not verified by this empty state.

Production switches, allowlists, permits and target approvals were not enabled or changed. No real inference, synthetic task/evaluation or remote probe was created. Live approved-target execution, row-lock concurrency, real privacy denial/governance/cancellation and recommendation creation/read-back remain unverified because legitimate agent/version/policy/target prerequisites are absent. Build 09 production acceptance remains HOLD. This repair is a fail-closed foundation, not completed hybrid retries/fallback or production readiness.