# Build 09 — prerequisite inspection and safety HOLD

Date: 2026-10-27. Specification: owner-supplied BUILD 09 — Hybrid Execution & Resilience.

## Decision

Stage A is complete. Stage B contracts are mapped below, but Stage C runtime implementation is **BLOCKED** by critical gaps. No application code, API, schema, credentials, rollout configuration or production settings were changed. No model request, node probe, billable experiment or fabricated task/evaluation was created. Build 09 is **not complete**; Build 10 is not started.

The existing V2 runtime is preserved. Dispatch and cutover are not enabled in the sandbox environment; this does not independently verify the published environment. Nothing in this review authorises production activation.

## Evidence gathered

- Read the complete supplied specification, architecture rules, Builds 04–08 reports, and applicable safety requirements.
- Inspected canonical generation/stream orchestration, Fabric policy selection/revalidation, local/managed adapters, target evaluator, and current reservation SQL.
- Read live column contracts, reservation function definitions, RLS/policy/grant summaries and aggregate prerequisite counts. No customer payloads or credentials were fetched.
- `bunx vitest run`: **13 files, 180 tests passed** on 2026-10-27. These are existing tests, not a newly verified hybrid path.
- Latest available preview build entry: **build OK**, 2026-10-27T09:46:18Z. Documentation-only changes require no new application build.

Live aggregate counts: **0 agents, 0 agent versions, 0 active execution policies, 0 probed unrevoked transports, 0 recently verified active node credentials, 0 target-linked execution attempts and 0 outcome evaluations**. These counts establish absence of operational evidence, not permission to seed substitutes.

## Actual prior-build inventory

| Build | Existing contract | Verification boundary |
|---|---|---|
| 01 | Compute nodes, runtimes, runtime/model links, capabilities, health, authenticated check-ins | CONDITIONAL: no verified live approved node workload |
| 02 | Canonical targets, deterministic hard constraints/ranking, no-dispatch shadow strategies | VERIFIED for existing automated shadow checks; not operational dispatch verification |
| 03 | Explicit policies, approved transports, hashed check-in keys, text-only adapter, permit/ASSURE and spend checks | CONDITIONAL: no recorded Fabric attempt or real local-machine end-to-end evidence |
| 04 | Server-side cutover/cohorts, row-locked exposure admission, pause and expansion gates | Production HOLD: approved agent/version/policy/permit/target canary prerequisites unavailable |
| 05 | Actor-private source-authorised deterministic Context assembly and metadata | Inspection only: supplied=false; no runtime delivery or destination reassembly integration |
| 06 | Canonical task/attempt/decision/event records, database event ordering, bounded trace view | CONDITIONAL: live concurrency, cancellation and secure reconstruction remain untested |
| 07 | Append-only canonical outcome evaluations; separate status/conclusion, cost/outcome coverage | CONDITIONAL: no live evaluation rows; signed-in evaluation read-back remains untested |
| 08 | Advisory ELI criteria and immutable IMPROVE recommendation snapshots | CONDITIONAL: no real agent/version comparisons; no executable optimisation authority |

## Critical findings, corrected against actual source and database

### 1. Destination-specific effective data authority is incomplete

Existing `selectDispatchTargets` **does pass policy.constraints** to the canonical evaluator. Privacy, residency and sovereignty hard constraints exist, and LOCAL_ONLY selects only NODE targets. These controls must be credited; they are not missing.

However, task/source-specific effective Context permissions, data minimisation and destination delivery validation are not connected to generation. Inspection metadata is not proof that a fallback may receive all original messages. Context assembly must remain isolated under the existing owner boundary. Cross-boundary recovery must stop unless a server-resolved effective data contract for the destination can be established without assuming Context delivery or relaxing restrictions.

### 2. Recovery is not an explicit versioned failure-transition contract

`run.server.ts` loops through policy-selected targets and caller-bounded retries. `failureAction` trusts `retryable` before terminal-code checks and defaults unrecognised nonretryable codes to `next`. The local adapter is conservative for network/5xx ambiguity, but managed network/interrupted-stream failures can be retryable without evidence of pre-execution rejection. A local 429 does not independently prove the endpoint has performed no work.

Current policy modes are real: EXPLICIT_TARGET filters to its single target; LOCAL_ONLY excludes managed targets; LOCAL_PREFERRED includes managed alternatives only when permitted. MANAGED_ONLY permits multiple managed targets, but has no separate typed transition/failure budget contract. Do not misreport these as absent filtering or a verified Build 09 recovery strategy.

### 3. Deadline and total recovery bounds are incomplete

Retries have bounded counts and exponential delay; request fallback lists have bounds. Fabric restarts `timeoutMs` per attempt, while policy target lists and inter-attempt database work are not covered by an absolute task deadline. No server-owned total-attempt/fallback/deadline contract currently governs the proposed hybrid recovery. The existing timeout option must not silently be redefined globally: new hybrid deadline semantics need an explicit compatible contract.

### 4. Budget reservation exists, but worst-case exposure and closure are not proven

