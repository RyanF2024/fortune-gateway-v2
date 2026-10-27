/** Build 12 governance overview and permitted-run projections. Pure; counts only what the records show. */
export const PENDING_ACCEPT = ["SUBMITTED", "NEEDS_EVIDENCE", "HUMAN_REVIEW"] as const;
export const RULE_ENTITIES = ["execution_policy", "accept_policy", "assure_policy", "context_policy"] as const;
export const RULE_LABEL: Record<string, string> = { execution_policy: "Execution rule", accept_policy: "ACCEPT rule", assure_policy: "ASSURE rule", context_policy: "Context rule" };

type Audit = { id: string; created_at: string; entity_type: string; entity_id: string | null; action: string; previous_state: unknown; new_state: unknown };
const ver = (x: unknown) => (x && typeof x === "object" && Number.isFinite(Number((x as any).version)) ? Number((x as any).version) : null);

/** A rule change row: kind, which version changed to which. Unknown versions stay null, never guessed. */
export function ruleChanges(rows: Audit[]) {
  return rows.filter((r) => (RULE_ENTITIES as readonly string[]).includes(r.entity_type)).map((r) => ({
    id: r.id, at: r.created_at, kind: RULE_LABEL[r.entity_type] ?? r.entity_type, entityId: r.entity_id, action: r.action,
    fromVersion: ver(r.previous_state), toVersion: ver(r.new_state),
    status: (r.new_state as any)?.status ?? ((r.new_state as any)?.active === false ? "OFF" : (r.new_state as any)?.active === true ? "ON" : null) as string | null,
  }));
}

export type PermitAttempt = { task_id: string; attempt_number: number; status: string; created_at: string; dispatch_evidence: unknown };
export type PermitRow = { id: string; version_id: string; agent_id: string; issued_at: string; expires_at: string; revoked_at: string | null; deployment_mode: string; decision_id: string | null };
export type DecisionRow = { id: string; policy_id: string | null; policy_version: number | null };
export type LivePolicy = { id: string; version: number; active: boolean };
export type AcceptPolicyRow = { id: string; version: number; status: string };

/**
 * Runs that actually dispatched under an ACCEPT permit (permit id recorded on the attempt), with the rule versions
 * recorded at the time. "Validity" compares the run time with the permit window; it never re-authorises anything.
 */
export function permittedRuns(i: { attempts: PermitAttempt[]; permits: PermitRow[]; decisions: DecisionRow[]; execPolicies: LivePolicy[]; acceptPolicies: AcceptPolicyRow[] }) {
  const ev = (a: PermitAttempt) => (a.dispatch_evidence && typeof a.dispatch_evidence === "object" ? a.dispatch_evidence as Record<string, unknown> : {});
  const byTask = new Map<string, PermitAttempt[]>();
  for (const a of i.attempts) if (typeof ev(a)["permit_id"] === "string") byTask.set(a.task_id, [...(byTask.get(a.task_id) ?? []), a]);
  return [...byTask.entries()].map(([taskId, as]) => {
    const a = as.sort((x, y) => x.attempt_number - y.attempt_number)[0]!, e = ev(a);
    const permitIds = [...new Set(as.map((x) => ev(x)["permit_id"] as string))];
    const permit = i.permits.find((p) => p.id === permitIds[0]) ?? null;
    const decision = permit?.decision_id ? i.decisions.find((d) => d.id === permit.decision_id) ?? null : null;
    const execPolicyId = typeof e["policy_id"] === "string" ? e["policy_id"] as string : null;
    const execVersion = Number.isFinite(Number(e["policy_version"])) && e["policy_version"] !== null ? Number(e["policy_version"]) : null;
    const liveExec = execPolicyId ? i.execPolicies.find((p) => p.id === execPolicyId) ?? null : null;
    const liveAccept = decision?.policy_id ? i.acceptPolicies.find((p) => p.id === decision.policy_id) ?? null : null;
    const at = a.created_at;
    const permitState = !permit ? "UNREADABLE" : permitIds.length > 1 ? "MULTIPLE" : permit.issued_at > at || permit.expires_at < at || (permit.revoked_at && permit.revoked_at <= at) ? "INVALID_AT_RUN" : "VALID_AT_RUN";
    return {
      taskId, at, status: as.at(-1)!.status, permitId: permitIds[0]!, permitState,
      permitNow: !permit ? null : permit.revoked_at ? "REVOKED" : permit.expires_at < new Date().toISOString() ? "EXPIRED" : "CURRENT",
      execPolicy: { id: execPolicyId, version: execVersion, nowVersion: liveExec?.version ?? null, changedSince: liveExec && execVersion !== null ? liveExec.version !== execVersion : null },
      acceptPolicy: { id: decision?.policy_id ?? null, version: decision?.policy_version ?? null, nowVersion: liveAccept?.version ?? null, nowStatus: liveAccept?.status ?? null },
    };
  }).sort((x, y) => y.at.localeCompare(x.at));
}

export type RuleKind = "accept_policy" | "assure_policy" | "execution_policy" | "context_policy";
/** Which open work a proposed rule change can touch — mirrors the flag_rule_change_impact trigger so the preview and the alert agree. */
export function impactScope(kind: RuleKind, ruleId: string | null): { pending: boolean; failedRuns: boolean; note: string | null } {
  if (kind === "accept_policy" || kind === "assure_policy") return { pending: true, failedRuns: false, note: null };
  if (kind === "execution_policy") return ruleId ? { pending: false, failedRuns: true, note: null }
    : { pending: false, failedRuns: false, note: "A new rule has no runs routed under it yet, so no past runs can be affected." };
  return { pending: false, failedRuns: false, note: "Records don't show which work context rules touched, so no impact is shown rather than guessed." };
}
