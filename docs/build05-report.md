# Build 05 — Context Fabric acceptance report

Date: 2026-10-27. **Owner implementation acceptance recorded; independent operational verification and production integration remain HOLD.** Isolated foundation implemented and exercised; live regressions remain untested. Build 06 implementation has not started.

## Owner acceptance — 2026-10-27, 08:36 UTC

Ryan Fortune accepted Build 05 with its reusable canonical execution records and Context tab. This accepts the delivered isolated foundation, not a claim that Context is supplied to inference. Existing NOT TESTED results remain unchanged; production context integration remains disabled.

The owner requires Phase 1 prerequisite findings to be returned before trace-layer database changes whenever Build 03, Build 04 or Build 05 has not been independently verified. Owner sign-off and passing unit/mocked tests do not replace real operational evidence. Trace success is accurate, secure operator reconstruction with missing evidence explicitly distinguished from proof, not the number of events captured. See `docs/trace-phase1-prerequisites.md` for the prerequisite decision; no trace-layer schema changes are authorized by this acceptance record.

## Implementation and reuse

- Reused existing tenant/RBAC helpers, RLS clients, Fabric target metadata, canonical task IDs and execution_events. No new runtime, trace, governance, memory/vector or billing system.
- Plain-text explicit-input metadata only. Sources are ADMIN registered, digest-pinned, named-user ACL protected and app/agent scoped; runtime source claims never grant authority. UI registers self-only sources. Unsupported documents/retrieval are blocked, not extracted.
- Immutable creator-private context policies; actor-private assembly evidence. Optional existing-task reference is independently validated; no task or attempt is manufactured. Assembly statuses ASSEMBLED/PARTIAL/FAILED are distinct from readiness/delivery; supplied=false always.
- Pipeline: authoritative resolve → RLS/ACL authorize → privacy/residency/trust/freshness filter → NFC/plain-text normalize → explicit redact/dedupe/budget → source-bounded assemble → hash verify → metadata record. Required sources cannot be truncated or silently omitted. Unknown mandatory decisions fail closed. LOCAL_ONLY cannot use managed targets.
- Model/target windows retain advertised/verified/effective/max-safe distinction. Foundation estimate treats each UTF-8 byte of serialized segments as one conservative estimated token, including boundary metadata. Effective budget subtracts explicit instruction/output reserves and applies policy tokens/bytes. This is not provider tokenizer confirmation or a guarantee for arbitrary encodings. ADVERTISED_ONLY stays CONDITIONAL; nothing becomes READY or executes.
- SHA-256 canonical JSON binds implementation, full policy, chosen target, budget, ordered segments and source version/digest/privacy/trust/residency/expiry metadata. Verification recomputes the same representation; checksum is not proof of source truth or independent approval. Dynamic authorization is rechecked separately, including row-locked source version/ACL/expiry/revocation before successful result persistence.
- Recognizable credential patterns are blocked by the service. Arbitrary opaque secrets cannot be reliably classified: credential-containing inputs are unsupported, not certified secret-free; generic body logging must remain off. No source body or assembled payload is stored, logged, cached, returned to a general dashboard or used for inference.
- No context cache. Raw content lives only in transient browser/request memory and is cleared on successful save/inspection or cancellation. Source metadata/digests purge hourly once expired/revoked; evidence/policies expire after 30 days. Metadata audit/events contain only IDs/status, follow existing history conventions and have no new raw content retention. Scheduled cleanup migration applied; actual timed purge has not been observed. Direct cron-job inspection was denied by platform tools, so schedule operational status is not independently verified.
- Historic payload reconstruction is UNAVAILABLE; source versions/raw bodies are not archived. No cost-saving or exact token-usage claims.

## Files and migrations

- Added `src/lib/context/contracts.ts`, `assemble.ts`, `assemble.test.ts`, `service.server.ts`, `context.functions.ts`, `src/components/gateway/ContextTab.tsx`, `docs/build05-preflight.md`, this report.
- Updated Fabric tab navigation/metadata, AGENTS architecture guidance and roadmap. Existing production runtime/adapter/cache/metering files unchanged.
- Applied 0065 foundation; 0066 private policies; 0067 actual lowercase membership/expiry fixes and ACL reads; 0068 metadata retention; 0069 recording revalidation. Live schema confirms three tables. Generated types refreshed by tools. Initial source save failed because membership status used ACTIVE rather than actual active; fixed and rerun successfully. Initial serialization/type and truncation-fixture failures were corrected before final checks.

