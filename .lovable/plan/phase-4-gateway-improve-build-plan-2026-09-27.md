# Phase 4 — GATEWAY//IMPROVE build plan

## What we're building

The brief turns Gateway into a controlled improvement loop:

```text
experience -> diagnosis -> candidate -> experiment (replay) -> evaluation
  -> acceptance (policy + human) -> version -> deployment (shadow/canary) -> observation -> experience
```

The core rule applies throughout: an agent may **propose** a change, but only fixed rules, the evaluators and a human decide whether it ships. Improvements can touch only a small allowlist: prompts, context, model, provider, routing, cache, tool selection and agent settings. Sign-in, permissions, billing, credentials, security, the database, audit history and approval rules stay outside its reach. The target autonomy is L1 (required), with L2/L3 limited. L4 is canary-only and L5 is not built.

## One missing piece to add first

Today an agent has a contract, but nothing about how it behaves is versioned. There is no stored instruction prompt, model or settings that the Gateway applies at run time. Improve needs something to improve, so step 1 adds **agent versions**, and the Gateway runs whichever version is live.

## Build in 5 steps (each shippable and testable)

**Step 1 — Versions and "Why did it change?" foundation**
- Agent versions that can't be edited once saved: instruction prompt, model, thinking level, cache and tool settings, a parent version and change notes.
- When a request names an agent, the Gateway applies that agent's live version and records the version number on the run.
- Versions page per agent, with a side-by-side diff between versions and one-click rollback (admins).
- Improve page switches from sample data to real data, with empty states.

**Step 2 — Experience and diagnosis (rules only, no AI deciding)**
- Experience records are built automatically from runs, failures, waste, budget alerts and new user feedback. There's a thumbs up/down and a corrected answer through a feedback API and the run page. Each record keeps where it came from and when.
- The diagnosis engine uses fixed rules: failure clusters, high cost per success, excess context, slow model, repeated requests and low feedback scores. Each diagnosis can hold several hypotheses, each backed by evidence.
- An Experiences page and a Diagnoses page.

**Step 3 — Candidates and replay experiments**
- Candidates come from a diagnosis. They're either built from templates (for example switch model, trim context, turn on cache) or AI-drafted, which only works for prompt rewrites and is always marked "proposed by AI".
- Screening runs before anything is tested: is the change on the allowlist, how risky is it, is there enough budget, and does it depend on other changes.
- A replay dataset is a frozen set of past runs. Protected datasets can't be edited or viewed by the candidate's author.
- A replay experiment runs the current version and the candidate on the same inputs with the same limits. It records cost, speed and outputs, and has a spending cap. It runs in steps so it doesn't hit time limits.

**Step 4 — Evaluation and acceptance**
- Evaluators check a run in three ways: fixed rule checks (format, required fields, length, JSON), comparison against reference answers, and regression checks. An AI grader is optional, never the only judge, and never grades its own model's output.
- Scores cover quality, cost, speed and failure rate, with hard gates (must pass) and soft gates (trade-offs). The result is ACCEPT, REJECT or INCONCLUSIVE.
- The acceptance policy is set per agent and admins edit it. Accepting creates a new version, and a human must approve it when the agent's autonomy level or contract requires that.
- Candidate workbench, Experiments and Evaluations pages.

**Step 5 — Safe deployment and the control room**
- Shadow mode runs the new version silently next to the live one. Canary mode sends it a share of traffic (for example 5%, then 25%, then 100%). The share is decided the same way every time from the request id, not at random.
- It rolls back automatically if quality, failures, cost or speed break the policy after release. A failed deployment becomes a new experience record.
- A Lineage graph traces each version back to the evidence behind it. An Improvement Control Room shows active improvements, and KPIs cover accept rate, quality gained, money saved, rollbacks and improvement ROI.
- Economics gets a "savings delivered by improvements" line.

## Deferred (research / later)
Deferred for now: cross-application and platform-wide transfer, strategy selection (L2 choosing which kind of fix to try), automatic experience gathering (L3), the external product adapters (NewsOps, TowOps, Expertise, Opportunity) and L5 recursive meta-improvement. These are only worth building once steps 1–5 produce real accept and reject history.

## Technical details
- New tables (with `organization_id`, member read, service-role/RPC writes, audited): `agent_versions`, `improvement_experiences`, `diagnoses`, `hypotheses`, `candidates`, `replay_datasets` + `replay_items`, `experiments` + `experiment_runs`, `evaluators`, `evaluations`, `acceptance_policies`, `acceptance_decisions`, `version_deployments`.
- **No direct status changes:** every change from one stage to the next goes through a security-definer RPC that checks the order, role and policy, for example `screen_candidate`, `decide_acceptance`, `promote_deployment` and `rollback_deployment`. Status columns have no client update permission. Version and evaluation rows can't be changed afterwards, enforced by the same kind of trigger as `execution_events`.
- **Runtime:** `generate.server.ts` resolves the agent's active or canary version (canary chosen by hashing the request id) and prepends the version's system prompt. `version_id` is saved on `ai_tasks.metadata`.
- **Replay runner:** an ADMIN-gated server function processes experiment items in batches (resumable, with a cost cap) using the existing adapters. It's tagged `metadata.replay` so it's left out of customer invoices and Economics.
- Diagnosis rules and screening are pure functions in `src/lib/improve/*.ts`, reusing `economics.ts`. AI drafting uses the managed model through the existing adapter.
- UI: an Improve section under `/app/improve/*` with sub-routes Overview, Experiences, Diagnoses, Candidates, Experiments, Evaluations, Versions, Deployments, Lineage and Policies. Sample lineage data is removed from `gateway-data.ts`.
- API: `/api/public/v1/feedback` (API key) and `/api/public/v1/improve/*` read endpoints.
- AGENTS.md gets one rule per structural decision. roadmap.md tracks steps 1–5.
