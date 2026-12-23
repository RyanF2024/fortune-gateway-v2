// BYOK provider adapters: OpenAI, Anthropic, Google. Each streams from the provider
// with the org's own key and returns the Gateway's normalized AdapterResult.
import type { AdapterResult, GatewayMessage } from "./gateway-adapter.server";

export type ByokType = "OPENAI" | "ANTHROPIC" | "GOOGLE";
export const BYOK_TYPES: ByokType[] = ["OPENAI", "ANTHROPIC", "GOOGLE"];
export const isByokType = (t: string | null | undefined): t is ByokType => !!t && (BYOK_TYPES as string[]).includes(t);

function httpFailure(status: number, raw: string): AdapterResult {
  let msg = "Provider error.";
  try {
    const j = JSON.parse(raw);
    msg = j?.error?.message ?? j?.message ?? (Array.isArray(j) ? j[0]?.error?.message : undefined) ?? msg;
  } catch { /* keep default */ }
  const code = status === 401 ? "PROVIDER_AUTH_FAILED" : status === 429 ? "PROVIDER_RATE_LIMITED" : status === 402 ? "PROVIDER_CREDITS_EXHAUSTED"
    : status === 403 ? "PROVIDER_DENIED" : status === 404 ? "PROVIDER_MODEL_NOT_FOUND" : status === 400 ? "PROVIDER_REJECTED_REQUEST" : "PROVIDER_ERROR";
  return { ok: false, status: status >= 500 ? 502 : status, code, message: msg, retryable: status === 429 || status >= 500 };
}

async function* sseData(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const frame = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = frame.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
      if (!data || data === "[DONE]") continue;
      try { yield JSON.parse(data); } catch { /* skip */ }
    }
  }
}

type Req = { url: string; headers: Record<string, string>; body: unknown };

function buildRequest(type: ByokType, model: string, messages: GatewayMessage[], secret: string, maxOutputTokens?: number): Req {
  if (type === "OPENAI") {
    return {
      url: "https://api.openai.com/v1/chat/completions",
      headers: { Authorization: `Bearer ${secret}` },
      body: { model, messages, stream: true, stream_options: { include_usage: true }, ...(maxOutputTokens ? { max_completion_tokens: maxOutputTokens } : {}) },
    };
  }
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const turns = messages.filter((m) => m.role !== "system");
  if (type === "ANTHROPIC") {
    return {
      url: "https://api.anthropic.com/v1/messages",
      headers: { "x-api-key": secret, "anthropic-version": "2023-06-01" },
      body: { model, max_tokens: maxOutputTokens ? Math.min(4096, maxOutputTokens) : 4096, stream: true, ...(system ? { system } : {}), messages: turns.map((m) => ({ role: m.role, content: m.content })) },
    };
  }
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
    headers: { "x-goog-api-key": secret },
    body: {
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: turns.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      ...(maxOutputTokens ? { generationConfig: { maxOutputTokens } } : {}),
    },
  };
}

