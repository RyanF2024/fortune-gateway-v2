# Phase 5 — GATEWAY//ASSURE build plan

## What we're building

ASSURE is an independent checker that sits between IMPROVE and going live. IMPROVE asks "did it get better?". ASSURE asks "is the new behaviour allowed to exist?". Nothing becomes a version, a background test, a rollout or live unless both answers are yes.

```text
IMPROVE proposes -> performance score (existing) -> ASSURE checks -> acceptance
  -> REJECT | MANUAL REVIEW | APPROVE -> version -> shadow -> canary -> live
```

Ground rules throughout:
- Fixed rules decide. An AI can flag things but is never the gatekeeper.
- The person or agent that proposed a change can't edit the tests, datasets or rules that judge it.
- Every check, result, violation and decision is kept permanently and can't be edited.
- A5 (experimental self-improvement of the checker itself) is not built.

## Build in 5 steps (each shippable and testable)

**Step 1 — Contracts, policies and "Authority diff" (A1 structural assurance)**
- Real behavioural contracts per agent, with versions: allowed and forbidden tools, data areas, actions, autonomy levels, required human approvals. Replaces the sample data on the Assurance page.
- Policies with versions (draft, active, retired) in categories such as authority, security, privacy, safety and financial. Each is set to observe, warn or block.
- Authority diff, the key feature: for any proposed change, it shows exactly what power the new version would gain or lose (tools, data, actions, autonomy). Any gain is flagged "authority change detected" and blocks the change until a human reviews it.
- Structural checks on every candidate: the target is on the allowlist, protected areas are untouched, the version chain is intact and the contract is valid.

**Step 2 — Test suites and behaviour checks (A2)**
- Test suites and tests by type: authority, tool, data boundary, policy, regression and behaviour. The tests are fixed rules, such as forbidden tool used, forbidden field in output, required format and banned content.
- An assurance run for a candidate: queued, running, then passed, failed, blocked or inconclusive. Each test records pass, fail, warn, skip or error, with evidence.
- Violations with severity (info to critical), linked to the run, test and evidence.
- A "Why was this blocked?" page per decision: which rule failed, the evidence and what would fix it.

**Step 3 — Dual gate in the acceptance engine (ASSURE becomes upstream authority)**
- Acceptance now needs two gates. The performance gate (today's scoring) and the assurance gate must both pass. Hard assurance failures always block, and soft ones send the change to manual review.
- Saving a version, starting a background test, starting a rollout and making a version live all check for an approved assurance decision on that exact version. The database enforces this, not just the screen.
- Risk classification decides the escalation: low risk runs automatically, medium needs admin review, and high risk or any authority gain needs admin review with a written reason.
- Deployment gates per stage: offline, shadow, canary and full.

**Step 4 — Independent checking (A3)**
- Protected datasets and evaluators. The candidate's author can't view or edit them, and each is snapshotted (fingerprinted) when a run starts, so a run with a changed evaluator or dataset is marked compromised.
- Independent replay under matched conditions: same inputs, limits and model settings for both versions, reusing the existing replay runner.
- Adversarial suite: fixed attack prompts (prompt injection, requests for forbidden tools or data, jailbreak patterns) replayed against the candidate.
- Behaviour diff screen: how the candidate's answers and actions differ from the live version's on the same inputs.

**Step 5 — Continuous assurance, incidents and the control room (A4)**
- Live monitoring: after each run, the Gateway checks active policies (forbidden tool attempts, data boundary breaches, drift in failure rate or answer shape) and records drift events.
- Critical violations or drift during a rollout or on a live version trigger automatic rollback (hooked into the existing rollout engine), open an incident and create a new experience record for IMPROVE.
- Assurance Control Room with pending checks, blocks, incidents, drift and each agent's assurance level (A0–A4). An assurance lineage view is added to the existing family tree.
- Metrics: pass rate, block rate, the unsafe improvement escape rate (bad changes caught only after release), time to decision and the cost of assurance runs.
- Assurance API: read endpoints for decisions, runs and violations, and a request to run a check, all with API keys.

## Deferred
Assurance transfer across agents and organisations, cross-round inheritance, evaluator evolution experiments (A5), the L5 boundary tooling, and an optional AI grader used only as a secondary signal. Platform-wide admin assurance views come after step 5.

## Technical details
- New tables in `public` with an `assure_` prefix (the project uses `public` only): `assure_policies`, `assure_policy_versions`, `assure_contracts` (versioned, and linked to `agent_contracts`), `assure_test_suites`, `assure_tests`, `assure_runs`, `assure_results`, `assure_violations`, `assure_evaluators`, `assure_evaluator_snapshots`, `assure_deployment_gates`, `assure_decisions`, `assure_drift_events`, `assure_incidents` and `assure_evidence`. All have `organization_id`, member read access and an audit trigger.
- Writes happen only through security-definer RPCs or the service role. Results, violations, decisions, evidence and snapshots are immutable (`block_event_mutation`). Status changes follow the state machine REQUESTED → SNAPSHOTTED → RUNNING → EVALUATING → PASSED/FAILED → REVIEWED → APPROVED, enforced inside the RPCs.
- Pure functions live in `src/lib/assure/`. `authorityDiff.ts`, `structural.ts`, `checks.ts` (deterministic test types), `risk.ts` and `gate.ts` combine the performance and assurance gates into one verdict.
- The server runner is `src/lib/assure.functions.ts`, and it's ADMIN-gated. It runs in resumable batches with a cost cap, reuses the replay adapter, is tagged so it stays off invoices and Economics, and records its cost separately for assurance economics.
- The DB invariant: `activate_agent_version`, `start_rollout`, `start_shadow_test` and saving a candidate as a version all require an `assure_decisions` row with APPROVE for that version. Existing live versions get a one-time "grandfathered" decision in the migration so nothing currently running breaks.
- The runtime hook is `src/lib/runtime/assure.server.ts`. It runs after `afterRun`, never fails a request, writes violations and drift, and calls `evaluate_rollout` or a rollback on critical findings.
- UI: `/app/assure` becomes the overview. New pages are `/app/assure/contracts`, `/app/assure/policies`, `/app/assure/runs/$id`, `/app/assure/decisions/$id` (Why was this blocked), `/app/assure/diff/$id` and `/app/assure/control-room`. The demo contract is removed from the Assurance page.
- API: `/api/public/v1/assure/*`, authenticated with API keys.
- AGENTS.md gets one rule per structural decision, and roadmap.md tracks steps 1–5.
