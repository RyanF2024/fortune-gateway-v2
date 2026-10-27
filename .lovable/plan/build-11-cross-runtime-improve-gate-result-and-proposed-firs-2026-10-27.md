# Build 11 — Cross-Runtime IMPROVE: gate result and proposed first slice

## Gate result (Phase 1)

Different **managed model** replay: CONDITIONAL. Different **execution target** (local/hybrid node): BLOCKED.

| Capability | Status | Gap that matters |
|---|---|---|
| Candidate / experiment records | VERIFIED | — |
| Replay flow | CONDITIONAL | Sample is "recent agent runs", not runs of the exact baseline version |
| Replay isolation | CONDITIONAL | No production tools or invoices, but real provider calls. Spend cap is checked after parallel calls. No single-send guarantee |
| Outcome evaluation | CONDITIONAL | Replay is judged by fixed similarity rules, not versioned outcome criteria. Canonical evaluations can only point at tasks, not replay runs |
| Attempt / trace link | CONDITIONAL | Replay runs have no canonical execution or trace ID |
| Targets / strategies | CONDITIONAL | Replay proposals cannot change execution target (allowlist) |
| Context provenance | VERIFIED | Replay does not use Context Fabric assembly |
| Economics | CONDITIONAL | Replay cost is estimated; failed calls recorded as zero; no pre-send reservation |
| ASSURE | VERIFIED | — |
| ACCEPT | CONDITIONAL | Works in code; the live organisation has no active policy, so promotion cannot complete |
| Rollout / rollback | CONDITIONAL | Exists for agent versions and Fabric, but isn't connected to replayed candidates |
| Server flags | VERIFIED | Live values not checked |
| ELI cross-model ideas | VERIFIED (advisory) | By design, ELI ideas cannot be replayed or saved as versions |

Stop conditions hit for **execution targets**: experiments can't be safely isolated or exposure-bounded on non-managed targets, and promotion can't be tied to an exact target. These stay blocked; nothing is simulated.

## Proposed first slice: governed cross-model candidate on managed models

1. **Separate executable candidate from an ELI idea.** An ADMIN explicitly creates a new candidate that *references* the ELI recommendation snapshot without changing it. It can only use the existing allowlist (prompt / model / reasoning / cache). It is bound to an exact baseline version, model and outcome-criteria version.
2. **Version-bound sample.** Replay samples only completed runs recorded against that exact baseline version. If there are none, the candidate is shown as "no eligible evidence" and replay is blocked.
3. **Safer replay.**
   - Spend is reserved before each send, under a lock, against the ADMIN cap.
   - Each send is claimed once per experiment, run and arm, so it can't be sent twice.
   - Failed or unknown cost stays unknown, never zero.
4. **Outcome evidence for replay runs.** Add append-only outcome rows bound to replay runs, using the same status/conclusion split and the exact criteria version. Missing evidence is never a pass.
5. **Recommendation.** A deterministic recommendation shows each dimension separately: quality, reliability, latency, actual vs estimated cost. Possible verdicts are *Keep baseline*, *Candidate worth review*, or *Insufficient evidence*. There is no single combined score and no automatic promotion.
6. **Promotion.** The only path forward is the existing route: save as draft version, then ASSURE APPROVE, then the ACCEPT request (shadow, 0% traffic), then the existing rollout controls. Nothing deploys.
7. **UI.** Extend the Improve candidate matrix with the outcome and cost rows, and add the recommendation with its limitations. Empty and blocked states will say exactly what's missing.

## Technical details

- **Database:** a link from the candidate to the ELI snapshot and criteria version; a replay send-claim unique index; a replay spend-reservation function; and append-only replay outcome rows with member-read RLS, grants and audit. All additive; no existing behaviour changes.
- **Code:**
  - `improve.functions.ts`: version-bound sampling, reserve/claim before send.
  - New `improve/recommend.ts`, a pure function.
  - ELI conversion is a new ADMIN server function.
  - V2 runtime, Fabric, routing, billing and the ELI advisory guard are untouched.
- **Tests:** isolation (no tools, no invoice rows); single send; reservation blocks over-cap sends; unknown cost isn't zero; missing outcomes give *Insufficient evidence*; the recommendation never authorises; the ELI snapshot isn't mutated; cross-tenant reads are denied. Plus the existing ASSURE/ACCEPT/Fabric suites.
- **Excluded:**
  - Execution-target or local-node replay.
  - Automatic rollback triggered by replay.
  - Any live inference run by me.
  - Build 12.

## What will still be unverified

- A real replay costs money and needs an ADMIN to start it.
- Promotion can't finish until the organisation has an active ACCEPT policy and two approvers.
- The report will mark these BLOCKED or UNTESTED, not PASS.
