// ASSURE API: read-only control-room view for the calling API key's organisation (app-scoped keys get 403).
import { authenticate, errorResponse, newTraceId } from "./common.server";
import { buildAgents, buildIncidents } from "@/lib/assure/control";

export async function handleAssureControl(request: Request) {
  const traceId = newTraceId();
  const auth = await authenticate(request, traceId);
  if (auth instanceof Response) return auth;
  const { db, key, rateHeaders } = auth;
  if (key.application_id) return errorResponse(403, "ORG_KEY_REQUIRED", "Assurance data needs an organisation-wide API key, not an application key.", traceId, undefined, rateHeaders);
  const org = key.organization_id;
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const [a, c, d, r, s, v, al, res] = await Promise.all([
    db.from("agents").select("id, name, active_version_id").eq("organization_id", org).order("name"),
    db.from("improvement_candidates").select("id, agent_id, title, status, created_at").eq("organization_id", org).order("created_at", { ascending: false }).limit(300),
    db.from("assure_decisions").select("id, agent_id, candidate_id, version_id, verdict, risk, created_at").eq("organization_id", org).order("created_at", { ascending: false }).limit(300),
    db.from("version_rollouts").select("id, agent_id, stages, stage_index, status, reason, created_at").eq("organization_id", org).order("created_at", { ascending: false }).limit(100),
    db.from("shadow_tests").select("id, agent_id, runs_done, max_runs").eq("organization_id", org).eq("status", "ACTIVE"),
    db.from("assure_violations").select("id, agent_id, source, severity, message, created_at").eq("organization_id", org).gte("created_at", since).limit(200),
    db.from("runtime_alerts").select("id, rule, severity, status, message, last_seen").eq("organization_id", org).neq("status", "RESOLVED").limit(50),
    db.from("assure_incident_resolutions").select("source_type, source_id").eq("organization_id", org).gte("created_at", since),
  ]);
  if (a.error || d.error) return errorResponse(503, "ASSURE_UNAVAILABLE", "Assurance data is temporarily unavailable; try again shortly.", traceId, undefined, rateHeaders);
  // Protected-test violations never expose their details outside admins; strip evidence (not selected) and keep messages as recorded (already anonymised).
  const body = {
    trace_id: traceId,
    agents: buildAgents({ agents: a.data ?? [], cands: c.data ?? [], decs: d.data ?? [], rolls: r.data ?? [], shadows: s.data ?? [] }),
    incidents: buildIncidents({ viol: v.data ?? [], alerts: al.data ?? [], rolls: r.data ?? [], resolved: res.data ?? [] }),
  };
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "X-Trace-Id": traceId, ...rateHeaders } });
}