## Evidence obtained

- `bunx vitest run`: **130 passing tests in 8 files**, including 31 Context tests, 96 Fabric tests and 3 onboarding tests. These are unit/mocked tests, not provider production acceptance.
- Signed-in real UI: register sanitised private source, save immutable policy, blocked assembly on existing target missing residency; matching ZA inspection fixture gives ASSEMBLED / CONDITIONAL, digest VERIFIED, supplied NO. Evidence survives reload; raw phrase absent from stored evidence.
- UI revoked test source and read back; forged nonmember ACL denied. Policy update returned no error but affected no authorized row; fresh read confirmed immutable name unchanged. Fake foreign tenant scope returns zero; not a complete two-tenant security test.
- Created only explicitly labelled synthetic inspection target metadata, never provider-tested; disabled it afterward. Both sanitised sources revoked; fixture policies and two assembly metadata records remain as evidence. No inference API called, no test API key created and no billable execution.
- Inspected desktop screenshots and phone form at 390×844; no horizontal page overflow. Existing app navigation remains scrollable.
- Latest observed harness build OK at 2026-10-27 08:26:41 UTC; no manual build/typecheck. Context tests re-run after final changes: 31 pass. No runtime error log entries found.

## Complete acceptance checklist

PASS is limited to the stated executed evidence; source inspection does not prove live provider compatibility.

