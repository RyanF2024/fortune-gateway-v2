<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules

- Tenant boundary is `organisations`; access is decided by `organization_members` via `is_org_member` / `has_org_role` SQL helpers — never by a frontend-supplied org id.
- Membership changes go only through security-definer RPCs (`add_org_member`, `set_member_role`, `remove_org_member`); the table has no client write grants, so role rules live in one place.
- `audit_events` is written only by triggers/`write_audit` (not executable by clients) — keeps the audit trail uneditable.
- Tenant type, billing mode, plan, status and platform fee are forced by the `organisations_guard` trigger; only platform admins can change them — no special-case FORTUNE code in the frontend.
- Platform admins (`user_roles.admin`) are auto-joined to the INTERNAL tenant as PLATFORM_OWNER.
- Provider secrets live only in `provider_credentials` (no client grants/policies), written via `set_provider_credential` RPC; `providers.key_ref` shows only the last 4 chars.
- Registry tables (applications, agents, agent_contracts, providers, models, gateways, deployments) use membership RLS: read = member, write = DEVELOPER+ (deployments OPERATOR+), with same-org checks on every foreign key; changes audited by `audit_row` trigger.
- New tables use `organization_id`; legacy providers/gateways/deployments keep `organisation_id` (not renamed to avoid breaking changes).
- API keys are generated and SHA-256 hashed inside the `create_api_key` RPC; only the prefix is stored readable and `key_hash` has no client column grant — the raw key exists only in the one-time creation response.
- Billing tables (`billing_*`) are client read-only (catalogue public, org rows for members); all writes are service-role only so future Stripe webhooks are the single writer. Plan suggestion is deterministic (`suggestPlan` in src/lib/plans.ts).
- Platform-wide admin reads go through security-definer RPCs (`admin_platform_counts`, `admin_list_organisations`) gated by `has_role(admin)`; they are read-only — no destructive admin controls in Phase 1.
- Onboarding state lives on `profiles` (onboarding_* columns), not localStorage. Sample data is created only via the `seed_sample_data` RPC (DEVELOPER+, idempotent via the sample slug).
- Command palette entity search uses the browser client so RLS scopes results; the Gateway Guide is deterministic per-route text.
- Runtime (`/api/public/v1/ai/*`) authenticates with `verify_api_key` and writes `ai_tasks`/`ai_executions`/`routing_decisions`/`execution_events`/`idempotency_keys` via service role only; clients get member read-only RLS — the runtime is the single writer of telemetry.
- `execution_events` is append-only (trigger blocks update/delete) — telemetry must never be rewritten.
- Routing is deterministic (explicit registered model, else the org's managed default from `ensure_managed_runtime`); models whose provider lacks an adapter fail with PROVIDER_NOT_CONNECTED rather than being silently swapped.
- Managed execution uses Lovable AI Gateway (`openai/gpt-6-astra`, Responses, streamed server-side) via `src/lib/runtime/gateway-adapter.server.ts`; provider output is normalized before reaching callers.
- Runtime reliability is deterministic: per model up to 1+`max_retries` attempts on retryable failures (429/5xx/timeouts, exponential backoff), then caller-listed `fallback_models` in order; credit/denial/invalid-request failures are terminal. Every attempt is its own `ai_executions` row.
- Rate limits are per API key (`api_keys.rate_limit_per_minute`, fixed 1-minute window via service-role `consume_rate_limit`) — keeps limits enforced in the database, not in worker memory.
- Cancellation is a status write (`/v1/ai/tasks/{id}/cancel`); the running request polls task status and aborts — workers share no memory.
- BYOK execution (OpenAI/Anthropic/Google) lives in `src/lib/runtime/byok-adapters.server.ts`; secrets are read only via service-role `get_provider_secret`, and provider health/model availability are written only by the ADMIN-gated `checkProviderHealth` server function (lists models, spends no tokens).
- Runtime pages read telemetry through the browser client (`src/lib/runtime-queries.ts`) so RLS scopes rows; aggregates are computed client-side over recent runs. The playground calls the public runtime API with a pasted key held in memory only.
- Tool authorisation is a pure deterministic function (`decideTool` in src/lib/runtime/tools.server.ts): contract-forbidden → denied, R3 or contract approval list → pending human approval (`decide_tool_execution`, ADMIN), R2 needs the agent contract's allowed list, R0/R1 allowed. The caller runs the tool; the Gateway only decides and records in `tool_executions`.
- Response cache is exact-match per org (`response_cache`, service-role only; key = app + model + input + options); a cache hit still creates a COMPLETED task with cost 0 and `metadata.cache_hit` so it shows in telemetry.
- Metering and alerts run after every run via service-role `record_usage` / `evaluate_runtime_alerts` (src/lib/runtime/metering.server.ts) and never fail a request; INTERNAL / 0%-fee orgs accrue $0 platform charges while provider cost is still recorded.
- Runtime code is split into src/lib/runtime/{common,cache,metering,tools,generate}.server.ts — shared auth/errors live in common.server.ts.
- Capability routing: requests may send `required_capabilities`; routing rejects explicit/fallback models lacking a tag (MODEL_CAPABILITY_MISSING, 422) and swaps the managed default for the first connected model that has them — deterministic registry check, no AI.
- Native tool calling on /v1/ai/generate|stream: request `tools` (registered slugs) + `tool_choice`; contract-DENIED tools are withheld from the model, each model tool call is recorded in `tool_executions` via `decideTool` and returned with allowed/pending; caller runs tools and replies with role "tool" messages. Managed model only for now (TOOLS_NOT_SUPPORTED otherwise); tool runs skip cache.
- Reasoning effort: `options.reasoning_effort` (low|medium|high|xhigh|max, default low) is sent only to the managed model; BYOK runs return a warning instead; effort is echoed in the response and EXECUTION_STARTED event, and is part of the cache key via options.
- Customer invoicing: `billing_plans.platform_fee_rate` drives org fee (guard resyncs on plan change, ENTERPRISE keeps negotiated rate); service-role `accrue_invoice` adds each run to one monthly DRAFT (`billing_invoice_lines`: SUBSCRIPTION, MANAGED_AI charged, BYOK_AI shown not charged, PLATFORM_FEE); INTERNAL orgs never invoiced; pg_cron `close_due_invoices` opens drafts on the 1st. New orgs get the managed model at $2.50/$10.00 per 1M.
- Tier routing policy lives on `billing_plans` (model_identifier, default_reasoning_effort, required_capabilities; tier model auto-registered per org on first use); runtime merges it with the request (caller effort overrides) — one source of truth for per-tier model behaviour.
- Customers change tier only via `choose_plan` RPC (ADMIN+, CUSTOMER orgs, FREE/BUILD/PRO/ASSURE, record-only, no payment); it sets a transaction flag the `organisations_guard` honours — the guard still blocks direct plan edits.
- Economics (src/lib/economics.ts) is pure client-side computation over RLS-scoped telemetry; waste (confirmed, with evidence) is kept separate from savings estimates (with confidence) — Economics diagnoses, never changes execution.
- Budgets (`budgets` table, org/app/agent, ADMIN write) are soft: service-role `evaluate_budget_alerts` raises BUDGET_THRESHOLD alerts at 70/85/100% after each run; nothing is blocked (no hard budget policy yet).
- Economics API (`/api/public/v1/economics/summary`) reuses the pure functions in src/lib/economics.ts via API-key auth; app-scoped keys see only their application — one calculation shared by UI and API.
- Agent versions (`agent_versions`) are immutable (block_event_mutation trigger); `agents.active_version_id` changes only via `activate_agent_version` (ADMIN, guarded by agents_version_guard) — the runtime applies the live version's prompt/model/effort/cache as defaults, caller values win; version id is stored on ai_tasks.metadata.
- Run feedback lives in immutable `run_feedback` (members insert own USER rows via RLS; API rows via service role in POST /api/public/v1/feedback); experiences and diagnoses are computed client-side by pure rules in src/lib/improve/diagnose.ts — no stored diagnosis rows until candidates need them.
- Improve candidates/replay: `improvement_candidates`, `replay_experiments`, `replay_runs` are member-read, service-role write via server functions in src/lib/improve.functions.ts (DEVELOPER proposes, ADMIN runs replays); screening is the pure `screenCandidate` in src/lib/improve/screen.ts run server-side; replays call the managed adapter directly and never write ai_tasks, so they stay off invoices and Economics.

- Improve acceptance: `acceptance_policies` (per agent, ADMIN write via RLS) + immutable `acceptance_decisions` (EVALUATION by pure `evaluateReplay` in src/lib/improve/evaluate.ts, HUMAN by ADMIN, service-role insert); saving a candidate as a version requires latest ACCEPT and, if policy says so, human APPROVED — rules decide, not the proposer.
- Gradual rollout: `version_rollouts` (member read, RPC-only writes: `start_rollout`/`cancel_rollout` ADMIN); runtime buckets requests by trace-id hash into canary/baseline arms (tagged on ai_tasks.metadata), and service-role `evaluate_rollout` after each run advances, promotes or rolls back using the agent's acceptance policy — rules decide, never a person or model mid-rollout.
- Shadow tests run in parallel with the live call (startShadow in shadow.server.ts, skipped for tool requests and canary arms) and are recorded after the reply is built; control room / lineage / results pages read via the browser client (src/lib/improve/control-queries.ts) so RLS scopes rows.
- ASSURE decisions live in immutable `assure_decisions` (service-role insert after role checks in src/lib/assure.functions.ts); checks are the pure `assureCandidate` in src/lib/assure/checks.ts; policies are versioned rows whose status changes only via `set_assure_policy_status` (ADMIN). Only MANUAL_REVIEW can be decided by a human — BLOCK/REJECT can't be overridden.
- ASSURE A2 behaviour tests: `assure_test_suites`/`assure_tests` (ADMIN write via RLS, retire not delete); `assure_runs` run in 3-test steps via ADMIN server fns with a cost cap, results/violations immutable and service-role written; output checks and the combined verdict are pure (src/lib/assure/tests.ts). Test runs never write ai_tasks, so they stay off invoices and Economics.
- ASSURE dual gate is enforced in the database: `assure_version_approved()` must be true for a version to go live (agents_version_guard), start a rollout or a shadow test (BEFORE INSERT triggers); each passed gate is logged immutably in `assure_deployment_gates`. Versions predating ASSURE got GRANDFATHERED decisions; hand-made versions are checked via `assureVersion`.
