// Runtime core: Rules -> Resolve -> Execute -> Observe -> Record.
// No AI decides routing; every step is deterministic and recorded.
import { z } from "zod";
import { runManagedAdapter, type GatewayMessage } from "./gateway-adapter.server";

const RequestSchema = z.object({
  application: z.string().min(1).max(120),
  agent: z.string().min(1).max(120).optional(),
  input: z
    .array(z.object({ role: z.enum(["system", "user", "assistant"]), content: z.string().min(1).max(100_000) }))
    .min(1)
    .max(100),
  options: z.record(z.string(), z.unknown()).optional(),
  model: z.string().max(200).optional(),
  provider: z.string().max(200).optional(),
  routing_policy: z.string().max(100).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  idempotency_key: z.string().min(1).max(200).optional(),
});

const TIMEOUT_MS = 90_000;

function errorResponse(status: number, code: string, message: string, traceId: string, taskId?: string) {
  return Response.json(
    { object: "error", error: { code, message }, ...(taskId ? { id: taskId } : {}), trace_id: traceId },
    { status, headers: { "X-Trace-Id": traceId } },
  );
}

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function taskToResponse(t: any, model: any, provider: any) {
  return {
    id: t.id,
    object: "ai.response",
    status: String(t.status).toLowerCase(),
    model: model ? { id: model.id, name: model.name } : null,
    provider: provider ? { id: provider.id, name: provider.name } : null,
    output: t.output ?? [],
    usage: { input_tokens: t.input_tokens, output_tokens: t.output_tokens, total_tokens: t.total_tokens },
    cost: { amount: Number(t.cost_amount), currency: "USD" },
    latency_ms: t.latency_ms,
    trace_id: t.trace_id,
  };
}

