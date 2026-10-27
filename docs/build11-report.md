# Build 11 — Cross-Runtime IMPROVE: implementation report

## Summary
First governed slice on managed models only. IMPROVE can now derive an executable candidate from an advisory ELI recommendation, replay it against runs of the exact baseline version with pre-send spend reservation and single-send claims, record replay-bound outcome evidence, and show a deterministic advisory recommendation. Nothing promotes or deploys; the path stays draft version → ASSURE APPROVE → ACCEPT (SHADOW, 0%) → existing rollout.

## Prerequisites (gate)
See archived plan. Execution-target / local-node replay: **BLOCKED** (no isolated, exposure-bounded target replay; screen allowlist excludes targets). Managed cross-model replay: CONDITIONAL → addressed below.

## Changes
- Migrations `0080_build11_governed_cross_model_replay.sql`, `0081_build11_replay_claims_audit_arg.sql`: candidate `eli_source_candidate_id` + `criteria_version` (immutable, scope-checked, one derivation per ELI row; ELI row untouched); experiment `sample_scope`, `reserved_usd`, `unknown_exposure_usd`; `replay_send_claims` (unique per experiment/task/arm, audited); `replay_claim_send` / `replay_settle_send` (service-role only, row-locked; unknown cost keeps reservation as exposure); append-only `replay_outcome_evaluations` (member-read RLS).
- `src/lib/improve.functions.ts`: exact-baseline-version sampling; sequential claim → send → settle; technical outcome rows and explicit fulfilment NOT_EVALUATED; `deriveCandidateFromEli` (ADMIN); `getReplayRecommendation` (read-only).
- `src/lib/improve/recommend.ts` (+7 tests); `src/components/gateway/ReplayRecommendation.tsx` on the replay test page.

## Tests
Full suite 307/307 pass; preview build OK. Not run: live replay (billable, ADMIN-started), DB-level concurrency test of claims, RLS penetration test.

## Acceptance checklist
| Item | Status |
|---|---|
| Candidate from real evidence | INSUFFICIENT EVIDENCE — live DB has 0 ELI v2 recommendations and 0 version-linked runs |
| Exact baseline/proposed binding | PASS (schema + guard) |
| Deterministic qualification | PASS (existing screening reused) |
| Isolated replay, single send, pre-send reservation | UNTESTED live; code + DB functions in place |
| Outcome evaluation vs versioned objective | BLOCKED — fulfilment evaluator not built; recorded as NOT_EVALUATED, so verdict is Insufficient evidence |
| Separate quality/reliability/latency/cost | PASS (unit tests) |
| Recommendation never authorises | PASS (unit test, `authorises: false`) |
| ACCEPT/ASSURE preserved | PASS (unchanged paths) |
| Promotion end-to-end | BLOCKED — no active ACCEPT policy |
| Execution-target replay | BLOCKED |
| Automatic rollback from replay | Not built (out of scope) |

## Known limits
- Replay sends carry a hard provider-side `max_output_tokens` cap (8000, reasoning included) and the reservation prices exactly that cap; cut-off answers are recorded as failed sends (OUTPUT_CAP_REACHED) with real cost. Input tokens remain a character-based estimate.
- Legacy experiments (recent-runs sample) are always shown as Insufficient evidence.
- Existing fixed-rule evaluation/sign-off path is unchanged and is not ACCEPT authority.

## Manual steps
1. Record runs against a pinned agent version.
2. Define outcome criteria (ELI) and add a fulfilment evaluation step.
3. Create an active ACCEPT policy with two approvers.

Stop after Build 11; Build 12 not started.
