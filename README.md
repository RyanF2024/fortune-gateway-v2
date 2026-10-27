# FORTUNE//GATEWAY

**Governed AI execution, assurance, improvement and economics platform.**

FORTUNE//GATEWAY sits between client applications and LLM runtimes as an enforcement boundary. AI never authorises itself, sets its own budget, approves its own changes or verifies its own safety — every run, version change, model cutover and tool call is bound by database constraints, append-only audit records and human separation-of-duties workflows. Core operations work without an LLM.

## Stack

- **App:** TanStack Start v1 (React 19, SSR, Vite), TanStack Router file routes in `src/routes/`, Tailwind CSS v4, Radix UI.
- **Backend:** Postgres (Lovable Cloud) with RLS on every public table, security-definer RPCs for privileged transitions, migrations in `drizzle/migrations/`.
- **Models:** Managed Lovable AI Gateway (`openai/gpt-6-astra`, streamed server-side) plus BYOK adapters for OpenAI, Anthropic and Google.
- **Tests:** Vitest (`bunx vitest run`), 335 tests.

## Subsystems

| Layer | What it does |
|---|---|
| **Tenancy & security** | `organisations` tenant boundary, membership via `is_org_member`/`has_org_role`; vault-only provider secrets; SHA-256 hashed API keys shown once; DB-enforced per-key rate limits; append-only `audit_events`. |
| **Runtime** (`/api/public/v1/ai/*`) | Deterministic routing (registered model or managed default), capability checks, retries with backoff then caller fallbacks, exact-match response cache, cancellation, reasoning effort, native tool calling. Telemetry in `ai_tasks`, `ai_executions`, `routing_decisions`, append-only `execution_events`. |
| **Tool authorisation** | Pure `decideTool`: contract-denied → withheld, R3 → human approval, R2 → contract allow-list, R0/R1 → allowed. Caller runs the tool. |
| **ASSURE** | A1 structural checks on agent versions, suites/violations, DB dual gate (no activation/shadow/rollout without APPROVE), scheduled drift checks. |
| **ACCEPT** | Versioned acceptance rules, change requests, separation of duties, dual approval, signed time-bounded permits enforced at dispatch, agent limits/freeze. |
| **Governance** | Read-only decision-evidence reconstruction per run, governance overview, permitted-runs view, automatic rule-change alerts and a pre-save impact preview. Never grants authority. |
| **IMPROVE / ELI** | Immutable agent versions, advisory ELI recommendations, exact-baseline replay with pre-send spend reservation, single-send DB claims, 8,000-token output cap, blind human fulfilment review. Recommendations are advisory only. |
| **Experience Fabric** | Schema-validated report/decision-matrix/metric-grid blocks rendered by trusted renderers; staleness fingerprints; unknown values never shown as zero. |
| **Fabric** | Execution targets, shadow strategies, controlled dispatch and cutover — disabled by default, ADMIN-controlled, exposure reserved under row lock. |
| **Context Fabric** | Isolated metadata-only governed context assembly (ACL, redaction, budgets, integrity); no production inference integration. |
| **Economics & billing** | Plan fees (FREE 20%, BUILD 15%, PRO 10%, ASSURE 7.5%, ENTERPRISE negotiated, FORTUNE 0%), monthly draft invoices, cost-per-success, waste with evidence, soft budgets at 70/85/100%, Economics API. |
| **Work & Playbooks** | Objective → Plan → Run → Result → Insight workspace; versioned playbooks run through the governed runtime. |

## Status

Technically built and tested; not yet operationally launched. Payments are record-only (no payment provider connected), and no live ACCEPT policy, dual-approver permit or production governed traffic exists yet. See `CHANGE.md`, `roadmap.md` and `docs/` build reports.

## Development

```sh
bun install
bun run dev
bunx vitest run
```

Architecture rules live in `AGENTS.md` and `src/AGENTS.md` — read them before changing code.

Built with [Lovable](https://lovable.dev/projects/fc447b5a-101c-4367-abf6-f9f6c52c6b12); changes sync to this repository.
