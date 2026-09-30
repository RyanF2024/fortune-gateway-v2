// ACCEPT engine: pure, deterministic. Same inputs → same outcome. No composite score.
export type CheckId = "IDENTITY" | "VERSION_INTEGRITY" | "LINEAGE" | "PERFORMANCE_EVIDENCE" | "ASSURANCE_EVIDENCE" | "POLICY_COMPLIANCE" | "AUTHORITY" | "APPROVAL_REQUIREMENTS" | "DEPLOYMENT_ELIGIBILITY" | "EVIDENCE_FRESHNESS" | "AGENT_LIMITS";
export type CheckResult = "PASS" | "FAIL" | "MISSING" | "STALE" | "NEEDS_HUMAN" | "N/A";
export type Check = { id: CheckId; label: string; result: CheckResult; reason: string };
export type Outcome = "APPROVE" | "REJECT" | "REQUEST_EVIDENCE" | "MANUAL_REVIEW" | "EXPIRED";

export type EngineInput = {
  now: number;
  request: { change_class: string; risk_class: string; deployment_mode: string; requested_traffic_percent: number; agent_id: string; candidate_id: string | null };
  requesterRoleOk: boolean;
  version: { id: string; agent_id: string; parent_version_id: string | null; tool_slugs: string[] } | null;
  parentTools: string[] | null;
  candidate: { agent_id: string; saved_version_id: string | null } | null;
  policy: { id: string; version: number; required_performance: boolean; required_assurance: boolean; minimum_assurance_level: string; human_approval: boolean; dual_approval: boolean; required_roles: string[]; allowed_modes: string[]; max_traffic_percent: number; prohibited_change_classes: string[]; evidence_max_age_hours: number } | null;
  performance: { verdict: string; created_at: string } | null;
  assurance: { verdict: string; assurance_level: string; created_at: string } | null;
  limits?: { max_traffic_percent: number; allowed_modes: string[]; max_permits_per_day: number; frozen: boolean } | null;
  permitsLast24h?: number;
};

const LEVEL = (l: string) => ({ A1: 1, A2: 2, A3: 3, A4: 4 } as Record<string, number>)[l] ?? 0;
export const CHECK_LABELS: Record<CheckId, string> = {
  IDENTITY: "Identity", VERSION_INTEGRITY: "Version integrity", LINEAGE: "Lineage", PERFORMANCE_EVIDENCE: "Performance evidence",
  ASSURANCE_EVIDENCE: "Assurance evidence", POLICY_COMPLIANCE: "Policy compliance", AUTHORITY: "Authority",
  APPROVAL_REQUIREMENTS: "Approval requirements", DEPLOYMENT_ELIGIBILITY: "Deployment eligibility", EVIDENCE_FRESHNESS: "Evidence freshness", AGENT_LIMITS: "Agent limits",
};

