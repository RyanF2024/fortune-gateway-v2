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