| ID | Result | Evidence / limitation |
|---|---|---|
| A01 | PASS | Repository and live schema audit; Build 04 report reviewed. |
| A02 | NOT TESTED | Build 03/04 owner-accepted gaps remain; no live canary/governance/concurrency acceptance. |
| A03 | PASS | No prior context registry found; agent prompts, windows and response cache inspected. |
| A04 | PASS | Repository audit and implemented boundary inspected; signed-in foundation exercised without inference. |
| A05 | PASS | Repository audit and implemented boundary inspected; signed-in foundation exercised without inference. |
| A06 | PASS | Repository audit and implemented boundary inspected; signed-in foundation exercised without inference. |
| A07 | PASS | Repository audit and implemented boundary inspected; signed-in foundation exercised without inference. |
| A08 | PASS | Repository audit and implemented boundary inspected; signed-in foundation exercised without inference. |
| B01 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| B02 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| B03 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| B04 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| B05 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| B06 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| B07 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| C01 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| C02 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| C03 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| C04 | PASS | Signed-in source writes/read-back, forged ACL rejection, immutable policy no-op confirmed by reread. Complete two-user role matrix remains untested. |
| C05 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| C06 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| C07 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| C08 | PASS | Revocation persisted in UI; subsequent pure assembly rejects revoked source; history hides revoked references. No cache. |
| C09 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| D01 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| D02 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| D03 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| D04 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| D05 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| D06 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| D07 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| D08 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| E01 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| E02 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| E03 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| E04 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| E05 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| E06 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| E07 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| F01 | PASS | Real assembly metadata read-back; IDs/status retained, raw text absent, reconstruction unavailable. |
| F02 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| F03 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| F04 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| F05 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| F06 | NOT TESTED | Existing-task event trigger installed atomically; taskless UI assembly verified. Real task-linked lifecycle event not exercised. |
| F07 | PASS | Real assembly metadata read-back; IDs/status retained, raw text absent, reconstruction unavailable. |
| F08 | PASS | Real assembly metadata read-back; IDs/status retained, raw text absent, reconstruction unavailable. |
| G01 | PASS | Existing response cache inspected and untouched; no context caching. |
| G02 | PASS | Existing response cache inspected and untouched; no context caching. |
| G03 | NOT APPLICABLE | No context cache. |
| G04 | NOT APPLICABLE | No context cache. |
| G05 | PASS | Fresh source/ACL/version/expiry checks; database locks included sources during recording. No cache. |
| G06 | PASS | Existing response cache inspected and untouched; no context caching. |
| G07 | PASS | Raw payload absent on database read-back; metadata-only sources, hourly source purge and 30-day evidence/policy cleanup migration applied. Actual timed cleanup NOT TESTED. |
| G08 | PASS | Repository audit and implemented boundary inspected; signed-in foundation exercised without inference. |
| H01 | PASS | Isolated service has no inference/runtime integration or billing/permission mutation; signed-in supplied=false. |
| H02 | NOT TESTED | No generation seam changed; live V2 inference not rerun. |
| H03 | NOT TESTED | No dispatch seam changed; real V3 remains off. |
| H04 | NOT TESTED | Existing endpoints/adapters untouched; live SSE contract not rerun. |
| H05 | PASS | Isolated service has no inference/runtime integration or billing/permission mutation; signed-in supplied=false. |
| H06 | PASS | Isolated service has no inference/runtime integration or billing/permission mutation; signed-in supplied=false. |
| H07 | PASS | Isolated service has no inference/runtime integration or billing/permission mutation; signed-in supplied=false. |
| H08 | PASS | Isolated service has no inference/runtime integration or billing/permission mutation; signed-in supplied=false. |
| I01 | NOT TESTED | Pure tenant mismatch tests pass; fake foreign scope read returns zero. Genuine second-tenant actor session not exercised. |
| I02 | PASS | Pure unauthorized source test and live forged nonmember ACL denied; complete multi-user RLS matrix remains untested. |
| I03 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| I04 | PASS | Source revocation read back; revoked/expired tests pass; cache not implemented. |
| I05 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| I06 | PASS | Deterministic context tests passed; scoped service/contract inspected. Operational limits remain as documented. |
| I07 | NOT TESTED | No real provider generation in this build. |
| I08 | NOT TESTED | No real streaming regression. |
| I09 | NOT TESTED | Managed/BYOK inference not rerun. |
| I10 | PASS | All 96 Fabric tests pass, including old 48; real adapter/fallback not retested. |
| I11 | NOT TESTED | Full live ACCEPT/ASSURE/tools/budgets/economics regression unavailable; no inference or billing writers added. |
| I12 | NOT TESTED | Existing registration/check-in code untouched; live workflow not rerun. |
| J01 | PASS | Documented here and in preflight; 130 tests and signed-in results recorded; no automatic release. |
| J02 | PASS | Documented here and in preflight; 130 tests and signed-in results recorded; no automatic release. |
| J03 | PASS | Documented here and in preflight; 130 tests and signed-in results recorded; no automatic release. |
| J04 | PASS | Documented here and in preflight; 130 tests and signed-in results recorded; no automatic release. |
| J05 | PASS | Documented here and in preflight; 130 tests and signed-in results recorded; no automatic release. |
| J06 | PASS | Documented here and in preflight; 130 tests and signed-in results recorded; no automatic release. |
| J07 | PASS | UI confirms integration off; no runtime seam or flag can enable it. |
| J08 | PASS | No Build 06 work. |

## Remaining gaps and release requirements

- Full live V2/V3, streaming, managed/BYOK, ACCEPT/ASSURE/tools/budget/economics and register/check-in regressions remain NOT TESTED. Build 04 canary prerequisites still absent.
- Real two-user/two-tenant RLS/RBAC and simultaneous source-change/assembly races are not exercised; pure source tests and live forged ACL denial are narrower evidence. Canonical task-linked event sequence race with active runtime is untested; no integration enabled.
- Timed retention cleanup operational success is not yet observed. Metadata IDs/checksums remain sensitive despite no raw bodies. Arbitrary secrets cannot be detected reliably; foundation is limited to sanitised explicit input.
- Target advertised capacity and operator-declared reservations/classifications are not independent verified execution evidence. Current inspection must not be promoted to readiness/delivery claims.
- Before future production integration: explicit owner scoped authorization, verified target/privacy/capacity and governance, revalidate sources immediately before each actual send/fallback, bind canonical execution evidence only after confirmed delivery, no second inference, response-cache key/authorization review, exact applicable tokenizer/budget checks and rollback to no integration.
- Rollback foundation usage: stop submitting inspections; production requests need no rollback because they have no context seam. Revoke sources and let approved retention purge metadata. Preserve audit evidence; do not delete canonical tasks to clean fixtures.

**Stop: Build 06 is not started.**
