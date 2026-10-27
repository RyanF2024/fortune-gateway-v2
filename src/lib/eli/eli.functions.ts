import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { detectRepeatedInputs, ELI_EVIDENCE_LIMIT, ELI_TASK_LIMIT, type EliEvaluation, type EliTask } from "./evidence";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { criteriaSchema, recommendForVersion, type VersionEvidence, type RecommendationModel } from "./criteria";
import { hybridEvidence } from "./hybrid";
import { outcomeEconomics, type TaskEvaluation } from "../outcome/economics";

const scopeSchema = z.object({ org: z.string().uuid() }).strict();
async function loadEvidence(db: SupabaseClient<Database>, org: string) {
  const from = new Date(Date.now() - 30 * 86400_000).toISOString();
  const { data: t, error } = await db.from("ai_tasks").select("id, organization_id, application_id, agent_id, selected_model_id, status, input_snapshot, metadata, cost_amount, fabric_policy_id, created_at, input_tokens, output_tokens").eq("organization_id", org).gte("created_at", from).order("created_at", { ascending: false }).order("id").limit(ELI_TASK_LIMIT + 1);
  if (error) throw new Error("Execution evidence could not be loaded.");
  const tasks = (t ?? []).slice(0, ELI_TASK_LIMIT) as EliTask[];
  const ids = tasks.map(task => task.id);
  const [e, attempts, context, candidates] = await Promise.all([
    ids.length ? db.from("outcome_evaluations").select("id, task_id, definition_key, definition_version, method, status, conclusion, dimensions").eq("organization_id", org).in("task_id", ids).order("created_at", { ascending: false }).limit(ELI_EVIDENCE_LIMIT + 1) : Promise.resolve({ data: [], error: null }),
    ids.length ? db.from("ai_executions").select("id, task_id, attempt_number, status, execution_target_id, dispatch_evidence").eq("organization_id", org).in("task_id", ids).limit(ELI_EVIDENCE_LIMIT + 1) : Promise.resolve({ data: [], error: null }),
    db.from("context_assemblies").select("id, status, policy_version, implementation_version, duration_ms").eq("organization_id", org).gte("created_at", from).order("created_at", { ascending: false }).limit(21),
    db.from("improvement_candidates").select("id, title, status, base_version_id, eli_metadata, created_at").eq("organization_id", org).not("eli_metadata", "is", null).order("created_at", { ascending: false }).limit(51),
  ]);
  if (e.error || attempts.error || context.error || candidates.error) throw new Error("Some ELI evidence could not be loaded; analysis is incomplete.");
  const truncated = (t?.length ?? 0) > ELI_TASK_LIMIT || (e.data?.length ?? 0) > ELI_EVIDENCE_LIMIT || (attempts.data?.length ?? 0) > ELI_EVIDENCE_LIMIT;
  const evals = (e.data ?? []).slice(0, ELI_EVIDENCE_LIMIT) as unknown as EliEvaluation[];
  const opportunities = await detectRepeatedInputs(org, tasks, evals);
  const [agents, policies, versions, models] = await Promise.all([
    db.from("agents").select("id, name").eq("organization_id", org).limit(101),
    db.from("acceptance_policies").select("agent_id, eli_outcome_criteria").eq("organization_id", org).limit(101),
    db.from("agent_versions").select("id, agent_id, system_prompt, model_identifier, reasoning_effort, cache_enabled, tool_slugs").eq("organization_id", org).order("created_at", { ascending: false }).limit(101),
    db.from("models").select("id, model_identifier, status, capabilities, input_cost_per_unit, output_cost_per_unit").eq("organization_id", org).limit(101),
  ]);
  if (agents.error || policies.error || versions.error || models.error) throw new Error("Outcome criteria or recommendation evidence unavailable.");
  const [targets, executionPolicies] = await Promise.all([
    db.from("execution_targets").select("id,name,target_kind,status,model_id,readiness_status,readiness_checked_at").eq("organization_id",org).limit(101),
    db.from("execution_policies").select("id,agent_id,mode,allowed_target_ids,hybrid_safety").eq("organization_id",org).eq("active",true).limit(101),
  ]);
  if (targets.error || executionPolicies.error) throw new Error("Hybrid evidence unavailable; no readiness or privacy compliance can be inferred.");
  const hybrid = hybridEvidence(targets.data ?? [], (attempts.data ?? []).slice(0,ELI_EVIDENCE_LIMIT), executionPolicies.data ?? []);
  const outcomes = outcomeEconomics((t ?? []).slice(0, ELI_TASK_LIMIT), evals as TaskEvaluation[], (attempts.data ?? []).slice(0, ELI_EVIDENCE_LIMIT));
  const criteria = (policies.data ?? []).flatMap(p => {
    const history = Array.isArray(p.eli_outcome_criteria) ? p.eli_outcome_criteria : [];
    const last = history[history.length - 1] as { version?: number; criteria?: unknown } | undefined;
    const parsed = criteriaSchema.safeParse(last?.criteria);
    return parsed.success && last?.version ? [{ agentId: p.agent_id, version: last.version, criteria: parsed.data }] : [];
  });
  const recommendations = (versions.data ?? []).slice(0, 100).flatMap(base => {
    const policy = criteria.find(p => p.agentId === base.agent_id);
    return policy ? recommendForVersion(base as VersionEvidence, tasks, evals, policy.criteria, policy.version, (models.data ?? []).slice(0, 100) as RecommendationModel[]) : [];
  }).slice(0, 100);
  for (const r of recommendations) {
    const options = hybrid.filter(h => h.modelId === models.data?.find(m => m.model_identifier === r.proposed["model_identifier"])?.id || h.policies.some(p => p.agentId === r.agentId));
    if (r.type === "MODEL_SWITCH" || r.type === "AGENT_VERSION") {
      r.proposed["hybrid_review"] = options.length ? options.map(h => h.targetId).join(",") : "NO_POLICY_APPROVED_OPTION";
      r.blockers.push(...options.map(h => `Hybrid ${h.name}: readiness ${h.readiness}; privacy ${h.privacy}; ${h.attempts} attempts / ${h.retries} additional attempts. Independent task eligibility, approval and outcome comparison required.`));
    }
  }
  return { opportunities, recommendations, criteria, agents: (agents.data ?? []).slice(0, 100), taskCount: tasks.length, evaluationCount: evals.length, attemptCount: Math.min(attempts.data?.length ?? 0, ELI_EVIDENCE_LIMIT), truncated: truncated || [agents.data, policies.data, versions.data, models.data].some(rows => (rows?.length ?? 0) > 100),
    hybrid, outcomeSummary: outcomes.summary, executionOutcomes: outcomes.rows.map(row => ({ ...row, agentId: tasks.find(t => t.id === row.taskId)?.agent_id ?? null, targetIds: (attempts.data ?? []).filter(a => a.task_id === row.taskId && a.execution_target_id).map(a => a.execution_target_id), status: tasks.find(t => t.id === row.taskId)?.status ?? "UNKNOWN" })), hybridTruncated: (targets.data?.length ?? 0)>100 || (executionPolicies.data?.length ?? 0)>100,
    context: (context.data ?? []).slice(0, 20), contextTruncated: (context.data?.length ?? 0) > 20,
    candidates: (candidates.data ?? []).slice(0, 50), candidatesTruncated: (candidates.data?.length ?? 0) > 50,
    productionApplication: false, costBasis: "CONFIGURED_RATE_ATTRIBUTION", overhead: null, netSavings: null };
}