export async function handleGenerate(request: Request): Promise<Response> {
  const traceId = `trace_${crypto.randomUUID().replace(/-/g, "")}`;
  const started = Date.now();
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

  // 1. Authenticate
  const auth = request.headers.get("authorization") ?? "";
  const raw = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!raw) return errorResponse(401, "UNAUTHENTICATED", "Missing API key. Send Authorization: Bearer <key>.", traceId);
  const { data: keyRows, error: keyErr } = await db.rpc("verify_api_key", { _raw: raw });
  if (keyErr) {
    console.error("[ai/generate] verify_api_key failed", traceId, keyErr);
    return errorResponse(503, "AUTH_UNAVAILABLE", "Could not verify the API key right now. Try again shortly.", traceId);
  }
  const key = keyRows?.[0];
  if (!key) return errorResponse(401, "UNAUTHENTICATED", "Invalid, revoked or expired API key.", traceId);

  // 2. Validate
  let bodyText: string;
  let parsed: z.infer<typeof RequestSchema>;
  try {
    bodyText = await request.text();
    const r = RequestSchema.safeParse(JSON.parse(bodyText));
    if (!r.success) return errorResponse(400, "INVALID_REQUEST", r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), traceId);
    parsed = r.data;
  } catch {
    return errorResponse(400, "INVALID_REQUEST", "Body must be valid JSON.", traceId);
  }
  const org = key.organization_id as string;

  // 3. Resolve application (key scope + environment isolation)
  const { data: app } = await db.from("applications").select("id, slug, status, environment").eq("organization_id", org).eq("slug", parsed.application).maybeSingle();
  if (!app) return errorResponse(404, "APPLICATION_NOT_FOUND", `No application '${parsed.application}' in this organisation.`, traceId);
  if (key.application_id && key.application_id !== app.id) return errorResponse(403, "KEY_SCOPE_VIOLATION", "This API key is scoped to a different application.", traceId);
  if (app.environment !== key.environment) return errorResponse(403, "ENVIRONMENT_MISMATCH", `Key environment ${key.environment} cannot call a ${app.environment} application.`, traceId);
  if (app.status !== "ACTIVE") return errorResponse(403, "APPLICATION_INACTIVE", `Application is ${app.status}.`, traceId);

  // 4. Resolve agent
  let agent: { id: string; slug: string; status: string } | null = null;
  if (parsed.agent) {
    const { data } = await db.from("agents").select("id, slug, status").eq("application_id", app.id).eq("slug", parsed.agent).maybeSingle();
    if (!data) return errorResponse(404, "AGENT_NOT_FOUND", `No agent '${parsed.agent}' in application '${app.slug}'.`, traceId);
    if (data.status === "PAUSED" || data.status === "ARCHIVED") return errorResponse(403, "AGENT_INACTIVE", `Agent is ${data.status}.`, traceId);
    agent = data;
  }

  // 5. Idempotency
  const requestHash = await sha256(bodyText);
  if (parsed.idempotency_key) {
    const { data: prior } = await db.from("idempotency_keys").select("request_hash, task_id").eq("organization_id", org).eq("idempotency_key", parsed.idempotency_key).maybeSingle();
    if (prior) {
      if (prior.request_hash !== requestHash) return errorResponse(409, "IDEMPOTENCY_CONFLICT", "This idempotency key was used with a different request body.", traceId);
      const { data: t } = await db.from("ai_tasks").select("*").eq("id", prior.task_id).single();
      if (!t || !["COMPLETED", "FAILED", "TIMEOUT", "CANCELLED"].includes(t.status)) return errorResponse(409, "IDEMPOTENCY_IN_PROGRESS", "A request with this idempotency key is still running.", traceId);
      const [{ data: m }, { data: p }] = await Promise.all([
        t.selected_model_id ? db.from("models").select("id, name").eq("id", t.selected_model_id).maybeSingle() : Promise.resolve({ data: null }),
        t.selected_provider_id ? db.from("providers").select("id, name").eq("id", t.selected_provider_id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      return Response.json({ ...taskToResponse(t, m, p), idempotent_replay: true }, { headers: { "X-Trace-Id": t.trace_id } });
    }
  }

  // 6. Create task
  const { data: task, error: taskErr } = await db.from("ai_tasks").insert({
    organization_id: org, application_id: app.id, agent_id: agent?.id ?? null, api_key_id: key.key_id,
    environment: key.environment, input_snapshot: parsed.input as any, requested_model: parsed.model ?? "auto",
    requested_provider: parsed.provider ?? "auto", idempotency_key: parsed.idempotency_key ?? null, trace_id: traceId,
    metadata: { ...(parsed.metadata ?? {}), routing_policy: parsed.routing_policy ?? "default" } as any, status: "ROUTING", started_at: new Date().toISOString(),
  }).select("id").single();
  if (taskErr || !task) {
    console.error("[ai/generate] task insert failed", traceId, taskErr);
    return errorResponse(500, "INTERNAL_ERROR", "Could not create task.", traceId);
  }
  const taskId = task.id as string;

  if (parsed.idempotency_key) {
    const { error } = await db.from("idempotency_keys").insert({ organization_id: org, idempotency_key: parsed.idempotency_key, request_hash: requestHash, task_id: taskId });
    if (error) {
      await db.from("ai_tasks").update({ status: "CANCELLED", error_code: "IDEMPOTENCY_RACE" }).eq("id", taskId);
      return errorResponse(409, "IDEMPOTENCY_IN_PROGRESS", "A request with this idempotency key is already running.", traceId);
    }
  }

  let seq = 0;
  const events: any[] = [];
  const emit = (type: string, payload: Record<string, unknown> = {}, executionId: string | null = null) => {
    events.push({ organization_id: org, task_id: taskId, execution_id: executionId, event_type: type, sequence_number: ++seq, payload, trace_id: traceId });
  };
  const flush = async () => { if (events.length) { const batch = events.splice(0); await db.from("execution_events").insert(batch); } };
  emit("TASK_CREATED", { request_mode: "sync" });
  emit("AUTHENTICATED", { key_id: key.key_id, environment: key.environment });
  emit("APPLICATION_RESOLVED", { application: app.slug });
  if (agent) emit("AGENT_RESOLVED", { agent: agent.slug });

  const fail = async (status: number, code: string, message: string, extra: Record<string, unknown> = {}) => {
    emit("EXECUTION_FAILED", { code, message, ...extra });
    await flush();
    await db.from("ai_tasks").update({
      status: code === "TIMEOUT" ? "TIMEOUT" : "FAILED", error_code: code, error_message: message,
      failed_at: new Date().toISOString(), latency_ms: Date.now() - started,
    }).eq("id", taskId);
    return errorResponse(status, code, message, traceId, taskId);
  };

  // 7. Deterministic routing
  emit("ROUTING_STARTED", { requested_model: parsed.model ?? "auto" });
  const { data: managed } = await db.rpc("ensure_managed_runtime", { _org: org });
  const managedRow = managed?.[0];
  if (!managedRow) return fail(500, "ROUTING_FAILED", "Managed runtime unavailable.");
  const { data: models } = await db.from("models").select("id, name, model_identifier, status, provider_id, input_cost_per_unit, output_cost_per_unit").eq("organization_id", org).eq("status", "ACTIVE");
  const { data: providers } = await db.from("providers").select("id, name, slug, connection_mode, status").eq("organisation_id", org);
  const provById = new Map((providers ?? []).map((p) => [p.id, p]));
  const hasAdapter = (providerId: string) => provById.get(providerId)?.slug === "lovable-ai";
  const candidates = (models ?? []).map((m) => ({ model_id: m.id, model: m.model_identifier, provider: provById.get(m.provider_id)?.name ?? null, adapter: hasAdapter(m.provider_id) }));

  let selected = (models ?? []).find((m) => m.id === managedRow.model_id);
  let rule = "default_managed";
  let reason = "No explicit model requested; using the managed default model.";
  if (parsed.model && parsed.model !== "auto") {
    const match = (models ?? []).find((m) => m.model_identifier === parsed.model || m.id === parsed.model);
    if (!match) return fail(400, "MODEL_NOT_FOUND", `Model '${parsed.model}' is not registered and active in this organisation.`);
    if (!hasAdapter(match.provider_id)) return fail(422, "PROVIDER_NOT_CONNECTED", `Model '${parsed.model}' belongs to a provider without a live connection yet.`);
    selected = match; rule = "explicit_model"; reason = "Caller requested this model explicitly.";
  }
  if (!selected) return fail(500, "ROUTING_FAILED", "No executable model found.");
  const provider = provById.get(selected.provider_id)!;
  const { data: decision } = await db.from("routing_decisions").insert({
    task_id: taskId, organization_id: org, rule, candidates: candidates as any, selected_model_id: selected.id, selected_provider_id: provider.id, reason,
  }).select("id").single();
  emit("ROUTING_COMPLETED", { rule, reason });
  emit("MODEL_SELECTED", { model: selected.model_identifier });
  emit("PROVIDER_SELECTED", { provider: provider.name });
  await db.from("ai_tasks").update({ status: "EXECUTING", selected_model_id: selected.id, selected_provider_id: provider.id }).eq("id", taskId);

  const ignored = Object.keys(parsed.options ?? {});
  // 8. Execute (single attempt in step 1; retries/fallback arrive in step 2)
  const { data: exec } = await db.from("ai_executions").insert({
    task_id: taskId, organization_id: org, application_id: app.id, agent_id: agent?.id ?? null, attempt_number: 1,
    provider_id: provider.id, model_id: selected.id, routing_decision_id: decision?.id ?? null, trace_id: traceId, response_type: "text",
  }).select("id, started_at").single();
  const execId = exec?.id ?? null;
  emit("EXECUTION_STARTED", { attempt: 1, ...(ignored.length ? { ignored_options: ignored } : {}) }, execId);
  await flush();

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  request.signal.addEventListener("abort", () => ctrl.abort());
  const execStart = Date.now();
  const result = await runManagedAdapter(selected.model_identifier, parsed.input as GatewayMessage[], ctrl.signal);
  clearTimeout(timer);
  const execLatency = Date.now() - execStart;

  if (!result.ok) {
    if (execId) await db.from("ai_executions").update({
      status: result.code === "TIMEOUT" ? "TIMEOUT" : "FAILED", error_code: result.code, completed_at: new Date().toISOString(), latency_ms: execLatency,
    }).eq("id", execId);
    emit("PROVIDER_RESPONSE", { ok: false, status: result.status }, execId);
    return fail(result.status, result.code, result.message, { retryable: result.retryable });
  }

  // 9. Observe + record
  const total = result.inputTokens + result.outputTokens;
  const cost = (result.inputTokens * Number(selected.input_cost_per_unit) + result.outputTokens * Number(selected.output_cost_per_unit)) / 1_000_000;
  if (result.firstTokenAt) emit("FIRST_TOKEN", { ms: result.firstTokenAt - execStart }, execId);
  emit("PROVIDER_RESPONSE", { ok: true, finish_reason: result.finishReason }, execId);
  emit("EXECUTION_COMPLETED", { input_tokens: result.inputTokens, output_tokens: result.outputTokens, cost_usd: cost }, execId);
  const now = new Date().toISOString();
  const output = [{ role: "assistant", content: result.text }];
  const latency = Date.now() - started;
  await Promise.all([
    execId ? db.from("ai_executions").update({
      status: "COMPLETED", completed_at: now, latency_ms: execLatency,
      first_token_at: result.firstTokenAt ? new Date(result.firstTokenAt).toISOString() : null,
      input_tokens: result.inputTokens, output_tokens: result.outputTokens, total_tokens: total,
      estimated_cost: cost, actual_cost: cost, finish_reason: result.finishReason,
    }).eq("id", execId) : Promise.resolve(),
    db.from("ai_tasks").update({
      status: "COMPLETED", output: output as any, completed_at: now, latency_ms: latency,
      input_tokens: result.inputTokens, output_tokens: result.outputTokens, total_tokens: total, cost_amount: cost,
    }).eq("id", taskId),
    flush(),
  ]);

  return Response.json({
    id: taskId,
    object: "ai.response",
    status: "completed",
    model: { id: selected.id, name: selected.name },
    provider: { id: provider.id, name: provider.name },
    output,
    finish_reason: result.finishReason,
    usage: { input_tokens: result.inputTokens, output_tokens: result.outputTokens, total_tokens: total },
    cost: { amount: cost, currency: "USD" },
    latency_ms: latency,
    trace_id: traceId,
    ...(ignored.length ? { warnings: [`Options not applied by this model: ${ignored.join(", ")}`] } : {}),
  }, { headers: { "X-Trace-Id": traceId } });
}
