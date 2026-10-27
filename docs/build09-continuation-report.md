# Build 09 continuation report

Date: 2026-10-27. **Full acceptance: HOLD. Preview dispatch controls: OFF. Published activation not independently verified or authorised. Build 10: not started.**

## Delivered

- Existing Dispatch rule form now creates and edits the real supplied-message safety contract: explicit message destinations, separately allowed managed transfer, required task spend ceiling and total deadline. Limits remain one attempt / zero retries / zero fallbacks. LOCAL_ONLY cannot grant external transfer. Concurrent ADMIN edits use policy-version comparison; database tenant/scope guards remain authoritative.
- Added a durable single-attempt claim to canonical `ai_executions` via migration `0076_fabric_single_attempt_claim.sql`. Live catalog confirms the partial unique index. Duplicate workers cannot invoke the adapter and cannot close/fail another worker's task. Permanent exposure is deliberately not refunded.
- Final-send checks now cover expiry during reservation/attempt insertion, cancellation, changed policy/model/transport/permit and unavailable task state. Managed null prices are rejected before cutover admission. Unsupported/oversized messages fail closed.
- Failed attempts distinguish proven NOT_STARTED from UNKNOWN. Local 429, invalid payload response and timeout do not prove remote non-execution. Partial persistence returns reconciliation-required without repeating inference.
- Run detail shows canonical Fabric completion certainty, privacy boundary, held exposure and unknown cost. Improve/ELI requires contract/version provenance before displaying recorded privacy checks.

## Verification

`bunx vitest run`: **226 tests passed across 16 files**. New tests cover safety-rule constraints, message byte/shape limits, deadline consumed by admission, cancellation after reservation, final revalidation failure, missing task-state evidence, null managed prices, spending refusal, duplicate claims and post-send execution/routing persistence failures. All adapter calls are mocks: these are not live recovery or concurrency evidence.

Signed-in Playwright at `/app/fabric?tab=dispatch` verified the real ADMIN controls, OFF sending/egress/origin gates, LOCAL_ONLY disabling external transfer and incomplete-rule save disabled. Screenshot inspected; no page errors. No rule was saved, target approved, key issued or inference sent. Rule save/edit read-back and actual Fabric run detail remain untested rather than inferred from this empty state. Latest harness entry reports build OK.

Live prerequisites remain **0 agents, 0 versions, 0 active execution policies, 0 unrevoked permits, 0 target-linked attempts**. No substitutes were fabricated.

## Operational boundary and remaining blockers

Full retry/fallback recovery cannot be safely completed without independently verified remote non-execution/reconciliation/idempotency semantics. Request correlation is not remote idempotency. The supported implementation stops after one attempt, including retry hints and ambiguous completion.

Real approved-target canary needs a legitimate agent/version, scoped safety policy, FULL ACCEPT permit, ASSURE approval, fresh independently verified target, applicable dispatch/egress/allowlist and controlled cutover authorisation. Live task/attempt/trace/cost/outcome read-back, cancellation, kill-switch races, budget concurrency and tenant/RBAC adversarial checks remain unavailable. No broader activation is authorised by this continuation.

Context Fabric stays inspection-only; this change neither resolves private source bodies nor delivers them to inference. BYOK Fabric execution, tools/side effects, streaming continuation, automatic recovery, spend refunds, verified resilience benefit and automatic expansion are unsupported.

Conservative reservations can remain held even when this worker proves no send; no automatic refund is claimed. Independent reconciliation must establish safe release before this policy is changed. Completion writes are separate canonical updates, not an atomic remote/database transaction: partial writes remain explicitly reconciliation-required.

## Changed files

`src/lib/fabric/{hybrid-safety.ts,dispatch-policy.ts,run.server.ts,admin.functions.ts,hybrid-safety.test.ts,dispatch-policy.test.ts,cutover-integration.test.ts}`, `src/lib/runtime/generate.server.ts`, `src/lib/eli/{hybrid.ts,hybrid.test.ts}`, `src/components/gateway/FabricAttemptEvidence.tsx`, Fabric/run-detail routes, `AGENTS.md`, `roadmap.md`, and the additive migration. No new router, ledger, table, credentials or production settings.

## A–J acceptance checklist

PASS means implemented/source or mock-test evidence within the single-attempt supplied-message boundary, not independently verified live operation. UNTESTED and BLOCKED remain mandatory acceptance gaps.

