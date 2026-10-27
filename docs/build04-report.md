# Build 04 — Implementation and acceptance report

Date: 2026-10-27. Recommendation: **HOLD for production activation**. Implementation delivered; evidence does not establish production readiness. Build 05 has not started.

## Owner acceptance — 2026-10-27

Ryan Fortune explicitly signed off Build 04 implementation acceptance with the testing gaps in this report accepted, similar to Build 03. This authorizes proceeding to Build 05; it does not change any NOT TESTED result to PASS or close production acceptance.

The owner also authorized a supervised, isolated real execution against an approved target to gather live canary and matching baseline evidence. This is limited test authorization, not permission for broad production activation, global rollout expansion, bypassing governance or publishing. Production acceptance remains HOLD until the actual test outcome and remaining limitations are recorded. Build 05 has not been started by this sign-off task.

### Supervised canary preflight — 2026-10-27, after owner sign-off

**BLOCKED BEFORE SENDING; real canary and matching live baseline remain NOT TESTED.** Signed-in browser read-back of FORTUNE/Workspace confirmed:

- No agents, active approved agent versions, execution policies or ACCEPT permits exist in the accessible workspace records. No FULL permit can therefore authorize the controlled path.
- The registered Managed GPT-6 Astra target has UNKNOWN readiness. Its provider health and model availability are UNKNOWN, with no health/availability check timestamps; registration alone is not approval or eligibility.
- No machine execution target, approved transport or issued machine credential exists. The sample node is not a runnable approved target.
- Cutover and dispatch are OFF; the Dispatch checklist also reports egress verification OFF and zero approved machine origins. Required activation settings are not configured.
- Existing verification rollout remains DISABLED v8, 0 attempts, $0 reserved spend, no baseline or comparable V3 samples. No state, policy, approval, permit, secret or server switch was changed; no real inference was sent and no test spend incurred.

Preflight was verified through the signed-in Cutover/Dispatch UI plus membership-scoped record reads; screenshots were inspected. An initial permit read used a nonexistent column and was corrected to the actual `used_for`/`deployment_mode` fields before confirming the empty permit list. Latest harness result observed: build OK, 2026-10-27 08:07:55 UTC.

**Next prerequisite:** select or create a dedicated test agent/version and scoped policy, obtain genuine ASSURE approval and a signed, consumed FULL ACCEPT permit through the normal approval workflow, and verify current managed provider/model readiness (or supply and approve a reachable real machine). Only then configure an exact isolated sending scope and tightly capped canary, run lawful matching V2/V3 requests, read back canonical outcomes/costs and return the rollout/switches to their safe state. Owner authorization to test does not substitute for these independent gates. No broad activation or Build 05 implementation was performed.

## Implemented

- `EXECUTION_FABRIC_CUTOVER` must be exactly `true`, defaults off, and does not replace the four Build 03 gates. No settings were enabled or published in this build.
- SHA-256 of an unambiguous tuple `(organisation, rollout, agent, idempotency-key-or-generated-trace-id)` assigns a bucket 0–9999. A 5% cohort admits buckets below 500. Callers cannot specify a rollout/target/arm, but may choose an idempotency key; percentage allocation is not a security boundary. All scope, policy, approval, permit and spending checks still apply.
- Agent-specific scope takes precedence over the application's scope. Disabled/paused/rolled-back and out-of-cohort requests stay V2 **only if policy allows it**. LOCAL_ONLY never escapes. Policy-bound V2 requires independently eligible managed-target proof, active version/ASSURE/ACCEPT checks, no tools and no legacy fallback chain; otherwise it refuses safely. No-policy V2 retains its existing execution logic.
- Rollout's allowed targets intersect the Build 03 eligible targets. Every attempted send checks the cutover switch, atomically locks the rollout, validates version/state/scope/target and reserves one attempt plus worst-case spend. Concurrent transitions invalidate pending reservations. Once admitted, an already-sent operation finishes; subsequent retry/fallback attempts need new admission and stop after pause/rollback/version change. No automatic replay.
- Conservative exposure is cumulative and never refunded, including failed reservations downstream. Actual cost is separate. Unknown pricing refuses admission; unknown resulting cost pauses. This favors safety over utilization and can exhaust a canary early.
- Safety runs after completion/refusal and also under the next reservation's lock. Failure/fallback/latency/average cost thresholds require minimum samples; policy/admission refusals and unknown cost pause immediately. Cap overflow pauses. No auto-expansion.
- Expansion takes ADMIN, expected version, an explicit reason and a fresh evidence view, and recomputes evidence in the database under lock. Requires elapsed observation window, fresh samples, minimum matching V2/V3 evidence, no pending/unknown data or threshold breaches, and a strictly higher percentage.
- Cutover tab: member reads; ADMIN create/edit/start/expand/pause/rollback/re-enable; observed flags, counts, latency, actual/estimated/unknown cost, reserved caps, baseline sample coverage, evidence blockers and audit history. One disabled verification rollout remains in FORTUNE/Workspace intentionally as audit evidence.
- Shadow evaluation uses registry/evaluator reads only; no adapter calls, tools, permits or inferred performance. Build 02 shadow contract preserved.

