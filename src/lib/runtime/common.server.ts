// Shared runtime primitives: error catalogue, trace ids, hashing, DB access and API-key authentication.

// Error catalogue: every code the runtime returns, with whether a caller may retry it.
export const RETRYABLE = new Set([
  "RATE_LIMITED", "PROVIDER_RATE_LIMITED", "PROVIDER_ERROR", "PROVIDER_UNREACHABLE",
  "PROVIDER_STREAM_INTERRUPTED", "TIMEOUT", "AUTH_UNAVAILABLE", "INTERNAL_ERROR", "IDEMPOTENCY_IN_PROGRESS",
]);

export function errorBody(code: string, message: string, traceId: string, taskId?: string) {
  return { object: "error", error: { code, message, retryable: RETRYABLE.has(code) }, ...(taskId ? { id: taskId } : {}), trace_id: traceId };
}
export function errorResponse(status: number, code: string, message: string, traceId: string, taskId?: string, headers: Record<string, string> = {}) {
  return Response.json(errorBody(code, message, traceId, taskId), { status, headers: { "X-Trace-Id": traceId, ...headers } });
}

export const newTraceId = () => `trace_${crypto.randomUUID().replace(/-/g, "")}`;

export async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function taskToResponse(t: any, model: any, provider: any) {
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
    ...(t.metadata?.cache_hit ? { cache_hit: true } : {}),
    ...(t.error_code ? { error: { code: t.error_code, message: t.error_message, retryable: RETRYABLE.has(t.error_code) } } : {}),
    trace_id: t.trace_id,
  };
}

export async function getDb() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}
export type Db = Awaited<ReturnType<typeof getDb>>;

export type AuthedKey = { key_id: string | null; organization_id: string; application_id: string | null; environment: string };

/** Authenticate the API key and apply its per-minute rate limit. */
export async function authenticate(request: Request, traceId: string): Promise<{ db: Db; key: AuthedKey; rateHeaders: Record<string, string> } | Response> {
  const db = await getDb();
  const auth = request.headers.get("authorization") ?? "";
  const raw = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!raw) return errorResponse(401, "UNAUTHENTICATED", "Missing API key. Send Authorization: Bearer <key>.", traceId);
  const { data: keyRows, error: keyErr } = await db.rpc("verify_api_key", { _raw: raw });
  if (keyErr) {
    console.error("[runtime] verify_api_key failed", traceId, keyErr);
    return errorResponse(503, "AUTH_UNAVAILABLE", "Could not verify the API key right now. Try again shortly.", traceId);
  }
  const key = keyRows?.[0] as AuthedKey | undefined;
  if (!key) return errorResponse(401, "UNAUTHENTICATED", "Invalid, revoked or expired API key.", traceId);

  const { data: rl, error: rlErr } = await db.rpc("consume_rate_limit", { _key: key.key_id! });
  const r = rl?.[0];
  if (rlErr || !r) {
    console.error("[runtime] consume_rate_limit failed", traceId, rlErr);
    return errorResponse(503, "AUTH_UNAVAILABLE", "Could not check the rate limit right now. Try again shortly.", traceId);
  }
  const resetSec = Math.max(1, Math.ceil((new Date(r.reset_at).getTime() - Date.now()) / 1000));
  const rateHeaders = { "X-RateLimit-Limit": String(r.limit_per_minute), "X-RateLimit-Remaining": String(r.remaining), "X-RateLimit-Reset": String(resetSec) };
  if (!r.allowed) {
    return errorResponse(429, "RATE_LIMITED", `This API key allows ${r.limit_per_minute} requests per minute. Retry in ${resetSec}s.`, traceId, undefined, { ...rateHeaders, "Retry-After": String(resetSec) });
  }
  return { db, key, rateHeaders };
}

/** Resolve an application by slug inside the key's organisation, enforcing key scope and environment isolation. */
export async function resolveApplication(db: Db, key: AuthedKey, slug: string) {
  const { data: app } = await db.from("applications").select("id, slug, status, environment, first_party_product_id").eq("organization_id", key.organization_id).eq("slug", slug).maybeSingle();
  if (!app) return { status: 404, code: "APPLICATION_NOT_FOUND", message: `No application '${slug}' in this organisation.` } as const;
  if (key.application_id && key.application_id !== app.id) return { status: 403, code: "KEY_SCOPE_VIOLATION", message: "This API key is scoped to a different application." } as const;
  if (app.environment !== key.environment) return { status: 403, code: "ENVIRONMENT_MISMATCH", message: `Key environment ${key.environment} cannot call a ${app.environment} application.` } as const;
  if (app.status !== "ACTIVE") return { status: 403, code: "APPLICATION_INACTIVE", message: `Application is ${app.status}.` } as const;
  return { app };
}
