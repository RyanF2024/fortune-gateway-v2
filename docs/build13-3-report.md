# Build 13.3 — Tenant economics and atomic budget reservations

Migrations: `0090_tenant_budgets_and_reservations.sql`, `0091_tenant_budget_audit_label.sql` (additive).

## What exists now
- `tenant_budgets`: one row per tenant binding with `monthly_limit_usd` and/or `monthly_token_limit` (at least one). Read = org member; write = org ADMIN+. Identity is immutable; changes are audited (`tenant_budget.*`). The row is the reservation lock.
- `tenant_budget_reservations`: one row per canonical task (`HELD` → `SETTLED` on completion, `RELEASED` otherwise) with the reserved ceiling, the limits in force and the actual cost/tokens copied from the task. Read = org member; service role writes. It holds only the in-flight ceiling; spend stays on `ai_tasks`.
- `reserve_tenant_budget` (service role only): locks the tenant's budget row `FOR UPDATE`, reads committed spend (terminal `ai_tasks` of the calendar month, UTC) and open holds in one statement, refuses when `committed + held + this run's worst case` exceeds either limit, otherwise records the hold. Idempotent per task.
- `tenant_budget_settle` trigger on `ai_tasks`: closes the hold in the same transaction as the terminal status write, so no runtime path can leave a finished run holding budget.
- `tenant_usage_summary` (security invoker): per-tenant runs, tokens, cost, open holds and budget from canonical runs.
- Runtime (`runRequest()`, so generate and stream alike): after the cache check and before any send, a delegated run reserves `max over the model plan of (input ceiling × input price + 8,000 × output price)` and `input ceiling + 8,000` tokens. The input ceiling is one token per two UTF-8 bytes of everything sent plus 64. A budgeted run sends a hard 8,000-token output cap to the provider (managed and BYOK adapters) so the hold is a true ceiling. `TENANT_BUDGET_RESERVED` trace event.
- Refusals: `402 TENANT_BUDGET_EXCEEDED` (message states spent, held, limit and what the run needed), `503 TENANT_BUDGET_UNAVAILABLE` when the check cannot be completed (fail closed), `422 TENANT_BUDGET_UNENFORCEABLE` for a budgeted tenant on policy-bound dispatch.
- `GET /api/public/v1/economics/tenants[?tenant_ref=]`: usage this month, open holds, limits and remaining budget per tenant; app-scoped keys see only their application. No budget returns `budget: null`, never a zero remaining.
- Economics page: "Tenants · this month" panel (shown when the workspace has tenants) with usage, holds and limit; admins set, change or remove a limit.

## Behaviour to know
- A tenant without a budget runs with no hard limit and no output cap (unchanged from 13.2); its usage is still attributed.
- A budgeted run can end with `finish_reason` showing the output cap was reached; it is charged for what was produced.
- A cache hit costs nothing and is served without a reservation.
- Failed attempts record no cost in the canonical run, so only the successful attempt counts against the budget (existing runtime behaviour).
- A run whose worker dies before a terminal write keeps its hold for that month (unknown cost is not treated as zero).
- A model registered with a zero price reserves $0; only a token limit constrains it.

## Evidence
- `src/lib/runtime/tenant-budget.test.ts`: 10 tests (full-cap pricing, dearest model in plan, no rounding down, invalid inputs refuse, input ceiling, decision outcomes, fail-closed on missing/unknown answers). Full suite: 38 files, 396 tests passing.
- Live check on 2026-12-23 against the running app (temporary issuer, key, three tenants, two budgets; all revoked or removed afterwards):

| Case | Result |
| --- | --- |
| Tenant with no budget | 200 completed |
| Tenant A, $0.25 limit, one run | 200 completed |
| Tenant A, 6 simultaneous runs (each holds up to $0.0802) | 3 × 200, 3 × 402 TENANT_BUDGET_EXCEEDED ("$0.0003 spent and $0.2407 held of $0.25") |
| Tenant B, 20,000-token limit, 5 simultaneous runs (each holds 8,099) | 2 × 200, 3 × 402 |
| Tenant A again after the holds settled | 200 completed |
| Tenant A limit lowered below its spend | 402 |
| Another tenant at the same moment | 200 completed |

Database read-back: 7 reservations, all SETTLED with actual cost and tokens equal to their runs; 7 refused runs are FAILED with no attempt rows (nothing sent); 7 `TENANT_BUDGET_RESERVED` events; budget create/update audited.

## Not verified
- Budget read/write as a signed-in non-admin member, and the Tenants panel with live tenants in a signed-in session (the test tenants were revoked).
- The output cap on BYOK providers (code path only; the live check used the managed model).
- Stream endpoint with a budget (shares `runRequest()`; not re-run live).

## Deferred
- Budgeted runs on policy-bound dispatch; tenant lines on invoices; 70/85/100% alerts for tenant budgets; SDK helper for the tenants endpoint; 13.4 delegated approval.
