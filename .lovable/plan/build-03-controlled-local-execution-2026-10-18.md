# Build 03 — Controlled local execution

## Outcome and guardrails
Extend the existing runtime so explicitly approved requests can use a verified local/self-hosted OpenAI-compatible target, with cloud fallback only when policy permits. Keep normal V2 requests unchanged and production dispatch disabled. Do not start Build 04 or include unrelated launch work.

## Inspection findings
- `runRequest()` in `src/lib/runtime/generate.server.ts` already owns authentication, one logical task, routing, attempts, cancellation, streaming, tool decisions, cache and metering. Reuse it rather than creating another runtime.
- Build 02 supplies deterministic evaluation and shadow observation in `src/lib/fabric/{capabilities,types,evaluate,shadow.server}.ts`, plus the Targets/Strategies views in `src/routes/_authenticated/app.fabric.tsx`.
- The deployed target audit trigger is already corrected: `audit_row('execution_target')`. The original Build 02 migration still shows the historical faulty definition; do not rewrite applied migrations.
- `execution_strategies` is immutable and database-constrained to SHADOW/non-dispatchable. Preserve that barrier. Real execution evidence belongs in the canonical routing/attempt/event records, not by relabelling a shadow recommendation as permission.
- Nodes currently authenticate check-ins with organisation-wide keys. Their registered addresses and observed capabilities are insufficient proof of node identity or approval to receive prompts.
- No explicit local-execution policy, approved destination configuration, node credential lifecycle or hard spending reservation exists. Existing budgets are soft alerts. ACCEPT governs version rollout; it is not a general-purpose node permit. ASSURE approves versions, not arbitrary target/model substitutions.
- Baseline: 14 existing Fabric/onboarding tests passed; the latest preview build reports `build OK`. These are automated tests, not a local inference end-to-end result.

## Implementation sequence

### 1. Explicit policy and rollout gate
- Add a narrowly scoped, server-resolved execution policy with MANAGED_ONLY, LOCAL_PREFERRED, LOCAL_ONLY and EXPLICIT_TARGET outcomes. Resolve agent → application → organisation precedence, rejecting contradictory configurations and missing policy on V3-opted-in requests.
- Policy binds permitted targets, verified capabilities, privacy/residency/trust, health freshness, context and spending limits, and explicit fallback permission. Client fields may request a stricter constraint but never relax the stored policy or supply authority.
- Enforce `EXECUTION_FABRIC_DISPATCH === "true"` and a server-owned exact organisation/application/agent rollout allowlist on each attempted dispatch. Shadow remains independent.
- Existing unconfigured V2 requests stay on V2. If a configured local-only request encounters a disabled gate, terminate safely rather than sending it to V2 cloud. Restore V2 only where the effective policy explicitly permits that route.

### 2. Node identity and destination approval
- Add node-bound credential issuance, rotation, expiry and revocation using hashed tokens, narrowly separated heartbeat/validation scopes and one-time secret responses. Issuance requires verified organisation authority; audit lifecycle changes without recording raw credentials.
- Keep org-key registration compatible, but never treat its check-ins as dispatch-grade identity evidence. Dispatch-ready check-ins must be associated with a current node-scoped credential. Reject forged node IDs and cross-tenant credentials.
- Add protected, server-approved transport configuration tied to a target/node/runtime/model snapshot. Tenant edits invalidate approval. Endpoint authentication secrets remain in server-only storage, distinct from node heartbeat tokens.
- Require approved HTTPS destinations and reject URL credentials, redirects, loopback, metadata endpoints, unsafe address forms and arbitrary ports/paths. Do not fetch user-supplied registry URLs.
- The hosted runtime cannot reach an ordinary workstation's private LAN. Initial hosted support is for an explicitly approved HTTPS inference ingress with endpoint authentication. Private HTTP requires a separately verified network boundary; leave it blocked if that boundary cannot be enforced.
- Document DNS-rebinding and network-egress limitations honestly. If a deployment cannot enforce the required destination boundary, disable that target rather than claiming URL validation proves complete SSRF protection.

### 3. Reuse evaluation; add dispatch-grade readiness
- Preserve Build 02 evaluation/no-dispatch APIs and tests. Add stricter dispatch checks around the existing evaluator: fresh node-scoped health, active runtime/model links, approved transport snapshot, credential validity, verified operation/capability evidence, privacy/residency/trust and effective policy.
- Unknown context, unsupported capabilities and unverified requirements cannot pass mandatory dispatch constraints. Online alone never means ready.
- Rank only eligible targets, deterministically. LOCAL_PREFERRED prioritises permitted local targets; LOCAL_ONLY excludes managed targets; MANAGED_ONLY excludes node targets; EXPLICIT_TARGET never substitutes another target.
- Validation is a bounded, authorised probe; record only what it actually proves. A models-list response does not verify tools, streaming or structured output.

