# Build 06 — Universal Execution Trace

## Phase 1 outcome

The supplied specification now establishes Build 06's scope. Canonical execution records and the Context tab exist, but independent Build 03–05 verification remains incomplete. Existing tests rerun: 130 pass; these are unit/mocked checks, not real canary acceptance.

**Stop before database changes or dependent trace implementation.** The findings are recorded in `docs/build06-phase1.md` and `docs/trace-phase1-prerequisites.md`. Owner implementation acceptance does not close these gaps.

## Prerequisite gate

- Verify approved-target execution and matching canonical outcomes/costs through normal governance. The last canary preflight was blocked by missing approvals, permit and ready target.
- Verify cutover admission/concurrency/rollback and uncertain outcomes without enabling broad production.
- Verify Context's task-linked recording, source revalidation/access/races and retention; retain supplied=false and unavailable historic payload reconstruction.
- Review separately scoped canonical ordering/persistence repairs before authorizing them. Return evidence and unresolved gaps to the owner before trace schema authorization.

## Gated implementation after review

1. Specify typed/versioned events, trusted producers, legacy compatibility and minimal metadata.
2. Reuse canonical task/routing/attempt/event records; add only demonstrated schema/index changes after explicit authorization.
3. Instrument verified boundaries without changing routing, prompts, permits, costs or execution defaults.
4. Add bounded authorized retrieval, deterministic evidence assessment and an extension of existing execution-detail inspection.
5. Test privacy, tenant/role access, ordering, duplicate handling, telemetry failure and runtime regressions. Deliver the complete A–J evidence report and rollback instructions; stop before Build 07.

## Technical constraints

Runtime buffering and Context max+1 numbering may collide; unchecked event persistence can leave gaps. Resolve these assumptions before claiming complete ordering. Separate diagnostic write failure from mandatory security evidence, never replay an uncertain provider request, and separately authorize private linked Context/payload access. No parallel ledger, fabricated historical events, per-token rows, context delivery integration, external observability service or unsupported tamper-proof guarantee.

## Success criterion

An operator reconstructs an execution accurately and securely, distinguishing plans, approvals, attempts, outcomes and measurement—and missing evidence from proof. Event count is not success.

Approval of this staged plan does not activate production or waive prerequisite verification; implementation remains blocked until evidence or a separately authorized repair resolves the gate.