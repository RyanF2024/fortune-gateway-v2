import { z } from "zod";
import { checkAgentVersion } from "@/lib/assure/version.server";
import { submitRunAcceptReview } from "@/lib/accept/review.server";
import { acceptReviewReason } from "./accept-readiness";

const bindingSchema = z.object({ organizationId: z.string().uuid(), agentId: z.string().uuid(), versionId: z.string().uuid() });

/** The command accepts only a task id. Never trust a spec's version or permission hint. */
export function runVersionBinding(task: { organization_id?: unknown; agent_id?: unknown; metadata?: unknown }) {
  const metadata = task.metadata && typeof task.metadata === "object" && !Array.isArray(task.metadata) ? task.metadata as Record<string, unknown> : {};
  const parsed = bindingSchema.safeParse({ organizationId: task.organization_id, agentId: task.agent_id, versionId: metadata['agent_version_id'] });
  return parsed.success ? parsed.data : null;
}

export async function inspectRunAssure(caller: any, task: Parameters<typeof runVersionBinding>[0]) {
  const binding = runVersionBinding(task);
  if (!binding) return { binding: null, available: false, reason: "This run has no recorded agent version.", versionNumber: null, decision: null };
  const [version, role, decision] = await Promise.all([
    caller.from("agent_versions").select("id, version_number").eq("id", binding.versionId).eq("agent_id", binding.agentId).eq("organization_id", binding.organizationId).maybeSingle(),
    caller.rpc("has_org_role", { _org: binding.organizationId, _min: "DEVELOPER" }),
    caller.from("assure_decisions").select("id, verdict, assurance_level, created_at").eq("version_id", binding.versionId).eq("agent_id", binding.agentId).eq("organization_id", binding.organizationId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (version.error || !version.data || role.error || decision.error) return { binding: null, available: false, reason: "Agent version or assurance evidence is unavailable.", versionNumber: null, decision: null };
  return { binding, available: role.data === true, reason: role.data === true ? "" : "Developer rights are required.", versionNumber: version.data.version_number, decision: decision.data ? { id: decision.data.id, verdict: decision.data.verdict, level: decision.data.assurance_level, createdAt: new Date(decision.data.created_at).toISOString() } : null };
}

export async function executeRunAssure(caller: any, userId: string, taskId: string) {
  const { data: task, error } = await caller.from("ai_tasks").select("organization_id, agent_id, metadata").eq("id", taskId).maybeSingle();
  if (error || !task) throw new Error("Run not found or access denied");
  const binding = runVersionBinding(task);
  if (!binding) throw new Error("This run has no recorded agent version");
  const result = await checkAgentVersion(caller, userId, binding.versionId, binding);
  return { ...result, taskId, versionId: binding.versionId, assuranceLevel: "A1" as const };
}

export async function inspectRunAccept(caller: any, task: Parameters<typeof runVersionBinding>[0] & { id: string }) {
  const base = { kind: "acceptAction" as const, action: "accept.submit_review_request" as const, actionVersion: 1 as const, availability: "BLOCKED" as "BLOCKED" | "AVAILABLE", reason: "This run has no recorded agent version.", versionId: null as string | null, versionNumber: null as number | null, deploymentMode: "SHADOW" as const, trafficPercent: 0 as const, request: null as { id: string; status: string } | null };
  const binding = runVersionBinding(task);
  if (!binding) return base;
  const [version, role, assurance, request, limits] = await Promise.all([
    caller.from("agent_versions").select("version_number").eq("id", binding.versionId).eq("agent_id", binding.agentId).eq("organization_id", binding.organizationId).maybeSingle(),
    caller.rpc("has_org_role", { _org: binding.organizationId, _min: "DEVELOPER" }),
    caller.from("assure_decisions").select("verdict, risk, assurance_level, created_at").eq("version_id", binding.versionId).eq("agent_id", binding.agentId).eq("organization_id", binding.organizationId).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
    caller.from("accept_requests").select("id, status").eq("source_task_id", task.id).eq("organization_id", binding.organizationId).maybeSingle(),
    caller.from("accept_agent_limits").select("frozen, allowed_modes").eq("agent_id", binding.agentId).eq("organization_id", binding.organizationId).maybeSingle(),
  ]);
  if ([version, role, assurance, request, limits].some((r) => r.error) || !version.data) return { ...base, reason: "Acceptance evidence is unavailable." };
  const display = { ...base, versionId: binding.versionId, versionNumber: version.data.version_number, request: request.data };
  if (request.data) return { ...display, reason: "A review request already exists for this run." };
  if (role.data !== true) return { ...display, reason: "Developer rights are required." };
  const policy = assurance.data ? await caller.from("accept_policies").select("allowed_modes, prohibited_change_classes, minimum_assurance_level, evidence_max_age_hours").eq("organization_id", binding.organizationId).eq("risk_class", assurance.data.risk).eq("status", "ACTIVE").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle() : { data: null, error: null };
  if (policy.error) return { ...display, reason: "Acceptance policy evidence is unavailable." };
  const reason = acceptReviewReason(assurance.data, policy.data, limits.data);
  return { ...display, reason, availability: reason ? "BLOCKED" as const : "AVAILABLE" as const };
}

export async function executeRunAccept(caller: any, taskId: string) {
  return { ...await submitRunAcceptReview(caller, taskId), taskId };
}