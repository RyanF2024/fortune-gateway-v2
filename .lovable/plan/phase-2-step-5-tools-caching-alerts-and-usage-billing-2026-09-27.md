# Phase 2 · Step 5 — Tools, caching, alerts and usage billing

## What you'll get

1. **Tool calls with risk levels** — a new `POST /v1/tools/execute` address. Tools are added per organisation and each has a risk level:
   - **R0 read-only** and **R1 low-risk write**: run straight away.
   - **R2 sensitive**: runs only if the agent's contract allows that tool.
   - **R3 irreversible**: never runs automatically. It is recorded as "needs human approval", and an admin approves or rejects it in the app.
   A tool the contract forbids is always refused. Every call is recorded with who called it, the result and how long it took. This is also where agent contracts start being enforced.
2. **Simple answer caching** — a request can ask to reuse an earlier answer. The Gateway then returns a saved answer for an identical request (same application, model and input) instead of calling the AI again. Cached answers expire after a set time, the default being 1 hour, and are never shared between organisations. Cache hits appear on the Runtime page with the time and money saved.
3. **Runtime alerts** — fixed rules check each organisation after every run and raise an alert when:
   - the failure rate goes above 10% over the last 50 runs
   - p95 speed goes above 20 seconds
   - a provider health check fails
   - today's spend goes past a limit you set
   Alerts show on the Control Tower and a new Alerts panel on the Runtime page, where you can acknowledge or resolve them. No AI decides whether to raise an alert.
4. **Usage billing** — every run, tool call and cache hit is counted against your plan's meters (requests, tokens, tool calls). The Billing page shows real usage for this month against what the plan includes, plus provider cost. No payments are taken yet.
5. **FORTUNE internal tracking** — the FORTUNE organisation is charged a $0 platform fee, while its actual provider cost and speed are still recorded in full. The Billing page shows "provider cost this month" and "platform fee: $0".
6. **Cleanup (as agreed)** — the large request-handling file is split into smaller parts (routing, execution, telemetry, cache, metering) before these features are added.

## What stays out

- No real payments or invoices; Stripe comes later.
- Tools are recorded and checked, but the Gateway doesn't call tool URLs itself. The caller runs the tool, and the Gateway authorises and records it. Hosted tool execution can come later.
- No email or Slack alert notifications yet. Alerts show in the app only.

## Technical details

- **Migration:**
  - `tools` (org, name, slug, risk_class R0–R3, description, input_schema jsonb, status) and `tool_executions` (org, task_id, agent_id, tool_id, api_key_id, decision ALLOWED/DENIED/PENDING_APPROVAL/APPROVED/REJECTED, reason, input/output jsonb, latency_ms, decided_by, decided_at).
  - `response_cache` (org, cache_key sha256 of app+model+normalized input, task_id, output, tokens, cost, expires_at, hit_count); service-role only, no client grants.
  - `runtime_alerts` (org, rule, severity, status OPEN/ACKNOWLEDGED/RESOLVED, details, first_seen, last_seen, dedupe by org+rule while open) and `alert_settings` (org, daily_spend_limit, thresholds).
  - Seed meters `tool_calls` and `tokens` next to the existing ones.
  - Grants on all of these, RLS (member read, ADMIN writes for tools/settings/alert status), audit_row triggers.
  - RPCs `decide_tool_execution` (ADMIN, R3 approvals, audited) and `set_alert_status` (OPERATOR+).
  - Service-role functions `record_usage(org, meter_key, qty, idem)`, which upserts meter events and monthly `billing_usage_records` and applies platform_fee_rate so INTERNAL ends up at 0, and `evaluate_runtime_alerts(org)`.
- **Code:**
  - Split `generate.server.ts` into `runtime/{auth,routing,execute,telemetry,cache,metering,alerts}.server.ts`.
  - New route `src/routes/api/public/v1/tools/execute.ts`, using the same key check, rate limit and error shape.
  - Request fields `cache: { enabled, ttl_seconds }`. Responses include `cache_hit: true` and events `CACHE_HIT` / `CACHE_STORED`.
  - `record_usage` and `evaluate_runtime_alerts` are called after each run finishes. Alert checks never make a request fail.
- **UI:**
  - A new Tools page (registry, pending approvals).
  - An Alerts panel on Runtime and Control Tower.
  - Real usage on Billing.
  - Cache hit rate and savings shown on Runtime.
  - "Tools" added to the menu.
- **AGENTS.md:** add rules for tool authorisation, caching, alerts and metering.
- **Tests:**
  - With a temporary key: a cache miss then a hit, an R0 tool allowed, an R3 tool left pending then approved, a forbidden tool refused, the spend-limit alert raised, and usage records created.
  - Then delete the test data.
