import { z } from "zod";
import type { EliEvaluation, EliTask } from "./evidence";
import { knownCost } from "./evidence";

export const criteriaSchema = z.object({
  objective: z.string().trim().min(1).max(500), definition_key: z.string().trim().min(1).max(100), definition_version: z.number().int().min(1),
  required_dimensions: z.array(z.string().trim().min(1).max(80)).min(1).max(12),
  min_runs: z.number().int().min(1).max(100), min_token_reduction_pct: z.number().min(1).max(90), max_latency_increase_pct: z.number().min(0).max(100),
}).strict().refine(c => c.required_dimensions.includes("task_fulfilment"), "Task fulfilment is required.");
export type OutcomeCriteria = z.infer<typeof criteriaSchema>;
export type VersionEvidence = { id: string; agent_id: string; system_prompt: string; model_identifier: string | null; reasoning_effort: string | null; cache_enabled: boolean; tool_slugs: string[] };
export type RecommendationModel = { id: string; model_identifier: string; status: string; capabilities: string[]; input_cost_per_unit: number; output_cost_per_unit: number };
export type Recommendation = { key: string; type: "TOKEN_SAVINGS" | "MODEL_SWITCH" | "AGENT_VERSION"; title: string; baseVersionId: string; agentId: string; taskIds: string[]; evaluationIds: string[]; proposed: Record<string, string | number | boolean | null>; criteria: OutcomeCriteria; criteriaVersion: number; baselineState: "PASS" | "INCONCLUSIVE" | "FAIL"; blockers: string[]; estimatedSaving: number | null };

/** Evaluate existing canonical dimensions against explicit requirements, never infer quality from completion. */
export function checkBaseline(tasks: EliTask[], evaluations: EliEvaluation[], criteria: OutcomeCriteria) {
  const ids = new Set(tasks.map(t => t.id));
  const matching = evaluations.filter(e => ids.has(e.task_id) && e.definition_key === criteria.definition_key && e.definition_version === criteria.definition_version && e.status === "COMPLETED");
  const criticalFailure = evaluations.some(e => ids.has(e.task_id) && e.status === "COMPLETED" && (e.conclusion === "FAIL" || e.dimensions.some(d => d.critical && d.result === "FAIL")));
  if (criticalFailure) return { state: "FAIL" as const, evaluationIds: matching.map(e => e.id) };
  const covered = tasks.length >= criteria.min_runs && tasks.every(t => t.status === "COMPLETED" && criteria.required_dimensions.every(dimension => matching.some(e => e.task_id === t.id && e.conclusion === "PASS" && e.dimensions.some(d => d.dimension === dimension && d.result === "PASS"))));
  return { state: covered ? "PASS" as const : "INCONCLUSIVE" as const, evaluationIds: matching.map(e => e.id) };
}

export function recommendForVersion(base: VersionEvidence, tasks: EliTask[], evaluations: EliEvaluation[], criteria: OutcomeCriteria, criteriaVersion: number, models: RecommendationModel[]): Recommendation[] {
  const scoped = tasks.filter(t => t.agent_id === base.agent_id && t.metadata?.["agent_version_id"] === base.id).slice(0, 100);
  if (!scoped.length) return [];
  const checked = checkBaseline(scoped, evaluations, criteria);
  const common = { baseVersionId: base.id, agentId: base.agent_id, taskIds: scoped.map(t => t.id).sort(), evaluationIds: checked.evaluationIds, criteria, criteriaVersion, baselineState: checked.state,
    blockers: ["Candidate outcome evidence required under the same criteria", "Independent ASSURE and reliability evidence required", "Measured incremental overhead required", "Existing ACCEPT and rollout authorisation required", ...(checked.state === "PASS" ? [] : ["Baseline outcome criteria not passed"])], estimatedSaving: null };
  const recommendations: Recommendation[] = [];
  recommendations.push({ ...common, key: `${base.id}:TOKEN_SAVINGS:${criteriaVersion}`, type: "TOKEN_SAVINGS", title: "Review optional context for token savings", proposed: { operation: "REVIEW_OPTIONAL_CONTEXT", target_reduction_pct: criteria.min_token_reduction_pct, preserve_mandatory_context: true, max_latency_increase_pct: criteria.max_latency_increase_pct } });
  const selected = new Set(scoped.map(t => t.selected_model_id));
  const current = selected.size === 1 ? models.find(m => selected.has(m.id)) : undefined;
  if (current && !base.tool_slugs.length) {
    const alternatives = models.filter(m => m.id !== current.id && m.status === "ACTIVE" && current.capabilities.every(c => m.capabilities.includes(c))).map(m => {
      const input = knownCost(m.input_cost_per_unit), output = knownCost(m.output_cost_per_unit);
      const usage = scoped as (EliTask & { input_tokens?: number; output_tokens?: number })[];
      const costs = usage.map(t => knownCost(t.cost_amount));
      if (input === null || output === null || costs.some(c => c === null) || usage.some(t => !Number.isFinite(t.input_tokens) || !Number.isFinite(t.output_tokens))) return null;
      const estimate = usage.reduce((s, t) => s + ((t.input_tokens ?? 0) * input + (t.output_tokens ?? 0) * output) / 1e6, 0);
      const saving = costs.reduce<number>((s, c) => s + (c ?? 0), 0) - estimate;
      return saving > 0 ? { model: m, saving } : null;
    }).filter((m): m is NonNullable<typeof m> => m !== null).sort((a, b) => b.saving - a.saving).slice(0, 2);
    for (const alternative of alternatives) recommendations.push({ ...common, key: `${base.id}:MODEL_SWITCH:${alternative.model.id}:${criteriaVersion}`, type: "MODEL_SWITCH", title: `Evaluate ${alternative.model.model_identifier}`, proposed: { model_identifier: alternative.model.model_identifier, model_id: alternative.model.id }, estimatedSaving: alternative.saving,
      blockers: [...common.blockers, "Registry capability match is not verified Execution Fabric target eligibility", "Privacy, residency, provider readiness and exact task requirements require independent checks"] });
  }
  const efforts = ["low", "medium", "high", "xhigh", "max"];
  const index = efforts.indexOf(base.reasoning_effort ?? "low");
  const lower = index > 0 ? efforts[index - 1] : undefined;
  recommendations.push({ ...common, key: `${base.id}:AGENT_VERSION:${criteriaVersion}`, type: "AGENT_VERSION", title: lower ? `Propose an agent version with ${lower} reasoning` : "Review an outcome-preserving agent version", proposed: lower ? { reasoning_effort: lower, system_prompt_unchanged: true, tool_permissions_unchanged: true } : { operation: "REVIEW_AGENT_VERSION", preserve_all_constraints: true } });
  return recommendations;
}