Live `reserve_fabric_spend` **does enforce the policy task-cost ceiling and organisation/application/agent monthly budgets under an organisation row lock**. Its absence or a missing task cap is not a valid finding.

Remaining gaps:
- Managed adapter does not send the policy's `max_output_tokens` ceiling, although reservation uses it. Character-length/4 input estimation is not a proven worst-case tokenizer bound.
- Unknown-price Fabric requests can reserve zero when the task-cost ceiling is null, even when monthly budget constraints exist.
- Fabric task cost and response usage reflect only the successful attempt; failed/ambiguous usage is not known. Reservation closure switches aggregate exposure back to cost_amount, potentially dropping prior unknown-attempt exposure.
- Result/status/closure writes are not consistently checked. Reservation and remote execution cannot be one transaction; conservative reconciliation must be specified and tested, not promised by a new ledger.

### 5. Partial streaming and ambiguous outcomes are unsafe to reuse for new hybrid recovery

V2 observes `sentDelta` and reports `discard_partial_output`, but the loop does not stop recovery after delivered output. A client can receive further deltas from a restarted attempt. Fabric currently refuses stream/tool operations; preserving this exclusion is safer than extending streaming before a verified continuation contract exists.

Fabric stops timeout/cancellation replay in common paths, but statuses do not establish whether remote execution or cost occurred. Managed EOF without a terminal completion event can return success; malformed/missing usage is not independently validated as final evidence. Unknown completion needs canonical uncertainty metadata and no automatic resend.

### 6. Operational authorisation/readiness evidence is absent

No legitimate agent/version, active execution policy, probed machine or target-linked attempt exists in the inspected database. Existing grants/RLS enablement are present, but catalog inspection is not an adversarial multi-tenant/RBAC exercise. Effective INSERT grants on some read-policy-only tables must not be confused with permitted client writes; RLS policies still determine access.

No independently approved target canary can be exercised from these prerequisites. Accepted previous-build gaps remain accepted gaps, not PASS evidence.

## Minimum safe contract map (specification only)

| Requirement | Canonical owner / extension boundary |
|---|---|
| Strategy, targets and transition rules | Existing execution_policies / execution_targets and Fabric resolver; no second router. Initially sync plain-text only, same approved version/model, explicit bounded target transitions. |
| Eligibility, health, readiness | Existing evaluator, dispatchCandidates, transports, node health/check-in/runtime links; expose distinct evidence rather than promote ONLINE to authority. |
| Effective privacy/context | Trusted policy plus authorised source/destination checks; no production Context delivery presumed, no client data label granting transfer. Block unsupported context-bearing transitions. |
| Recovery taxonomy | Extend existing adapter errors with verified completion certainty; terminal authority/security failures and unknown outcomes override retry hints. Unknown errors stop. |
| Total attempts/deadline | Server-owned limits in existing execution policy; one absolute deadline, bounded backoff and transitions, revalidation before every call. |
| Budgets | Existing row-locked reservation and canonical cost attribution; enforce actual output cap, defensible exposure, retained uncertainty and closure semantics. |
| Idempotency | Existing canonical task/key claim for request deduplication; this is not remote operation idempotency. Exclude tools/side effects and ambiguous remote replay absent verified reconciliation. |
| Trace | ai_tasks, routing_decisions, ai_executions, execution_events; metadata-only transition lineage, database-owned event ordering, truthful outcomes and checked mandatory persistence. |
| Outcome/economics | Existing outcome_evaluations and Economics; missing failed usage remains unknown, estimates are not realised cost/quality evidence. |
| Rollout | Existing Build 04 admission, scope, pause and kill switches; disabled by default, no duplicate flag/router. Stop new affected calls after disable; do not claim remote rollback. |

## Acceptance checklist

These results apply to **this prerequisite review**, not completed Build 09. PASS identifies evidence actually established; BLOCKED means the new capability cannot proceed safely. Existing behaviour is credited in supporting evidence without upgrading it to verified hybrid operation.

