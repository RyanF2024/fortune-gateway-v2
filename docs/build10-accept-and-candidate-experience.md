# Build 10 — ACCEPT action and Improve candidate experience

## Delivered

- Registered `accept.submit_review_request@1`: strict taskId-only authenticated command, DEVELOPER+, exact recorded agent version, confirmation dialog, canonical request status/link and query refresh.
- Atomic SECURITY INVOKER database submission uses caller RLS, a per-task advisory lock and a unique source-task index. Retries return the same canonical request, including closed requests; they do not resubmit or reopen it.
- New submissions require an explicit exact-version ASSURE APPROVE, known non-protected risk, active compatible policy, required assurance level, fresh evidence and non-frozen shadow-compatible agent limits. Scope is AGENT_CONFIGURATION / SHADOW / 0% traffic. Canonical request guards and audit triggers remain in force.
- No engine evaluation, vote, permit issuance, activation, inference, billing change or production switch change occurs through the action.
- Improve candidate expansion includes the trusted decision matrix and paired replay metric grids. Baseline identity comes from `base_version_id`, not the current live version. Exact baseline/candidate ASSURE verdicts, paired technical completion and recorded exact-experiment evaluation remain distinct from required outcome preservation and current release eligibility.
- Read-only bounded member-scoped evidence queries do not fetch prompts, answers, credentials or dispatch internals. Missing/partial/duplicate pairs remain inconclusive; failed-attempt default costs and null latency are never displayed as measured zero.

## Verification and gaps

- Signed-in real run: ACCEPT action is disabled with the genuine missing recorded-version reason; authenticated canonical RPC refuses with the same reason. No page errors. Schema and source uniqueness confirmed in the live catalog.
- Signed-in Improve page: existing versions and empty candidate state render normally, with no page errors.
- Successful ACCEPT submission/persist/reload is BLOCKED: there are no genuine version-linked runs and no active ACCEPT policies. No task metadata, approvals or policies were fabricated.
- Candidate expansion against a genuine candidate is NOT TESTED: no executable candidates exist. Builder logic and trusted renderers are tested, but empty-state browser verification is not claimed as a complete comparison workflow.
- A full assistive-technology pass and live concurrent submission checks remain unverified. The ACCEPT dialog uses the existing accessible alert-dialog controls.

## Boundaries

This completes implementation of these two requested slices, not all Build 10. Required outcome preservation and current release eligibility remain UNKNOWN in candidate display until independently verified canonical evidence is provided through separately governed paths.