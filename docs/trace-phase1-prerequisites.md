# Trace layer — Phase 1 prerequisite findings

Date: 2026-10-27. Scope: read-only prerequisite review and owner acceptance records, not trace implementation or a new live verification campaign.

## Decision

**HOLD before trace-layer database changes.** Build 03, Build 04 and Build 05 have owner implementation acceptance, but none has complete independent operational verification. The existing reports provide narrower unit/mocked and signed-in UI evidence. Acceptance does not turn untested flows into demonstrated flows.

Ryan Fortune accepted Build 05's reusable canonical execution records and Context tab at 08:36 UTC. This does not authorize production context integration, dispatch activation, schema changes or inventing context-delivery evidence.

## Findings by prerequisite

| Build | Existing evidence | Missing independent evidence | Consequence for traces |
|---|---|---|---|
| 03 | Canonical runtime/dispatch seam, machine approval/key controls and Dispatch tab; safety tests; prior signed-in ordinary managed generation through the seam without dispatch | Real approved local-machine execution; complete governance/permit, retry/fallback, credential and broader V2 regression evidence | Registered target, approved configuration or route recommendation is not proof that an attempt was sent, completed or billed |
| 04 | Stable split, admission/reservation and safety logic; 96 unit/mocked Fabric tests; signed-in configuration/pause/rollback audit read-back | Real canary and matching baseline; actual SQL concurrency/caps, in-flight rollback, automatic pause and live billing/security regressions | Cohort selection and reservation are not actual dispatch, settled cost or safe completion evidence |
| 05 | Context tab, deterministic isolated assembly; 31 Context tests within 130 total; signed-in metadata-only include/block/revoke evidence | Live task-linked event, source-change races, real multi-user/tenant access matrix, timed retention and final recording-revalidation live exercise; broader runtime regressions | ASSEMBLED/CONDITIONAL and checksum verification do not prove inference delivery; supplied=false. Historic raw payload reconstruction is unavailable by design |

Build 04's last recorded canary preflight was blocked: no approved agent/version, policy or FULL ACCEPT permit; managed target readiness unknown, no approved real machine and sending settings off. These are prior observed findings, not a fresh live readiness check. Build 05's synthetic inspection target was disabled and its sources revoked; it is not a runnable target.

## Reconstruction criterion

An operator must be able to reconstruct accurately and securely:

- The tenant-authorized request and canonical task, routing decision and every separately identified attempt, including retries/fallbacks where evidence exists.
- Which records show a proposal, authorization, reservation, confirmed send, provider response, terminal outcome or metering; these stages must never be conflated.
- Whether execution evidence is complete, incomplete, inconsistent, unknown or unavailable. Missing events are not proof of no send, no charge, success, safety or context delivery.
- Context provenance, policy/version and assembly evidence only within authorized metadata access. No reconstruction feature may expose raw sensitive bodies, source ACLs or another tenant's records. Where content was not retained, report reconstruction unavailable rather than manufacture it.
- Unknown provider outcomes and incomplete/estimated costs without automatic replay or fabricated settlement. Event timestamps/counts alone do not prove causal order or completeness.

## Evidence required before schema authorization

### Read-only source investigation

These are implementation findings, not newly exercised live behavior:

- Generation writes canonical tasks, routing decisions and attempts, and calls Fabric within the same task (`src/lib/runtime/generate.server.ts:276–327,418–439`). Cache hits have no new inference attempt; a cancelled idempotency-race task also need not imply a send (`:289–303,377–405`).
- Fabric inserts a canonical execution before its adapter call; insertion failure refuses sending (`src/lib/fabric/run.server.ts:53–103`). Reservation, eligibility and permit evidence are distinct from the later provider outcome. Unexpected dispatch exceptions can remain `DISPATCH_OUTCOME_UNCERTAIN` (`:90–124`); timeout/cancellation does not prove remote computation stopped.
- Runtime event numbering uses a buffered in-memory counter, while the Context task-event trigger independently computes `max(sequence_number)+1`, against a per-task uniqueness constraint (`src/lib/runtime/generate.server.ts:297–302`; `drizzle/migrations/0065_context_fabric_foundation.sql:58`; `0011_runtime_core.sql:78–88`). Potential multi-writer collision and causal-order ambiguity require testing; they are not confirmed live failures.
- Event flushing removes the buffered entries before insertion and does not check the returned insertion error; task completion and event flushing are separate writes (`src/lib/runtime/generate.server.ts:302,432–439`). Missing lifecycle events therefore cannot prove no provider work occurred.
- Context optionally associates an existing task, never an execution attempt (`src/lib/context/service.server.ts:14–16,30`; `contracts.ts:33`). Migration 0069 revalidates included source authorization under a row lock, but does not prove delivery. Task visibility must not grant access to actor-private assembly evidence or source details.
- At the original review no standalone trace Phase 1 specification was available. At 08:41 UTC the owner supplied `FORTUNE_GATEWAY_V3_-_BUILD_06_pasted.md`, defining Build 06 as Universal Execution Trace. This supersedes the older blueprint's Build 6 label for this request. Its sections 4 and 18 require prerequisite findings before dependent implementation/database changes; the owner's independent-verification gate remains in force.

1. Independently verify actual canonical request → decision → attempt → outcome → metering read-back for ordinary managed execution and an explicitly authorized approved-target run. Preserve governance, spend and tenant boundaries; do not enable broad production traffic.
2. Verify controlled cutover/rollback behavior with real evidence, including concurrent admission and uncertain/in-flight outcomes; retain unknowns honestly.
3. Exercise Context recording revalidation, existing-task linkage, revocation races and access restrictions. Confirm context remains unsupplied; verify retention operation or explicitly preserve its unverified status.
4. Return the resulting evidence matrix and proposed trace boundaries to the owner before requesting authorization for any trace schema changes. Resolve absent flows or narrow scope explicitly; do not cement hypothetical flows into a new ledger.

Sources: `docs/build04-report.md` (especially canary preflight, A02, C08, E02/E08, G/H/I gaps and remaining risks), `docs/build05-report.md` (A02, F06, I01/I07–I12, retention and remaining gaps), `roadmap.md` and owner Build 03/04 acceptance records. This review does not convert previous PASS labels into independent live verification.

**No trace database changes, new event tables, runtime integration, live inference, production activation or Build 06 implementation performed.**