| Item | Result | Supporting evidence |
|---|---|---|
| A1 | PASS | Source, reports, catalog and tests inspected for Builds 01–08 |
| A2 | PASS | Critical blockers documented above |
| A3 | PASS | Existing canonical records mapped; none duplicated |
| A4 | PASS | Existing Fabric/governance authority preserved |
| A5 | PASS | No new router, ledger, trace or policy engine |
| A6 | PASS | No V2 application changes |
| B1 | BLOCKED | Canonical evaluator includes readiness in eligibility; distinct hybrid evidence contract not complete |
| B2 | PASS | Existing dispatch requires policy, capability, approval, permit and links beyond ONLINE |
| B3 | PASS | Existing evaluator hard-filters before ranking |
| B4 | BLOCKED | Filtering exists; versioned per-transition recovery authority not established |
| B5 | PASS | Freshness and unavailable-evidence exclusions exist in dispatchCandidates |
| B6 | UNTESTED | Revalidation exists; actual authorised hybrid dispatch not exercised |
| C1 | BLOCKED | Retry/target loops exist but typed hybrid transitions not implemented |
| C2 | BLOCKED | Error codes exist; uncertainty and unknown-error recovery semantics incomplete |
| C3 | PASS | Existing retry counts/delays bounded; does not prove total hybrid bounds |
| C4 | BLOCKED | Explicit versioned transitions missing |
| C5 | BLOCKED | Row-lock caps exist; worst-case reservation/closure gaps unresolved |
| C6 | BLOCKED | Unknown nonretryable Fabric errors default to next target |
| C7 | UNTESTED | No authorised hybrid attempt-exhaustion run |
| C8 | UNTESTED | Finite loops exist; server-owned hybrid total-attempt contract absent |
| D1 | BLOCKED | Policy constraints exist, destination effective source/context authority incomplete |
| D2 | PASS | Existing LOCAL_ONLY selector excludes managed targets; no new cloud path |
| D3 | PASS | No Context runtime delivery added; production transition remains blocked |
| D4 | PASS | Fabric currently excludes tools and enforces approved version/model |
| D5 | PASS | Existing server-side transport/provider handling retained; no credential fetched/exposed |
| D6 | UNTESTED | Catalog inspected, real adversarial role/tenant operations not exercised |
| D7 | BLOCKED | Local payload bounds/validation exist; managed completion validation incomplete |
| D8 | UNTESTED | Permit/ASSURE code present; no live governed hybrid attempt |
| E1 | BLOCKED | New operation-class recovery contract not implemented |
| E2 | BLOCKED | No remote side-effect idempotency contract; keep tools excluded |
| E3 | BLOCKED | Managed ambiguous errors may permit replay |
| E4 | BLOCKED | No verified remote reconciliation |
| E5 | BLOCKED | Canonical statuses/metadata do not yet prove completion certainty |
| F1 | UNTESTED | Canonical attempts exist; no target-linked attempts observed |
| F2 | BLOCKED | Recovery transition evidence incomplete |
| F3 | BLOCKED | Failed/uncertain costs and closure need reconciliation |
| F4 | UNTESTED | Attempt-insert refusal exists; post-dispatch persistence failures not exercised |
| F5 | BLOCKED | Pricing distinctions exist; managed exposure/completion proof incomplete |
| F6 | PASS | Separate canonical outcome evaluation retained; 0 evaluations is not a pass |
| F7 | PASS | No shadow call, fabricated result or recovery evidence created |
| G1 | PASS | No API/stream contract changes |
| G2 | BLOCKED | New hybrid stream recovery not authorised/supported |
| G3 | FAIL | Existing V2 loop can recover after sentDelta; no guard preventing combined outputs |
| G4 | PASS | Existing V2 recovery unchanged in this inspection |
| G5 | PASS | Existing tool gating unchanged; Fabric tools remain excluded |
| G6 | UNTESTED | 180 existing tests pass; real provider/V2 streaming regressions not covered |
| H1 | PASS | No new dispatch behaviour or activation |
| H2 | PASS | Existing switches remain server-resolved |
| H3 | PASS | No new shadow/replay execution introduced |
| H4 | UNTESTED | Existing pre-dispatch checks inspected; live shutdown/race not tested |
| H5 | BLOCKED | Remote uncertainty, in-flight closure and reconciliation incomplete |
| H6 | PASS | No canary attempted without existing authorisation |
| H7 | PASS | No rollout/production settings changed |
| I1 | BLOCKED | Total deadline/exposure bounds incomplete |
| I2 | UNTESTED | Payload/rate bounds exist; operational concurrency not verified |
| I3 | UNTESTED | No measured hybrid lookup latency |
| I4 | UNTESTED | No measured full per-attempt revalidation overhead |
| I5 | UNTESTED | Finite loops present; live cancellation/poll cleanup not exercised |
| I6 | UNTESTED | No comparative resilience benefit evidence |
| J1 | PASS | Minimum contract map and existing recovery limits documented |
| J2 | PASS | Destination boundary and unsupported Context delivery documented |
| J3 | PASS | Canonical correlation, uncertainty and idempotency limits documented |
| J4 | PASS | Actual 180-test result recorded |
| J5 | PASS | Sync text only; no tools, hybrid streaming or unverified external-provider Fabric path |
| J6 | PASS | Production HOLD explicit |
| J7 | BLOCKED | Build 09 incomplete; Build 10 not started |

## Safe continuation and production requirements

Resolve the effective-data, recovery-certainty, output/exposure, deadline and persistence gaps within existing canonical owners; add small concrete tests for each rule. This is not permission to widen production dispatch or globally rewrite V2. The pre-existing partial-stream issue needs an explicit compatible correction and regression evidence before hybrid streaming is considered.

Operational verification requires a legitimate approved agent/version, scoped active policy, valid FULL ACCEPT permit, ASSURE approval and independently ready approved target. Keep production cutover disabled while exercising isolated approved work, then verify real attempt/trace/cost read-back, privacy refusal, ambiguity handling, cancellation/concurrency, tenant/role denial and V2 regressions. No synthetic evidence may replace that gate. Broad production activation and Build 10 remain outside this request.