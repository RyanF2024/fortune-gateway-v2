# Build 06 — Phase 1 prerequisite findings

Date: 2026-10-27. Specification: owner-uploaded `FORTUNE_GATEWAY_V3_-_BUILD_06_pasted.md` (Universal Execution Trace), sections 4 and 18. **Dependent implementation and database changes: HOLD.** This is a source/schema review and existing-test rerun, not independent live execution acceptance.

## Reuse and actual state

- Build 01 registries, Build 02 targets/strategies and Build 03/04 runtime seams exist. Prior ordinary managed generation and signed-in controls were exercised; no real approved-machine or cutover canary was completed. Owner acceptance records remain acceptance with gaps.
- Canonical records remain `ai_tasks`, `routing_decisions`, `ai_executions`, `execution_events`. Live schema confirms task/attempt trace identifiers, execution target and parent-attempt links, dispatch evidence, and task cutover snapshot. No parallel store is needed.
- Build 05 Context is metadata-only inspection. Optional task association is not attempt-level delivery: `supplied=false`, `execution_id=null`, no generation/stream integration. Private source content is not retained; historic payload reconstruction is unavailable.
- Current event fields confirmed by live catalog reads: id, organization_id, task_id, execution_id, event_type, sequence_number, payload, trace_id, created_at. Indexes confirmed: primary id and unique (task_id, sequence_number). No explicit schema-version/producer column is present; these are gaps to specify, not automatic migration requirements.

## Critical assumptions requiring resolution

1. **Ordering and persistence:** runtime's buffered counter and Context's independent max+1 numbering can conflict. Runtime buffer insertion errors are not checked; terminal task/event writes are separate. Missing events cannot prove no send, no charge or success. No exactly-once guarantee exists.
2. **Outcome uncertainty:** registered/selected targets, reservations and approved permits are not provider execution evidence. Unknown remote outcomes after cancellation/timeout or interrupted writes need explicit incomplete evidence, never replay solely to recover telemetry.
3. **Private linkage:** general task visibility cannot grant actor-private Context evidence or sensitive prompts/tool arguments. Retrieval must minimize fields and independently authorize each linked record.
4. **Independent verification:** Build 03 approved-target dispatch, Build 04 real admission/concurrency/rollback/canary/billing and Build 05 task-linked events/revalidation/races/retention/access matrices remain unverified. The last recorded canary preflight lacked approved agent/version, policy, FULL permit and ready target. No fresh readiness or provider call was performed in this review.

These gaps undermine claims of reliable end-to-end trace completeness. Per the owner gate and supplied specification, stop before dependent database changes. A separately reviewed prerequisite repair for canonical event persistence/ordering may be needed; no repair or migration is authorized by this report.

## Live catalog evidence obtained

- RLS is enabled on execution_events and context_assemblies. Events' SELECT policy uses membership or explicit platform-admin role; Context assemblies use membership plus actor ownership.
- Event table ACL includes broad anon/authenticated privileges, but no INSERT/UPDATE/DELETE RLS policies were listed. Grants alone are not access authorization; actual role-session denial tests remain UNTESTED. Least-privilege grant tightening may be proposed only after auditing trusted producers.
- `execution_events_append_only` prevents direct update/delete via `block_event_mutation`; the function explicitly permits nested cascading deletes. This is not indefinite retention or tamper-proof history. Parent deletion and retention implications must be documented and tested.
- Context recording guard, immutable-evidence guard and task metadata-event trigger exist in the live catalog. Their presence is not evidence of successful live task-linked insertion, concurrency or timed retention operation.
- An initial information_schema catalog read omitted grants/triggers because of catalog visibility. Direct pg_class/pg_trigger inspection confirmed them; the omission was not treated as absence.

## Checks actually run

- Existing suite rerun at 08:42 UTC: **130 tests passed, 8 files** (31 Context, 96 Fabric, 3 onboarding). Unit/mocked evidence only; no new behavior or tests were added.
- Active branch inspected read-only. No inference, schema/data writes, flag changes or publishing performed.
- Build/runtime logs were checked; no log content was returned in this turn. No manual build/typecheck was run; test success does not establish those checks or live regression acceptance.

## Smallest gated continuation

### Supplementary source findings after plan approval

Plan approval retains its explicit hold; it does not authorize prerequisite repairs or database changes.

- Existing run detail (`src/routes/_authenticated/app.runs.$id.tsx:25–36,60–94`) already joins tasks, attempts, events and routing, but event retrieval is unbounded, query errors become empty arrays and raw input/output is displayed alongside trace evidence. Terminal polling can miss later writes. Extend this location after access/query design approval rather than create another console.
- Three canonical insert sites were identified: runtime buffered insertion and CACHE_STORED (`src/lib/runtime/generate.server.ts:297–302,557–559`), and Context's task metadata trigger (`drizzle/migrations/0065_context_fabric_foundation.sql:53–67`). Context takes an advisory lock; runtime does not share that protocol. SSE notifications are a separate transport vocabulary, not automatically persisted trace records.
- Legacy runtime can continue to a provider call after attempt insertion returns no row (`src/lib/runtime/generate.server.ts:480–485,504–511`); Fabric refuses that condition (`src/lib/fabric/run.server.ts:80–86`). This source-confirmed control-flow gap does not prove a missing attempt has occurred live. A separately authorized attempt-evidence repair must preserve existing failure semantics deliberately.
- Cancellation endpoint writes task status, not an event (`src/lib/runtime/generate.server.ts:650–659,675–684`); a TASK_CANCELLED event depends on the active request reaching its failure finalizer. Absence is not proof cancellation did not happen or remote execution stopped.
- Same-tenant/task relationships are not enforced by the separate event foreign keys (`drizzle/migrations/0011_runtime_core.sql:80–82`). Trusted-producer validation and any minimal constraint changes need explicit review; ordinary-client RLS is not validation of privileged producer correctness.
- Source migrations describe narrower client grants than the live catalog ACL observed above. Do not assume source grants are the deployed grants. No execution-event timed retention enforcement was located despite advertised plan retention; that requires a product-policy/enforcement review, not invented indefinite retention. Context cleanup is separate and its operation remains unverified.

### Proposed separately authorized prerequisite work

1. Canonical shared event ordering and checked persistence; distinguish diagnostic failures from mandatory security evidence without retrying provider work.
2. Legacy attempt-record failure handling before sending; add failure-path regression tests and explicitly review compatibility impact.
3. Bounded metadata-only query/access design, same-task/tenant validation, versioned contracts and legacy adapters; do not widen private Context access.
4. Retention/deletion policy reconciliation and a scoped verification campaign for actual role/tenant access, concurrency, SSE, cancellation and canonical read-back. Real machine/canary work still requires normal ready-target/governance prerequisites.

These proposals are not implemented. No database changes, live sending or runtime edits followed plan approval.

After prerequisite evidence/repair approval: specify a versioned trusted event contract and legacy adapter; reuse identifiers; allowlist bounded metadata; document diagnostic versus mandatory audit failure; provide stable bounded authorized retrieval and deterministic evidence states; extend the existing execution-detail UI rather than add another console. Add only demonstrated schema/index changes after authorization. No CONTEXT_SUPPLIED event until an actual separately authorized integration exists.

Acceptance must be assessed by secure, accurate operator reconstruction—not event counts. Planning, authority, attempt, provider response, business outcome and measured cost must remain distinct. Mark VERIFIED, CONDITIONAL, UNTESTED, BLOCKED or INSUFFICIENT EVIDENCE per actual path; never infer a missing stage occurred or did not occur.

**Build 06 is not complete. Build 07 is not started.**