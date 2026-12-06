import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { loadCandidateTargets } from "@/lib/fabric/shadow.server";
import { assembleContext } from "./assemble";
import { policyConfigSchema, type AssemblyRequest, type ContextPolicy } from "./contracts";

export async function inspectContext(db: SupabaseClient<Database>, actor: string, request: AssemblyRequest) {
  const started = Date.now();
  const { data: allowed, error: permissionError } = await db.rpc("has_org_role", { _org: request.org, _min: "OPERATOR" });
  if (permissionError || !allowed) throw new Error("Operator access required.");
  const { data: policy, error: pe } = await db.from("context_policies").select("*").eq("id", request.policy).eq("organization_id", request.org).single();
  if (pe || !policy) throw new Error("Context policy unavailable.");
  const parsed = policyConfigSchema.parse({ name: policy.name, allowed_source_ids: policy.allowed_source_ids, required_source_ids: policy.required_source_ids, privacy_classes: policy.privacy_classes, trust_levels: policy.trust_levels, residency_region: policy.residency_region, local_only: policy.local_only, max_bytes: policy.max_bytes, token_budget: policy.token_budget, reserved_tokens: policy.reserved_tokens, output_tokens: policy.output_tokens, allow_partial: policy.allow_partial, overflow: policy.overflow, redact_email: policy.redact_email });
  if (request.task) {
    const { data: task } = await db.from("ai_tasks").select("application_id,agent_id").eq("id", request.task).eq("organization_id", request.org).single();
    if (!task || task.application_id !== policy.application_id || task.agent_id !== policy.agent_id) throw new Error("Task scope does not match the context policy.");
  }
  const ids = [...new Set(request.items.map(i => i.source))];
  const { data: sources, error: se } = ids.length ? await db.from("context_sources").select("*").eq("organization_id", request.org).in("id", ids) : { data: [], error: null };
  if (se) throw new Error("Sources unavailable.");
  const { data: targetRow, error: te } = await db.from("execution_targets").select("id").eq("id", request.target).eq("organization_id", request.org).single();
  if (te || !targetRow) throw new Error("Target unavailable.");
  const candidates = await loadCandidateTargets(db, request.org);
  const target = candidates.find(c => c.id === request.target);
  if (!target) throw new Error("Target evidence unavailable.");
  const result = await assembleContext({ scope: { org: request.org, app: policy.application_id, agent: policy.agent_id, actor, member: true, now: new Date().toISOString() }, policy: { ...parsed, id: policy.id, organization_id: policy.organization_id, application_id: policy.application_id, agent_id: policy.agent_id, version: policy.version } satisfies ContextPolicy, sources: sources ?? [], items: request.items, target });
  // Never send source bodies, source digests or transient assembled payload to the metadata store.
  const { segments: _segments, ...evidence } = result;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error: writeError } = await supabaseAdmin.from("context_assemblies").insert({ id: result.id, organization_id: request.org, application_id: policy.application_id, agent_id: policy.agent_id, task_id: request.task ?? null, policy_id: policy.id, actor_id: actor, target_id: target.id, status: result.status, implementation_version: result.implementation_version, policy_version: result.policy_version, integrity_digest: result.integrity, evidence: evidence as unknown as NonNullable<Json>, duration_ms: Date.now() - started });
  if (writeError) throw new Error("Assembly evidence could not be confirmed.");
  return evidence;
}