export const analyseEli = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(i => scopeSchema.parse(i)).handler(async ({ data, context }) => {
    const { data: member, error } = await context.supabase.rpc("is_org_member", { _org: data.org });
    if (error || !member) throw new Error("Workspace access required.");
    return loadEvidence(context.supabase, data.org);
  });

export const saveEliCriteria = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(i => z.object({ org: z.string().uuid(), agentId: z.string().uuid(), criteria: criteriaSchema }).strict().parse(i))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: allowed, error: roleError } = await db.rpc("has_org_role", { _org: data.org, _min: "ADMIN" });
    if (roleError || !allowed) throw new Error("Admin role required to define outcome criteria.");
    const { data: agent, error: agentError } = await db.from("agents").select("id").eq("id", data.agentId).eq("organization_id", data.org).single();
    if (agentError || !agent) throw new Error("Agent unavailable in this workspace.");
    const { data: existing, error: policyError } = await db.from("acceptance_policies").select("eli_outcome_criteria").eq("agent_id", agent.id).eq("organization_id", data.org).maybeSingle();
    if (policyError) throw new Error("Outcome criteria unavailable.");
    const history = Array.isArray(existing?.eli_outcome_criteria) ? existing.eli_outcome_criteria : [];
    if (history.length >= 50) throw new Error("Criteria history limit reached.");
    const next = [...history, { version: history.length + 1, criteria: data.criteria, created_by: context.userId, created_at: new Date().toISOString() }];
    const row = { agent_id: agent.id, organization_id: data.org, updated_by: context.userId, eli_outcome_criteria: next };
    const result = existing ? await db.from("acceptance_policies").update(row).eq("agent_id", agent.id).eq("organization_id", data.org).select("agent_id").single() : await db.from("acceptance_policies").insert(row).select("agent_id").single();
    if (result.error || !result.data) throw new Error("Criteria could not be saved; refresh to check for a concurrent revision.");
    return { version: history.length + 1 };
  });

