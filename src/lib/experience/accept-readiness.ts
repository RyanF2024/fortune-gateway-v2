/** Display hint only. The transaction independently rechecks every prerequisite. */
export function acceptReviewReason(assurance: { verdict: string; risk: string; assurance_level: string; created_at: string } | null, policy: { allowed_modes: string[]; prohibited_change_classes: string[]; minimum_assurance_level: string; evidence_max_age_hours: number } | null, limits: { frozen: boolean; allowed_modes: string[] } | null, now = Date.now()) {
  if (!assurance || assurance.verdict !== "APPROVE") return "An explicit ASSURE APPROVE for this exact version is required.";
  if (!["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(assurance.risk)) return "Assurance risk is unavailable or protected.";
  if (!policy) return "No active acceptance rule for this risk. An admin must add one.";
  if (!policy.allowed_modes.includes("SHADOW") || policy.prohibited_change_classes.includes("AGENT_CONFIGURATION")) return "The acceptance rule does not allow this shadow review.";
  if (!["A1", "A2", "A3", "A4"].includes(assurance.assurance_level) || assurance.assurance_level < policy.minimum_assurance_level) return "More assurance evidence is required by the acceptance rule.";
  const at = Date.parse(assurance.created_at);
  if (!Number.isFinite(at) || at > now || now - at > policy.evidence_max_age_hours * 3600000) return "Assurance evidence is stale.";
  if (limits && (limits.frozen || !limits.allowed_modes.includes("SHADOW"))) return "This agent is frozen or shadow review is not allowed.";
  return "";
}