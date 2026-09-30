// ACCEPT control room: pure builder shared by the UI and GET /api/public/v1/accept/control.
export type AcceptAgentIn = { id: string; name: string; active_version_id: string | null };
export type AcceptReqIn = { id: string; agent_id: string; version_id: string; status: string; deployment_mode: string; requested_traffic_percent: number; risk_class: string; change_class: string; created_at: string };
export type AcceptPermitIn = { id: string; agent_id: string; version_id: string; request_id: string; deployment_mode: string; max_traffic_percent: number; issued_at: string; expires_at: string; used_at: string | null; used_for: string | null; revoked_at: string | null };
export type AcceptLimitIn = { agent_id: string; max_traffic_percent: number; allowed_modes: string[]; max_permits_per_day: number; frozen: boolean };

export type AcceptPbRunIn = { id: string; agent_id: string | null; playbook_id: string; status: string; cost: number; evaluation_summary: unknown; created_at: string };

export const OPEN_STATUSES = ["SUBMITTED", "NEEDS_EVIDENCE", "EXPIRED", "HUMAN_REVIEW"];

export function permitState(p: AcceptPermitIn, now = Date.now()) {
  if (p.revoked_at) return "REVOKED";
  if (p.used_at) return "USED";
  if (+new Date(p.expires_at) <= now) return "EXPIRED";
  return "VALID";
}

export function buildAcceptControl(i: { agents: AcceptAgentIn[]; requests: AcceptReqIn[]; permits: AcceptPermitIn[]; limits: AcceptLimitIn[]; playbookRuns?: AcceptPbRunIn[] }, now = Date.now()) {
  const agents = i.agents.map((a) => {
    const reqs = i.requests.filter((r) => r.agent_id === a.id);
    const perms = i.permits.filter((p) => p.agent_id === a.id);
    const livePermit = perms.find((p) => p.version_id === a.active_version_id && p.used_at) ?? null;
    const pbr = (i.playbookRuns ?? []).filter((r) => r.agent_id === a.id);
    const evald = pbr.filter((r) => r.status === "COMPLETED" && (r.evaluation_summary as { total?: number } | null)?.total);
    const limit = i.limits.find((l) => l.agent_id === a.id) ?? null;
    return {
      agent_id: a.id,
      name: a.name,
      live_version_id: a.active_version_id,
      live_authorised_by_request: livePermit?.request_id ?? null,
      frozen: limit?.frozen ?? false,
      limits: limit ? { max_traffic_percent: limit.max_traffic_percent, allowed_modes: limit.allowed_modes, max_permits_per_day: limit.max_permits_per_day } : null,
      open_requests: reqs.filter((r) => OPEN_STATUSES.includes(r.status)).length,
      awaiting_people: reqs.filter((r) => r.status === "HUMAN_REVIEW").length,
      approved: reqs.filter((r) => r.status === "APPROVED").length,
      valid_permits: perms.filter((p) => permitState(p, now) === "VALID").length,
      permits_last_24h: perms.filter((p) => now - +new Date(p.issued_at) < 864e5).length,
      playbook_runs: {
        total: pbr.length,
        failed: pbr.filter((r) => r.status === "FAILED").length,
        passed_checks: evald.filter((r) => (r.evaluation_summary as { passed?: boolean }).passed).length,
        checked: evald.length,
        cost: pbr.reduce((s, r) => s + Number(r.cost), 0),
        latest: pbr[0] ? { id: pbr[0].id, playbook_id: pbr[0].playbook_id, status: pbr[0].status, at: pbr[0].created_at } : null,
      },
      latest_request: reqs[0] ? { id: reqs[0].id, status: reqs[0].status, mode: reqs[0].deployment_mode, traffic: reqs[0].requested_traffic_percent, at: reqs[0].created_at } : null,
    };
  });
  return {
    totals: {
      open_requests: agents.reduce((s, a) => s + a.open_requests, 0),
      awaiting_people: agents.reduce((s, a) => s + a.awaiting_people, 0),
      valid_permits: agents.reduce((s, a) => s + a.valid_permits, 0),
      frozen_agents: agents.filter((a) => a.frozen).length,
    },
    agents,
  };
}
