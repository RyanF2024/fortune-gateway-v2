// ACCEPT API: read-only control-room view for the calling API key's organisation (app-scoped keys get 403).
import { authenticate, errorResponse, newTraceId } from "./common.server";
import { buildAcceptControl } from "@/lib/accept/control";

export async function handleAcceptControl(request: Request) {
  const traceId = newTraceId();
  const auth = await authenticate(request, traceId);
  if (auth instanceof Response) return auth;
  const { db, key, rateHeaders } = auth;
  if (key.application_id) return errorResponse(403, "ORG_KEY_REQUIRED", "Acceptance data needs an organisation-wide API key, not an application key.", traceId, undefined, rateHeaders);
  const org = key.organization_id;
  const [a, r, p, l] = await Promise.all([
    db.from("agents").select("id, name, active_version_id").eq("organization_id", org).order("name"),
    db.from("accept_requests").select("id, agent_id, version_id, status, deployment_mode, requested_traffic_percent, risk_class, change_class, created_at").eq("organization_id", org).order("created_at", { ascending: false }).limit(500),
    db.from("accept_permits").select("id, agent_id, version_id, request_id, deployment_mode, max_traffic_percent, issued_at, expires_at, used_at, used_for, revoked_at").eq("organization_id", org).order("issued_at", { ascending: false }).limit(500),
    db.from("accept_agent_limits").select("agent_id, max_traffic_percent, allowed_modes, max_permits_per_day, frozen").eq("organization_id", org),
  ]);
  if (a.error || r.error || p.error) return errorResponse(503, "ACCEPT_UNAVAILABLE", "Acceptance data is temporarily unavailable; try again shortly.", traceId, undefined, rateHeaders);
  const body = { trace_id: traceId, ...buildAcceptControl({ agents: a.data ?? [], requests: r.data ?? [], permits: p.data ?? [], limits: l.data ?? [] }) };
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "X-Trace-Id": traceId, ...rateHeaders } });
}