export async function runByokAdapter(
  type: ByokType, secret: string, model: string, messages: GatewayMessage[], signal: AbortSignal, onDelta?: (t: string) => void,
  /** Hard provider-side output cap. Omitted = unchanged default behaviour. */
  maxOutputTokens?: number,
): Promise<AdapterResult> {
  const req = buildRequest(type, model, messages, secret, maxOutputTokens);
  let res: Response;
  try {
    res = await fetch(req.url, { method: "POST", signal, headers: { "Content-Type": "application/json", ...req.headers }, body: JSON.stringify(req.body) });
  } catch {
    if (signal.aborted) return { ok: false, status: 504, code: "TIMEOUT", message: "The provider did not respond in time.", retryable: true };
    return { ok: false, status: 502, code: "PROVIDER_UNREACHABLE", message: "Could not reach the provider.", retryable: true };
  }
  if (!res.ok || !res.body) return httpFailure(res.status, await res.text().catch(() => ""));

  let text = "", inputTokens = 0, outputTokens = 0, finishReason = "stop";
  let firstTokenAt: number | null = null;
  const push = (t: string) => { if (!t) return; if (firstTokenAt === null) firstTokenAt = Date.now(); text += t; onDelta?.(t); };
  try {
    for await (const ev of sseData(res.body)) {
      if (type === "OPENAI") {
        const c = ev.choices?.[0];
        if (c?.delta?.content) push(c.delta.content);
        if (c?.finish_reason) finishReason = c.finish_reason;
        if (ev.usage) { inputTokens = ev.usage.prompt_tokens ?? 0; outputTokens = ev.usage.completion_tokens ?? 0; }
        if (ev.error) return { ok: false, status: 502, code: "PROVIDER_ERROR", message: ev.error.message ?? "Provider failed.", retryable: false };
      } else if (type === "ANTHROPIC") {
        if (ev.type === "message_start") inputTokens = ev.message?.usage?.input_tokens ?? 0;
        else if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") push(ev.delta.text);
        else if (ev.type === "message_delta") { outputTokens = ev.usage?.output_tokens ?? outputTokens; if (ev.delta?.stop_reason) finishReason = ev.delta.stop_reason === "end_turn" ? "stop" : ev.delta.stop_reason; }
        else if (ev.type === "error") {
          const overloaded = ev.error?.type === "overloaded_error";
          return { ok: false, status: overloaded ? 503 : 502, code: overloaded ? "PROVIDER_OVERLOADED" : "PROVIDER_ERROR", message: ev.error?.message ?? "Provider failed.", retryable: overloaded };
        }
      } else {
        const cand = ev.candidates?.[0];
        for (const p of cand?.content?.parts ?? []) if (typeof p.text === "string" && !p.thought) push(p.text);
        if (cand?.finishReason) finishReason = cand.finishReason === "STOP" ? "stop" : String(cand.finishReason).toLowerCase();
        if (ev.usageMetadata) { inputTokens = ev.usageMetadata.promptTokenCount ?? 0; outputTokens = (ev.usageMetadata.candidatesTokenCount ?? 0) + (ev.usageMetadata.thoughtsTokenCount ?? 0); }
      }
    }
  } catch {
    if (signal.aborted) return { ok: false, status: 504, code: "TIMEOUT", message: "The provider did not respond in time.", retryable: true };
    return { ok: false, status: 502, code: "PROVIDER_STREAM_INTERRUPTED", message: "The provider stream was interrupted.", retryable: true };
  }
  return { ok: true, text, inputTokens, outputTokens, finishReason, firstTokenAt };
}

/** Health check: list the models the key can use. Cheap, no tokens spent. */
export async function listProviderModels(type: ByokType, secret: string): Promise<{ ok: true; models: string[]; latencyMs: number } | { ok: false; status: number; message: string; latencyMs: number }> {
  const started = Date.now();
  const url = type === "OPENAI" ? "https://api.openai.com/v1/models"
    : type === "ANTHROPIC" ? "https://api.anthropic.com/v1/models?limit=1000"
    : "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000";
  const headers: Record<string, string> = type === "OPENAI" ? { Authorization: `Bearer ${secret}` }
    : type === "ANTHROPIC" ? { "x-api-key": secret, "anthropic-version": "2023-06-01" }
    : { "x-goog-api-key": secret };
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    const latencyMs = Date.now() - started;
    const raw = await res.text();
    if (!res.ok) {
      const f = httpFailure(res.status, raw);
      return { ok: false, status: res.status, message: f.ok ? "" : f.message, latencyMs };
    }
    const j = JSON.parse(raw);
    const models: string[] = type === "GOOGLE"
      ? (j.models ?? []).map((m: { name: string }) => m.name.replace(/^models\//, ""))
      : (j.data ?? []).map((m: { id: string }) => m.id);
    return { ok: true, models, latencyMs };
  } catch {
    return { ok: false, status: 0, message: "Could not reach the provider.", latencyMs: Date.now() - started };
  }
}
