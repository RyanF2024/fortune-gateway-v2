import { z } from "zod";
import { checkAgentVersion } from "@/lib/assure/version.server";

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
  return { binding, available: role.data === true, reason: role.data === true ? "" : "Developer rights are required.", versionNumber: version.data.version_number, decision: decision.data ? { id: decision.data.id, verdict: decision.data.verdict, level: decision.data.assurance_level, createdAt: decision.data.created_at } : null };
}

export async function executeRunAssure(caller: any, userId: string, taskId: string) {
  const { data: task, error } = await caller.from("ai_tasks").select("organization_id, agent_id, metadata").eq("id", taskId).maybeSingle();
  if (error || !task) throw new Error("Run not found or access denied");
  const binding = runVersionBinding(task);
  if (!binding) throw new Error("This run has no recorded agent version");
  const result = await checkAgentVersion(caller, userId, binding.versionId, binding);
  return { ...result, taskId, versionId: binding.versionId, assuranceLevel: "A1" as const };
}