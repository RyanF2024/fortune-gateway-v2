# Build 08 — ELI advisory foundation and acceptance report

Date: 2026-10-27. **Advisory implementation delivered; full Build 08 validation and operational acceptance remain CONDITIONAL/BLOCKED.** No production optimisation or paid experiment was run. Build 09 was not started.

## Delivered scope and data flow

Signed-in member → on-demand authenticated analysis → latest 100 canonical tasks in 30 days → at most 500 attempts/evaluations → deterministic exact recorded-input grouping → advisory evidence in Improve. RLS supplies at most 20 actor-private Context inspection summaries and 50 ELI candidates; no source IDs, source bodies, input text or generic Context evidence is returned by ELI.

Developer+ candidate recording re-reads canonical evidence and baseline version, derives risk/scope/references server-side, and stores an immutable v1 envelope on improvement_candidates. The executable proposal is an exact copy of the baseline, status PROPOSED, validation INCONCLUSIVE, risk HIGH, production_application=false. Concurrent duplicate detections use a unique hash over group and task IDs. Evidence truncation blocks recording. A changed population creates a distinct evidence snapshot, not an update to previous results.

Repetition is demonstrated **only at recorded-input level**. Material effective options, semantics, intentional repetition, side effects and safe invalidation remain unproven. No repeated call is labelled removable or confirmed waste; no cache is enabled. Groups without a recorded agent version cannot enter the existing agent-based candidate lifecycle.

The pure comparison helper checks unchanged rubric identities, comparable populations, required outcome/safety/reliability results and complete measured cost/overhead before reporting net benefit. It is a contract guard, not a new scoring/approval engine. It is tested with explicit unit fixtures but **not connected to a fabricated paired-evaluation source**. Existing production evidence cannot yet supply that contract, so the operator view reports net savings Unknown and incremental overhead Unmeasured.

## Files, schema and reuse

- Added lib/eli/evidence.ts, evidence.test.ts, eli.functions.ts and components/gateway/EliPanel.tsx.
- Extended app.improve.tsx with ELI outside the version-dependent section, including app-specific metadata; index route already has unique title/description/social metadata and was inspected without changes.
- Extended improve.functions.ts with fail-closed ELI guards on experiment start/step/evaluation, human decision and version save. Generic CandidatesPanel excludes ELI envelopes so replay controls cannot accidentally appear for advisory candidates.
- Applied 0072_eli_advisory_candidate_contract: nullable metadata, unique detection identity, immutable same-tenant/task/version guard, unchanged proposal enforcement, database rejection of executable ELI states and replay linkage. Added ACCEPTED/REJECTED to the existing status constraint to match current non-ELI evaluation writes. No existing status or row removed.
- Applied 0073_eli_candidate_audit: minimal canonical write_audit entry on actual ELI candidate write. No fake execution events or task/attempt creation.
- Reused ai_tasks, ai_executions, outcome_evaluations, context_assemblies, improvement_candidates, existing governance, audit and costPerSuccess. No new table, router, rubric store, public API or background processing.
- Updated architecture, prerequisite inventory and roadmap. Generated database types refreshed by migration tools. Live catalog confirmed new column, constraint and all three ELI triggers.

## Controls and security

- analyseEli verifies membership using the authenticated-accessible helper; reads use the authenticated RLS client. recordEliCandidate verifies Developer+ before privileged insertion, and resolves the immutable baseline using RLS. Client input is only org plus exact detection key; no trusted costs, risk, references, approval or activation are accepted.
- Generic IMPROVE guards and database triggers independently block ELI replay/version promotion. There is no ELI experiment or production application path; no production flag can enable one. No new flag is required for an unavailable operation. Existing Execution Fabric/ACCEPT/ASSURE/rollback controls remain untouched.
- Existing member-read-only grants are preserved; anon/authenticated candidate writes revoked. Context reads remain actor-private. Full hostile role/tenant database-session verification remains UNTESTED.
- No raw input returned/stored by ELI candidate metadata. Input grouping occurs transiently within authenticated analysis; hashes are detection identities, not disclosure-safe proof of source secrecy or equal effective requests.
- Candidate creation auditing is transactional through the database trigger. Ordinary event persistence remains diagnostic; no exactly-once, tamper-proof or complete trace claim is made.