## Changed components

Added `src/lib/fabric/cutover.ts`, `cutover.server.ts`, `cutover.functions.ts`, `cutover.test.ts`, `cutover-integration.test.ts`, `src/components/gateway/CutoverTab.tsx`. Modified runtime `generate.server.ts`, Fabric `run.server.ts` and `dispatch.server.ts`, Fabric route and architecture/roadmap documentation. Existing canonical `ai_tasks`, `routing_decisions`, `ai_executions`, `execution_events`, audit and metering reused. The separate `version_rollouts` agent-version rollout remains unchanged.

Applied additive migrations 0062–0064: task snapshot, observation start, conservative reservation/metrics/evaluation/transition RPCs, actor role validation and atomic configuration audit. The first transition definition's incorrect helper arity was corrected by 0063 before controls were verified. Deprecated old non-spend-aware admission and separate settlement service execution grants were revoked; no existing schema was removed.

## Evidence actually obtained

- `bunx vitest run src/lib/fabric/*.test.ts`: **96 passed**, six files: 31 pure cutover, 17 orchestration tests with mocked targets, and all 48 pre-existing safety tests.
- Harness type/build checks: latest observed entry **build OK**, 2026-10-27 07:55:40 UTC. No separate manual build/typecheck was run.
- Signed-in browser at `/app/fabric?tab=cutover`: created scoped disabled rollout; shadow → disabled; canary configuration while global flags off; expansion disabled with no evidence; pause → rollback → disabled; edited limits/name; refreshed values and audit history returned. Final test rollout is DISABLED v8, 0 attempts, 0 reserved spend, flags off. Screenshots inspected.
- Migrations applied; task snapshot schema existence confirmed; metrics loaded successfully through the member-authorized server function in the signed-in browser. Direct read-tool calls to the service-only metrics function were correctly denied.
- No real machine, managed canary inference or production rollout was run. No billable provider was called for verification.

## Complete A–J checklist

PASS means executed with listed evidence, not inferred from code. Mocked evidence is explicitly identified. Source inspection establishes architectural criteria only, not real operational behavior.

