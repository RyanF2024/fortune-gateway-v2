// Tool authorisation: deterministic risk-class rules + agent contract. The caller runs the tool; the Gateway decides and records.
import { z } from "zod";
import { authenticate, errorResponse, newTraceId, resolveApplication } from "./common.server";
import { recordUsage } from "./metering.server";
import { resolveDelegation, type DelegationContext } from "./delegation.server";
import { approvalRefusal, separationOfDuties, toolActionHash, validateApprovalClaims } from "./approval-assertion";

const ToolRequest = z.object({
  application: z.string().min(1).max(120),
  agent: z.string().min(1).max(120).optional(),
  tool: z.string().min(1).max(120),
  input: z.record(z.string(), z.unknown()).optional(),
  task_id: z.string().uuid().optional(),
});

type Contract = { allowed_tools: string[]; forbidden_tools: string[]; human_approval_requirements: string[] } | null;

/** Pure decision function — no AI, no side effects. */
export function decideTool(risk: string, slug: string, hasAgent: boolean, c: Contract): { decision: "ALLOWED" | "DENIED" | "PENDING_APPROVAL"; reason: string } {
  if (c?.forbidden_tools.includes(slug)) return { decision: "DENIED", reason: "The agent contract forbids this tool." };
  if (risk === "R3") return { decision: "PENDING_APPROVAL", reason: "R3 irreversible tools always need human approval." };
  if (c?.human_approval_requirements.includes(slug)) return { decision: "PENDING_APPROVAL", reason: "The agent contract requires human approval for this tool." };
  if (risk === "R2") {
    if (!hasAgent) return { decision: "DENIED", reason: "R2 sensitive tools must be called by an agent whose contract allows them." };
    if (!c?.allowed_tools.includes(slug)) return { decision: "DENIED", reason: "R2 sensitive tool is not in the agent's allowed tools." };
    return { decision: "ALLOWED", reason: "R2 tool allowed by the agent contract." };
  }
  return { decision: "ALLOWED", reason: `${risk} tool allowed.` };
}

const execBody = (e: any, toolSlug: string) => ({
  id: e.id, object: "tool.execution", tool: toolSlug, risk_class: e.risk_class,
  decision: String(e.decision).toLowerCase(), reason: e.reason, allowed: e.decision === "ALLOWED" || e.decision === "APPROVED",
  decided_at: e.decided_at, trace_id: e.trace_id,
  // Build 13.4: what a supervisor is asked to sign, and how the call was decided.
  action_hash: e.action_hash ?? null,
  ...(e.tenant_binding_id ? { tenant_ref: e.tenant_ref ?? null, requested_by: e.actor_ref ?? null } : {}),
  ...(e.approval_channel ? { decided_via: String(e.approval_channel).toLowerCase(), approver: e.approver_ref ?? null } : {}),
});