export function evaluateAcceptance(i: EngineInput): { outcome: Outcome; reason: string; checks: Check[] } {
  const c: Check[] = [];
  const add = (id: CheckId, result: CheckResult, reason: string) => c.push({ id, label: CHECK_LABELS[id], result, reason });
  const p = i.policy;

  add("IDENTITY", i.requesterRoleOk ? "PASS" : "FAIL", i.requesterRoleOk ? "Requester is a developer or above in this organisation." : "Requester no longer has developer rights here.");

  if (!i.version) add("VERSION_INTEGRITY", "FAIL", "Version not found.");
  else if (i.version.agent_id !== i.request.agent_id) add("VERSION_INTEGRITY", "FAIL", "Version belongs to a different agent.");
  else add("VERSION_INTEGRITY", "PASS", "Version exists, is immutable and matches the agent; content fingerprint recorded.");

  if (i.request.candidate_id) {
    if (!i.candidate) add("LINEAGE", "FAIL", "Linked proposed change not found.");
    else if (i.candidate.agent_id !== i.request.agent_id) add("LINEAGE", "FAIL", "Proposed change is for another agent.");
    else if (i.candidate.saved_version_id !== i.version?.id) add("LINEAGE", "FAIL", "This version was not saved from the linked proposed change.");
    else add("LINEAGE", "PASS", "Version was saved from the linked proposed change.");
  } else add("LINEAGE", i.version?.parent_version_id ? "PASS" : "PASS", i.version?.parent_version_id ? "Version has a recorded parent." : "First version of this agent (no parent).");

  const maxAgeMs = (p?.evidence_max_age_hours ?? 168) * 3600e3;
  const stale: string[] = [];
  if (!p || !p.required_performance) add("PERFORMANCE_EVIDENCE", "N/A", "Not required by the rule.");
  else if (!i.performance) add("PERFORMANCE_EVIDENCE", "MISSING", "No replay evaluation found. Run a replay experiment and scoring in Improve.");
  else if (i.performance.verdict !== "ACCEPT") add("PERFORMANCE_EVIDENCE", "FAIL", `Latest replay evaluation was ${i.performance.verdict}.`);
  else { add("PERFORMANCE_EVIDENCE", "PASS", "Replay evaluation ACCEPT."); if (i.now - +new Date(i.performance.created_at) > maxAgeMs) stale.push("performance"); }

  if (!p || !p.required_assurance) add("ASSURANCE_EVIDENCE", "N/A", "Not required by the rule.");
  else if (!i.assurance) add("ASSURANCE_EVIDENCE", "MISSING", "No assurance decision for this version. Run assurance first.");
  else if (!["APPROVE", "GRANDFATHERED"].includes(i.assurance.verdict)) add("ASSURANCE_EVIDENCE", "FAIL", `Assurance verdict is ${i.assurance.verdict}.`);
  else if (i.assurance.verdict !== "GRANDFATHERED" && LEVEL(i.assurance.assurance_level) < LEVEL(p.minimum_assurance_level)) add("ASSURANCE_EVIDENCE", "MISSING", `Assurance level ${i.assurance.assurance_level} is below the required ${p.minimum_assurance_level}. Run behaviour tests.`);
  else { add("ASSURANCE_EVIDENCE", "PASS", `Assurance ${i.assurance.verdict} at ${i.assurance.assurance_level}.`); if (i.assurance.verdict !== "GRANDFATHERED" && i.now - +new Date(i.assurance.created_at) > maxAgeMs) stale.push("assurance"); }

  if (i.request.risk_class === "PROTECTED") add("POLICY_COMPLIANCE", "FAIL", "Protected changes are never acceptance candidates.");
  else if (!p) add("POLICY_COMPLIANCE", "FAIL", `No active acceptance rule for ${i.request.risk_class} risk. An admin must add one.`);
  else if (p.prohibited_change_classes.includes(i.request.change_class)) add("POLICY_COMPLIANCE", "FAIL", `Rule bans ${i.request.change_class} changes.`);
  else add("POLICY_COMPLIANCE", "PASS", `Governed by rule v${p.version}.`);

  const gained = i.version && i.parentTools ? i.version.tool_slugs.filter((t) => !i.parentTools!.includes(t)) : [];
  const expands = i.request.change_class === "AUTHORITY_EXPANSION" || gained.length > 0;
  if (!expands) add("AUTHORITY", "PASS", "No new tools or authority compared with the parent version.");
  else if (p?.human_approval) add("AUTHORITY", "NEEDS_HUMAN", `Authority expands${gained.length ? ` (new tools: ${gained.join(", ")})` : ""}; a person must approve.`);
  else add("AUTHORITY", "FAIL", `Authority expands${gained.length ? ` (new tools: ${gained.join(", ")})` : ""} but the rule allows no human approval path.`);

  if (!p) add("APPROVAL_REQUIREMENTS", "N/A", "No rule.");
  else if (p.human_approval) add("APPROVAL_REQUIREMENTS", "NEEDS_HUMAN", `${p.dual_approval ? "Two people" : "One person"} with role ${p.required_roles.join(" or ")} must approve.`);
  else add("APPROVAL_REQUIREMENTS", "PASS", "Rule allows authorization by fixed rules alone.");

  if (!p) add("DEPLOYMENT_ELIGIBILITY", "N/A", "No rule.");
  else if (!p.allowed_modes.includes(i.request.deployment_mode)) add("DEPLOYMENT_ELIGIBILITY", "FAIL", `${i.request.deployment_mode} rollout not allowed (allowed: ${p.allowed_modes.join(", ")}).`);
  else if (i.request.requested_traffic_percent > p.max_traffic_percent) add("DEPLOYMENT_ELIGIBILITY", "FAIL", `${i.request.requested_traffic_percent}% traffic exceeds the ${p.max_traffic_percent}% limit.`);
  else add("DEPLOYMENT_ELIGIBILITY", "PASS", `${i.request.deployment_mode} at ${i.request.requested_traffic_percent}% is within limits.`);

  add("EVIDENCE_FRESHNESS", stale.length ? "STALE" : "PASS", stale.length ? `${stale.join(" and ")} evidence is older than ${p?.evidence_max_age_hours}h. Re-run it.` : "All evidence within its validity window.");

  const l = i.limits;
  if (!l) add("AGENT_LIMITS", "N/A", "No automatic limits set for this agent.");
  else if (l.frozen) add("AGENT_LIMITS", "FAIL", "This agent is frozen; nothing can go live until an admin unfreezes it.");
  else if (!l.allowed_modes.includes(i.request.deployment_mode)) add("AGENT_LIMITS", "FAIL", `This agent only allows ${l.allowed_modes.join(", ")} rollouts.`);
  else if (i.request.deployment_mode !== "FULL" && i.request.requested_traffic_percent > l.max_traffic_percent) add("AGENT_LIMITS", "FAIL", `${i.request.requested_traffic_percent}% is above this agent's ${l.max_traffic_percent}% traffic limit.`);
  else if ((i.permitsLast24h ?? 0) >= l.max_permits_per_day) add("AGENT_LIMITS", "FAIL", `This agent already had ${i.permitsLast24h} go-live permissions in the last 24 hours (limit ${l.max_permits_per_day}).`);
  else add("AGENT_LIMITS", "PASS", "Within this agent's automatic limits.");

  const has = (r: CheckResult) => c.filter((x) => x.result === r);
  if (has("FAIL").length) return { outcome: "REJECT", checks: c, reason: has("FAIL").map((x) => x.reason).join(" ") };
  if (has("MISSING").length) return { outcome: "REQUEST_EVIDENCE", checks: c, reason: has("MISSING").map((x) => x.reason).join(" ") };
  if (has("STALE").length) return { outcome: "EXPIRED", checks: c, reason: has("STALE").map((x) => x.reason).join(" ") };
  if (has("NEEDS_HUMAN").length) return { outcome: "MANUAL_REVIEW", checks: c, reason: "All checks pass; the rule requires human approval." };
  return { outcome: "APPROVE", checks: c, reason: "All checks pass under the rule; no human approval required." };
}

export const STATUS_FOR: Record<string, string> = {
  APPROVE: "APPROVED", REJECT: "REJECTED", REQUEST_EVIDENCE: "NEEDS_EVIDENCE", MANUAL_REVIEW: "HUMAN_REVIEW",
  EXPIRED: "EXPIRED", SUPERSEDED: "SUPERSEDED", CANCELLED: "CANCELLED", REVOKED: "REVOKED",
};
