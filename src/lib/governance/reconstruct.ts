/**
 * Build 12 decision evidence reconstruction. Pure and deterministic over canonical rows read under caller RLS.
 * Evidence quality (VERIFIED…) is kept separate from operational status and never grants or implies authority.
 */
import { classifyOutcome, type EvalRow } from "@/lib/outcome/evaluate";

export type EvidenceStatus = "VERIFIED" | "CONDITIONAL" | "UNTESTED" | "BLOCKED" | "INSUFFICIENT_EVIDENCE";
export type Section = { key: string; title: string; status: EvidenceStatus; facts: string[]; derived: string[] };
export type Change = { what: string; effect: string };
export type Reconstruction = {
  taskId: string; sections: Section[]; contradictions: string[]; laterChanges: Change[];
  compliance: { state: "CONSISTENT_WITH_RECORDED_CONDITIONS" | "CANNOT_ESTABLISH" | "CONTRADICTED"; reason: string };
  grantsAuthority: false;
};

type Task = { id: string; created_at: string; status: string; agent_id: string | null; api_key_id: string | null; application_id: string; selected_model_id: string | null; fabric_policy_id: string | null; metadata: Record<string, unknown> | null };
type Decision = { id: string; rule: string; reason: string; selected_model_id: string | null; execution_policy_id: string | null; execution_target_id: string | null; dispatched_target_id: string | null; created_at: string };
type Attempt = { id: string; attempt_number: number; status: string; model_id: string | null; execution_target_id: string | null; parent_execution_id: string | null; routing_decision_id: string | null; dispatch_evidence: unknown };
type Version = { id: string; agent_id: string; version_number: number } | null;
type Permit = { id: string; agent_id: string; version_id: string; issued_at: string; expires_at: string; revoked_at: string | null; deployment_mode: string } ;
type Policy = { id: string; version: number; active: boolean };
type Assure = { verdict: string; created_at: string; version_id: string | null };
export type ReconstructInput = { task: Task; decisions: Decision[]; attempts: Attempt[]; version: Version; activeVersionId: string | null; permits: Permit[]; policies: Policy[]; assure: Assure[]; evals: EvalRow[]; eventCount: number; now: string };

const ev = (a: Attempt) => (a.dispatch_evidence && typeof a.dispatch_evidence === "object" ? a.dispatch_evidence as Record<string, unknown> : {});