### 4. Adapter and minimal runtime integration
- Add a small typed OpenAI-compatible chat-completions adapter using the existing message/result conventions. Bound request/response sizes and output tokens; propagate timeout/cancellation; validate response shape; sanitise errors.
- Initial supported contract: plain text chat generation. Support stream delivery only after tests demonstrate compatibility with the existing SSE contract; otherwise explicitly reject V3 streaming. Reject tools, embeddings, structured-output and other unverified operations rather than downgrading them.
- Integrate policy/target preparation before cloud-only V2 routing assumptions, and adapter selection at the existing attempt execution seam. Local requests must not require a connected managed provider merely to reach their selected node.
- Reuse one `ai_tasks` record, existing `ai_executions` attempt lifecycle and task completion code. Bypass V2 cache for initial V3 requests to prevent cross-policy/cross-target answer reuse; leave V2 caching unchanged.
- Revalidate flag, policy, target, credentials and governance immediately before every network attempt. Keep adapter transport separate from authorisation and fallback.

### 5. Governance, spending and fallback
- Reuse existing ASSURE approval functions and ACCEPT permit/rollout controls. Require the selected model/configuration to remain within the approved version scope; block a target substitution the current governance model cannot authorise. Do not issue or consume permits during observation.
- Preserve deterministic tool gates; unsupported local tool operations terminate before dispatch.
- Add the smallest transactional spending reservation needed for V3 policies only, using canonical task/attempt lineage. Enforce concurrent limits before attempts and settle/release reservations safely. Existing V2 soft budgets remain unchanged.
- Require defensible pricing/output bounds when a hard spending limit applies. Unknown local cost must remain unknown, never fabricated as zero or billed using an unrelated managed model's rates.
- Managed fallback requires explicit policy permission and independently fresh eligibility/governance/spending checks. Authentication, policy, credential and uncertain-outcome failures are terminal. LOCAL_ONLY never falls back.
- Bound safe transient retries using existing conventions. Preserve original/fallback attempt lineage and meter the logical task without duplicate charges.

### 6. Fabric evidence and controls
- Extend existing Targets/Strategies views only as needed: registered, declared/verified capabilities, identity freshness, transport validation, readiness blockers, policy eligibility and rollout status are distinct.
- Add role-checked policy/configuration and credential lifecycle controls through authenticated server functions; never expose stored secrets or private endpoint details in ordinary member views/errors.
- Show actual dispatch/fallback outcomes from canonical execution evidence separately from shadow recommendations. No new broad control panel or unrelated redesign.

### 7. Verification and handoff
- Automated tests: disabled/default flags, allowlist forgery, policy precedence, deterministic selection, stale/unverified readiness, node identity/revocation, tenant isolation, unsafe URLs/redirects, bounded/cancelled adapter responses, LOCAL_ONLY leakage prevention, authorised fallback revalidation, terminal failures, spending concurrency, governance and lineage.
- Run existing Fabric/onboarding tests plus new runtime regression tests for V2 sync/SSE, managed/BYOK adapters, retry/fallback, tools, cache/metering, ACCEPT/ASSURE and public API compatibility. Use mocked/isolated transport; do not invoke billable production services.
- Check applied schema/grants and current build diagnostics; verify new Fabric controls in a signed-in session. A real local-service end-to-end check remains NOT TESTED until an approved reachable inference service is available.
- Deliver a report covering every A01–J08 acceptance criterion with PASS/FAIL/NOT TESTED/NOT APPLICABLE and evidence, residual risks, supported adapter contract, controlled validation instructions, and an ACCEPT/REJECT/HOLD recommendation.
- Document immediate rollback: disable dispatch/allowlist, stop new V3 attempts, preserve records; local-only requests fail closed. No destructive schema rollback. Production activation requires separate owner approval.

## Technical change map
- Reuse tables: `organisations`, `organization_members`, Fabric registries, `execution_targets`, shadow `execution_strategies`, `ai_tasks`, `routing_decisions`, `ai_executions`, `execution_events`, governance, budget and billing records.
- Expected edits: `src/lib/runtime/{generate,fabric-api}.server.ts`, focused extensions to Fabric contracts/loading, `src/routes/_authenticated/app.fabric.tsx`, tests, `AGENTS.md` and `roadmap.md`.
- New focused modules: execution policy/flags, dispatch readiness/authorisation, OpenAI-compatible transport, authenticated Fabric configuration/credential functions, and V3 spending reservations. Keep server transport/secrets out of browser modules.
- Apply additive SQL exclusively through the migration tool: policy/credential/approved-transport configuration, scoped identity evidence and canonical dispatch/attempt references; include grants, RLS, same-org guards, audit and secure RPCs. Do not edit generated types or historical migrations manually.
- Preserve old shadow references; use clearly named additive references for the actual dispatched target and policy snapshot so existing UI cannot confuse recommendation with execution.

## Review gate
Inspection and planning are complete; no dispatch code or production settings have changed. Begin incremental implementation after this plan is approved. Any network or governance requirement that cannot be enforced stays blocked and is reported explicitly.