export async function handleToolExecute(request: Request): Promise<Response> {
  const traceId = newTraceId();
  const authed = await authenticate(request, traceId);
  if (authed instanceof Response) return authed;
  const { db, key, rateHeaders } = authed;
  const err = (s: number, c: string, m: string) => errorResponse(s, c, m, traceId, undefined, rateHeaders);
  let body: z.infer<typeof ToolRequest>;
  let raw: unknown;
  try {
    raw = await request.json();
    const r = ToolRequest.safeParse(raw);
    if (!r.success) return err(400, "INVALID_REQUEST", r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    body = r.data;
  } catch { return err(400, "INVALID_REQUEST", "Body must be valid JSON."); }
  const org = key.organization_id;

  const resolved = await resolveApplication(db, key, body.application);
  if (!("app" in resolved)) return err(resolved.status, resolved.code, resolved.message);
  const app = resolved.app;

  // Build 13.4: a first-party product application records which tenant and person asked for the tool call,
  // from a verified delegation token; without one the call is refused rather than recorded unattributed.
  let delegation: DelegationContext | null = null;
  try {
    const d = await resolveDelegation(db, request, app, raw);
    if (!d.ok) return err(d.status, d.code, d.message);
    delegation = d.delegation;
  } catch (e) {
    console.error("[tools] delegation check failed", traceId, e instanceof Error ? e.message : e);
    return err(503, "DELEGATION_UNAVAILABLE", "The delegation token could not be checked right now; nothing was recorded.");
  }

  let agent: { id: string; status: string } | null = null;
  let contract: Contract = null;
  if (body.agent) {
    const { data } = await db.from("agents").select("id, status").eq("application_id", app.id).eq("slug", body.agent).maybeSingle();
    if (!data) return err(404, "AGENT_NOT_FOUND", `No agent '${body.agent}' in application '${app.slug}'.`);
    if (data.status === "PAUSED" || data.status === "ARCHIVED") return err(403, "AGENT_INACTIVE", `Agent is ${data.status}.`);
    agent = data;
    const { data: c } = await db.from("agent_contracts").select("allowed_tools, forbidden_tools, human_approval_requirements").eq("agent_id", data.id).maybeSingle();
    contract = c ?? null;
  }

  const { data: tool } = await db.from("tools").select("id, slug, risk_class, status").eq("organization_id", org).eq("slug", body.tool).maybeSingle();
  if (!tool) return err(404, "TOOL_NOT_FOUND", `No tool '${body.tool}' in this organisation.`);
  if (tool.status !== "ACTIVE") return err(403, "TOOL_DISABLED", "This tool is disabled.");
  if (body.task_id) {
    const { data: t } = await db.from("ai_tasks").select("id, tenant_binding_id").eq("id", body.task_id).eq("organization_id", org).maybeSingle();
    // A run of another tenant is indistinguishable from a missing one.
    if (!t || (t.tenant_binding_id ?? null) !== (delegation?.tenantBindingId ?? null)) return err(404, "TASK_NOT_FOUND", "No such task.");
  }
  if (delegation) {
    // Single use: spend the token before anything is recorded. A unique violation is a replay.
    const { error: spendErr } = await db.from("delegation_token_consumptions").insert({
      application_id: app.id, issuer: delegation.issuer, jti: delegation.jti, organization_id: org, delegation_issuer_id: delegation.issuerId,
      tenant_binding_id: delegation.tenantBindingId, actor_ref: delegation.actorRef, task_id: body.task_id ?? null,
      expires_at: new Date(delegation.expiresAt).toISOString(), purpose: "tool_execution",
    });
    if (spendErr?.code === "23505") return err(401, "DELEGATION_TOKEN_REPLAYED", "This delegation token has already been used.");
    if (spendErr) { console.error("[tools] token spend failed", traceId, spendErr.message); return err(503, "DELEGATION_UNAVAILABLE", "The delegation token could not be claimed; nothing was recorded."); }
  }

  const d = decideTool(tool.risk_class, tool.slug, !!agent, contract);
  const actionHash = await toolActionHash({ application_id: app.id, tenant_binding_id: delegation?.tenantBindingId ?? null, tool: tool.slug,
    risk_class: tool.risk_class, input: body.input ?? {}, requested_by: delegation?.actorRef ?? null, task_id: body.task_id ?? null });
  const { data: e, error } = await db.from("tool_executions").insert({
    action_hash: actionHash,
    ...(delegation ? { tenant_binding_id: delegation.tenantBindingId, tenant_ref: delegation.tenantRef, actor_ref: delegation.actorRef } : {}),
    organization_id: org, tool_id: tool.id, task_id: body.task_id ?? null, application_id: app.id, agent_id: agent?.id ?? null,
    api_key_id: key.key_id, risk_class: tool.risk_class, decision: d.decision, reason: d.reason, input: (body.input ?? {}) as any,
    trace_id: traceId, decided_at: d.decision === "PENDING_APPROVAL" ? null : new Date().toISOString(),
  }).select("*").single();
  if (error || !e) { console.error("[tools] insert failed", traceId, error); return err(500, "INTERNAL_ERROR", "Could not record the tool call."); }
  if (d.decision !== "DENIED") await recordUsage(db, org, [{ meter: "tool_calls", qty: 1, idem: `tool:${e.id}` }]);

  const status = d.decision === "DENIED" ? 403 : d.decision === "PENDING_APPROVAL" ? 202 : 200;
  return Response.json(execBody(e, tool.slug), { status, headers: { "X-Trace-Id": traceId, ...rateHeaders } });
}

/** Poll a tool call's decision (e.g. waiting for human approval on R3). */
export async function handleGetToolExecution(request: Request, id: string): Promise<Response> {
  const traceId = newTraceId();
  const authed = await authenticate(request, traceId);
  if (authed instanceof Response) return authed;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return errorResponse(404, "TOOL_EXECUTION_NOT_FOUND", "No such tool call.", traceId);
  let q = authed.db.from("tool_executions").select("*, tools(slug)").eq("id", id).eq("organization_id", authed.key.organization_id);
  if (authed.key.application_id) q = q.eq("application_id", authed.key.application_id);
  const { data: e } = await q.maybeSingle();
  if (!e) return errorResponse(404, "TOOL_EXECUTION_NOT_FOUND", "No such tool call.", traceId);
  return Response.json(execBody(e, (e as any).tools?.slug ?? ""));
}

const DecisionRequest = z.object({ decision: z.enum(["approve", "reject"]), note: z.string().trim().min(1).max(500).optional() }).strict();

/**
 * Build 13.4: a tenant supervisor decides a pending tool call with a signed assertion.
 * The API key identifies the product backend; the assertion (purpose "tool_approval", in the canonical
 * delegation header) carries the supervisor, the tenant, the call, the decision and the action fingerprint.
 * No Gateway admin session is involved, and the admin path (`decide_tool_execution`) is unchanged.
 */
export async function handleApprovalDecision(request: Request, id: string): Promise<Response> {
  const traceId = newTraceId();
  const authed = await authenticate(request, traceId);
  if (authed instanceof Response) return authed;
  const { db, key, rateHeaders } = authed;
  const err = (s: number, c: string, m: string) => errorResponse(s, c, m, traceId, undefined, rateHeaders);
  const notFound = () => err(404, "APPROVAL_NOT_FOUND", "No such tool call is waiting for this tenant.");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return notFound();
  let raw: unknown; let body: z.infer<typeof DecisionRequest>;
  try {
    raw = await request.json();
    const r = DecisionRequest.safeParse(raw);
    if (!r.success) return err(400, "INVALID_REQUEST", r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    body = r.data;
  } catch { return err(400, "INVALID_REQUEST", "Body must be valid JSON."); }

  const org = key.organization_id;
  let q = db.from("tool_executions").select("*, tools(slug)").eq("id", id).eq("organization_id", org);
  if (key.application_id) q = q.eq("application_id", key.application_id);
  const { data: e, error: readErr } = await q.maybeSingle();
  if (readErr) { console.error("[approvals] read failed", traceId, readErr.message); return err(503, "APPROVAL_UNAVAILABLE", "The tool call could not be read; nothing was decided."); }
  if (!e || !e.application_id) return notFound();
  const { data: app } = await db.from("applications").select("id, slug, status, environment, first_party_product_id").eq("id", e.application_id).eq("organization_id", org).maybeSingle();
  if (!app) return notFound();
  if (app.environment !== key.environment) return err(403, "ENVIRONMENT_MISMATCH", `Key environment ${key.environment} cannot decide a ${app.environment} tool call.`);
  if (app.status !== "ACTIVE") return err(403, "APPLICATION_INACTIVE", `Application is ${app.status}.`);
  if (!app.first_party_product_id || !e.tenant_binding_id)
    return err(403, "APPROVAL_NOT_DELEGABLE", "This tool call was not made on behalf of a tenant; a Gateway admin decides it.");

  let delegation: DelegationContext | null = null;
  try {
    const d = await resolveDelegation(db, request, app, raw, "tool_approval");
    if (!d.ok) return err(d.status, d.code, d.message);
    delegation = d.delegation;
  } catch (x) {
    console.error("[approvals] assertion check failed", traceId, x instanceof Error ? x.message : x);
    return err(503, "APPROVAL_UNAVAILABLE", "The assertion could not be checked right now; nothing was decided.");
  }
  if (!delegation) return err(401, "DELEGATION_TOKEN_REQUIRED", "Send the signed approval assertion in X-Gateway-Delegation-Token.");
  // The recorded binding is the tenant authority; another tenant's call looks missing.
  if (delegation.tenantBindingId !== e.tenant_binding_id) return notFound();
  if (!delegation.approvalEnabled) return err(403, "APPROVAL_ISSUER_NOT_AUTHORISED", "This issuer key is not enabled to sign approvals.");

  const toolSlug = (e as any).tools?.slug ?? "";
  const recomputed = await toolActionHash({ application_id: app.id, tenant_binding_id: e.tenant_binding_id, tool: toolSlug, risk_class: e.risk_class,
    input: e.input, requested_by: e.actor_ref, task_id: e.task_id });
  const claims = validateApprovalClaims(delegation.claims ?? {}, { executionId: e.id, decision: body.decision, recordedActionHash: e.action_hash, recomputedActionHash: recomputed });
  if (!claims.ok) return err(claims.status, claims.code, claims.message);
  if (e.decision === "PENDING_APPROVAL") {
    const sod = separationOfDuties(e.actor_ref, delegation.actorRef);
    if (sod) return err(sod.status, sod.code, sod.message);
  }

  // Final word under the row lock: state, issuer, binding, action, separation of duties and the single-use spend.
  const { data: outcome, error: rpcErr } = await db.rpc("decide_tool_execution_delegated", {
    _id: e.id, _org: org, _app: app.id, _binding: delegation.tenantBindingId, _issuer_id: delegation.issuerId, _jti: delegation.jti,
    _expires_at: new Date(delegation.expiresAt).toISOString(), _approver_ref: delegation.actorRef, _approve: claims.approve,
    _action_hash: claims.actionHash, ...(body.note ? { _note: body.note } : {}),
  });
  if (rpcErr) console.error("[approvals] decision failed", traceId, rpcErr.message);
  const refusal = approvalRefusal(rpcErr ? null : (outcome as string | null));
  if (refusal) return err(refusal.status, refusal.code, refusal.message);
  const { data: after } = await db.from("tool_executions").select("*").eq("id", e.id).single();
  return Response.json({ ...execBody(after ?? e, toolSlug), ...(outcome === "IDEMPOTENT_REPLAY" ? { idempotent_replay: true } : {}) }, { status: 200, headers: { "X-Trace-Id": traceId, ...rateHeaders } });
}
