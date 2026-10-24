// Intelligence Fabric API: nodes, runtimes and resource listing. Writes go through the service role
// after API-key auth; only org-wide keys may register or report (app-scoped keys are read-only).
import { authenticate, errorResponse, newTraceId, type Db, type AuthedKey } from "./common.server";

export const NODE_TYPES = ["LOCAL_WORKSTATION", "ON_PREM_SERVER", "GPU_SERVER", "CLOUD_GPU", "PROVIDER_CLOUD", "EDGE_DEVICE", "OTHER"];
export const RUNTIME_TYPES = ["OLLAMA", "VLLM", "LLAMA_CPP", "LM_STUDIO", "TGI", "PROVIDER_API", "CUSTOM"];
const PRIVACY = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"];
const HEALTH = ["ONLINE", "DEGRADED", "OFFLINE"];
const UUID = /^[0-9a-f-]{36}$/i;
const NODE_COLS = "id, name, slug, node_type, status, endpoint, protocol, region, location, privacy_class, trust_level, hardware, capabilities, last_heartbeat_at, created_at";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const str = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const obj = (v: unknown): any => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

type Ctx = { db: Db; key: AuthedKey; traceId: string; headers: Record<string, string> };

async function auth(request: Request, write: boolean): Promise<Ctx | Response> {
  const traceId = newTraceId();
  const a = await authenticate(request, traceId);
  if (a instanceof Response) return a;
  if (write && a.key.application_id) return errorResponse(403, "KEY_SCOPE_VIOLATION", "Registering or reporting fabric resources needs an organisation-wide key.", traceId);
  return { db: a.db, key: a.key, traceId, headers: { "X-Trace-Id": traceId, ...a.rateHeaders } };
}
async function body(request: Request): Promise<any> { try { return obj(await request.json()); } catch { return null; } }
const ok = (c: Ctx, data: unknown, status = 200) => Response.json(data, { status, headers: c.headers });

async function loadNode(c: Ctx, id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await c.db.from("compute_nodes").select(NODE_COLS).eq("id", id).eq("organization_id", c.key.organization_id).maybeSingle();
  return data;
}

export async function handleNodeRegister(request: Request) {
  const c = await auth(request, true); if (c instanceof Response) return c;
  const b = await body(request); if (!b) return errorResponse(400, "INVALID_REQUEST", "Body must be JSON.", c.traceId);
  const name = str(b.name, 120); const type = str(b.node_type);
  if (!name) return errorResponse(400, "INVALID_REQUEST", "name is required.", c.traceId);
  if (!type || !NODE_TYPES.includes(type)) return errorResponse(400, "INVALID_REQUEST", `node_type must be one of ${NODE_TYPES.join(", ")}.`, c.traceId);
  const privacy = str(b.privacy_class) ?? "INTERNAL";
  if (!PRIVACY.includes(privacy)) return errorResponse(400, "INVALID_REQUEST", `privacy_class must be one of ${PRIVACY.join(", ")}.`, c.traceId);
  const row = {
    organization_id: c.key.organization_id, name, slug: slug(str(b.slug, 60) ?? name), node_type: type,
    endpoint: str(b.endpoint, 500), protocol: str(b.protocol, 40), region: str(b.region, 60), location: str(b.location, 120),
    privacy_class: privacy, hardware: obj(b.hardware) as never, capabilities: obj(b.capabilities) as never, metadata: obj(b.metadata) as never,
  };
  // Re-registering the same slug updates the node (idempotent agent start-up); trust level is never set by the node itself.
  const { data, error } = await c.db.from("compute_nodes").upsert(row, { onConflict: "organization_id,slug" }).select(NODE_COLS).single();
  if (error) { console.error("[fabric] register node", c.traceId, error); return errorResponse(500, "INTERNAL_ERROR", "Could not register the node.", c.traceId); }
  const caps = Object.entries(obj(b.capabilities)).slice(0, 50).map(([capability, value]) => ({ node_id: data.id, capability: capability.slice(0, 80), value: value as never, source: "DECLARED" }));
  if (caps.length) await c.db.from("node_capabilities").upsert(caps, { onConflict: "node_id,capability,source" });
  return ok(c, { object: "compute_node", ...data }, 201);
}

export async function handleNodeHeartbeat(request: Request, id: string) {
  const c = await auth(request, true); if (c instanceof Response) return c;
  const node = await loadNode(c, id); if (!node) return errorResponse(404, "NODE_NOT_FOUND", "No such node.", c.traceId);
  const b = (await body(request)) ?? {};
  const status = str(b.status) ?? "ONLINE";
  if (!HEALTH.includes(status)) return errorResponse(400, "INVALID_REQUEST", `status must be one of ${HEALTH.join(", ")}.`, c.traceId);
  // Check-ins must prove the machine's identity with an issued node key; the API key alone is not enough.
  const credential = str(b.credential, 200);
  if (!credential) return errorResponse(401, "NODE_CREDENTIAL_REQUIRED", "This node must check in with its issued node key in the credential field.", c.traceId);
  const { sha256 } = await import("./common.server");
  const { data: beat, error: beatErr } = await c.db.rpc("fabric_node_heartbeat", {
    _node: node.id, _hash: await sha256(credential), _status: status,
    _latency_ms: num(b.latency_ms), _load: num(b.load), _available_memory_gb: num(b.available_memory_gb), _gpu_utilisation: num(b.gpu_utilisation),
    _metadata: obj(b.metadata) as never,
  });
  if (beatErr) { console.error("[fabric] heartbeat", c.traceId, beatErr); return errorResponse(500, "INTERNAL_ERROR", "Could not record the check-in.", c.traceId); }
  if (!beat) return errorResponse(401, "NODE_CREDENTIAL_INVALID", "The node key is invalid, revoked, expired or issued for a different machine.", c.traceId);
  const now = (beat as { observed_at?: string }).observed_at ?? new Date().toISOString();
  const observed = Object.entries(obj(b.capabilities)).slice(0, 50).map(([capability, value]) => ({ node_id: node.id, capability: capability.slice(0, 80), value: value as never, source: "OBSERVED", observed_at: now }));
  if (observed.length) await c.db.from("node_capabilities").upsert(observed, { onConflict: "node_id,capability,source" });
  return ok(c, beat);
}

