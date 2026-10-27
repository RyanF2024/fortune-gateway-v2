# Changelog

All notable changes to FORTUNE//GATEWAY. Detailed reports live in `docs/`.

## Baseline traffic seeding (2026-10-27)
- Hybrid Canary v3 created, ASSURE-approved (A1), ACCEPT-approved via new MEDIUM-risk rule `baseline-full-v1` (v2: no replay evidence required for first versions), and activated with a go-live permit.
- 25 production-shaped tasks run through the live runtime API, all COMPLETED with `agent_version_id` recorded — real evidence for ASSURE, ACCEPT, ELI, Replay, Economics and Governance views.
- Fix: ACCEPT evaluation/approval read `organization_members.status = 'ACTIVE'` but the value is lowercase `'active'` — every request was rejected as "requester no longer has developer rights".
- Fix: run evidence report was blocked as INVALID_SPEC because the ASSURE decision timestamp kept Postgres offset format; normalised to ISO 8601.

## Build 12 — Advanced Governance & Assurance
- Read-only decision-evidence reconstruction on run detail (`reconstructDecision`): request, policy version, agent version, permit and ASSURE validity at run time, attempts vs routing decision, contradictions and later changes.
- Governance overview (pending approvals, failed runs, failed ASSURE checks, rule changes) and permitted-runs view with rule versions recorded at run time.
- Automatic rule-change monitoring: append-only `governance_alerts` via trigger on `audit_events`.
- "Before you save" rule-change impact preview shared with the trigger's linkage rules.

## Build 11 — Cross-Runtime IMPROVE
- Candidates derived from ELI recommendations; replay limited to the exact baseline version.
- Pre-send worst-case spend reservation, single-send claims, hard 8,000 output-token cap (cut-off = failed send).
- Blind human PASS/FAIL fulfilment review with proposer/starter exclusion; advisory recommendation (`authorises: false`).

## Build 10 — Experience Fabric
- Contract-validated run evidence reports, decision matrices and metric grids with trusted renderers.
- Governed actions: run-bound ASSURE check and ACCEPT review submission.
- Model evaluation grid, spec staleness fingerprints (C6), screen-reader cell announcements (F7).

## Builds 01–09 — V3 Fabric foundations
- Intelligence Fabric registry, execution targets, shadow strategies, controlled dispatch and cutover (off by default, exposure reserved under row lock).
- Governed Context Fabric (metadata-only), database-ordered trace events, append-only outcome evaluations, ELI advisory evidence, hybrid safety and single-attempt claims.

## V2 — Core platform
- Tenancy, roles, audit, registries, API keys, billing foundation and onboarding.
- Runtime: routing, retries/fallbacks, BYOK adapters, tools, cache, rate limits, metering, alerts.
- Economics: spend, waste, budgets, invoices, plan fees, Economics API.
- Improve: agent versions, candidates, replay, evaluators, rollouts, shadow runs.
- ASSURE and ACCEPT governance pillars; workspace redesign; Playbooks.
