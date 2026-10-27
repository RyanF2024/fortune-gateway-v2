// Economics engine (Phase 3). Pure, deterministic functions over Runtime telemetry.
// Economics measures and diagnoses — it never changes production execution.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { selectInChunks } from "./chunked-in";
import { outcomeEconomics, type TaskEvaluation } from "./outcome/economics";

export type EcoTask = {
  id: string; trace_id: string; status: string; created_at: string; cost_amount: number; fabric_policy_id?: string | null;
  input_tokens: number; output_tokens: number; total_tokens: number; latency_ms: number | null;
  input_snapshot: unknown; metadata: Record<string, any> | null;
  application_id: string; agent_id: string | null; selected_model_id: string | null; selected_provider_id: string | null;
  applications: { name: string } | null; agents: { name: string } | null;
  models: { model_identifier: string; input_cost_per_unit: number; output_cost_per_unit: number } | null;
  providers: { name: string | null; connection_mode: string } | null;
};
export type EcoExec = { task_id: string; attempt_number: number; status: string; actual_cost: number; model_id: string | null; execution_target_id?: string | null; dispatch_evidence?: unknown };
export type EcoModel = { id: string; model_identifier: string; input_cost_per_unit: number; output_cost_per_unit: number; status: string; capabilities: string[] };

export function useEconomicsData(orgId: string, days: number) {
  return useQuery({
    queryKey: ["economics", orgId, days],
    enabled: !!orgId,
    refetchInterval: 30000,
    queryFn: async () => {
      const from = new Date(Date.now() - days * 86400_000).toISOString();
      const [t, e, m, tl, org] = await Promise.all([
        supabase.from("ai_tasks")
          .select("id, trace_id, status, created_at, cost_amount, fabric_policy_id, input_tokens, output_tokens, total_tokens, latency_ms, input_snapshot, metadata, application_id, agent_id, selected_model_id, selected_provider_id, applications(name), agents(name), models:selected_model_id(model_identifier, input_cost_per_unit, output_cost_per_unit), providers:selected_provider_id(name, connection_mode)")
          .eq("organization_id", orgId).gte("created_at", from).order("created_at", { ascending: false }).limit(2000),
        supabase.from("ai_executions").select("task_id, attempt_number, status, actual_cost, model_id, execution_target_id, dispatch_evidence")
          .eq("organization_id", orgId).gte("created_at", from).limit(5000),
        supabase.from("models").select("id, model_identifier, input_cost_per_unit, output_cost_per_unit, status, capabilities").eq("organization_id", orgId),
        supabase.from("tool_executions").select("id, decision").eq("organization_id", orgId).gte("created_at", from).limit(5000),
        supabase.from("organisations").select("name, organization_type, platform_fee_rate, plan").eq("id", orgId).maybeSingle(),
      ]);
      if (t.error) throw t.error;
      const ids = (t.data ?? []).map(x => x.id);
      const evaluations = await selectInChunks(ids, (c) => supabase.from("outcome_evaluations").select("task_id, definition_key, definition_version, method, status, conclusion, dimensions").eq("organization_id", orgId).in("task_id", c).limit(10000));
      if (e.error || evaluations.error) throw new Error("Outcome cost evidence unavailable.");
      return {
        tasks: (t.data ?? []) as unknown as EcoTask[],
        execs: (e.data ?? []) as EcoExec[],
        models: (m.data ?? []) as EcoModel[],
        toolCalls: tl.data?.length ?? 0,
        org: org.data,
        evaluations: (evaluations.data ?? []) as unknown as TaskEvaluation[],
      };
    },
  });
}

const n = (v: unknown) => Number(v || 0);
export type Confidence = "HIGH" | "MEDIUM" | "LOW";

