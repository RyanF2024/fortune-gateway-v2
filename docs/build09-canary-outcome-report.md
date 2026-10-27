# Build 09 canary preparation and outcome reporting

Date: 2026-10-27. Production dispatch/cutover unchanged. No inference sent.

## Genuine canary records

- Created **Hybrid Canary** in the existing Workspace application through Ryan's signed-in UI, with L1/L1 autonomy and no tools. Agent remains DRAFT, not live.
- Created immutable public-text GPT-6 Astra versions. Version 1 received an actual automated **ASSURE A1 APPROVE** decision through the existing checker. Version 2 is a duplicate initial draft created while checking UI save/read-back timing; it has not been approved or activated. Use v1 for approval review.
- Saved and read back an **inactive**, agent-scoped MANAGED_ONLY execution policy. It permits only supplied PUBLIC text to the registered managed target, explicitly allows that destination, caps output at 1,024 tokens, deadline at 90,000 ms and task exposure at $10. These are conservative setup defaults chosen for this canary, not measured cost or general customer terms. One attempt, zero retries/fallbacks. No local target was invented.
- Submitted v1 for ACCEPT review. The current Fabric contract requires a consumed FULL/100% version permit even for isolated cutover; submitting this request does not issue that permit or authorise broad production activation.
- **Blocked:** there are no active ACCEPT policies. I did not invent a permissive rule, self-approve a human review, forge a permit, activate the agent or mark UNKNOWN target readiness as verified. An independently authorised applicable acceptance rule and its required evidence/approvals, plus independently ready target and controlled rollout settings, remain necessary.

Agent: `/app/agents/58e079f4-b7f0-4779-bd8f-73f89ba15d2f`.
Request: `/app/accept/requests/eb1633ee-cf82-4bdf-9b77-6568388f6f03`.

## Reporting implementation

Ryan selected **Reporting only**. No billing ledger, invoice, charge, refund, payment or spend-reservation rule changes.

- Migration `0077_feedback_outcome_reporting.sql` projects genuine terminal-task feedback into canonical append-only technical and human-feedback evaluations atomically. It validates tenant/agent/version linkage. Positive binary rating is PASS; negative is FAIL. Neither is a 1–5 score.
- Existing manual evaluation now uses the correct binary scale and versioned `human_feedback@2` contract. Historical evaluations remain unchanged; no silent historical rejudgement.
- Outcome success requires both technical correctness and fulfilment evidence. Critical failure remains dominant; no rating silently erases past negative evidence.
- Shared outcome-cost helper feeds Economics KPI, the API summary, outcome panels and ELI. Unknown Fabric remote cost stays unknown instead of becoming a free successful outcome. Ratings invalidate affected UI queries without rerunning inference.
- ELI now lists actual canonical executions, outcome states, attributed cost and run-detail links independently of whether a repeated-input recommendation exists.

## Verification

**231 tests in 17 files pass**. New cases verify binary up/down semantics, human-only insufficiency, reporting-only cost preservation and unknown Fabric cost handling. Latest observed preview build is OK.

Signed-in browser verified agent creation, real ASSURE decision, inactive scoped policy save/edit read-back and ACCEPT request submission. It recorded a genuine deterministic technical evaluation on the existing run whose request was “Reply with the word OK.” and whose output was “OK.” The outcome remains **INCONCLUSIVE**, not fabricated successful evidence. Economics reports 1/4 evaluated, 25% coverage, zero proven successes. ELI/Improve shows the same real run and evaluation. Screenshots inspected; no page errors.

No human rating was invented. Live feedback-trigger success, API authenticated summary read-back and a genuine target-linked canary remain **UNTESTED**. Those require a real user rating and the remaining approved execution prerequisites. Build 09 full acceptance and recovery remain HOLD; Build 10 not started.