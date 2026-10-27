# Build 08 — ELI prerequisite inventory

Reviewed 2026-10-27 against the supplied Build 08 specification. This report is current source/catalog/test evidence, not production acceptance.

## Actual build inventory

| Build | State | Verified evidence and limits |
|---|---|---|
| 01 Intelligence Fabric | CONDITIONAL | Registry/API/UI implementation exists. Real machine operational acceptance remains untested. |
| 02 Execution Fabric | VERIFIED for shadow evaluation only | Six Build 02 tests and five release-gate tests pass; prior recorded live test is shadow-only. No inference/dispatch authority follows from a recommendation. |
| 03 Local dispatch | CONDITIONAL | Origin, policy and switch tests pass. Owner acceptance has known real-machine gaps. No fresh live sending verification. |
| 04 Cutover | CONDITIONAL; production BLOCKED | 31 cutover and 17 mocked orchestration tests pass. Report records canary blocked by ready-target/governance prerequisites. Acceptance is not activation. |
| 05 Context | CONDITIONAL | 31 assembly tests pass; previous signed-in metadata read-back documented. Production integration is hard-disabled; supplied=false, actual_tokens=null. Retention operation and full actor/tenant matrix remain untested. |
| 06 Trace | CONDITIONAL | Seven assessment tests pass. Current runtime refuses provider calls if attempt insertion fails, checks buffered event insertion errors, and records cancellation uncertainty. Live catalog confirms producer/schema_version and database sequencing trigger. Concurrency/cancellation/read-back remain untested. |
| 07 Outcomes | CONDITIONAL | Twelve classification/grouping tests pass. Live catalog confirms outcome table, scope/append-only/event triggers and developer-insert/member-read policies. Signed-in evaluation read-back and task-specific paired rubric evidence remain untested. |

The complete current suite was run: **149 tests passed in 11 files**. No inference, flag changes, schema changes, publishing or operational acceptance tests occurred during this inspection.

## Canonical contracts and reuse

- Tasks, decisions, attempts and events: reuse ai_tasks, routing_decisions, ai_executions and execution_events. Current event writes remain diagnostic, not transactional proof of complete delivery; checked failures are logged, not reconstructed or retried against providers.
- Context: reuse lib/context contracts, assembly and service. Stable source/content deduplication, permissions, provenance, budgets and mandatory-source protection already exist. Do not rebuild these or infer production token savings from inspection records.
- Outcomes: evaluation_runs is absent; outcome_evaluations is the actual versioned canonical outcome record. Technical completion or a general human rating is not an explicit task-class acceptance rubric.
- Economics: reuse recorded usage/cost and costPerSuccess, but cost_amount and replay cost are configured-rate attribution, not independently verified provider invoices. Unknown incremental detection/storage/validation overhead prevents verified net savings.
- IMPROVE: improvement_candidates, replay_experiments/replay_runs, immutable acceptance decisions and version/rollout controls exist. Candidate proposals support only system_prompt/model_identifier/reasoning_effort/cache_enabled. These do not safely represent an ELI evidence envelope or context-policy changes.
- Governance: ACCEPT and ASSURE remain release authorities. Existing replay word-overlap/format tests cannot be relabelled outcome-preserving validation.
- Access: live RLS shows member-readable IMPROVE candidates and actor-private Context assemblies/policies. Copying private Context evidence into member-visible candidates would widen access and is prohibited.

## Precise blockers and incompatibilities

1. **Production Context optimisation:** no context-delivery seam exists. Assembly/token estimates cannot establish production receipt, actual input-token reduction or savings. Do not integrate Context into generation in Build 08.
2. **Verified outcome preservation:** no applicable task-specific baseline/candidate rubric and policy-bound outcome-evidence contract is established by current replay checks. Missing required quality/safety/reliability evidence must remain INCONCLUSIVE.
3. **Safe cache reuse:** response_cache is exact-match organisation/app/model/input/options, not a permission/source/version/revocation-aware Context cache. Do not enable reuse from duplicate-looking inputs.
4. **Comparable economics:** current data has no universal comparable-workload identity, provider-actual cost confidence or complete optimisation overhead. No verified net-saving percentage can be populated from heuristics.
5. **Candidate compatibility:** existing screening rejects additional proposal fields; candidates require an agent and base version. Live status constraint does not contain ACCEPTED or REJECTED although current evaluation code attempts those values. A narrow additive lifecycle repair and separate ELI metadata contract need review before ELI uses this flow.
6. **Existing unsafe suggestion is not ELI evidence:** templatesFor can propose cutting instructions in half. ELI must not reuse that template or classify mandatory content as waste. It is not proof of context redundancy.
7. **Remaining operational gaps:** local dispatch, canary, genuine two-tenant access tests, trace concurrency and signed-in outcome read-back are not passed by the unit suite or owner acceptance.

## Safe continuation

Limit initial ELI to on-demand, bounded advisory analysis and versioned evidence-backed candidates in IMPROVE, with no runtime/cache/routing/production application path. Exact repeats can establish repeated processing, **not** that removal is safe or that expense is waste. Require explicit semantics/dependency and outcome evidence before validation. Reuse Context only through actor-private access; never disclose source IDs/content through generic candidates.

The smallest proposed schema change is a nullable versioned ELI metadata envelope on existing improvement_candidates plus a narrowly compatible correction of its lifecycle constraint. No new canonical table, scoring engine, approval mechanism or public endpoint is proposed. Existing functions must fail closed for ELI candidates that lack supported proposal semantics or independent outcome validation. Net-savings results remain unknown unless comparable costs and incremental overhead are known.

Full Build 08 acceptance is not established by this inventory. Proceed only within the scoped implementation plan; production context integration, caching, real inference experiments and production activation remain out of scope.