export type Group = { key: string; label: string; cost: number; runs: number; success: number; tokens: number; share: number; taskIds: string[] };
export function groupCost(tasks: EcoTask[], by: (t: EcoTask) => [string, string] | null): Group[] {
  const m = new Map<string, Group>();
  const total = tasks.reduce((a, t) => a + n(t.cost_amount), 0);
  for (const t of tasks) {
    const k = by(t); if (!k) continue;
    const g = m.get(k[0]) ?? { key: k[0], label: k[1], cost: 0, runs: 0, success: 0, tokens: 0, share: 0, taskIds: [] };
    g.cost += n(t.cost_amount); g.runs++; g.tokens += t.total_tokens || 0; g.taskIds.push(t.id);
    if (t.status === "COMPLETED") g.success++;
    m.set(k[0], g);
  }
  return [...m.values()].map((g) => ({ ...g, share: total ? g.cost / total : 0 })).sort((a, b) => b.cost - a.cost || b.runs - a.runs);
}

export function dailySpend(tasks: EcoTask[], days: number) {
  const out: { day: string; cost: number; runs: number }[] = [];
  for (let i = days - 1; i >= 0; i--) out.push({ day: new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10), cost: 0, runs: 0 });
  const idx = new Map(out.map((d, i) => [d.day, i]));
  for (const t of tasks) { const i = idx.get(t.created_at.slice(0, 10)); if (i != null) { out[i]!.cost += n(t.cost_amount); out[i]!.runs++; } }
  return out;
}

export function kpis(tasks: EcoTask[], execs: EcoExec[], evaluations: TaskEvaluation[] = []) {
  const total = tasks.reduce((a, t) => a + n(t.cost_amount), 0);
  const ok = tasks.filter((t) => t.status === "COMPLETED");
  const failed = tasks.filter((t) => t.status === "FAILED" || t.status === "TIMEOUT");
  const byok = tasks.filter((t) => t.providers?.connection_mode === "BYOK").reduce((a, t) => a + n(t.cost_amount), 0);
  const cacheHits = tasks.filter((t) => t.metadata?.["cache_hit"]);
  const retryCost = execs.filter((e) => e.attempt_number > 1).reduce((a, e) => a + n(e.actual_cost), 0);
  return {
    total, runs: tasks.length, success: ok.length, failed: failed.length,
    costPerSuccess: ok.length ? total / ok.length : null,
    costPerSuccessfulOutcome: outcomeEconomics(tasks, evaluations, execs).summary,
    billingImpact: "REPORTING_ONLY",
    costPer1kTokens: tasks.reduce((a, t) => a + t.total_tokens, 0) ? (total / tasks.reduce((a, t) => a + t.total_tokens, 0)) * 1000 : null,
    managed: total - byok, byok,
    cacheHits: cacheHits.length,
    cacheSaved: cacheHits.reduce((a, t) => a + n(t.metadata?.["saved_cost_usd"]), 0),
    retryCost,
    failureCost: failed.reduce((a, t) => a + n(t.cost_amount), 0),
  };
}

export type Waste = { type: string; title: string; why: string; cost: number; confidence: Confidence; action: string; evidence: EcoTask[] };

function inputHash(t: EcoTask) { return JSON.stringify([t.application_id, t.selected_model_id, t.input_snapshot]); }

