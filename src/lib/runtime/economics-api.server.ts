// Economics API: read-only summary for the calling API key's organisation (or its application, if the key is app-scoped).
import { authenticate, errorResponse, newTraceId } from "./common.server";
import { detectWaste, groupCost, kpis, opportunities, type EcoExec, type EcoModel, type EcoTask } from "@/lib/economics";
import type { TaskEvaluation } from "@/lib/outcome/economics";

export async function handleEconomicsSummary(request: Request) {
  const traceId = newTraceId();
  const auth = await authenticate(request, traceId);
  if (auth instanceof Response) return auth;
  const { db, key, rateHeaders } = auth;
  const days = Number(new URL(request.url).searchParams.get("days") ?? 30);
  if (!Number.isInteger(days) || days < 1 || days > 90) return errorResponse(400, "INVALID_REQUEST", "days must be an integer from 1 to 90", traceId, undefined, rateHeaders);
  const from = new Date(Date.now() - days * 86400_000).toISOString();
  const org = key.organization_id;

  let tq = db.from("ai_tasks")
    .select("id, trace_id, status, created_at, cost_amount, fabric_policy_id, input_tokens, output_tokens, total_tokens, latency_ms, input_snapshot, metadata, application_id, agent_id, selected_model_id, selected_provider_id, applications(name), agents(name), models:selected_model_id(model_identifier, input_cost_per_unit, output_cost_per_unit), providers:selected_provider_id(name, connection_mode)")
    .eq("organization_id", org).gte("created_at", from).order("created_at", { ascending: false }).limit(2000);
  let eq = db.from("ai_executions").select("task_id, attempt_number, status, actual_cost, model_id, execution_target_id, dispatch_evidence").eq("organization_id", org).gte("created_at", from).limit(5000);
  if (key.application_id) { tq = tq.eq("application_id", key.application_id); eq = eq.eq("application_id", key.application_id); }
  const [t, e, m] = await Promise.all([tq, eq, db.from("models").select("id, model_identifier, input_cost_per_unit, output_cost_per_unit, status, capabilities").eq("organization_id", org)]);
  if (t.error) return errorResponse(503, "ECONOMICS_UNAVAILABLE", "Economics data is temporarily unavailable; try again shortly.", traceId, undefined, rateHeaders);

  const tasks = (t.data ?? []) as unknown as EcoTask[];
  const ids = tasks.map(t => t.id);
  const evaluations = ids.length ? await db.from("outcome_evaluations").select("task_id, definition_key, definition_version, method, status, conclusion, dimensions").eq("organization_id", org).in("task_id", ids).limit(10000) : { data: [], error: null };
  if (e.error || evaluations.error) return errorResponse(503, "ECONOMICS_UNAVAILABLE", "Outcome cost evidence is unavailable.", traceId, undefined, rateHeaders);
  const execs = (e.data ?? []) as EcoExec[];
  const waste = detectWaste(tasks, execs);
  const strip = (gs: ReturnType<typeof groupCost>) => gs.map(({ taskIds: _t, ...g }) => g);
  const body = {
    trace_id: traceId, days, scope: key.application_id ? "application" : "organization", currency: "USD",
    kpis: kpis(tasks, execs, (evaluations.data ?? []) as unknown as TaskEvaluation[]),
    by: {
      application: strip(groupCost(tasks, (x) => [x.application_id, x.applications?.name ?? "—"])),
      model: strip(groupCost(tasks, (x) => (x.selected_model_id ? [x.selected_model_id, x.models?.model_identifier ?? "—"] : null))),
      provider: strip(groupCost(tasks, (x) => (x.selected_provider_id ? [x.selected_provider_id, x.providers?.name ?? "—"] : null))),
      agent: strip(groupCost(tasks, (x) => [x.agent_id ?? "none", x.agents?.name ?? "No agent"])),
    },
    waste: waste.map(({ evidence, ...w }) => ({ ...w, evidence_task_ids: evidence.slice(0, 50).map((x) => x.id) })),
    opportunities: opportunities(tasks, waste, (m.data ?? []) as EcoModel[], days),
  };
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Trace-Id": traceId, ...rateHeaders } });
}

/** Build 13.3: per-tenant usage and budget state from canonical runs. App-scoped keys see only their application's tenants. */
export async function handleTenantEconomics(request: Request) {
  const traceId = newTraceId();
  const auth = await authenticate(request, traceId);
  if (auth instanceof Response) return auth;
  const { db, key, rateHeaders } = auth;
  const params = new URL(request.url).searchParams;
  const tenantRef = params.get("tenant_ref");
  if (tenantRef !== null && !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(tenantRef)) return errorResponse(400, "INVALID_REQUEST", "tenant_ref is not a valid tenant reference", traceId, undefined, rateHeaders);
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const { data, error } = await db.rpc("tenant_usage_summary", { _org: key.organization_id, _from: monthStart, ...(key.application_id ? { _app: key.application_id } : {}) });
  if (error) return errorResponse(503, "ECONOMICS_UNAVAILABLE", "Tenant usage is temporarily unavailable; try again shortly.", traceId, undefined, rateHeaders);
  const num = (v: unknown) => Number(v ?? 0);
  const tenants = (data ?? []).filter((r) => tenantRef === null || r.tenant_ref === tenantRef).map((r) => {
    const limitUsd = r.monthly_limit_usd === null ? null : num(r.monthly_limit_usd);
    const tokenLimit = r.monthly_token_limit === null ? null : num(r.monthly_token_limit);
    return {
      tenant_ref: r.tenant_ref, tenant_binding_id: r.tenant_binding_id, application_id: r.application_id, status: String(r.binding_status).toLowerCase(),
      usage: { runs: num(r.runs), completed: num(r.completed), failed: num(r.failed), input_tokens: num(r.input_tokens), output_tokens: num(r.output_tokens), total_tokens: num(r.total_tokens), cost_usd: num(r.cost_usd) },
      held: { usd: num(r.held_usd), tokens: num(r.held_tokens), runs: num(r.open_holds) },
      // No budget means no hard limit: remaining is null, never zero.
      budget: r.budget_id === null ? null : {
        monthly_limit_usd: limitUsd, monthly_token_limit: tokenLimit,
        remaining_usd: limitUsd === null ? null : Math.max(0, limitUsd - num(r.month_usd) - num(r.held_usd)),
        remaining_tokens: tokenLimit === null ? null : Math.max(0, tokenLimit - num(r.month_tokens) - num(r.held_tokens)),
      },
    };
  });
  return new Response(JSON.stringify({ trace_id: traceId, period_start: monthStart, scope: key.application_id ? "application" : "organization", currency: "USD", tenants }),
    { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Trace-Id": traceId, ...rateHeaders } });
}
