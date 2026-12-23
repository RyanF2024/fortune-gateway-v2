// Runtime core: Rules -> Resolve -> Execute -> Observe -> Record.
// No AI decides routing; every step (retries and fallback included) is deterministic and recorded.
import { z } from "zod";
import { runManagedAdapter, type AdapterResult, type GatewayMessage } from "./gateway-adapter.server";
import { startShadow, type ShadowLive } from "./shadow.server";
import { observeShadowStrategy } from "@/lib/fabric/shadow.server";
import { isByokType, runByokAdapter } from "./byok-adapters.server";
import { authenticate, errorBody, errorResponse, newTraceId, resolveApplication, sha256, taskToResponse, type AuthedKey, type Db } from "./common.server";
import { cacheKey, readCache, writeCache, DEFAULT_CACHE_TTL, MAX_CACHE_TTL } from "./cache.server";
import { afterRun, recordUsage } from "./metering.server";
import { decideTool } from "./tools.server";
import { resolveDelegation, type DelegationContext } from "./delegation.server";
import { claimRefusal } from "./delegation-token";
import { toolActionHash } from "./approval-assertion";
import { TENANT_MAX_OUTPUT_TOKENS, decideReservation, inputTokenCeiling, worstCaseReservation, type ReserveRow } from "./tenant-budget";
import { REASONING_EFFORTS, type GatewayToolDef, type ReasoningEffort } from "./gateway-adapter.server";
import { planFabric, runFabric } from "@/lib/fabric/run.server";
import { canResumeAfterOutput } from "@/lib/fabric/hybrid-safety";
import { FabricBlocked } from "@/lib/fabric/dispatch-policy";
import type { FabricPlan } from "@/lib/fabric/dispatch.server";
import { resolveCutover, recordCutover, guardEstablishedPath, observeCutover, evaluateCutover, type CutoverContext } from "@/lib/fabric/cutover.server";

export { authenticate, errorBody, errorResponse, newTraceId, taskToResponse } from "./common.server";
export type { AuthedKey } from "./common.server";

const RequestSchema = z.object({
  application: z.string().min(1).max(120),
  agent: z.string().min(1).max(120).optional(),
  input: z
    .array(
      z.object({
        // "system" is accepted by the schema but refused below for public (API-key) callers.
        role: z.enum(["system", "user", "assistant", "tool"]),
        content: z.string().max(100_000),
        tool_calls: z.array(z.object({ id: z.string().min(1).max(200), name: z.string().min(1).max(120), arguments: z.string().max(100_000) })).max(20).optional(),
        tool_call_id: z.string().min(1).max(200).optional(),
      }).refine((m) => m.role !== "tool" || !!m.tool_call_id, { message: "tool messages need tool_call_id" })
        .refine((m) => m.content.length > 0 || (m.role === "assistant" && (m.tool_calls?.length ?? 0) > 0), { message: "content is required" }),
    )
    .min(1)
    .max(100),
  tools: z.array(z.string().min(1).max(120)).max(20).optional(),
  tool_choice: z.enum(["auto", "none", "required"]).optional(),
  options: z.record(z.string(), z.unknown()).optional(),
  model: z.string().max(200).optional(),
  fallback_models: z.array(z.string().min(1).max(200)).max(3).optional(),
  required_capabilities: z.array(z.string().min(1).max(40)).max(10).optional(),
  provider: z.string().max(200).optional(),
  routing_policy: z.string().max(100).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  idempotency_key: z.string().min(1).max(200).optional(),
  cache: z.object({ enabled: z.boolean(), ttl_seconds: z.number().optional() }).optional(),
});
type Parsed = z.infer<typeof RequestSchema>;

const DEFAULT_TIMEOUT_MS = 90_000;
const MIN_TIMEOUT_MS = 5_000;
const MAX_TIMEOUT_MS = 120_000;
const DEFAULT_RETRIES = 2;
const MAX_RETRIES = 3;
const APPLIED_OPTIONS = new Set(["timeout_ms", "max_retries", "reasoning_effort"]);
const TERMINAL = ["COMPLETED", "FAILED", "TIMEOUT", "CANCELLED"];

type Sink = (event: string, data: Record<string, unknown>) => void;
export type RunOutcome =
  | { kind: "response"; response: Response }
  | { kind: "replay"; body: Record<string, unknown>; traceId: string }
  | { kind: "done"; status: number; body: Record<string, unknown>; traceId: string };

/**
 * Full request path shared by /generate (sync) and /stream (SSE).
 * `sink` receives progress events; `onDelta` receives output text as it arrives.
 */