export const feedEliRecommendation = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(i => z.object({ org: z.string().uuid(), key: z.string().min(1).max(250) }).strict().parse(i))
  .handler(async ({ data, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_org_role", { _org: data.org, _min: "DEVELOPER" });
    if (roleError || !allowed) throw new Error("Developer role required to feed recommendations into Improve.");
    const evidence = await loadEvidence(context.supabase, data.org);
    if (evidence.truncated || evidence.hybridTruncated) throw new Error("Recommendation evidence is truncated.");
    const recommendation = evidence.recommendations.find(r => r.key === data.key);
    if (!recommendation) throw new Error("Recommendation unavailable; refresh the evidence.");
    const { data: base, error } = await context.supabase.from("agent_versions").select("id, agent_id, system_prompt, model_identifier, reasoning_effort, cache_enabled").eq("id", recommendation.baseVersionId).eq("organization_id", data.org).single();
    if (error || !base) throw new Error("Baseline unavailable.");
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([recommendation.key, recommendation.taskIds])));
    const key = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const metadata = { version: 2, detection_key: key, type: recommendation.type, risk: "HIGH", validation: "INCONCLUSIVE", production_application: false, task_ids: recommendation.taskIds, evaluation_ids: recommendation.evaluationIds, criteria_version: recommendation.criteriaVersion, criteria: recommendation.criteria,
      proposed_recommendation: recommendation.proposed, baseline_outcome: recommendation.baselineState, blockers: recommendation.blockers, estimated_saving: recommendation.estimatedSaving, cost_basis: "CONFIGURED_RATE_ESTIMATE", net_savings: null, operating_overhead: null };
    const { data: row, error: insertError } = await supabaseAdmin.from("improvement_candidates").insert({ organization_id: data.org, agent_id: base.agent_id, base_version_id: base.id, title: recommendation.title, rationale: "ELI outcome-constrained advisory recommendation. Baseline checks are not candidate validation or production authorisation.", origin: "TEMPLATE", diagnosis_rule: `ELI_${recommendation.type}_V2`, status: "PROPOSED", created_by: context.userId, proposal: { system_prompt: base.system_prompt, model_identifier: base.model_identifier, reasoning_effort: base.reasoning_effort, cache_enabled: base.cache_enabled }, eli_metadata: metadata, screening: { pass: false, checks: [{ check: "candidate outcome validation", pass: false, detail: recommendation.blockers.join("; ") }] } }).select("id").single();
    if (insertError?.code === "23505") {
      const { data: duplicate } = await context.supabase.from("improvement_candidates").select("id").eq("organization_id", data.org).eq("eli_metadata->>detection_key", key).maybeSingle();
      if (duplicate) return { id: duplicate.id, created: false };
    }
    if (insertError || !row) throw new Error("Recommendation could not be recorded in Improve.");
    return { id: row.id, created: true };
  });

