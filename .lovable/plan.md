# Build 04 — Controlled Execution Fabric Cutover

## Starting point
- Build 03 was signed off by the owner on 2026-10-26 with known gaps accepted: no real local-machine run, no automated tests for the sending step, and only limited re-tests of the existing sending path. These go in the final report as NOT TESTED, not PASS.
- What gets reused: the place where requests already hand off to the new sending path, the existing rules, approved machines, safety approvals, go-live permits, spending holds, run records, routing records and audit trail. No second task, routing, tracing or billing system.
- The new step only adds checks on top of what exists. The new path still needs all four Build 03 safety switches. Shadow mode still never sends anything.

## What will be built
1. **Rollout records.** Each rollout covers one organisation and one application, plus an optional agent. It has a state (DISABLED, SHADOW, CANARY, EXPANDED, PAUSED, ROLLED_BACK) and a list of allowed targets. It also stores a traffic percentage, caps on attempts and spend, an observation window, minimum evidence, and safety limits for failure rate, fallback rate, slow replies and cost. The default limits are cautious suggestions, not proven values.
2. **A new top-level server switch, `EXECUTION_FABRIC_CUTOVER`, off by default.** Even with the switch on, a request only goes the new way when its scope has a rollout in CANARY or EXPANDED, the request falls inside the traffic percentage, and the caps haven't been reached. Nothing the caller sends can force it.
3. **Stable traffic split.** Each request gets a fixed bucket from a hash of the organisation, rollout and request subject (the agent, plus a caller-supplied ID or trace ID). The same subject always lands in the same bucket.
4. **Admission check at the existing hand-off point.** Requests outside the rollout stay on today's path. If a rule requires local only, the request is never quietly sent to the cloud instead; it fails safely. Before each attempt, the database atomically reserves one attempt and the expected spend against the caps. Each request records which rollout and rollout version decided it.
5. **Shadow comparisons.** These run the same choice logic without sending anything. They're marked as shadow in the routing record, so they're never counted as real runs or billed.
6. **Automatic safety pause.** After each run, fixed rules compare results with the rollout's limits. If a limit is broken, the rollout pauses and the reason and figures are recorded. A rollout never promotes itself.
7. **Admin actions:** start a canary, expand, pause, roll back and re-enable. Expanding needs ADMIN, enough evidence, and a fresh view of the evidence. All of these record who did what, and two admins acting at once can't leave a rollout in conflicting states. Rolling back keeps all history. Requests already running finish under the rules that admitted them.
8. **A Cutover tab on the Fabric page.** It shows the state and the next allowed action, with counts of attempted, succeeded, failed and timed-out requests and how often a backup was used. It shows response times when there are enough samples, cost split into actual, estimated and unknown, and spend against budget. It also shows a comparison with the existing path. Small or mismatched samples are labelled INSUFFICIENT EVIDENCE.
9. **Tests and report.** Automated tests cover the traffic split, admission, state changes, the evidence check before expanding, and the pause limits. The report covers the full A–J checklist marked PASS, FAIL, NOT TESTED or NOT APPLICABLE, plus written canary and rollback procedures.

## Not included
No switch that turns the new path on everywhere at once, no automatic switch-on after deployment, and no AI decisions. No changes to how streaming, tools or saved replies work. No Build 05.

## Technical details
- Migration `fabric_cutover`: table `fabric_rollouts` with org-consistency guard, versioning, member read and no direct client writes; audit trigger.
- Transitions go through security-definer RPCs: `fabric_rollout_transition` (row lock + expected version check) and service-role `fabric_rollout_admit` (atomic counters). Service-role `fabric_rollout_evaluate` handles the automatic pause.
- New additive routing fields: `routing_decisions.rollout_id`, `rollout_version` and `cutover_arm` (V2 | V3 | SHADOW).
- New `src/lib/fabric/cutover.ts`: pure `cohortBucket`, `admitCutover`, `canTransition`, `expansionGate`, `breachedThresholds`, `compareBaseline`.
- New `src/lib/fabric/cutover.server.ts`: database checks wired into the existing `planFabric` call in `generate.server.ts`.
- New `src/lib/fabric/cutover.functions.ts`: ADMIN server functions.
- Cutover tab in `app.fabric.tsx`.
- Tests: `src/lib/fabric/cutover.test.ts`, plus re-running the existing 48 tests.