| Item | Result | Criterion and evidence |
|---|---|---|
| A1 | PASS | Actual BUILD 01–08 implementation has been inspected. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| A2 | PASS | Critical missing prerequisites are reported. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| A3 | PASS | Existing task, routing, attempt and event structures are reused. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| A4 | PASS | Existing Fabric, policy and governance systems remain authoritative. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| A5 | PASS | No duplicate router, trace, cost ledger or policy engine is introduced. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| A6 | PASS | The V2 runtime remains intact. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| B1 | PASS | Eligibility is evaluated separately from health and readiness. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| B2 | PASS | An online node cannot bypass task-specific eligibility. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| B3 | PASS | Hard policy constraints are evaluated before target preference or cost. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| B4 | PASS | Ineligible targets cannot be selected through fallback. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| B5 | PASS | Stale or unknown readiness evidence is handled explicitly. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| B6 | UNTESTED | Every dispatch revalidates relevant policy and readiness. Live authorised operational evidence remains absent; source/mock checks do not establish a live pass. |
| C1 | BLOCKED | Retry and fallback are represented as distinct behaviours. Single attempt and zero retries/fallbacks are explicit; actual recovery transitions remain unsupported. |
| C2 | PASS | Failure classification is typed and grounded in actual errors. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| C3 | PASS | Retry limits and backoff are bounded. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| C4 | BLOCKED | Fallback transitions are explicitly permitted by strategy and policy. No fallback is permitted. Recovery expansion requires independently verified remote semantics. |
| C5 | PASS | Every attempt respects task and organisation budgets. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| C6 | PASS | Unknown failures do not automatically trigger retries. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| C7 | UNTESTED | Exhausted attempts produce a truthful terminal result. Live authorised operational evidence remains absent; source/mock checks do not establish a live pass. |
| C8 | PASS | No infinite retry or fallback loop is possible. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| D1 | PASS | Every fallback target is evaluated against effective privacy and residency policy. Supplied-message destination allowlist plus canonical privacy/residency evaluation; no fallback or Context delivery. |
| D2 | PASS | Local-only tasks cannot fall back to cloud. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| D3 | PASS | Context is not forwarded across trust boundaries without permission. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| D4 | PASS | Fallback cannot expand tool permissions or target authority. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| D5 | PASS | Credentials remain server-side and are appropriately scoped. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| D6 | UNTESTED | RLS, RBAC and tenant isolation remain enforced. Live authorised operational evidence remains absent; source/mock checks do not establish a live pass. |
| D7 | PASS | Node responses and external provider errors are treated as untrusted input. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| D8 | UNTESTED | Required ACCEPT and ASSURE controls cannot be bypassed. Live authorised operational evidence remains absent; source/mock checks do not establish a live pass. |
| E1 | PASS | Retry semantics are defined for each supported operation class. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| E2 | BLOCKED | Side-effecting operations require safe idempotency or equivalent protection. Tools and side effects excluded; no remote idempotency guarantee available. |
| E3 | PASS | Ambiguous completion does not trigger blind replay. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| E4 | BLOCKED | Duplicate external actions are prevented or explicitly reconciled. Durable canonical Fabric claim prevents duplicate worker dispatch; real remote reconciliation remains unavailable. |
| E5 | PASS | Attempt history distinguishes failed, unknown and completed operations. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| F1 | UNTESTED | Actual attempts are recorded through canonical execution structures. Live authorised operational evidence remains absent; source/mock checks do not establish a live pass. |
| F2 | PASS | Retry and fallback transitions are traceable. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| F3 | PASS | Failed attempts and additional provider costs remain attributable. Permanent conservative reservation survives closure; unknown remote usage is not a verified invoice cost. |
| F4 | PASS | Diagnostic trace failure does not cause an unsafe duplicate provider call. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| F5 | PASS | Actual costs and estimated costs are distinguished. UI distinguishes held exposure, configured-rate usage costs and unknown remote cost. |
| F6 | PASS | Technical execution success is distinct from evaluated task outcome. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| F7 | PASS | No fabricated execution result or shadow success is recorded. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| G1 | PASS | Existing generate and streaming API contracts remain compatible. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| G2 | BLOCKED | Retry/fallback before first output follows explicit policy. Fabric streaming excluded; V2 partial-output recovery guard preserved. |
| G3 | PASS | Partial output is not silently combined with a restarted generation. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| G4 | PASS | Existing V2 retry and fallback behaviour remains unchanged unless explicitly authorised. Existing V2 model/retry choices preserved; previously authorised partial-output stop guard retained. |
| G5 | PASS | Existing tool gating and permission rings remain enforced. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| G6 | UNTESTED | Regression tests pass for relevant existing execution paths. Live authorised operational evidence remains absent; source/mock checks do not establish a live pass. |
| H1 | PASS | New production-changing hybrid behaviour defaults to disabled. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| H2 | PASS | Feature flags are enforced server-side. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| H3 | PASS | Shadow mode cannot duplicate production dispatch or billing. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| H4 | UNTESTED | The kill switch blocks new affected dispatches. Live authorised operational evidence remains absent; source/mock checks do not establish a live pass. |
| H5 | PASS | Rollback and in-flight behaviour are explicitly defined. Disable blocks new admissions; no undo promise for in-flight remote operations, uncertain completion stops without replay. |
| H6 | PASS | Any canary requires the existing applicable authorisation. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| H7 | PASS | No automatic global cutover occurs. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| I1 | PASS | Total attempts, deadlines and incremental spend are bounded. One canonical Fabric attempt; request-start absolute deadline and final-boundary checks; row-locked conservative exposure. |
| I2 | UNTESTED | Concurrency and request payloads are bounded where applicable. Live authorised operational evidence remains absent; source/mock checks do not establish a live pass. |
| I3 | UNTESTED | Target and health lookups do not create uncontrolled latency. Live authorised operational evidence remains absent; source/mock checks do not establish a live pass. |
| I4 | UNTESTED | Repeated policy checks do not create unnecessary expensive computation. Live authorised operational evidence remains absent; source/mock checks do not establish a live pass. |
| I5 | PASS | Failure handling does not create unbounded background work. One non-overlapping cancellation poll, timer/poll cleanup; no unbounded recovery loop. |
| I6 | UNTESTED | Any material resilience benefit is measured rather than assumed. Live authorised operational evidence remains absent; source/mock checks do not establish a live pass. |
| J1 | PASS | Strategy, eligibility, retry and fallback contracts are documented. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| J2 | PASS | Privacy and trust-boundary behaviour is documented. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| J3 | PASS | Attempt, idempotency and trace semantics are documented. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| J4 | PASS | Actual test results are recorded. 226 automated tests across 16 files pass; signed-in controls render without page errors; latest harness build OK. |
| J5 | PASS | Limitations and unsupported target types are explicit. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| J6 | PASS | No unsupported production-readiness claims are made. Existing canonical controls and narrow safety contract retained; source and relevant automated checks support this result. |
| J7 | BLOCKED | BUILD 09 is complete without automatically starting BUILD 10. Implementation continued to the supported safety boundary; full Build 09 acceptance is HOLD. |