/** Confirmed/estimated waste. Every item carries its evidence rows — no generative explanation. */
export function detectWaste(tasks: EcoTask[], execs: EcoExec[]): Waste[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out: Waste[] = [];

  // 1. Duplicate executions: identical input to same app+model, paid again (not served from cache).
  const seen = new Map<string, EcoTask[]>();
  for (const t of [...tasks].reverse()) {
    if (t.status !== "COMPLETED" || t.metadata?.["cache_hit"]) continue;
    const k = inputHash(t); seen.set(k, [...(seen.get(k) ?? []), t]);
  }
  const dups = [...seen.values()].filter((g) => g.length > 1).flatMap((g) => g.slice(1));
  out.push({ type: "DUPLICATE", title: "Repeated requests", why: "Identical input sent to the same application and model more than once and paid for each time.",
    cost: dups.reduce((a, t) => a + n(t.cost_amount), 0), confidence: "HIGH", action: "Enable response caching for these requests (cache.enabled).", evidence: dups });

  // 2. Failed retries: cost of attempts that failed before a later attempt ran.
  const failedAttempts = execs.filter((e) => e.status !== "COMPLETED" && n(e.actual_cost) > 0);
  const retryTasks = [...new Set(failedAttempts.map((e) => e.task_id))].map((id) => byId.get(id)).filter(Boolean) as EcoTask[];
  out.push({ type: "RETRY", title: "Failed attempts & retries", why: "Attempts that consumed tokens but failed, timed out or were cancelled.",
    cost: failedAttempts.reduce((a, e) => a + n(e.actual_cost), 0), confidence: "HIGH", action: "Inspect failing providers and tighten timeouts or fallback order.", evidence: retryTasks });

  // 3. Fallback executions: runs that switched to a backup model.
  const fb = tasks.filter((t) => execs.some((e) => e.task_id === t.id && e.attempt_number > 1 && e.model_id && e.model_id !== t.selected_model_id) || t.metadata?.["fallback_used"]);
  out.push({ type: "FALLBACK", title: "Fallback executions", why: "Runs that needed a backup model after the primary failed.",
    cost: fb.reduce((a, t) => a + n(t.cost_amount), 0) * 0.5, confidence: "MEDIUM", action: "Check primary model health on the Runtime page.", evidence: fb });

  // 4. Oversized context: input dominates output heavily.
  const big = tasks.filter((t) => t.input_tokens > 4000 && t.input_tokens > 10 * Math.max(1, t.output_tokens));
  const excessCost = big.reduce((a, t) => a + (t.input_tokens * 0.5 * n(t.models?.input_cost_per_unit)) / 1e6, 0);
  out.push({ type: "CONTEXT", title: "Excess context", why: "Prompts over 4,000 tokens producing under a tenth as much output; half the input is estimated as avoidable.",
    cost: excessCost, confidence: "LOW", action: "Trim system prompts or retrieved context for these requests.", evidence: big });

  return out.sort((a, b) => b.cost - a.cost);
}

export type Opportunity = { title: string; confidence: Confidence; monthlyLow: number; monthlyHigh: number; basis: string };

/** Savings estimates, kept separate from confirmed waste. Scaled to a 30-day month from the observed window. */
export function opportunities(tasks: EcoTask[], waste: Waste[], models: EcoModel[], days: number): Opportunity[] {
  const scale = 30 / Math.max(1, days);
  const w = (t: string) => waste.find((x) => x.type === t)?.cost ?? 0;
  const out: Opportunity[] = [];
  if (w("DUPLICATE") > 0) out.push({ title: "Cache repeated work", confidence: "HIGH", monthlyLow: w("DUPLICATE") * scale, monthlyHigh: w("DUPLICATE") * scale, basis: "Exact repeats observed in the window." });
  if (w("CONTEXT") > 0) out.push({ title: "Reduce context size", confidence: "MEDIUM", monthlyLow: w("CONTEXT") * scale * 0.5, monthlyHigh: w("CONTEXT") * scale, basis: "Input-heavy runs; savings depend on how much context is truly needed." });
  if (w("RETRY") > 0) out.push({ title: "Reduce failed attempts", confidence: "MEDIUM", monthlyLow: w("RETRY") * scale * 0.5, monthlyHigh: w("RETRY") * scale, basis: "Cost of failed attempts observed." });

  // Cheaper model for short answers: price the same tokens at the cheapest active model.
  const active = models.filter((m) => m.status === "ACTIVE" && n(m.input_cost_per_unit) + n(m.output_cost_per_unit) > 0);
  const cheapest = active.sort((a, b) => n(a.input_cost_per_unit) + n(a.output_cost_per_unit) - (n(b.input_cost_per_unit) + n(b.output_cost_per_unit)))[0];
  if (cheapest) {
    const short = tasks.filter((t) => t.status === "COMPLETED" && t.output_tokens < 300 && t.selected_model_id && t.selected_model_id !== cheapest.id && !t.metadata?.["cache_hit"]);
    const saving = short.reduce((a, t) => a + Math.max(0, n(t.cost_amount) - (t.input_tokens * n(cheapest.input_cost_per_unit) + t.output_tokens * n(cheapest.output_cost_per_unit)) / 1e6), 0);
    if (saving > 0) out.push({ title: `Evaluate ${cheapest.model_identifier} for short answers`, confidence: "LOW", monthlyLow: saving * scale * 0.4, monthlyHigh: saving * scale * 0.8, basis: `${short.length} short-answer runs; quality must be evaluated before switching.` });
  }
  return out;
}