export async function handleNodeStatus(request: Request, id: string) {
  const c = await auth(request, false); if (c instanceof Response) return c;
  const node = await loadNode(c, id); if (!node) return errorResponse(404, "NODE_NOT_FOUND", "No such node.", c.traceId);
  const { data: h } = await c.db.from("node_health").select("status, latency_ms, load, available_memory_gb, gpu_utilisation, observed_at").eq("node_id", node.id).order("observed_at", { ascending: false }).limit(20);
  return ok(c, { object: "node_status", node, recent_health: h ?? [] });
}

export async function handleNodeCapabilities(request: Request, id: string) {
  const c = await auth(request, false); if (c instanceof Response) return c;
  const node = await loadNode(c, id); if (!node) return errorResponse(404, "NODE_NOT_FOUND", "No such node.", c.traceId);
  const { data } = await c.db.from("node_capabilities").select("capability, value, source, observed_at").eq("node_id", node.id).order("capability");
  return ok(c, { object: "list", node_id: node.id, data: data ?? [] });
}

export async function handleRuntimeRegister(request: Request) {
  const c = await auth(request, true); if (c instanceof Response) return c;
  const b = await body(request); if (!b) return errorResponse(400, "INVALID_REQUEST", "Body must be JSON.", c.traceId);
  const name = str(b.name, 120); const type = str(b.runtime_type);
  if (!name) return errorResponse(400, "INVALID_REQUEST", "name is required.", c.traceId);
  if (!type || !RUNTIME_TYPES.includes(type)) return errorResponse(400, "INVALID_REQUEST", `runtime_type must be one of ${RUNTIME_TYPES.join(", ")}.`, c.traceId);
  const nodeId = str(b.node_id, 40);
  const node = nodeId ? await loadNode(c, nodeId) : null;
  if (nodeId && !node) return errorResponse(404, "NODE_NOT_FOUND", "node_id is not a node in this organisation.", c.traceId);
  const { data: rt, error } = await c.db.from("runtimes").upsert({
    organization_id: c.key.organization_id, name, slug: slug(str(b.slug, 60) ?? name), runtime_type: type, version: str(b.version, 40),
    endpoint: str(b.endpoint, 500), protocol: str(b.protocol, 40), capabilities: obj(b.capabilities) as never, configuration: obj(b.configuration) as never,
  }, { onConflict: "organization_id,slug" }).select("id, name, slug, runtime_type, version, status, endpoint, protocol, capabilities, created_at").single();
  if (error) { console.error("[fabric] register runtime", c.traceId, error); return errorResponse(500, "INTERNAL_ERROR", "Could not register the runtime.", c.traceId); }
  if (node) await c.db.from("node_runtimes").upsert({ node_id: node.id, runtime_id: rt.id }, { onConflict: "node_id,runtime_id" });
  // Optional model links: only models already registered in this organisation.
  const ids = Array.isArray(b.model_ids) ? (b.model_ids as unknown[]).filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 50) : [];
  let linked = 0;
  if (ids.length) {
    const { data: ms } = await c.db.from("models").select("id").eq("organization_id", c.key.organization_id).in("id", ids);
    if (ms?.length) { await c.db.from("runtime_models").upsert(ms.map((m) => ({ runtime_id: rt.id, model_id: m.id })), { onConflict: "runtime_id,model_id" }); linked = ms.length; }
  }
  return ok(c, { object: "runtime", ...rt, node_id: node?.id ?? null, linked_models: linked }, 201);
}

export async function handleIntelligenceResources(request: Request) {
  const c = await auth(request, false); if (c instanceof Response) return c;
  const org = c.key.organization_id;
  const [n, r, m, p] = await Promise.all([
    c.db.from("compute_nodes").select(NODE_COLS).eq("organization_id", org).order("name"),
    c.db.from("runtimes").select("id, name, slug, runtime_type, version, status, endpoint, protocol, capabilities, node_runtimes(node_id, status), runtime_models(model_id, status)").eq("organization_id", org).order("name"),
    c.db.from("models").select("id, name, model_identifier, provider_id, status, capabilities, context_window").eq("organization_id", org).order("name"),
    c.db.from("providers").select("id, name, provider_type, status, connection_mode, health_status").eq("organisation_id", org).order("name"),
  ]);
  return ok(c, { object: "intelligence_resources", nodes: n.data ?? [], runtimes: r.data ?? [], models: m.data ?? [], providers: p.data ?? [] });
}
