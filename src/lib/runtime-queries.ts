// Runtime telemetry reads. Browser client, so RLS scopes every row to the caller's orgs.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type RunRow = {
  id: string; trace_id: string; status: string; created_at: string; latency_ms: number | null;
  cost_amount: number; input_tokens: number; output_tokens: number; total_tokens: number;
  error_code: string | null; requested_model: string | null; request_mode: string; environment: string;
  selected_model_id: string | null; selected_provider_id: string | null; application_id: string;
  applications: { name: string; slug: string } | null; models: { name: string; model_identifier: string } | null;
  providers: { name: string } | null;
  metadata: Record<string, any> | null;
};

export function useRuns(orgId: string, limit = 500) {
  return useQuery({
    queryKey: ["runs", orgId, limit],
    enabled: !!orgId,
    refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ai_tasks")
        .select("id, trace_id, status, created_at, latency_ms, cost_amount, input_tokens, output_tokens, total_tokens, error_code, metadata, requested_model, request_mode, environment, selected_model_id, selected_provider_id, application_id, applications(name, slug), models:selected_model_id(name, model_identifier), providers:selected_provider_id(name)")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data ?? []) as unknown as RunRow[];
    },
  });
}

export function pct(values: number[], p: number) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
}

export function summarize(runs: RunRow[]) {
  const done = runs.filter((r) => r.status === "COMPLETED");
  const failed = runs.filter((r) => r.status === "FAILED" || r.status === "TIMEOUT");
  const lat = done.map((r) => r.latency_ms ?? 0);
  const finished = done.length + failed.length;
  return {
    total: runs.length, completed: done.length, failed: failed.length,
    successRate: finished ? done.length / finished : null,
    p50: pct(lat, 50), p95: pct(lat, 95),
    cost: runs.reduce((a, r) => a + Number(r.cost_amount || 0), 0),
    tokens: runs.reduce((a, r) => a + (r.total_tokens || 0), 0),
  };
}

export const since = (runs: RunRow[], hours: number) => {
  const cut = Date.now() - hours * 3600_000;
  return runs.filter((r) => new Date(r.created_at).getTime() >= cut);
};

export const fmtMs = (v: number | null) => (v == null ? "—" : v < 1000 ? `${v}ms` : `${(v / 1000).toFixed(2)}s`);
export const fmtUsd = (v: number) => (v === 0 ? "$0" : v < 0.01 ? `$${v.toFixed(5)}` : `$${v.toFixed(2)}`);
export const fmtPct = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);
export const runTone = (s: string) =>
  (s === "COMPLETED" ? "verified" : s === "FAILED" || s === "TIMEOUT" ? "blocked" : s === "CANCELLED" ? "attention" : "runtime") as "verified" | "blocked" | "attention" | "runtime";
