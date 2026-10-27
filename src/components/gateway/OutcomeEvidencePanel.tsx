import { selectInChunks } from "@/lib/chunked-in";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DataTable, Metric, Panel } from "@/components/gateway/primitives";
import { fmtPct, fmtUsd } from "@/lib/runtime-queries";
import { costPerSuccess, outcomeByGroup } from "@/lib/outcome/evaluate";
import { outcomeEconomics, type TaskEvaluation } from "@/lib/outcome/economics";

/** Outcome evidence over a window. Read-only and advisory: it informs Economics and IMPROVE but never authorises a change. */
export function OutcomeEvidencePanel({ orgId, days, mode, className }: { orgId: string; days: number; mode: "economics" | "improve"; className?: string }) {
  const q = useQuery({
    queryKey: ["outcome-evidence", orgId, days],
    queryFn: async () => {
      const from = new Date(Date.now() - days * 864e5).toISOString();
      const t = await supabase.from("ai_tasks").select("id, cost_amount, fabric_policy_id, agent_id, agents(name)").eq("organization_id", orgId).gte("created_at", from).limit(2000);
      const ids = (t.data ?? []).map(t => t.id);
      const [e, attempts] = ids.length ? await Promise.all([
        selectInChunks(ids, (c) => supabase.from("outcome_evaluations").select("task_id, definition_key, definition_version, method, status, conclusion, dimensions").eq("organization_id", orgId).in("task_id", c).limit(10000)),
        selectInChunks(ids, (c) => supabase.from("ai_executions").select("task_id, execution_target_id, dispatch_evidence").eq("organization_id", orgId).in("task_id", c).limit(5000)),
      ]) : [{ data: [], error: null }, { data: [], error: null }];
      if (t.error || e.error) throw new Error("Could not load outcome evidence.");
      if (attempts.error) throw new Error("Attempt cost evidence unavailable.");
      const costs = outcomeEconomics(t.data ?? [], (e.data ?? []) as unknown as TaskEvaluation[], attempts.data ?? []).rows;
      return (t.data ?? []).map((x: any) => ({
        key: x.agent_id ?? "none", label: x.agents?.name ?? "No agent",
        state: costs.find(c => c.taskId === x.id)?.state ?? "NOT_EVALUATED",
        cost: costs.find(c => c.taskId === x.id)?.cost ?? null,
      }));
    },
  });
  const title = mode === "economics" ? `Cost per successful outcome · last ${days} days` : "Outcome evidence for improvement";
  if (q.isError) return <Panel title={title} className={className ?? ""}><p className="text-sm text-destructive">Could not load outcome evidence. Nothing is shown rather than a guess.</p></Panel>;
  if (!q.data) return <Panel title={title} className={className ?? ""}><p className="text-sm text-muted-foreground">Loading outcome evidence…</p></Panel>;
  const all = costPerSuccess(q.data);
  const groups = outcomeByGroup(q.data);
  return (
    <Panel title={title} className={className ?? ""}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="cost / successful outcome" value={all.value == null ? "—" : fmtUsd(all.value)} note={all.value == null ? (all.successes ? `${all.unknown_cost} runs with unknown cost` : "no proven successes yet") : `${all.successes} proven successes`} tone="inference" />
        <Metric label="evaluated" value={`${all.evaluated} / ${all.population}`} note={`${fmtPct(all.coverage)} coverage`} tone="runtime" />
        <Metric label="proven successes" value={String(all.successes)} note="technical + usefulness evidence" tone="verified" />
        <Metric label="not evaluated" value={String(all.population - all.evaluated)} note="never counted as success" tone="attention" />
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {mode === "economics"
          ? "Only runs with evidence of usefulness count as successes. A run that merely finished is not a success. Runs with unknown cost are excluded, not counted as free."
          : "Agents with the most failed or partial outcomes are listed first. This is evidence for proposals only; changes still go through ASSURE and ACCEPT."}
      </p>
      {groups.length > 0 && (
        <div className="mt-3">
          <DataTable columns={["agent", "runs", "evaluated", "successes", "failed/partial", "fail rate", "cost / success"]}
            rows={groups.map((g) => [g.label, g.population, g.evaluated, g.successes, g.failed, g.failRate == null ? "—" : fmtPct(g.failRate), g.value == null ? "—" : fmtUsd(g.value)])} />
        </div>
      )}
    </Panel>
  );
}
