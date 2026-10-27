import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { detectRepeatedInputs, ELI_EVIDENCE_LIMIT, ELI_TASK_LIMIT, type EliEvaluation, type EliTask } from "./evidence";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const scopeSchema = z.object({ org: z.string().uuid() }).strict();
async function loadEvidence(db: SupabaseClient<Database>, org: string) {
  const from = new Date(Date.now() - 30 * 86400_000).toISOString();
  const { data: t, error } = await db.from("ai_tasks").select("id, organization_id, application_id, agent_id, selected_model_id, status, input_snapshot, metadata, cost_amount, created_at").eq("organization_id", org).gte("created_at", from).order("created_at", { ascending: false }).order("id").limit(ELI_TASK_LIMIT + 1);
  if (error) throw new Error("Execution evidence could not be loaded.");
  const tasks = (t ?? []).slice(0, ELI_TASK_LIMIT) as EliTask[];
  const ids = tasks.map(task => task.id);
  const [e, attempts, context, candidates] = await Promise.all([
    ids.length ? db.from("outcome_evaluations").select("id, task_id, definition_key, definition_version, method, status, conclusion, dimensions").eq("organization_id", org).in("task_id", ids).order("created_at", { ascending: false }).limit(ELI_EVIDENCE_LIMIT + 1) : Promise.resolve({ data: [], error: null }),
    ids.length ? db.from("ai_executions").select("id, task_id, attempt_number, status").eq("organization_id", org).in("task_id", ids).limit(ELI_EVIDENCE_LIMIT + 1) : Promise.resolve({ data: [], error: null }),
    db.from("context_assemblies").select("id, status, policy_version, implementation_version, duration_ms").eq("organization_id", org).gte("created_at", from).order("created_at", { ascending: false }).limit(21),
    db.from("improvement_candidates").select("id, title, status, base_version_id, eli_metadata, created_at").eq("organization_id", org).not("eli_metadata", "is", null).order("created_at", { ascending: false }).limit(51),
  ]);
  if (e.error || attempts.error || context.error || candidates.error) throw new Error("Some ELI evidence could not be loaded; analysis is incomplete.");
  const truncated = (t?.length ?? 0) > ELI_TASK_LIMIT || (e.data?.length ?? 0) > ELI_EVIDENCE_LIMIT || (attempts.data?.length ?? 0) > ELI_EVIDENCE_LIMIT;
  const evals = (e.data ?? []).slice(0, ELI_EVIDENCE_LIMIT) as unknown as EliEvaluation[];
  const opportunities = await detectRepeatedInputs(org, tasks, evals);
  return { opportunities, taskCount: tasks.length, evaluationCount: evals.length, attemptCount: Math.min(attempts.data?.length ?? 0, ELI_EVIDENCE_LIMIT), truncated,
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