| ID | Result | Evidence / limitation |
|---|---|---|
| A01 | PASS | Existing Build 01–03 implementations and migrations inspected. |
| A02 | NOT TESTED | Owner accepted Build 03 gaps 2026-10-26; real local sending absent, broader safety-critical end-to-end evidence still missing. New mocked runner tests do not turn this into PASS. |
| A03 | PASS | Source inspection and mocked runner writes reuse canonical task/decision/execution/events. |
| A04 | NOT TESTED | Narrow seam retained; full live V2 compatibility not rerun. |
| A05 | PASS | Source/schema inspection: no parallel execution, tracing or billing ledger. |
| A06 | PASS | Change inspection: no payments, redesign or Build 05 work. |
| B01 | PASS | Default-off tests and signed-in Cutover OFF. |
| B02 | PASS | Existing independent dispatch/egress/origin/allowlist tests rerun. |
| B03 | PASS | Shadow orchestration and existing no-dispatch tests. |
| B04 | PASS | Mock request properties cannot enable server flag; UI cannot set global flags. Live adversarial mutation not tested. |
| B05 | PASS | Invalid/missing config and read-failure tests refuse admission. |
| B06 | PASS | Signed-in flags off after migrations and edits. |
| B07 | PASS | Signed-in shadow/canary config paused/rolled back/disabled, confirmed read-back. |
| C01 | PASS | Pure scope tests + mocked resolver tests. |
| C02 | PASS | Out-of-scope mocked resolver returns V2; no-policy guard permits V2. |
| C03 | PASS | SHA-256 stability/tenant/rollout/boundary tests. |
| C04 | PASS | Policy-bound V2 proof and refusal tests (mocked). |
| C05 | PASS | Independent managed target proof and legacy fallback rejection tests (mocked). |
| C06 | PASS | LOCAL_ONLY legacy escape refusal test. |
| C07 | PASS | Canonical rollout version/arm snapshot test. |
| C08 | NOT TESTED | Mocked atomic-admission refusal tested; real concurrent transition/dispatch race not exercised. |
| D01 | PASS | Shadow test: no adapter calls; existing zero-dispatch tests. |
| D02 | PASS | Shadow orchestration has no tool execution; existing no-tool safety test. |
| D03 | PASS | Mock RPC recorder confirms no shadow permit calls. |
| D04 | PASS | Shadow tests create no execution writes. |
| D05 | PASS | No second inference/real execution in shadow tests. |
| D06 | PASS | SHADOW arm snapshot tested separately from V3. |
| D07 | PASS | Signed-in dashboard shows baseline count/window/coverage. |
| D08 | PASS | Pure insufficient-evidence test and inspected empty-sample UI. |
| E01 | PASS | Signed-in application-scoped configuration creation. |
| E02 | NOT TESTED | Per-attempt RPC present; mocked cap refusal tested, real atomic exposure stress not executed. |
| E03 | PASS | Failure/fallback/latency/cost pure threshold tests. |
| E04 | NOT TESTED | ADMIN controls exercised; non-admin expansion rejection not directly exercised. |
| E05 | PASS | Missing/stale/window/pending evidence tests; UI expansion disabled with no samples. Successful database expansion with real evidence not tested. |
| E06 | PASS | State transition tests prohibit disabled→expanded; no automatic global enablement observed. |
| E07 | PASS | Signed-in reserved/actual/estimated/unknown cost and attempt caps visible. |
| E08 | NOT TESTED | Real parallel configuration/update/cap tests not run. |
| F01 | PASS | Pure threshold cases executed; not a real automatic SQL pause test. |
| F02 | PASS | Mock admission refusal and existing endpoint/scope safety tests block adapter calls. |
| F03 | PASS | Mock paused/cap/version admission refusal yields no adapter calls. Real worker race not tested. |
| F04 | PASS | Signed-in rollback retained rollout and audit history; mocked uncertain failure retains one attempt. |
| F05 | NOT TESTED | In-flight completion/retry semantics documented; real in-flight rollback not executed. |
| F06 | PASS | Mock uncertain failure calls adapter once, no retry/fallback. |
| F07 | PASS | LOCAL_ONLY refusal and policy fallback tests. |
| F08 | PASS | Signed-in rollback/pause reason and audit rows persisted. |
| F09 | NOT TESTED | Reviewed ADMIN re-enable path; unauthorized re-enable not exercised. |
| F10 | PASS | Independently verified managed proof / local-only / fallback refusal tests. |
| G01 | NOT TESTED | Existing permit checks retained; mocked revalidation not real permit acceptance/expiry test. |
| G02 | NOT TESTED | Existing ASSURE checks retained; no live governance regression. |
| G03 | NOT TESTED | ADMIN happy path verified; role/separation-of-duties attack tests not run. |
| G04 | NOT TESTED | Pure cross-scope tests pass; actual cross-tenant read/write security tests not run. |
| G05 | PASS | Caller fake flags fail mocked resolver test. |
| G06 | NOT TESTED | No heartbeat change; real credential workflow not re-tested. |
| G07 | NOT TESTED | No secrets exposed in UI/source inspection, but no full security scan/real egress exercise. |
| G08 | PASS | Create/configure/transition audit records observed signed-in. |
| G09 | NOT TESTED | Existing spending/rate enforcement retained; concurrency/retry budget tests insufficient. |
| H01 | PASS | Canonical arm/snapshot test. |
| H02 | PASS | Shadow tests have no execution writes. |
| H03 | NOT TESTED | Existing parent execution linkage retained; successful multi-target live fallback not exercised. |
| H04 | PASS | Mocked runner creates one canonical attempt and no second task/charge writer. Broader invoice regression not tested. |
| H05 | PASS | Mock known-cost and unknown-cost attribution tests; UI distinguishes estimates. |
| H06 | PASS | Dashboard unknown/pending/no-sample evidence displayed and inspected. |
| H07 | PASS | Comparison test rejects mismatched samples; UI makes no savings claims. |
| H08 | PASS | Signed-in pause/rollback audit history persisted. |
| I01 | NOT TESTED | No real non-streaming provider generation in this build. |
| I02 | NOT TESTED | No live streaming regression. |
| I03 | NOT TESTED | No real managed/BYOK provider exercise. |
| I04 | NOT TESTED | Local adapter orchestration mocked; no real local machine. |
| I05 | PASS | Existing restriction tests and new fallback-proof tests. |
| I06 | PASS | Existing ranking/capability/readiness evaluator tests rerun; real freshness not checked. |
| I07 | NOT TESTED | Real ACCEPT/ASSURE regression not run. |
| I08 | NOT TESTED | Tool execution/permission ring live regression not run. |
| I09 | NOT TESTED | Cache, invoicing, usage/economics live regression not run. |
| I10 | NOT TESTED | No adversarial RLS/RBAC database sessions tested. |
| I11 | NOT TESTED | Public API end-to-end contract not rerun. |
| I12 | NOT TESTED | Fabric register/heartbeat/health live workflows not rerun. |
| J01 | PASS | 0062–0064 applied; generated types; browser metrics/state/configuration confirmed. |
| J02 | PASS | Harness type/build checks report build OK. |
| J03 | PASS | 96 tests passed including existing 48. |
| J04 | PASS | Canary procedure below. |
| J05 | PASS | Procedure below; signed-in configuration rollback/disable tested while dispatch off. Real in-flight rollback remains NOT TESTED. |
| J06 | PASS | Both server flags off in final browser state. |
| J07 | PASS | Missing evidence explicitly marked throughout report. |
| J08 | PASS | No Build 05 work. |

