# Build 05 — Repository preflight and foundation boundary

Date: 2026-10-27. Build 01/02 registry and shadow work exists; Build 03/04 implementation is owner-accepted with testing gaps, not full production acceptance. Build 04 real canary remains blocked by missing agent/policy/permit/readiness. No confirmed critical prerequisite failure was found in this read-only review; this does not replace a complete security audit. Foundation work may proceed without activating execution.

## Reuse
- `ai_tasks`, `routing_decisions`, `ai_executions`, `execution_events`: canonical task, choice, attempts and append-only lifecycle evidence. Assemblies link existing tasks optionally; never manufacture tasks or execution IDs.
- `src/lib/runtime/common.server.ts`: hashing conventions, canonical authentication and response semantics.
- `src/lib/fabric/types.ts`, `evaluate.ts`, `shadow.server.ts`: target privacy/residency and distinct advertised/verified/effective/safe capacity metadata. Context does not select targets; it inspects an explicitly chosen registered target.
- `requireSupabaseAuth`, `has_org_role`, `is_org_member`: authoritative membership/roles. Existing Fabric UI, Button, semantic colors and route metadata.
- Existing IMPROVE/ASSURE evaluation and governance remain unchanged; synthetic context tests are deterministic and make no model call.

## Existing context semantics / gaps
- `agent_versions.system_prompt` is trusted version configuration, prepended by runtime; it is not a retrieval registry or memory system.
- Messages and task snapshots carry explicit runtime inputs, not source-authorized context assemblies. Current JSON-length/4 token estimate is approximate; no general truncation/assembly pipeline was found.
- Model and target windows exist. Advertised capacity is not verified safe capacity.
- `response_cache` stores exact-match model replies; it is not a context cache. No context cache or context tables found by code search and live schema inspection.
- General automated retention enforcement was not verified. Existing event deletion allows parent cascades. Foundation will retain metadata only, never raw source bodies/payload; historical reconstruction will explicitly be unavailable.

## Minimum implementation
- `src/lib/context/{contracts,assemble,assemble.test}.ts`: typed deterministic policy, authorization mirror, normalize/filter/redact/truncate/budget/canonical hash.
- `src/lib/context/{service.server,context.functions}.ts`: source resolution under RLS, authoritative scopes/target checks, authenticated isolated assembly, metadata-only persistence and read-back.
- Additive migration: `context_sources` (explicit-input metadata only, admin registration and explicit user ACL), `context_policies` (immutable versioned rules), `context_assemblies` (private operational metadata, optional existing task link); source/policy/assembly consistency guards and canonical event writes. No source bodies stored.
- `src/components/gateway/ContextTab.tsx` and existing Fabric route: metadata registration, policy creation and explicit transient-input inspection. No general content dashboard or public API.
- Unit/adversarial tests, live signed-in no-inference flow and real RLS denial checks; complete A–J report.

## Protection of existing execution
No imports or hooks will be added to `generate.server.ts`, provider adapters, stream/generate endpoints, retries, tool/permit/governance, response cache or metering. Inspection is a deliberate authenticated operation separate from inference. A successful assembly means ASSEMBLED/PARTIAL only, never READY or SUPPLIED. Production execution integration is absent and cannot be enabled by request metadata or a flag. Future integration requires separate scoped owner authorization, revalidation, verified target capacity, tests and rollback. No Build 06.

## Scope and evidence rules
Only explicitly submitted plain text is supported. Admin registration pins the source content digest and grants named existing tenant members; applications/agents must match authoritative records. Source bodies exist only in request memory and are not logged, cached or persisted. Hashes attest bytes/version, not truth or trust. Declared trust remains declared. Missing verified target budget blocks readiness; advertised-only limits may support capped CONDITIONAL assembly but never execution readiness. Unknown mandatory privacy/residency/access fails closed. Required context cannot disappear silently. Every persisted result omits raw text and inaccessible source identity. Task-linked lifecycle events contain only assembly ID/status/counts, not source bodies or ACL details.