export async function runRequest(
  request: Request,
  mode: "sync" | "stream",
  sink: Sink = () => {},
  onDelta?: (text: string) => void,
  // Signed-in workspace runs: the caller already verified the user's org role, so no API key is involved.
  preAuth?: { db: Db; key: AuthedKey },
): Promise<RunOutcome> {
  const traceId = newTraceId();
  const started = Date.now();
  const authed = preAuth ? { ...preAuth, rateHeaders: {} as Record<string, string> } : await authenticate(request, traceId);
  if (authed instanceof Response) return { kind: "response", response: authed };
  const { db, key, rateHeaders } = authed;
  const err = (status: number, code: string, message: string, taskId?: string): RunOutcome =>
    ({ kind: "response", response: errorResponse(status, code, message, traceId, taskId, rateHeaders) });

  // Validate
  let bodyText: string;
  let parsed: Parsed;
  try {
    bodyText = await request.text();
    const r = RequestSchema.safeParse(JSON.parse(bodyText));
    if (!r.success) return err(400, "INVALID_REQUEST", r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    parsed = r.data;
  } catch {
    return err(400, "INVALID_REQUEST", "Body must be valid JSON.");
  }
  // System instructions come only from the governed agent version or trusted server-side app features, never public callers.
  if (!preAuth && parsed.input.some((m) => m.role === "system"))
    return err(400, "INVALID_REQUEST", "input: system messages are not accepted; set instructions on the agent version.");
  const opts = parsed.options ?? {};
  const timeoutMs = opts["timeout_ms"] === undefined ? DEFAULT_TIMEOUT_MS : Number(opts["timeout_ms"]);
  if (!Number.isInteger(timeoutMs) || timeoutMs < MIN_TIMEOUT_MS || timeoutMs > MAX_TIMEOUT_MS)
    return err(400, "INVALID_REQUEST", `options.timeout_ms must be an integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}.`);
  const maxRetries = opts["max_retries"] === undefined ? DEFAULT_RETRIES : Number(opts["max_retries"]);
  if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > MAX_RETRIES)
    return err(400, "INVALID_REQUEST", `options.max_retries must be an integer between 0 and ${MAX_RETRIES}.`);
  const effortRaw = opts["reasoning_effort"];
  if (effortRaw !== undefined && !REASONING_EFFORTS.includes(effortRaw as ReasoningEffort))
    return err(400, "INVALID_REQUEST", `options.reasoning_effort must be one of: ${REASONING_EFFORTS.join(", ")}.`);
  let reasoningEffort: ReasoningEffort = (effortRaw as ReasoningEffort | undefined) ?? "low";
  const org = key.organization_id;
  let cacheCfg: { ttl: number } | null = null;
  if (parsed.cache?.enabled) {
    const ttl = parsed.cache.ttl_seconds ?? DEFAULT_CACHE_TTL;
    if (!Number.isInteger(ttl) || ttl < 1 || ttl > MAX_CACHE_TTL) return err(400, "INVALID_REQUEST", `cache.ttl_seconds must be an integer between 1 and ${MAX_CACHE_TTL}.`);
    cacheCfg = { ttl };
  }

  // Resolve application (key scope + environment isolation)
  const resolved = await resolveApplication(db, key, parsed.application);
  if (!("app" in resolved)) return err(resolved.status, resolved.code, resolved.message);
  const app = resolved.app;

  // Build 13.2 delegated execution: a first-party product application must present a verified delegation
  // token; the recorded tenant binding it resolves to is the tenant authority for everything below.
  let delegation: DelegationContext | null = null;
  try {
    const d = await resolveDelegation(db, request, app, JSON.parse(bodyText));
    if (!d.ok) return err(d.status, d.code, d.message);
    delegation = d.delegation;
  } catch (e) {
    console.error("[runtime] delegation check failed", traceId, e instanceof Error ? e.message : e);
    return err(503, "DELEGATION_UNAVAILABLE", "The delegation token could not be checked right now; nothing was sent.");
  }

  // Resolve agent
  let agent: { id: string; slug: string; status: string; active_version_id: string | null } | null = null;
  let ver: { id: string; version_number: number; system_prompt: string; model_identifier: string | null; reasoning_effort: string | null; cache_enabled: boolean } | null = null;
  let rollout: { id: string; arm: "canary" | "baseline"; share: number } | null = null;
  if (parsed.agent) {
    const { data } = await db.from("agents").select("id, slug, status, active_version_id").eq("application_id", app.id).eq("slug", parsed.agent).maybeSingle();
    if (!data) return err(404, "AGENT_NOT_FOUND", `No agent '${parsed.agent}' in application '${app.slug}'.`);
    if (data.status === "PAUSED" || data.status === "ARCHIVED") return err(403, "AGENT_INACTIVE", `Agent is ${data.status}.`);
    agent = data;
    let verId = data.active_version_id;
    // Gradual rollout: a fixed share of requests (bucketed by trace id, never random) runs the new version.
    const { data: ro } = await db.from("version_rollouts").select("id, version_id, stages, stage_index, accept_permit_id").eq("agent_id", data.id).eq("status", "ACTIVE").maybeSingle();
    // ACCEPT: the new version only gets traffic while its go-live permit is unrevoked, capped at the permit's share.
    let permit: { max_traffic_percent: number; revoked_at: string | null } | null = null;
    if (ro?.accept_permit_id) permit = (await db.from("accept_permits").select("max_traffic_percent, revoked_at").eq("id", ro.accept_permit_id).maybeSingle()).data;
    if (ro && verId && (!ro.accept_permit_id || (permit && !permit.revoked_at))) {
      const share = Math.min((ro.stages as number[])[ro.stage_index] ?? 0, permit?.max_traffic_percent ?? 100);
      let h = 0; for (const ch of traceId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      const canary = h % 100 < share;
      rollout = { id: ro.id, arm: canary ? "canary" : "baseline", share };
      if (canary) verId = ro.version_id;
    }
    if (verId) {
      const { data: v } = await db.from("agent_versions").select("id, version_number, system_prompt, model_identifier, reasoning_effort, cache_enabled").eq("id", verId).maybeSingle();
      ver = v ?? null;
    }
  }
  // Live agent version: supplies defaults the caller didn't set (caller values always win).
  if (ver?.model_identifier && (!parsed.model || parsed.model === "auto")) parsed.model = ver.model_identifier;
  if (ver?.cache_enabled && !parsed.cache) cacheCfg = { ttl: DEFAULT_CACHE_TTL };
    const modelInput = (ver?.system_prompt ? [{ role: "system", content: ver.system_prompt }, ...parsed.input] : parsed.input) as GatewayMessage[];

  // Idempotency: scoped to (organisation, application, tenant binding, key). Delegated requests hash the
  // canonical body (the same value the token signed) so key order and whitespace never cause a false conflict.
  const requestHash = delegation ? delegation.requestHash : await sha256(bodyText);
  const replayOf = async (priorTaskId: string): Promise<RunOutcome> => {
    const { data: t } = await db.from("ai_tasks").select("*").eq("id", priorTaskId).single();
    if (!t || !TERMINAL.includes(t.status)) return err(409, "IDEMPOTENCY_IN_PROGRESS", "A request with this idempotency key is still running.");
    const [{ data: m }, { data: p }] = await Promise.all([
      t.selected_model_id ? db.from("models").select("id, name").eq("id", t.selected_model_id).maybeSingle() : Promise.resolve({ data: null }),
      t.selected_provider_id ? db.from("providers").select("id, name").eq("id", t.selected_provider_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    return { kind: "replay", body: { ...taskToResponse(t, m, p), idempotent_replay: true }, traceId: t.trace_id };
  };
  if (parsed.idempotency_key) {
    const scoped = db.from("idempotency_keys").select("request_hash, task_id").eq("organization_id", org).eq("application_id", app.id).eq("idempotency_key", parsed.idempotency_key);
    const { data: prior, error: priorErr } = await (delegation ? scoped.eq("tenant_binding_id", delegation.tenantBindingId) : scoped.is("tenant_binding_id", null)).maybeSingle();
    if (priorErr) return err(503, "INTERNAL_ERROR", "Could not check the idempotency key; nothing was sent.");
    if (prior) {
      if (prior.request_hash !== requestHash) return err(409, "IDEMPOTENCY_CONFLICT", "This idempotency key was used with a different request body.");
      // A genuine retry returns the recorded result without spending the delegation token again.
      return replayOf(prior.task_id);
    }
  }

  // Routing inputs (validated before the task exists so bad model names fail fast)
  const { data: managed } = await db.rpc("ensure_managed_runtime", { _org: org });
  const managedRow = managed?.[0];
  if (!managedRow) return err(500, "ROUTING_FAILED", "Managed runtime unavailable.");
  const { data: models } = await db.from("models").select("id, name, model_identifier, status, provider_id, input_cost_per_unit, output_cost_per_unit, capabilities").eq("organization_id", org).eq("status", "ACTIVE");
  const { data: providers } = await db.from("providers").select("id, name, slug, connection_mode, status, provider_type, key_ref").eq("organisation_id", org);
  const provById = new Map((providers ?? []).map((p) => [p.id, p]));
  const hasAdapter = (providerId: string) => {
    const p = provById.get(providerId);
    if (!p || p.status === "DISABLED") return false;
    if (p.slug === "lovable-ai") return true;
    return p.connection_mode === "BYOK" && isByokType(p.provider_type) && p.status === "CONFIGURED" && (p.key_ref ?? "").startsWith("••");
  };
  const findModel = (ref: string) => (models ?? []).find((m) => m.model_identifier === ref || m.id === ref);
  type ModelRow = NonNullable<typeof models>[number];
  // Capability-aware routing: deterministic check against the registry tags.
  // Tier routing policy: the org's plan sets a default reasoning effort and baseline capabilities.
  const { data: orgRow } = await db.from("organisations").select("plan").eq("id", org).maybeSingle();
  const { data: tier } = await db.from("billing_plans").select("code, default_reasoning_effort, required_capabilities, model_identifier, input_cost_per_1m, output_cost_per_1m").eq("code", (orgRow?.plan ?? "FREE").toUpperCase()).maybeSingle();
  if (effortRaw === undefined && tier && REASONING_EFFORTS.includes(tier.default_reasoning_effort as ReasoningEffort))
    reasoningEffort = tier.default_reasoning_effort as ReasoningEffort;
  if (effortRaw === undefined && ver?.reasoning_effort && REASONING_EFFORTS.includes(ver.reasoning_effort as ReasoningEffort))
    reasoningEffort = ver.reasoning_effort as ReasoningEffort;
  const required = Array.from(new Set([...(tier?.required_capabilities ?? []), ...(parsed.required_capabilities ?? [])].map((c) => c.toLowerCase())));
  const missingCaps = (m: ModelRow) => required.filter((c) => !((m as any).capabilities ?? []).map((x: string) => x.toLowerCase()).includes(c));
  const capErr = (label: string, m: ModelRow) =>
    err(422, "MODEL_CAPABILITY_MISSING", `${label} '${m.model_identifier}' lacks required capabilities: ${missingCaps(m).join(", ")}.`);

  let primary: ModelRow | undefined = (models ?? []).find((m) => m.id === managedRow.model_id);
  let rule = "default_managed";
  let reason = "No explicit model requested; using the managed default model.";
  // Tier model: route to the plan's built-in model, registering it for this org on first use.
  if (tier?.model_identifier && (!parsed.model || parsed.model === "auto") && primary?.model_identifier !== tier.model_identifier) {
    let tm = (models ?? []).find((m) => m.model_identifier === tier.model_identifier && m.provider_id === managedRow.provider_id);
    if (!tm) {
      const inRate = Number(tier.input_cost_per_1m ?? 0);
      const outRate = Number(tier.output_cost_per_1m ?? 0);
      const { data: ins } = await db.from("models").insert({
        organization_id: org, provider_id: managedRow.provider_id, name: `${tier.model_identifier} (${tier.code} tier)`,
        model_identifier: tier.model_identifier, capabilities: Array.from(new Set(["text", ...(tier.required_capabilities ?? [])])),
        input_cost_per_unit: inRate, output_cost_per_unit: outRate,
        metadata: { managed: true, tier: tier.code, pricing: inRate || outRate ? "tier_default" : "unset" },
      }).select("id, name, model_identifier, status, provider_id, input_cost_per_unit, output_cost_per_unit, capabilities").single();
      if (ins) { tm = ins as ModelRow; models?.push(tm); }
    }
    if (tm) { primary = tm; rule = "tier_model"; reason = `Tier ${tier.code} routes to its built-in model ${tier.model_identifier}.`; }
  }
  if (parsed.model && parsed.model !== "auto") {
    const match = findModel(parsed.model);
    if (!match) return err(400, "MODEL_NOT_FOUND", `Model '${parsed.model}' is not registered and active in this organisation.`);
    if (!hasAdapter(match.provider_id)) return err(422, "PROVIDER_NOT_CONNECTED", `Model '${parsed.model}' belongs to a provider without a live connection yet.`);
    if (missingCaps(match).length) return capErr("Model", match);
    primary = match; rule = "explicit_model"; reason = "Caller requested this model explicitly.";
  } else if (required.length && primary && missingCaps(primary).length) {
    const alt = (models ?? []).find((m) => hasAdapter(m.provider_id) && missingCaps(m).length === 0);
    if (!alt) return err(422, "MODEL_CAPABILITY_MISSING", `No connected active model offers: ${required.join(", ")}.`);
    primary = alt; rule = "capability_match";
    reason = `Managed default lacks ${missingCaps((models ?? []).find((m) => m.id === managedRow.model_id)!).join(", ")}; selected first connected model with all required capabilities.`;
  }
  if (!primary) return err(500, "ROUTING_FAILED", "No executable model found.");
  if (required.length && rule === "default_managed") reason += ` Meets required capabilities: ${required.join(", ")}.`;
  if (tier) reason += ` Tier policy ${tier.code}: effort ${reasoningEffort}${effortRaw === undefined ? " (tier default)" : " (caller override)"}, capabilities ${(tier.required_capabilities ?? []).join(", ")}.`;
  const fallbacks: ModelRow[] = [];
  for (const ref of parsed.fallback_models ?? []) {
    const m = findModel(ref);
    if (!m) return err(400, "MODEL_NOT_FOUND", `Fallback model '${ref}' is not registered and active in this organisation.`);
    if (!hasAdapter(m.provider_id)) return err(422, "PROVIDER_NOT_CONNECTED", `Fallback model '${ref}' belongs to a provider without a live connection yet.`);
    if (missingCaps(m).length) return capErr("Fallback model", m);
    if (m.id !== primary.id && !fallbacks.some((f) => f.id === m.id)) fallbacks.push(m);
  }
  const plan = [primary, ...fallbacks];

  // Native tool calling: only registered, ACTIVE org tools; contract-forbidden tools are never offered to the model.
  const usesToolMessages = parsed.input.some((m) => m.role === "tool" || (m.tool_calls?.length ?? 0) > 0);
  type ToolRow = { id: string; slug: string; name: string; description: string | null; risk_class: string; input_schema: unknown };
  let offered: ToolRow[] = [];
  const withheld: { tool: string; reason: string }[] = [];
  let contract: { allowed_tools: string[]; forbidden_tools: string[]; human_approval_requirements: string[] } | null = null;
  if (parsed.tools?.length || usesToolMessages) {
    const unsupported = plan.find((m) => provById.get(m.provider_id)?.slug !== "lovable-ai");
    if (unsupported) return err(422, "TOOLS_NOT_SUPPORTED", `Tool calling currently runs only on the managed model; '${unsupported.model_identifier}' cannot take tools yet.`);
  }
  if (parsed.tools?.length) {
    cacheCfg = null; // tool runs are never served from cache
    const slugs = Array.from(new Set(parsed.tools));
    const { data: rows } = await db.from("tools").select("id, slug, name, description, risk_class, input_schema, status").eq("organization_id", org).in("slug", slugs);
    for (const slug of slugs) {
      const t = rows?.find((r) => r.slug === slug);
      if (!t) return err(404, "TOOL_NOT_FOUND", `No tool '${slug}' in this organisation.`);
      if (t.status !== "ACTIVE") return err(403, "TOOL_DISABLED", `Tool '${slug}' is disabled.`);
    }
    if (agent) {
      const { data: c } = await db.from("agent_contracts").select("allowed_tools, forbidden_tools, human_approval_requirements").eq("agent_id", agent.id).maybeSingle();
      contract = c ?? null;
    }
    for (const t of rows ?? []) {
      const d = decideTool(t.risk_class, t.slug, !!agent, contract);
      if (d.decision === "DENIED") withheld.push({ tool: t.slug, reason: d.reason });
      else offered.push(t);
    }
    if (!offered.length && parsed.tool_choice === "required") return err(403, "TOOLS_DENIED", `None of the requested tools may be used: ${withheld.map((w) => `${w.tool} (${w.reason})`).join("; ")}`);
  }
  const toolDefs: GatewayToolDef[] = offered.map((t) => {
    const sch = t.input_schema as any;
    const parameters = sch && typeof sch === "object" && sch.type === "object" ? sch : { type: "object", properties: {}, additionalProperties: true };
    return { name: t.slug, description: (t.description || t.name).slice(0, 1000), parameters };
  });

  // Create task
  const { data: task, error: taskErr } = await db.from("ai_tasks").insert({
    organization_id: org, application_id: app.id, agent_id: agent?.id ?? null, api_key_id: key.key_id,
    environment: key.environment as any, input_snapshot: parsed.input as any, requested_model: parsed.model ?? "auto",
    requested_provider: parsed.provider ?? "auto", idempotency_key: parsed.idempotency_key ?? null, trace_id: traceId, request_mode: mode,
    ...(delegation ? { tenant_binding_id: delegation.tenantBindingId, tenant_ref: delegation.tenantRef, actor_ref: delegation.actorRef, delegation_issuer_id: delegation.issuerId, delegation_jti: delegation.jti } : {}),
    metadata: { ...(parsed.metadata ?? {}), routing_policy: parsed.routing_policy ?? "default", ...(ver ? { agent_version_id: ver.id, agent_version: ver.version_number } : {}), ...(rollout ? { rollout_id: rollout.id, rollout_arm: rollout.arm, rollout_share: rollout.share } : {}) } as any, status: "ROUTING", started_at: new Date().toISOString(),
  }).select("id").single();
  if (taskErr || !task) {
    console.error("[runtime] task insert failed", traceId, taskErr);
    return err(500, "INTERNAL_ERROR", "Could not create task.");
  }
  const taskId = task.id as string;
  sink("task.created", { id: taskId, trace_id: traceId });

  if (delegation) {
    // Atomic in one database transaction: earlier matching request, then single-use token, then reservation.
    const { data: claim, error: claimErr } = await db.rpc("claim_delegated_request", {
      _org: org, _app: app.id, _binding: delegation.tenantBindingId, _issuer_id: delegation.issuerId, _jti: delegation.jti,
      _expires_at: new Date(delegation.expiresAt).toISOString(), _actor_ref: delegation.actorRef,
      _idempotency_key: (parsed.idempotency_key ?? null) as string, _request_hash: requestHash, _task_id: taskId,
    });
    const outcome = claimErr ? null : claim?.[0]?.outcome;
    if (outcome !== "CLAIMED") {
      if (claimErr) console.error("[runtime] delegated claim failed", traceId, claimErr.message);
      const refusal = claimRefusal(outcome);
      await db.from("ai_tasks").update({ status: "CANCELLED", error_code: refusal?.code ?? "IDEMPOTENT_REPLAY", error_message: refusal?.message ?? "Superseded by an earlier identical request." }).eq("id", taskId);
      if (outcome === "IDEMPOTENT_REPLAY" && claim?.[0]?.prior_task_id) return replayOf(claim[0].prior_task_id);
      const r = refusal ?? { status: 409, code: "IDEMPOTENCY_IN_PROGRESS", message: "A request with this idempotency key is still running." };
      return err(r.status, r.code, r.message, taskId);
    }
  } else if (parsed.idempotency_key) {
    const { error } = await db.from("idempotency_keys").insert({ organization_id: org, application_id: app.id, idempotency_key: parsed.idempotency_key, request_hash: requestHash, task_id: taskId });
    if (error) {
      await db.from("ai_tasks").update({ status: "CANCELLED", error_code: "IDEMPOTENCY_RACE" }).eq("id", taskId);
      return err(409, "IDEMPOTENCY_IN_PROGRESS", "A request with this idempotency key is already running.", taskId);
    }
  }

  let seq = 0;
  const events: any[] = [];
  const emit = (type: string, payload: Record<string, unknown> = {}, executionId: string | null = null) => {
    // sequence_number is reassigned by the database under a per-task lock (shared with Context recording).
    events.push({ organization_id: org, task_id: taskId, execution_id: executionId, event_type: type, sequence_number: ++seq, payload, trace_id: traceId, producer: "runtime", schema_version: 1 });
  };
  // Diagnostic trace writes: failures are logged and surfaced as gaps, never retried against the provider.
  const flush = async () => {
    if (!events.length) return;
    const batch = events.splice(0);
    const { error } = await db.from("execution_events").insert(batch);
    if (error) console.error("[runtime] trace event write failed", traceId, batch.map((e) => e.event_type), error.message);
  };
  emit("TASK_CREATED", { request_mode: mode });
  emit("AUTHENTICATED", { key_id: key.key_id, environment: key.environment });
  emit("APPLICATION_RESOLVED", { application: app.slug });
  if (delegation) emit("DELEGATION_VERIFIED", { tenant_binding_id: delegation.tenantBindingId, issuer_id: delegation.issuerId, key_id: delegation.keyId, actor_ref: delegation.actorRef, jti: delegation.jti });
  if (agent) emit("AGENT_RESOLVED", { agent: agent.slug, version: ver?.version_number ?? null, rollout: rollout ? `${rollout.arm} (${rollout.share}%)` : null });

  let cutover: CutoverContext | null = null;
  const finishFailed = async (status: number, code: string, message: string, extra: Record<string, unknown> = {}): Promise<RunOutcome> => {
    emit(code === "CANCELLED" ? "TASK_CANCELLED" : "EXECUTION_FAILED", { code, message, ...extra });
    await flush();
    const failedWrite = await db.from("ai_tasks").update({
      status: code === "TIMEOUT" ? "TIMEOUT" : code === "CANCELLED" ? "CANCELLED" : "FAILED", error_code: code, error_message: message,
      failed_at: new Date().toISOString(), latency_ms: Date.now() - started,
    }).eq("id", taskId).not("status", "in", "(COMPLETED)");
    await evaluateCutover(db, cutover);
    await afterRun(db, org, taskId, { rolloutAgent: rollout ? agent?.id : undefined, tokens: 0, costUsd: 0 });
    return { kind: "done", status: failedWrite.error ? 503 : status, body: failedWrite.error ? errorBody("RECONCILIATION_REQUIRED", "The terminal state could not be saved; do not resend automatically.", traceId, taskId) : errorBody(code, message, traceId, taskId), traceId };
  };

  const candidates = (models ?? []).map((m) => ({ model_id: m.id, model: m.model_identifier, provider: provById.get(m.provider_id)?.name ?? null, adapter: hasAdapter(m.provider_id) }));
  emit("ROUTING_STARTED", { requested_model: parsed.model ?? "auto" });
  const { data: decision, error: decisionError } = await db.from("routing_decisions").insert({
    task_id: taskId, organization_id: org, rule, candidates: candidates as any, selected_model_id: primary.id,
    selected_provider_id: primary.provider_id, reason: fallbacks.length ? `${reason} Fallback order: ${fallbacks.map((f) => f.model_identifier).join(" -> ")}.` : reason,
  }).select("id").single();
  if (decisionError || !decision) return finishFailed(503, "EXECUTION_EVIDENCE_UNAVAILABLE", "The routing decision could not be recorded; nothing was sent.");
  emit("ROUTING_COMPLETED", { rule, reason, fallback_models: fallbacks.map((f) => f.model_identifier), max_retries: maxRetries, timeout_ms: timeoutMs });
  // V3 shadow observation: records what the fabric would choose. Off unless the server flag is set;
  // fail-open (errors swallowed), so V2 routing stays authoritative.
  await observeShadowStrategy(db, {
    org, taskId, traceId, routingDecisionId: decision?.id ?? null, requiredCapabilities: required,
    estimatedInputTokens: Math.ceil(JSON.stringify(modelInput).length / 4),
    liveModelId: primary.id, liveProviderId: primary.provider_id ?? null,
  });
  sink("routing.completed", { rule, model: primary.model_identifier, fallback_models: fallbacks.map((f) => f.model_identifier) });

  // Build 03 controlled dispatch: when an execution policy covers this request, it runs on an
  // approved fabric target instead of the normal provider path. Fail-closed: a policy-bound
  // request that cannot be dispatched is refused, never silently rerouted.
  let fabricPlan: FabricPlan | null = null;
  try {
    const scope = { org, app: app.id, agent: agent?.id ?? null };
    cutover = await resolveCutover(db, scope, parsed.idempotency_key ?? traceId, process.env, {
      app: app.id, agent: agent?.id ?? null, version: ver?.id ?? null, model: primary.id, provider: primary.provider_id,
      mode, required: [...required].sort(), tools: toolDefs.map(t => t.name).sort(), toolMessages: usesToolMessages,
      inputSize: Math.floor(JSON.stringify(modelInput).length / 1024), maxRetries, timeoutMs, effort: reasoningEffort,
    });
    await recordCutover(db, taskId, decision?.id ?? null, cutover);
    emit("CUTOVER_DECISION", { rollout_id: cutover.rollout?.id ?? null, version: cutover.rollout?.version ?? null, arm: cutover.arm, bucket: cutover.bucket });
    if (cutover.arm === "SHADOW") {
      try { emit("CUTOVER_SHADOW", await observeCutover(db, scope, required, Math.ceil(JSON.stringify(modelInput).length / 4))); }
      catch { emit("CUTOVER_SHADOW", { test_only: true, reason: "EVALUATION_UNAVAILABLE" }); }
    }
    if (cutover.arm !== "V3") await guardEstablishedPath(db, scope, { modelId: primary.id, providerId: primary.provider_id, version: ver ? { id: ver.id, model_identifier: ver.model_identifier } : null, required, tokens: Math.ceil(JSON.stringify(modelInput).length / 4), env: process.env, fallbacks: fallbacks.length, tools: toolDefs.length > 0 || usesToolMessages });
    else fabricPlan = await planFabric({
      db, env: process.env, scope: { org, app: app.id, agent: agent?.id ?? null },
      taskId, traceId, decisionId: decision?.id ?? null,
      version: ver ? { id: ver.id, model_identifier: ver.model_identifier } : null,
      required, mode, tools: toolDefs.length > 0 || usesToolMessages, requestedModel: parsed.model,
      input: modelInput, maxRetries, timeoutMs, effort: reasoningEffort, signal: request.signal,
      emit, isCancelled: async () => false,
    });
    if (cutover.arm === "V3") {
      if (!fabricPlan || !cutover.rollout) throw new FabricBlocked("CUTOVER_POLICY_REQUIRED");
      fabricPlan.targets = fabricPlan.targets.filter(t => cutover?.rollout?.allowed_target_ids.includes(t.id));
      if (!fabricPlan.targets.length) throw new FabricBlocked("CUTOVER_TARGET_REQUIRED");
    }
  } catch (e) {
    if (e instanceof FabricBlocked) {
      if (cutover) { cutover.arm = "REFUSED"; await recordCutover(db, taskId, decision?.id ?? null, cutover); }
      return finishFailed(e.status, e.code, `Dispatch refused: ${e.message}.`);
    }
    throw e;
  }
  if (fabricPlan) cacheCfg = null; // fabric runs are never served from cache

  // Cache: exact-match reuse of an earlier answer for the same app + model + input + options.
  const cKey = cacheCfg ? await cacheKey(app.id, primary.id, modelInput, parsed.options) : null;
  if (cacheCfg && cKey) {
    const hit = await readCache(db, org, cKey);
    const primaryProvider = provById.get(primary.provider_id);
    if (hit) {
      const output = hit.output as any[];
      const text = output?.[0]?.content ?? "";
      if (text) onDelta?.(String(text));
      emit("CACHE_HIT", { source_task_id: hit.task_id, saved_cost_usd: Number(hit.cost_amount), saved_latency_ms: hit.latency_ms });
      const latency = Date.now() - started;
      await Promise.all([
        db.from("ai_tasks").update({
          status: "COMPLETED", output: output as any, completed_at: new Date().toISOString(), latency_ms: latency,
          selected_model_id: primary.id, selected_provider_id: primary.provider_id,
          input_tokens: 0, output_tokens: 0, total_tokens: 0, cost_amount: 0,
          metadata: { ...(parsed.metadata ?? {}), routing_policy: parsed.routing_policy ?? "default", cache_hit: true, cache_source_task_id: hit.task_id, saved_cost_usd: Number(hit.cost_amount), saved_latency_ms: hit.latency_ms } as any,
        }).eq("id", taskId),
        flush(),
      ]);
      await afterRun(db, org, taskId, { rolloutAgent: rollout ? agent?.id : undefined, tokens: 0, costUsd: 0, cacheHit: true });
      return {
        kind: "done", status: 200, traceId,
        body: {
          id: taskId, object: "ai.response", status: "completed", cache_hit: true,
          model: { id: primary.id, name: primary.name }, provider: primaryProvider ? { id: primaryProvider.id, name: primaryProvider.name } : null,
          output, attempts: 0, fallback_used: false,
          usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 }, cost: { amount: 0, currency: "USD" },
          saved: { cost_usd: Number(hit.cost_amount), latency_ms: hit.latency_ms }, latency_ms: latency, trace_id: traceId,
        },
      };
    }
    emit("CACHE_MISS", {});
  }

  // Build 13.3 tenant budget: before anything is sent, reserve this run's worst case against the tenant's
  // monthly budget under the budget's row lock. A budgeted run carries a hard output cap so the hold is a true ceiling.
  let outputCap: number | undefined;
  if (delegation) {
    let want: { usd: number; tokens: number };
    try { want = worstCaseReservation(plan, inputTokenCeiling(modelInput, toolDefs)); }
    catch { return finishFailed(503, "TENANT_BUDGET_UNAVAILABLE", "The tenant budget could not be checked; nothing was sent."); }
    const { data: rs, error: rsErr } = await db.rpc("reserve_tenant_budget", { _org: org, _app: app.id, _binding: delegation.tenantBindingId, _task: taskId, _usd: want.usd, _tokens: want.tokens });
    if (rsErr) console.error("[runtime] tenant budget reservation failed", traceId, rsErr.message);
    const row = rsErr ? null : ((rs?.[0] ?? null) as ReserveRow | null);
    const d = decideReservation(row, want);
    if (d.kind === "refused") return finishFailed(d.status, d.code, d.message, { stage: "tenant_budget", requested_usd: want.usd, requested_tokens: want.tokens });
    if (d.kind === "reserved") {
      // The controlled dispatch path cannot carry the output cap, so a budgeted tenant run is refused there rather than run uncapped.
      if (fabricPlan) return finishFailed(422, "TENANT_BUDGET_UNENFORCEABLE", "This tenant has a budget, and policy-bound dispatch cannot enforce its output cap yet; nothing was sent.");
      outputCap = TENANT_MAX_OUTPUT_TOKENS;
      emit("TENANT_BUDGET_RESERVED", { tenant_binding_id: delegation.tenantBindingId, reserved_usd: want.usd, reserved_tokens: want.tokens, max_output_tokens: outputCap, limit_usd: row?.limit_usd ?? null, token_limit: row?.token_limit ?? null });
    }
  }

  const ignored = Object.keys(opts).filter((k) => !APPLIED_OPTIONS.has(k));
  const isCancelled = async () => {
    const { data, error } = await db.from("ai_tasks").select("status").eq("id", taskId).maybeSingle();
    if (error || !data) throw new FabricBlocked("TASK_STATE_UNAVAILABLE", 503);
    return data?.status === "CANCELLED";
  };

  // Controlled dispatch path: policy-bound requests run here instead of the provider loop below.
  if (fabricPlan) {
    const out = await runFabric({
      db, env: process.env, scope: { org, app: app.id, agent: agent?.id ?? null },
      taskId, traceId, decisionId: decision?.id ?? null,
      version: fabricPlan.version, required, mode, tools: toolDefs.length > 0 || usesToolMessages, requestedModel: parsed.model,
      input: modelInput, maxRetries, timeoutMs, effort: reasoningEffort, signal: request.signal,
      emit, isCancelled,
      deadlineAt: started + Math.min(timeoutMs, fabricPlan.policy.hybrid_safety?.deadline_ms ?? timeoutMs),
      cutover: cutover?.rollout ?? null,
    }, fabricPlan);
    if (!out.ok) {
      if (out.code === "EXECUTION_ALREADY_CLAIMED") return { kind: "done", status: out.status, body: errorBody(out.code, out.message, traceId, taskId), traceId };
      return finishFailed(out.status, out.code, out.message, { attempts: out.attempts });
    }
    const targetKind = fabricPlan.targets.find((t) => t.id === out.targetId)?.kind ?? "NODE";
    const total = out.inputTokens + out.outputTokens;
    const output = [{ role: "assistant", content: out.text }];
    const fabricWrites = await Promise.all([
      db.from("ai_tasks").update({
        status: "COMPLETED", output: output as any, completed_at: new Date().toISOString(), latency_ms: Date.now() - started,
        selected_model_id: out.modelId, selected_provider_id: out.providerId,
        input_tokens: out.inputTokens, output_tokens: out.outputTokens, total_tokens: total, cost_amount: out.costUsd,
      }).eq("id", taskId),
      flush(),
    ]);
    if (fabricWrites[0]?.error) return finishFailed(503, "RECONCILIATION_REQUIRED", "The result could not be saved; do not resend automatically.");
    await evaluateCutover(db, cutover);
    await afterRun(db, org, taskId, { rolloutAgent: rollout ? agent?.id : undefined, tokens: total, costUsd: out.costUsd, byok: targetKind !== "MANAGED" });
    return {
      kind: "done", status: 200, traceId,
      body: {
        id: taskId, object: "ai.response", status: "completed",
        model: { id: out.modelId, name: out.modelName }, provider: { id: out.providerId, name: provById.get(out.providerId)?.name ?? null },
        output, finish_reason: out.finishReason, attempts: out.attempts, fallback_used: out.fallbackUsed,
        usage: { input_tokens: out.inputTokens, output_tokens: out.outputTokens, total_tokens: total },
        cost: { amount: out.costUsd, currency: "USD", known: out.costKnown }, latency_ms: Date.now() - started, trace_id: traceId,
        dispatch: { target_id: out.targetId, kind: targetKind, policy_id: fabricPlan.policy.id },
      },
    };
  }

  // Execute: per model, up to 1 + maxRetries attempts on retryable failures; then the next fallback model.
  let attempt = 0;
  let lastFailure: { status: number; code: string; message: string } | null = null;
  let shadowP: Promise<((live: ShadowLive) => Promise<void>) | null> | undefined;
  for (let mi = 0; mi < plan.length; mi++) {
    const model = plan[mi]!;
    const provider = provById.get(model.provider_id)!;
    if (mi > 0) {
      emit("FALLBACK_TRIGGERED", { from: plan[mi - 1]!.model_identifier, to: model.model_identifier, after: lastFailure?.code });
      sink("fallback", { to: model.model_identifier, after: lastFailure?.code });
    }
    emit("MODEL_SELECTED", { model: model.model_identifier });
    emit("PROVIDER_SELECTED", { provider: provider.name });
    await db.from("ai_tasks").update({ status: "EXECUTING", selected_model_id: model.id, selected_provider_id: provider.id }).eq("id", taskId).neq("status", "CANCELLED");

    for (let r = 0; r <= maxRetries; r++) {
      if (request.signal.aborted) return finishFailed(499, "CANCELLED", "The caller disconnected.");
      if (await isCancelled()) return finishFailed(409, "CANCELLED", "The task was cancelled.");
      if (r > 0) {
        const delay = Math.min(8000, 500 * 2 ** (r - 1)) + Math.floor(Math.random() * 250);
        emit("RETRY_SCHEDULED", { attempt: attempt + 1, delay_ms: delay, after: lastFailure?.code });
        sink("retry", { attempt: attempt + 1, delay_ms: delay, after: lastFailure?.code });
        await new Promise((res) => setTimeout(res, delay));
      }
      attempt++;
      const { data: exec, error: execErr } = await db.from("ai_executions").insert({
        task_id: taskId, organization_id: org, application_id: app.id, agent_id: agent?.id ?? null, attempt_number: attempt,
        provider_id: provider.id, model_id: model.id, routing_decision_id: decision?.id ?? null, trace_id: traceId, response_type: "text",
      }).select("id").single();
      // Never send to a provider without a recorded attempt (matches the Fabric runner).
      if (execErr || !exec?.id) {
        console.error("[runtime] attempt record failed", traceId, execErr?.message);
        return finishFailed(503, "INTERNAL_ERROR", "Could not record the attempt; nothing was sent to the provider.", { attempt, stage: "attempt_record" });
      }
      const execId = exec.id;
      emit("EXECUTION_STARTED", { attempt, model: model.model_identifier, reasoning_effort: provider.slug === "lovable-ai" ? reasoningEffort : null, ...(ignored.length && attempt === 1 ? { ignored_options: ignored } : {}) }, execId);
      await flush();
      sink("attempt.started", { attempt, model: model.model_identifier });

      const ctrl = new AbortController();
      let why: "timeout" | "cancelled" | "disconnected" | null = null;
      const timer = setTimeout(() => { why = "timeout"; ctrl.abort(); }, timeoutMs);
      const onAbort = () => { why = "disconnected"; ctrl.abort(); };
      request.signal.addEventListener("abort", onAbort);
      const poll = setInterval(async () => { if (await isCancelled()) { why = "cancelled"; ctrl.abort(); } }, 2000);
      const execStart = Date.now();
      let sentDelta = false;
      const deltaFn = (t: string) => { sentDelta = true; onDelta?.(t); };
      let result: AdapterResult;
      if (shadowP === undefined) {
        shadowP = agent && !toolDefs.length && rollout?.arm !== "canary"
          ? startShadow(db, { org, agentId: agent.id, traceId, input: parsed.input as GatewayMessage[], liveModel: model.model_identifier })
          : Promise.resolve(null);
      }
      if (provider.slug === "lovable-ai") {
        result = await runManagedAdapter(model.model_identifier, modelInput, ctrl.signal, deltaFn,
          toolDefs.length ? { defs: toolDefs, choice: parsed.tool_choice ?? "auto" } : undefined, reasoningEffort, outputCap);
      } else {
        const { data: secret } = await db.rpc("get_provider_secret", { _provider: provider.id });
        result = secret && isByokType(provider.provider_type)
          ? await runByokAdapter(provider.provider_type, secret, model.model_identifier, modelInput, ctrl.signal, deltaFn, outputCap)
          : { ok: false, status: 422, code: "PROVIDER_NOT_CONNECTED", message: "This provider has no stored key.", retryable: false };
      }
      clearTimeout(timer); clearInterval(poll); request.signal.removeEventListener("abort", onAbort);
      const execLatency = Date.now() - execStart;

      if (result.ok) {
        const total = result.inputTokens + result.outputTokens;
        const cost = (result.inputTokens * Number(model.input_cost_per_unit) + result.outputTokens * Number(model.output_cost_per_unit)) / 1_000_000;
        if (result.firstTokenAt) emit("FIRST_TOKEN", { ms: result.firstTokenAt - execStart }, execId);
        emit("PROVIDER_RESPONSE", { ok: true, finish_reason: result.finishReason }, execId);
        emit("EXECUTION_COMPLETED", { attempt, input_tokens: result.inputTokens, output_tokens: result.outputTokens, cost_usd: cost }, execId);
        const now = new Date().toISOString();
        // Record every tool call the model asked for; the caller runs only those marked allowed.
        const toolCalls: Record<string, unknown>[] = [];
        for (const c of result.toolCalls ?? []) {
          const t = offered.find((o) => o.slug === c.name);
          if (!t) continue;
          let args: unknown = {};
          try { args = JSON.parse(c.arguments || "{}"); } catch { args = { _raw: c.arguments }; }
          const d = decideTool(t.risk_class, t.slug, !!agent, contract);
          const actionHash = await toolActionHash({ application_id: app.id, tenant_binding_id: delegation?.tenantBindingId ?? null, tool: t.slug,
            risk_class: t.risk_class, input: args, requested_by: delegation?.actorRef ?? null, task_id: taskId });
          const { data: te } = await db.from("tool_executions").insert({
            action_hash: actionHash,
            ...(delegation ? { tenant_binding_id: delegation.tenantBindingId, tenant_ref: delegation.tenantRef, actor_ref: delegation.actorRef } : {}),
            organization_id: org, tool_id: t.id, task_id: taskId, application_id: app.id, agent_id: agent?.id ?? null, api_key_id: key.key_id,
            risk_class: t.risk_class, decision: d.decision, reason: d.reason, input: args as any, trace_id: traceId,
            decided_at: d.decision === "PENDING_APPROVAL" ? null : new Date().toISOString(),
          }).select("id").single();
          if (te && d.decision !== "DENIED") await recordUsage(db, org, [{ meter: "tool_calls", qty: 1, idem: `tool:${te.id}` }]);
          toolCalls.push({ id: c.call_id, execution_id: te?.id ?? null, tool: t.slug, arguments: c.arguments, risk_class: t.risk_class,
            decision: d.decision.toLowerCase(), allowed: d.decision === "ALLOWED", reason: d.reason, action_hash: actionHash });
          emit("TOOL_CALL_REQUESTED", { tool: t.slug, decision: d.decision, execution_id: te?.id ?? null }, execId);
        }
        if (toolCalls.length) sink("tool_calls", { tool_calls: toolCalls });
        const output = [{ role: "assistant", content: result.text, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) }];
        const latency = Date.now() - started;
        await Promise.all([
          execId ? db.from("ai_executions").update({
            status: "COMPLETED", completed_at: now, latency_ms: execLatency,
            first_token_at: result.firstTokenAt ? new Date(result.firstTokenAt).toISOString() : null,
            input_tokens: result.inputTokens, output_tokens: result.outputTokens, total_tokens: total,
            estimated_cost: cost, actual_cost: cost, finish_reason: result.finishReason,
          }).eq("id", execId) : Promise.resolve(),
          db.from("ai_tasks").update({
            status: "COMPLETED", output: output as any, completed_at: now, latency_ms: latency, selected_model_id: model.id, selected_provider_id: provider.id,
            input_tokens: result.inputTokens, output_tokens: result.outputTokens, total_tokens: total, cost_amount: cost,
          }).eq("id", taskId),
          flush(),
        ]);
        if (cacheCfg && cKey) {
          await writeCache(db, { organization_id: org, cache_key: cKey, task_id: taskId, model_id: model.id, output, input_tokens: result.inputTokens, output_tokens: result.outputTokens, cost_amount: cost, latency_ms: latency, ttl: cacheCfg.ttl });
          await db.from("execution_events").insert({ organization_id: org, task_id: taskId, event_type: "CACHE_STORED", sequence_number: ++seq, payload: { ttl_seconds: cacheCfg.ttl }, trace_id: traceId });
        }
        await afterRun(db, org, taskId, { rolloutAgent: rollout ? agent?.id : undefined, tokens: total, costUsd: cost, byok: provider.slug !== "lovable-ai" });
        const finishShadow = shadowP ? await shadowP : null;
        if (finishShadow) await finishShadow({ taskId, liveOutput: result.text, liveCost: cost, liveLatency: latency });
        return {
          kind: "done", status: 200, traceId,
          body: {
            id: taskId, object: "ai.response", status: "completed",
            model: { id: model.id, name: model.name }, provider: { id: provider.id, name: provider.name },
            output, finish_reason: result.finishReason, attempts: attempt, fallback_used: mi > 0,
            ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
            ...(withheld.length ? { tools_withheld: withheld } : {}),
            usage: { input_tokens: result.inputTokens, output_tokens: result.outputTokens, total_tokens: total },
            cost: { amount: cost, currency: "USD" }, latency_ms: latency, trace_id: traceId,
            reasoning_effort: provider.slug === "lovable-ai" ? reasoningEffort : null,
            ...(ignored.length || (effortRaw !== undefined && provider.slug !== "lovable-ai")
              ? { warnings: [...(ignored.length ? [`Options not applied by this model: ${ignored.join(", ")}`] : []), ...(effortRaw !== undefined && provider.slug !== "lovable-ai" ? ["reasoning_effort applies only to the managed model and was not sent to this provider."] : [])] }
              : {}),
          },
        };
      }

      // Failed attempt
      const code = why === "timeout" ? "TIMEOUT" : why ? "CANCELLED" : result.code;
      const message = why === "timeout" ? `The provider did not respond within ${timeoutMs}ms.` : why === "cancelled" ? "The task was cancelled." : why === "disconnected" ? "The caller disconnected." : result.message;
      if (execId) await db.from("ai_executions").update({
        status: code === "TIMEOUT" ? "TIMEOUT" : code === "CANCELLED" ? "CANCELLED" : "FAILED", error_code: code, completed_at: new Date().toISOString(), latency_ms: execLatency,
      }).eq("id", execId);
      emit("PROVIDER_RESPONSE", { ok: false, status: result.status, code }, execId);
      if (why === "cancelled") return finishFailed(409, "CANCELLED", message);
      if (why === "disconnected") return finishFailed(499, "CANCELLED", message);
      lastFailure = { status: why === "timeout" ? 504 : result.status, code, message };
      const retryable = why === "timeout" || result.retryable;
      sink("attempt.failed", { attempt, code, message, retryable, discard_partial_output: sentDelta });
      if (!canResumeAfterOutput(sentDelta)) return finishFailed(lastFailure.status, "PARTIAL_OUTPUT", "The stream ended after partial output; automatic restart is prohibited.", { attempts: attempt, partial_output: true });
      // Credit, denial and invalid-request failures are terminal: no retry, no fallback.
      if (!retryable && !["PROVIDER_ERROR"].includes(code)) return finishFailed(lastFailure.status, code, message, { attempts: attempt });
      if (!retryable) break; // non-retryable provider error: skip to the next fallback model
    }
  }
  const f = lastFailure ?? { status: 500, code: "ROUTING_FAILED", message: "No attempt was made." };
  return finishFailed(f.status, f.code, `${f.message} (after ${attempt} attempt${attempt === 1 ? "" : "s"})`, { attempts: attempt });
}

export async function handleGenerate(request: Request): Promise<Response> {
  const out = await runRequest(request, "sync");
  if (out.kind === "response") return out.response;
  if (out.kind === "replay") return Response.json(out.body, { headers: { "X-Trace-Id": out.traceId } });
  return Response.json(out.body, { status: out.status === 499 ? 499 : out.status, headers: { "X-Trace-Id": out.traceId } });
}

/** Server-Sent Events: task.created, routing.completed, attempt.started, output.delta, attempt.failed, retry, fallback, then task.completed or task.failed. */
export async function handleStream(request: Request): Promise<Response> {
  const enc = new TextEncoder();
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  let closed = false;
  const send = (event: string, data: unknown) => {
    if (closed) return;
    try { ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { closed = true; }
  };
  const stream = new ReadableStream<Uint8Array>({ start(c) { ctrl = c; }, cancel() { closed = true; } });

  // Run until the first event or an early error so pre-task failures keep a proper HTTP status.
  let resolveHead!: (r: Response | null) => void;
  const head = new Promise<Response | null>((r) => (resolveHead = r));
  let headSent = false;
  const sink = (event: string, data: Record<string, unknown>) => {
    if (!headSent) { headSent = true; resolveHead(null); }
    send(event, data);
  };

  (async () => {
    try {
      const out = await runRequest(request, "stream", sink, (text) => send("output.delta", { text }));
      if (out.kind === "response") { if (!headSent) { headSent = true; resolveHead(out.response); return; } send("task.failed", await out.response.json()); }
      else if (out.kind === "replay") { if (!headSent) { headSent = true; resolveHead(null); } send("task.completed", out.body); }
      else send(out.status === 200 ? "task.completed" : "task.failed", out.body);
    } catch (e) {
      const traceId = newTraceId();
      console.error("[runtime] stream failed", traceId, e);
      if (!headSent) { headSent = true; resolveHead(errorResponse(500, "INTERNAL_ERROR", "The Gateway hit an unexpected error.", traceId)); return; }
      send("task.failed", errorBody("INTERNAL_ERROR", "The Gateway hit an unexpected error.", traceId));
    }
    if (!closed) { closed = true; try { ctrl.close(); } catch { /* already closed */ } }
  })();

  const early = await head;
  if (early) return early;
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" } });
}

async function loadOwnTask(request: Request, taskId: string, traceId: string) {
  const authed = await authenticate(request, traceId);
  if (authed instanceof Response) return authed;
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) return errorResponse(404, "TASK_NOT_FOUND", "No such task.", traceId);
  let q = authed.db.from("ai_tasks").select("*").eq("id", taskId).eq("organization_id", authed.key.organization_id);
  // App-scoped keys may only see and cancel their own application's tasks.
  if (authed.key.application_id) q = q.eq("application_id", authed.key.application_id);
  const { data: t } = await q.maybeSingle();
  if (!t) return errorResponse(404, "TASK_NOT_FOUND", "No such task.", traceId);
  return { db: authed.db, t };
}

export async function handleGetTask(request: Request, taskId: string): Promise<Response> {
  const traceId = newTraceId();
  const r = await loadOwnTask(request, taskId, traceId);
  if (r instanceof Response) return r;
  const { db, t } = r;
  const [{ data: m }, { data: p }, { data: execs }] = await Promise.all([
    t.selected_model_id ? db.from("models").select("id, name").eq("id", t.selected_model_id).maybeSingle() : Promise.resolve({ data: null }),
    t.selected_provider_id ? db.from("providers").select("id, name").eq("id", t.selected_provider_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("ai_executions").select("attempt_number, status, error_code, latency_ms, model_id").eq("task_id", t.id).order("attempt_number"),
  ]);
  return Response.json({ ...taskToResponse(t, m, p), attempts: execs ?? [] });
}

export async function handleCancelTask(request: Request, taskId: string): Promise<Response> {
  const traceId = newTraceId();
  const r = await loadOwnTask(request, taskId, traceId);
  if (r instanceof Response) return r;
  const { db, t } = r;
  if (TERMINAL.includes(t.status)) return errorResponse(409, "TASK_ALREADY_FINISHED", `Task is already ${String(t.status).toLowerCase()}.`, traceId, t.id);
  const { data: updated } = await db.from("ai_tasks").update({ status: "CANCELLED", error_code: "CANCELLED", error_message: "Cancelled by the caller.", failed_at: new Date().toISOString() })
    .eq("id", t.id).not("status", "in", "(COMPLETED,FAILED,TIMEOUT,CANCELLED)").select("id").maybeSingle();
  if (!updated) return errorResponse(409, "TASK_ALREADY_FINISHED", "Task finished before it could be cancelled.", traceId, t.id);
  // Record the request; it does not prove remote execution stopped.
  const { error: evErr } = await db.from("execution_events").insert({ organization_id: t.organization_id, task_id: t.id, event_type: "CANCEL_REQUESTED", sequence_number: 0, payload: { remote_stop_confirmed: false }, trace_id: t.trace_id, producer: "cancel_api", schema_version: 1 });
  if (evErr) console.error("[runtime] cancel event write failed", t.trace_id, evErr.message);
  return Response.json({ id: t.id, object: "ai.task", status: "cancelled", trace_id: t.trace_id });
}