## Canary procedure — only after owner approval

1. Choose one org/application and approved agent/version, confirm ACCEPT FULL permit, ASSURE, no freeze, health, node identity, approved transport/origin and prices. Keep sending/cutover OFF during setup.
2. ADMIN creates a DISABLED rollout with only approved targets; set small percentage, attempts/spend caps, observation hours/minimum samples and workload-reviewed thresholds. Suggested UI values are not proven limits.
3. Optional SHADOW compares deterministic choices without inference. This cannot prove real latency or cost. Build 02 shadow switch is independent.
4. Record explicit owner authorization. Configure server-only `EXECUTION_FABRIC_DISPATCH=true`, exact `EXECUTION_FABRIC_ALLOWLIST`, `EXECUTION_FABRIC_EGRESS_VERIFIED=true`, approved HTTPS origins in `EXECUTION_FABRIC_APPROVED_ORIGINS`, and **then** `EXECUTION_FABRIC_CUTOVER=true`. Publish only when explicitly authorized to put the code/settings live. Never use browser flags or request metadata.
5. ADMIN starts CANARY with a reason. Run a small authorized real workload; confirm canonical decision arm/version, every attempt's target/permit/price/reservation, output and metering. Observe cost coverage/refusals and safety signals. Do not call this step passed without a real target.
6. Collect matching V2 baseline and V3 samples over the full configured window; refresh evidence (five-minute view freshness). Comparison key includes app/agent/version/model/provider/mode/capabilities/tool set/input-size bucket/retries/timeout/effort. This is conservative matching, not statistical proof of causality; no verified savings claim.
7. Expansion remains blocked until fresh complete evidence passes the database gate and an ADMIN chooses a strictly higher percentage with a reason. There is no automatic promotion. With restricted workloads lacking a comparable lawful V2 baseline, expansion stays blocked.

## Pause / rollback procedure

1. ADMIN opens Cutover, refreshes, supplies a reason and chooses Pause or Roll back. Confirm the new state/version and audit row read back before reporting success.
2. New reservations for that scope refuse immediately under the row lock. Already-sent operations may finish; new retries/fallbacks need admission and stop. No failed/uncertain operation is automatically replayed.
3. LOCAL_ONLY stays refused rather than moving to cloud. V2 resumes only with independent policy proof; unconfigured workloads continue on V2.
4. For platform emergency, disable the server-only cutover switch; turning off dispatch as well keeps the independent sending gate closed. This does not cancel a provider request already accepted.
5. Inspect outcomes, unknown spend, lineage and audit. Resolve causes. Re-enable only after explicit ADMIN review; rollback goes through DISABLED before another canary. Caps are conservative cumulative exposure and can require a reviewed paused configuration update. History is retained.

## Remaining risks / production blockers

Real local canary, managed/BYOK/streaming/tools/cache/invoice regressions, actual SQL concurrency stress, adversarial RLS/roles and real automatic-pause tests remain unverified. Successful mocked tests are not a substitute. Unknown or stale/incomplete canonical telemetry blocks expansion; unavailable safety evaluation is logged and the next reservation repeats the check. Existing runner outcome writes still need stronger reconciliation against process termination/provider uncertainty before broad production adoption. Runtime telemetry matches are conservative approximations (input-size buckets, not equivalent workload semantics). Global flags and the verification rollout remain disabled. **Implementation accepted by the owner with gaps; production HOLD remains. Isolated live testing is authorized but blocked by the prerequisites recorded above.**