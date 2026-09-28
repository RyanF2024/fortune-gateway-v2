// ASSURE control room: pure derivation shared by the page and the outside API.
export type Incident = { id: string; kind: "VIOLATION" | "ALERT" | "ROLLOUT"; when: string; severity: string; source: string; agent_id: string | null; message: string };

const WEEK = 7 * 864e5;

export function buildIncidents(d: { viol: any[]; alerts: any[]; rolls: any[]; resolved: { source_type: string; source_id: string }[] }, now = Date.now()): Incident[] {
  const done = new Set(d.resolved.map((r) => `${r.source_type}:${r.source_id}`));
  return [
    ...d.viol.filter((v) => (v.severity === "CRITICAL" || v.severity === "HIGH") && !done.has(`VIOLATION:${v.id}`))
      .map((v) => ({ id: v.id, kind: "VIOLATION" as const, when: v.created_at, severity: v.severity, source: `assurance · ${String(v.source).toLowerCase()}`, agent_id: v.agent_id, message: v.message })),
    ...d.alerts.filter((a) => a.status !== "RESOLVED")
      .map((a) => ({ id: a.id, kind: "ALERT" as const, when: a.last_seen, severity: String(a.severity).toUpperCase(), source: `live · ${String(a.rule).toLowerCase()}`, agent_id: null, message: a.message })),
    ...d.rolls.filter((r) => r.status === "ROLLED_BACK" && +new Date(r.created_at) > now - WEEK && !done.has(`ROLLOUT:${r.id}`))
      .map((r) => ({ id: r.id, kind: "ROLLOUT" as const, when: r.created_at, severity: "HIGH", source: "live · rollout", agent_id: r.agent_id, message: `Rollout rolled back automatically${r.reason ? `: ${r.reason}` : ""}` })),
  ].sort((a, b) => +new Date(b.when) - +new Date(a.when));
}

export const PENDING_EXCLUDED = ["SAVED_AS_VERSION", "REJECTED", "ARCHIVED", "WITHDRAWN"];

export function buildAgents(d: { agents: any[]; cands: any[]; decs: any[]; rolls: any[]; shadows: any[] }) {
  return d.agents.map((a) => {
    const pending = d.cands.filter((c) => c.agent_id === a.id && !PENDING_EXCLUDED.includes(c.status));
    const live = d.decs.find((x) => x.version_id && x.version_id === a.active_version_id);
    const last = d.decs.find((x) => x.agent_id === a.id);
    const roll = d.rolls.find((r) => r.agent_id === a.id);
    const sh = d.shadows.find((s) => s.agent_id === a.id);
    return {
      agent_id: a.id, name: a.name, live_version_id: a.active_version_id,
      live_version_verdict: a.active_version_id ? live?.verdict ?? "GRANDFATHERED" : null,
      pending_changes: pending.map((c) => ({ id: c.id, title: c.title, status: c.status, verdict: d.decs.find((x) => x.candidate_id === c.id)?.verdict ?? null })),
      latest_decision: last ? { id: last.id, verdict: last.verdict, risk: last.risk, at: last.created_at } : null,
      rollout: roll ? { id: roll.id, status: roll.status, percent: roll.status === "ACTIVE" ? roll.stages?.[roll.stage_index] ?? null : null } : null,
      shadow_test: sh ? { id: sh.id, runs_done: sh.runs_done, max_runs: sh.max_runs } : null,
    };
  });
}