export function reconstructDecision(i: ReconstructInput): Reconstruction {
  const t = i.task, at = t.created_at, contradictions: string[] = [], laterChanges: Change[] = [];
  const meta = t.metadata ?? {};
  const versionId = typeof meta["agent_version_id"] === "string" ? meta["agent_version_id"] as string : null;
  const fabricAttempts = i.attempts.filter((a) => ev(a)["policy_id"] || ev(a)["permit_id"]);
  const fabric = !!t.fabric_policy_id || fabricAttempts.length > 0 || i.decisions.some((d) => d.execution_policy_id);
  const s: Section[] = [];

  s.push({ key: "request", title: "What was requested, and by whom", status: "VERIFIED",
    facts: [`Run ${t.id} recorded ${at}.`, t.api_key_id ? `Requested through API key ${t.api_key_id.slice(0, 8)}…` : "No API key recorded (in-app request).", t.agent_id ? `Agent ${t.agent_id.slice(0, 8)}…` : "No agent recorded."], derived: [] });

  // Policy
  const d0 = i.decisions[0];
  const policyIds = [...new Set([t.fabric_policy_id, ...i.decisions.map((d) => d.execution_policy_id), ...fabricAttempts.map((a) => ev(a)["policy_id"] as string | undefined)].filter(Boolean) as string[])];
  if (!d0) s.push({ key: "policy", title: "Which policy applied", status: "INSUFFICIENT_EVIDENCE", facts: ["No routing decision is recorded for this run."], derived: [] });
  else if (!fabric) s.push({ key: "policy", title: "Which policy applied", status: "CONDITIONAL", facts: [`Deterministic routing rule ${d0.rule}: ${d0.reason}`], derived: ["Standard managed path: no execution policy or ACCEPT permit applies to it."] });
  else {
    if (policyIds.length > 1) contradictions.push("The run, routing decision and attempts name different execution policies.");
    const recorded = fabricAttempts.map((a) => Number(ev(a)["policy_version"])).find(Number.isFinite);
    const live = i.policies.find((p) => p.id === policyIds[0]);
    if (live && recorded !== undefined && live.version !== recorded) laterChanges.push({ what: `Execution policy is now version ${live.version} (run used ${recorded}).`, effect: "New runs are checked against the newer version; this run's evidence still refers to the old one." });
    if (live && !live.active) laterChanges.push({ what: "The execution policy has since been switched off.", effect: "New runs under it are blocked by the existing controls." });
    s.push({ key: "policy", title: "Which policy applied", status: policyIds.length === 1 && recorded !== undefined ? "VERIFIED" : policyIds.length > 1 ? "BLOCKED" : "INSUFFICIENT_EVIDENCE",
      facts: [`Execution policy ${policyIds[0]?.slice(0, 8) ?? "?"}… ${recorded !== undefined ? `version ${recorded}` : "(version not recorded)"}.`, `Routing rule ${d0.rule}.`], derived: [] });
  }

  // Configuration
  if (!versionId) s.push({ key: "configuration", title: "Which configuration ran", status: "INSUFFICIENT_EVIDENCE", facts: ["No agent version was recorded on this run (historical gap)."], derived: [] });
  else if (!i.version || i.version.id !== versionId || i.version.agent_id !== t.agent_id) { contradictions.push("The recorded agent version is missing or belongs to another agent."); s.push({ key: "configuration", title: "Which configuration ran", status: "BLOCKED", facts: [`Recorded version ${versionId.slice(0, 8)}… could not be matched to this agent.`], derived: [] }); }
  else {
    s.push({ key: "configuration", title: "Which configuration ran", status: "VERIFIED", facts: [`Agent version v${i.version.version_number} (immutable).`], derived: [] });
    if (i.activeVersionId && i.activeVersionId !== versionId) laterChanges.push({ what: "The agent's live version has changed since this run.", effect: "This run's evidence describes the older version only." });
  }

  // Authorisation
  const permitIds = [...new Set(fabricAttempts.map((a) => ev(a)["permit_id"]).filter(Boolean) as string[])];
  if (!fabric) s.push({ key: "authorisation", title: "Which approval or permit applied", status: "CONDITIONAL", facts: ["No ACCEPT permit was required on the standard managed path."], derived: ["Authority came from the organisation's API key and membership rules, not an ACCEPT decision."] });
  else if (!permitIds.length) { contradictions.push("A governed (policy-bound) attempt has no ACCEPT permit recorded."); s.push({ key: "authorisation", title: "Which approval or permit applied", status: "BLOCKED", facts: ["No permit reference on the governed attempts."], derived: [] }); }
  else {
    const p = i.permits.find((x) => x.id === permitIds[0]);
    const facts = [`Permit ${permitIds[0]!.slice(0, 8)}…${permitIds.length > 1 ? ` (+${permitIds.length - 1} more)` : ""}.`];
    let status: EvidenceStatus = "VERIFIED";
    if (!p) { status = "INSUFFICIENT_EVIDENCE"; facts.push("The permit record isn't readable to you."); }
    else {
      if (p.agent_id !== t.agent_id || (versionId && p.version_id !== versionId)) { status = "BLOCKED"; contradictions.push("The permit was issued for a different agent or version than the one that ran."); }
      if (p.issued_at > at || p.expires_at < at || (p.revoked_at && p.revoked_at < at)) { status = "BLOCKED"; contradictions.push("The permit was not valid at the time of the run."); }
      facts.push(`${p.deployment_mode} permit, valid ${p.issued_at.slice(0, 10)} to ${p.expires_at.slice(0, 10)}.`);
      if (p.revoked_at && p.revoked_at >= at) laterChanges.push({ what: "The permit has since been revoked.", effect: "New governed runs for this version are blocked until a new permit is issued." });
      else if (p.expires_at < i.now) laterChanges.push({ what: "The permit has since expired.", effect: "New governed runs need renewed ACCEPT approval." });
    }
    if (permitIds.length > 1) { status = status === "VERIFIED" ? "CONDITIONAL" : status; }
    s.push({ key: "authorisation", title: "Which approval or permit applied", status, facts, derived: [] });
  }

  // Assurance
  const scoped = versionId ? i.assure.filter((a) => a.version_id === versionId).sort((a, b) => a.created_at.localeCompare(b.created_at)) : [];
  const before = scoped.filter((a) => a.created_at <= at).at(-1), after = scoped.filter((a) => a.created_at > at).at(-1);
  if (!versionId) s.push({ key: "assurance", title: "Which assurance evidence applied", status: "INSUFFICIENT_EVIDENCE", facts: ["No version, so no assurance evidence can be bound to this run."], derived: [] });
  else if (!before) s.push({ key: "assurance", title: "Which assurance evidence applied", status: "UNTESTED", facts: ["No ASSURE decision existed for this version when it ran."], derived: [] });
  else s.push({ key: "assurance", title: "Which assurance evidence applied", status: before.verdict === "APPROVE" ? "VERIFIED" : "CONDITIONAL", facts: [`ASSURE ${before.verdict} recorded ${before.created_at.slice(0, 16)}.`], derived: ["One check passing is not proof the configuration is safe for every request."] });
  if (fabric && before?.verdict !== "APPROVE") contradictions.push("A governed run has no ASSURE APPROVE for its exact version at run time.");
  if (after && after.verdict !== before?.verdict) laterChanges.push({ what: `A newer ASSURE decision (${after.verdict}) was recorded after this run.`, effect: after.verdict === "APPROVE" ? "No restriction." : "Governed runs of this version are blocked until reassessed." });

  // Execution & consistency
  const cache = meta["cache_hit"] === true;
  if (!i.attempts.length) {
    const ok = cache || !["COMPLETED", "FAILED", "TIMEOUT"].includes(t.status);
    if (!ok) contradictions.push("The run ended but no execution attempt is recorded.");
    s.push({ key: "execution", title: "What actually executed", status: cache ? "CONDITIONAL" : ok ? "INSUFFICIENT_EVIDENCE" : "BLOCKED", facts: [cache ? "Served from the exact-match cache; no model call." : "No attempts recorded."], derived: [] });
  } else {
    const first = i.attempts.find((a) => a.attempt_number === 1) ?? i.attempts[0]!;
    const facts = [`${i.attempts.length} attempt(s); final status ${i.attempts.at(-1)!.status}.`];
    let status: EvidenceStatus = "VERIFIED";
    if (d0 && first.model_id && d0.selected_model_id && first.model_id !== d0.selected_model_id) { status = "BLOCKED"; contradictions.push("The first attempt used a different model than the routing decision selected."); }
    const planned = d0?.dispatched_target_id ?? d0?.execution_target_id;
    if (fabric && planned && i.attempts.some((a) => a.execution_target_id && a.execution_target_id !== planned)) { status = "BLOCKED"; contradictions.push("A governed attempt ran on a different target than the one decided."); }
    if (i.attempts.some((a) => a.routing_decision_id && d0 && a.routing_decision_id !== d0.id)) { status = "BLOCKED"; contradictions.push("An attempt links to a routing decision from another run."); }
    const fallbacks = i.attempts.filter((a) => a.attempt_number > 1);
    if (fallbacks.length) facts.push(`${fallbacks.length} retry/fallback attempt(s) under the deterministic retry rules.`);
    s.push({ key: "execution", title: "What actually executed", status, facts, derived: [] });
  }

  s.push({ key: "trace", title: "Recorded trace events", status: i.eventCount > 0 ? "VERIFIED" : "INSUFFICIENT_EVIDENCE", facts: [i.eventCount > 0 ? `${i.eventCount} append-only events.` : "No trace events readable."], derived: ["Append-only by trigger; not cryptographically tamper-proof."] });

  const o = classifyOutcome(i.evals);
  s.push({ key: "outcome", title: "Recorded outcome", status: o.state === "NOT_EVALUATED" || o.state === "INCONCLUSIVE" ? "INSUFFICIENT_EVIDENCE" : "VERIFIED", facts: [`Outcome ${o.state}: ${o.reason}`], derived: ["Technical success is not task success."] });

  const blocked = s.some((x) => x.status === "BLOCKED") || contradictions.length > 0;
  const core = ["policy", "configuration", "authorisation", "execution"].map((k) => s.find((x) => x.key === k)!.status);
  const compliance = blocked ? { state: "CONTRADICTED" as const, reason: "Recorded evidence contradicts itself or the required conditions." }
    : core.every((x) => x === "VERIFIED" || x === "CONDITIONAL") ? { state: "CONSISTENT_WITH_RECORDED_CONDITIONS" as const, reason: fabric ? "Policy, permit, version and attempts agree." : "Standard managed path; attempts match the routing decision." }
    : { state: "CANNOT_ESTABLISH" as const, reason: "Required evidence is missing for at least one condition." };
  return { taskId: t.id, sections: s, contradictions: [...new Set(contradictions)], laterChanges, compliance, grantsAuthority: false };
}