## Evidence obtained

- Before implementation: **149 tests passed in 11 files**.
- After implementation: **169 tests passed in 12 files**, including 20 ELI tests and every existing Context/Fabric/trace/outcome/onboarding test. Includes exact-vs-similar repetition, tenant/app/version scope, tool exclusion, 100-task bound, unchanged rubrics, comparability, unknown quality/overhead/cost, configured-rate exclusion, safety/reliability regressions, net-loss rejection and production unavailable.
- Harness latest observed **build OK, 09:37:48 UTC**. No manual build/typecheck run.
- Signed-in Playwright at /app/improve: Analyse evidence returned **4 real existing runs, 4 attempts, 0 evaluations**, no exact repeat group, no ELI candidate, and two accessible prior Context inspections. Screenshot inspected: savings Unknown, overhead Unmeasured, advisory-only/production-unavailable visible. No browser page errors. No inference or production action performed.
- Database read confirms **0 agent-linked tasks and 0 agent versions**. Real-evidence candidate creation and reload **cannot be exercised** without a legitimate baseline/repeated workload. No synthetic production tasks, fake outcomes or savings were seeded to hide this blocker.
- Prior-build operational gaps from docs/build08-prerequisites.md remain outstanding. Old Phase 1 report holds are historical snapshots; current source/catalog confirms trace/outcome implementation, not independent live acceptance.

## Complete mandatory checklist

PASS is limited to named evidence; source/catalog checks do not establish live dispatch or hostile-session behaviour.