export const recordEliCandidate = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(i => scopeSchema.extend({ key: z.string().regex(/^[a-f0-9]{64}$/) }).strict().parse(i))
  .handler(async ({ data, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_org_role", { _org: data.org, _min: "DEVELOPER" });
    if (roleError || !allowed) throw new Error("Developer role required to record an ELI candidate.");
    const evidence = await loadEvidence(context.supabase, data.org);
    if (evidence.truncated) throw new Error("Evidence exceeds the bounded population; narrow the scope before recording a candidate.");
    const opportunity = evidence.opportunities.find(o => o.key === data.key);
    if (!opportunity?.baseVersionId || !opportunity.agentId) throw new Error("Repeated work needs a recorded agent version before it can enter IMPROVE.");
    const { data: base, error } = await context.supabase.from("agent_versions").select("id, organization_id, agent_id, system_prompt, model_identifier, reasoning_effort, cache_enabled").eq("id", opportunity.baseVersionId).eq("organization_id", data.org).eq("agent_id", opportunity.agentId).maybeSingle();
    if (error || !base) throw new Error("The baseline agent version is unavailable.");
    const detectionHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([opportunity.key, opportunity.taskIds])));
    const detectionKey = Array.from(new Uint8Array(detectionHash), b => b.toString(16).padStart(2, "0")).join("");
    const metadata = { version: 1, detection_key: detectionKey, type: "DUPLICATE_WORK_ELIMINATION", risk: "HIGH", validation: "INCONCLUSIVE", production_application: false,
      task_ids: opportunity.taskIds, evaluation_ids: opportunity.evaluationIds, application_id: opportunity.applicationId, model_id: opportunity.modelId,
      baseline: { first: opportunity.first, last: opportunity.last, task_count: opportunity.taskIds.length },
      proposed_operation: "REVIEW_REPEAT_SEMANTICS_ONLY", estimated_benefit: null, operating_overhead: null, net_savings: null, cost_basis: evidence.costBasis,
      blockers: ["Effective options and side-effect semantics unproven", "No task-specific paired outcome rubric", "No independent safety/reliability comparison", "No measured optimisation overhead", "No authorised production application"],
      required_approval: "EXISTING_ACCEPT_ASSURE_AND_ROLLOUT", rollback: "No effective behaviour changed; future executable changes require separate governed versions" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing, error: existingError } = await context.supabase.from("improvement_candidates").select("id").eq("organization_id", data.org).eq("eli_metadata->>detection_key", detectionKey).maybeSingle();
    if (existingError) throw new Error("Candidate history could not be checked.");
    if (existing) return { id: existing.id, created: false };
    const { data: row, error: insertError } = await supabaseAdmin.from("improvement_candidates").insert({ organization_id: data.org, agent_id: base.agent_id, base_version_id: base.id,
      title: "Review repeated recorded inputs", rationale: "Exact recorded inputs repeat within one application/model/agent-version scope. Options, intentional repetitions, safe reuse and required outcomes remain unproven; no executable change proposed.",
      diagnosis_rule: "ELI_REPEATED_INPUT_V1", origin: "TEMPLATE", status: "PROPOSED",
      proposal: { system_prompt: base.system_prompt, model_identifier: base.model_identifier, reasoning_effort: base.reasoning_effort, cache_enabled: base.cache_enabled },
      eli_metadata: metadata, screening: { pass: false, checks: [{ check: "advisory only", pass: false, detail: "Task-specific validation and production application unavailable." }] }, created_by: context.userId }).select("id").single();
    if (insertError?.code === "23505") {
      const { data: duplicate } = await context.supabase.from("improvement_candidates").select("id").eq("organization_id", data.org).eq("eli_metadata->>detection_key", detectionKey).maybeSingle();
      if (duplicate) return { id: duplicate.id, created: false };
    }
    if (insertError || !row) throw new Error("ELI candidate could not be recorded.");
    return { id: row.id, created: true };
  });