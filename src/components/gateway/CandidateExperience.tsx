import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { buildCandidateComparison } from "@/lib/experience/candidate-comparison";
import { DecisionMatrixView, MetricGridView } from "./ExperienceView";

export function CandidateExperience({ orgId, candidateId }: { orgId: string; candidateId: string }) {
  const q = useQuery({ queryKey: ["candidate-experience", orgId, candidateId], queryFn: async () => {
    const c = await supabase.from("improvement_candidates").select("id, agent_id, base_version_id, saved_version_id, title").eq("id", candidateId).eq("organization_id", orgId).single();
    if (c.error || !c.data) throw new Error("Candidate evidence is unavailable.");
    const candidate = c.data;
    const [v, a, e] = await Promise.all([
      supabase.from("agent_versions").select("id, agent_id, version_number").eq("id", candidate.base_version_id).eq("organization_id", orgId).maybeSingle(),
      supabase.from("assure_decisions").select("id, agent_id, version_id, candidate_id, verdict, kind, created_at").eq("organization_id", orgId).eq("agent_id", candidate.agent_id).or(`version_id.eq.${candidate.base_version_id},candidate_id.eq.${candidate.id}`).order("created_at", { ascending: false }).limit(100),
      supabase.from("replay_experiments").select("id, candidate_id, base_version_id, status, source_task_ids").eq("organization_id", orgId).eq("candidate_id", candidate.id).eq("base_version_id", candidate.base_version_id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (v.error || a.error || e.error) throw new Error("Comparison evidence is unavailable.");
    const runs = e.data ? await supabase.from("replay_runs").select("source_task_id, arm, status, cost_usd, latency_ms").eq("organization_id", orgId).eq("experiment_id", e.data.id).limit(41) : { data: [], error: null };
    if (runs.error) throw new Error("Replay evidence is unavailable.");
    const evaluation = e.data ? await supabase.from("acceptance_decisions").select("id, experiment_id, candidate_id, verdict, created_at").eq("organization_id", orgId).eq("candidate_id", candidate.id).eq("experiment_id", e.data.id).eq("kind", "EVALUATION").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle() : { data: null, error: null };
    if (evaluation.error) throw new Error("Evaluation evidence is unavailable.");
    return buildCandidateComparison({ candidate, baseline: v.data, assurances: a.data ?? [], experiment: e.data, runs: runs.data ?? [], evaluation: evaluation.data });
  } });
  if (q.isPending) return <p role="status" className="text-xs text-muted-foreground">Loading candidate comparison…</p>;
  if (q.isError || !q.data) return <p role="status" className="text-xs text-attention">Candidate comparison unavailable. No outcome or release conclusion can be drawn.</p>;
  return <div className="min-w-0 space-y-5 py-3"><DecisionMatrixView block={q.data.matrix} />{q.data.grids.map((grid, i) => <MetricGridView key={i} block={grid} />)}</div>;
}