| ID | Result | Evidence / limitation |
|---|---|---|
| A1 | PASS | Current source, reports, catalog and 149 baseline tests inspected. |
| A2 | PASS | Precise prerequisite gaps documented. |
| A3 | PASS | Existing tasks/attempts/events/decisions retained; no parallel ledger. |
| A4 | PASS | Canonical Context/Outcome/Economics/IMPROVE reused; release authorities unchanged. |
| A5 | PASS | No duplicate subsystem. |
| A6 | PASS | One nullable envelope, guards/audit/index and compatible status extension only. |
| B1 | PASS | Unit tests demonstrate exact recorded-input repetition; not removable-waste proof. |
| B2 | PASS | Server reads canonical bounded evidence; no LLM detection. |
| B3 | UNTESTED | Scope/reference guard present; real candidate write/read-back blocked by absent workload/version. |
| B4 | PASS | v1 type HIGH risk, PROPOSED/INCONCLUSIVE with no executable state. |
| B5 | PASS | Signed-in missing quality/savings and no-repeat evidence visible. |
| B6 | PASS | Helper tests, server guards, database states and no application path. |
| C1 | PASS | No Context mutation or prompt rewrite; existing mandatory-source assembly tests pass. |
| C2 | UNTESTED | Actor-private RLS catalog and signed-in own reads confirmed; full tenant/actor matrix not exercised. |
| C3 | PASS | Existing Context checks unchanged and unit suite rerun; live races/retention not passed. |
| C4 | PASS | Inspection explicitly not supplied; actual tokens unknown. |
| C5 | PASS | Existing Context evidence/decisions retained; no new reduction. |
| C6 | NOT APPLICABLE | No Context cache or ELI result reuse. Existing cache untouched. |
| C7 | PASS | No Context policy/authority mutation path. |
| D1 | NOT APPLICABLE | No result reuse implemented. |
| D2 | PASS | Tool records excluded; no execution/request deduplication performed. |
| D3 | PASS | Runtime retry/fallback code unchanged; existing policy tests pass. |
| D4 | PASS | No removal/application operation exists. |
| D5 | NOT APPLICABLE | No execution strategy comparison. |
| D6 | PASS | No adapters, providers or tool execution called by ELI. |
| E1 | BLOCKED | Task-specific paired criteria unavailable; no optimisation validated. |
| E2 | BLOCKED | No legitimate baseline/candidate comparison source; pure guard rejects mismatches. |
| E3 | UNTESTED | Existing available suites rerun; no ELI candidate-specific ASSURE evaluation. |
| E4 | PASS | Missing outcome/criteria tests return INCONCLUSIVE. |
| E5 | PASS | Safety/reliability failure tests block benefit; ELI rollout unavailable. |
| E6 | PASS | Rubric equality required; immutable ELI snapshot and no rubric writes. |
| E7 | PASS | Lower cost with unknown outcome cannot pass. |
| F1 | PASS | Existing task attribution and costPerSuccess reused. |
| F2 | PASS | Configured-rate attribution labelled; measured-benefit guard rejects rate estimates. |
| F3 | BLOCKED | Incremental total overhead unmeasured; disclosed, not zeroed. |
| F4 | PASS | Helper requires comparable measured costs/overhead; UI claims no net savings. |
| F5 | PASS | Existing outcome denominator/coverage tests pass; group reports successes/population. |
| F6 | PASS | Invalid/missing cost tests and explicit unknown states. |
| F7 | PASS | Net-loss and nonpositive-benefit tests block optimisation success. |
| G1 | PASS | No ELI release path; ACCEPT retained. |
| G2 | PASS | No ELI release path; ASSURE retained. |
| G3 | PASS | Existing candidates/audit reused; generic flow isolated by guards. |
| G4 | UNTESTED | Catalog RLS/grants and own signed-in analysis checked; adversarial role/tenant sessions not tested. |
| G5 | PASS | Only detection key/scope accepted; server-derived envelope, database immutable bounds. Live forgery tests untested. |
| G6 | UNTESTED | Transactional canonical audit trigger installed; actual creation audit not exercised. |
| G7 | PASS | Privileged import inside role-checked handler; no approval/activation inputs. |
| H1 | PASS | No new production-changing implementation; always unavailable. |
| H2 | NOT APPLICABLE | No production/experiment flag-controlled path exists; no client gate relied on. |
| H3 | PASS | Contract helper grants no authority; database blocks promotion. |
| H4 | PASS | ELI replay denied in server and database; no experiment initiated. |
| H5 | NOT APPLICABLE | No ELI production activation supported. |
| H6 | NOT APPLICABLE | No effective behaviour change to roll back; existing rollout controls unchanged. |
| H7 | PASS | No in-flight application or irreversible ELI side effects. |
| I1 | UNTESTED | Runtime endpoints untouched; fresh real generate/stream regression not performed. |
| I2 | UNTESTED | All existing 149 tests pass; no comprehensive billing/live governance suite exists. |
| I3 | PASS | No inference or runtime hook introduced. |
| I4 | PASS | 100 tasks, 500 attempts/evaluations, 20 Context summaries, 50 candidates; no experiments. |
| I5 | PASS | On-demand 30-day bounded query; no background job or historical scan. |
| I6 | UNTESTED | Signed-in Improve checked; broader unrelated APIs not re-exercised. |
| I7 | PASS | No payments, scheduler, spend fixes, redesign or unrelated upgrades. |
| J1 | PASS | Architecture/prerequisites/data flow documented. |
| J2 | PASS | Advisory envelope and comparison/net-benefit requirements documented. |
| J3 | PASS | No production/experiment path; existing authorities and blockers explicit. |
| J4 | PASS | 169 test results and signed-in evidence recorded accurately. |
| J5 | PASS | Missing workload/version, rubric, overhead and operational gaps explicit. |
| J6 | PASS | No production readiness, safe-removal or realised-savings claim. |
| J7 | PASS | Stopped after Build 08 scope; no Build 09 work. |

## Remaining blockers and next step

The advisory foundation is usable for inspection, but **Build 08 cannot be called fully accepted**: real candidate/audit read-back requires legitimate repeated agent-version runs; outcome-preserving validation requires authorised task-specific comparable criteria plus independent safety/reliability evidence; realised benefit requires measured incremental overhead and comparable measured costs. Those cannot be supplied by inventing production data or running unauthorised inference.

Next: establish a real dedicated baseline agent/version and lawful repeated workload through existing governance; review and authorise task-specific evidence contracts before any replay or executable optimiser. Verify real candidate read-back, tenant/role denial and audit persistence. Production Context integration/cache/strategy changes and paid experiments remain separate deliberate changes, not implicit follow-on work.