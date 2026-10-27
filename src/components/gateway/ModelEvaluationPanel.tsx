import { useQuery } from "@tanstack/react-query";
import { Panel } from "@/components/gateway/primitives";
import { MetricGridView } from "@/components/gateway/ExperienceView";
import { supabase } from "@/integrations/supabase/client";
import { buildModelEvaluationGrid } from "@/lib/experience/model-evaluation";

/** Read-only comparison of recorded execution telemetry over the last 30 days (max 2000 rows). */
export function ModelEvaluationPanel({ orgId, models }: { orgId: string; models: { id: string; name: string }[] }) {
  const q = useQuery({
    queryKey: ["model-evaluation", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * 86400_000).toISOString();
      const { data, error } = await supabase.from("ai_executions")
        .select("model_id, execution_target_id, status, latency_ms, actual_cost, total_tokens")
        .eq("organization_id", orgId).gte("created_at", since).order("created_at", { ascending: false }).limit(2000);
      if (error) throw error;
      return data ?? [];
    },
  });
  const used = models.filter((m) => q.data?.some((r) => r.model_id === m.id));
  return (
    <Panel title="Model evaluation · last 30 days">
      {q.isLoading ? <p className="mono-label">loading…</p> : q.error ? <p className="text-sm text-blocked">Couldn't load execution records.</p> : used.length === 0 ? (
        <p className="text-sm text-muted-foreground">No recorded executions in the last 30 days, so there's nothing to compare yet.</p>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">Recorded figures only. Unknown values stay unknown; this view doesn't choose or enable a model.</p>
          {used.map((m) => <MetricGridView key={m.id} block={buildModelEvaluationGrid(m, q.data ?? [])} />)}
        </div>
      )}
    </Panel>
  );
}
