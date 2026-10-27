import { hybridSafetySchema, destinationAllowed } from "../fabric/hybrid-safety";
export type HybridTargetEvidence = { id: string; name: string; target_kind: string; status: string; readiness_status: string; readiness_checked_at: string | null; model_id: string };
export type HybridAttemptEvidence = { id: string; task_id: string; attempt_number: number; execution_target_id: string | null; dispatch_evidence: unknown };
export function hybridEvidence(targets: HybridTargetEvidence[], attempts: HybridAttemptEvidence[], policies: { id: string; agent_id: string | null; mode: string; allowed_target_ids: string[]; hybrid_safety: unknown }[], now = Date.now()) {
  return targets.slice(0, 100).map(target => {
    const relevant = attempts.filter(a => a.execution_target_id === target.id);
    const fresh = target.readiness_checked_at !== null && Number.isFinite(Date.parse(target.readiness_checked_at)) && now - Date.parse(target.readiness_checked_at) >= 0 && now - Date.parse(target.readiness_checked_at) <= 60000;
    const scoped = policies.filter(p => p.allowed_target_ids.includes(target.id)).flatMap(p => {
      const safety = hybridSafetySchema.safeParse(p.hybrid_safety);
      return safety.success && destinationAllowed(safety.data, p.mode, { id: target.id, kind: target.target_kind }) ? [{ policyId: p.id, agentId: p.agent_id }] : [];
    });
    const privacyPass = relevant.filter(a => {
      const e = a.dispatch_evidence;
      return e && typeof e === "object" && "privacy_check" in e && e.privacy_check === "PASS" && "data_contract" in e && e.data_contract === "SUPPLIED_MESSAGES_ONLY" && "policy_id" in e && typeof e.policy_id === "string" && "policy_version" in e && typeof e.policy_version === "number" && Number.isSafeInteger(e.policy_version) && e.policy_version > 0;
    }).length;
    return { targetId: target.id, name: target.name, modelId: target.model_id, kind: target.target_kind, readiness: fresh && target.status === "ACTIVE" && target.readiness_status === "READY" ? "CONDITIONAL" : "INSUFFICIENT EVIDENCE", recordedReadiness: target.readiness_status, fresh, attempts: relevant.length, retries: relevant.filter(a => a.attempt_number > 1).length, privacy: relevant.length && privacyPass === relevant.length ? "RECORDED CHECKS PASS" : "INSUFFICIENT EVIDENCE", privacyPass, policies: scoped, taskIds: relevant.map(a => a.task_id), executionIds: relevant.map(a => a.id) };
  });
}