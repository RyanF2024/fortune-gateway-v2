// Tool authorisation: deterministic risk-class rules + agent contract. The caller runs the tool; the Gateway decides and records.
import { z } from "zod";
import { authenticate, errorResponse, newTraceId, resolveApplication } from "./common.server";
import { recordUsage } from "./metering.server";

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
});

export async function handleToolExecute(request: Request): Promise<Response> {
  const traceId = newTraceId();
  const authed = await authenticate(request, traceId);
  if (authed instanceof Response) return authed;
  const { db, key, rateHeaders } = authed;
  const err = (s: number, c: string, m: string) => errorResponse(s, c, m, traceId, undefined, rateHeaders);
  let body: z.infer<typeof ToolRequest>;
  try {
    const r = ToolRequest.safeParse(await request.json());
    if (!r.success) return err(400, "INVALID_REQUEST", r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    body = r.data;
  } catch { return err(400, "INVALID_REQUEST", "Body must be valid JSON."); }
  const org = key.organization_id;

  const resolved = await resolveApplication(db, key, body.application);
  if (!("app" in resolved)) return err(resolved.status, resolved.code, resolved.message);
  const app = resolved.app;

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
    const { data: t } = await db.from("ai_tasks").select("id").eq("id", body.task_id).eq("organization_id", org).maybeSingle();
    if (!t) return err(404, "TASK_NOT_FOUND", "No such task.");
  }

  const d = decideTool(tool.risk_class, tool.slug, !!agent, contract);
  const { data: e, error } = await db.from("tool_executions").insert({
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
