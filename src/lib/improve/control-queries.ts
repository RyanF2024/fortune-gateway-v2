// Browser-client reads for the Improve control room, lineage and results pages (RLS scopes rows).
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type CRVersion = { id: string; agent_id: string; version_number: number; parent_version_id: string | null; change_notes: string | null; source: string; created_at: string; model_identifier: string | null; reasoning_effort: string | null };
export type CRCandidate = { id: string; agent_id: string; base_version_id: string; title: string; status: string; origin: string; saved_version_id: string | null; created_at: string; rationale: string };
export type CRDecision = { id: string; candidate_id: string; experiment_id: string; kind: string; verdict: string; created_at: string; note: string | null; version_id: string | null; scores: any };
export type CRRollout = { id: string; agent_id: string; version_id: string; baseline_version_id: string | null; stages: number[]; stage_index: number; status: string; reason: string | null; last_check: any; created_at: string; finished_at: string | null };
export type CRShadowTest = { id: string; agent_id: string; version_id: string; baseline_version_id: string | null; sample_pct: number; max_runs: number; runs_done: number; status: string; created_at: string };
export type CRShadowRun = { id: string; shadow_test_id: string; task_id: string; live_output: string | null; shadow_output: string | null; live_cost: number; shadow_cost: number; live_latency_ms: number; shadow_latency_ms: number; shadow_failed: boolean; error: string | null; created_at: string };
export type CRTask = { id: string; agent_id: string | null; status: string; cost_amount: number | null; latency_ms: number | null; metadata: any; created_at: string };

export function useImproveControl(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["improve-control", orgId],
    enabled: !!orgId,
    refetchInterval: 15_000,
    queryFn: async () => {
      const db = supabase as any;
      const from = new Date(Date.now() - 30 * 86400_000).toISOString();
      const [a, v, c, d, r, s, sr, t] = await Promise.all([
        db.from("agents").select("id, name, active_version_id").eq("organization_id", orgId),
        db.from("agent_versions").select("id, agent_id, version_number, parent_version_id, change_notes, source, created_at, model_identifier, reasoning_effort").eq("organization_id", orgId).order("version_number"),
        db.from("improvement_candidates").select("id, agent_id, base_version_id, title, status, origin, saved_version_id, created_at, rationale").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(500),
        db.from("acceptance_decisions").select("id, candidate_id, experiment_id, kind, verdict, created_at, note, version_id, scores").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(1000),
        db.from("version_rollouts").select("id, agent_id, version_id, baseline_version_id, stages, stage_index, status, reason, last_check, created_at, finished_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(200),
        db.from("shadow_tests").select("id, agent_id, version_id, baseline_version_id, sample_pct, max_runs, runs_done, status, created_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(100),
        db.from("shadow_runs").select("id, shadow_test_id, task_id, live_output, shadow_output, live_cost, shadow_cost, live_latency_ms, shadow_latency_ms, shadow_failed, error, created_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(1000),
        db.from("ai_tasks").select("id, agent_id, status, cost_amount, latency_ms, metadata, created_at").eq("organization_id", orgId).not("agent_id", "is", null).gte("created_at", from).limit(5000),
      ]);
      return {
        agents: (a.data ?? []) as { id: string; name: string; active_version_id: string | null }[],
        versions: (v.data ?? []) as CRVersion[],
        candidates: (c.data ?? []) as CRCandidate[],
        decisions: (d.data ?? []) as CRDecision[],
        rollouts: (r.data ?? []) as CRRollout[],
        shadowTests: (s.data ?? []) as CRShadowTest[],
        shadowRuns: (sr.data ?? []) as CRShadowRun[],
        tasks: (t.data ?? []) as CRTask[],
      };
    },
  });
}

export type ControlData = NonNullable<ReturnType<typeof useImproveControl>["data"]>;

/** Pure per-version cost/speed stats from tasks tagged with metadata.agent_version_id. */
export function perVersion(tasks: CRTask[]) {
  const m = new Map<string, { runs: number; ok: number; cost: number; lat: number }>();
  for (const t of tasks) {
    const id = t.metadata?.agent_version_id; if (!id) continue;
    const s = m.get(id) ?? { runs: 0, ok: 0, cost: 0, lat: 0 };
    s.runs++; if (t.status === "COMPLETED") s.ok++; s.cost += Number(t.cost_amount ?? 0); s.lat += Number(t.latency_ms ?? 0);
    m.set(id, s);
  }
  return m;
}

/** Shadow comparison summary for one test. */
export function shadowSummary(runs: CRShadowRun[]) {
  const n = runs.length; if (!n) return null;
  const sum = (f: (r: CRShadowRun) => number) => runs.reduce((a, r) => a + f(r), 0);
  const words = (s: string | null) => new Set((s ?? "").toLowerCase().split(/\W+/).filter(Boolean));
  const overlap = runs.filter((r) => !r.shadow_failed).map((r) => { const a = words(r.live_output), b = words(r.shadow_output); const u = new Set([...a, ...b]).size; return u ? [...a].filter((x) => b.has(x)).length / u : 1; });
  return {
    n, failed: runs.filter((r) => r.shadow_failed).length,
    liveCost: sum((r) => Number(r.live_cost)) / n, shadowCost: sum((r) => Number(r.shadow_cost)) / n,
    liveLat: sum((r) => r.live_latency_ms) / n, shadowLat: sum((r) => r.shadow_latency_ms) / n,
    similarity: overlap.length ? overlap.reduce((a, b) => a + b, 0) / overlap.length : null,
  };
}

export const pctChange = (a: number, b: number) => (a ? `${b >= a ? "+" : ""}${(((b - a) / a) * 100).toFixed(0)}%` : "—");
