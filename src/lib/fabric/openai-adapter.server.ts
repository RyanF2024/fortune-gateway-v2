import type { AdapterResult, GatewayMessage } from "../runtime/gateway-adapter.server";
import { approvedEndpoint } from "./endpoint";

export type LocalResult = AdapterResult & { usageKnown?: boolean };
const fail = (code: string, status = 502, retryable = false): LocalResult => ({ ok:false, status, code, message: code.replaceAll("_"," ").toLowerCase(), retryable });
export async function boundedJson(response: Response, signal: AbortSignal, limit = 1_048_576): Promise<unknown> {
  if (!response.body) throw new Error("EMPTY_RESPONSE");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      if (signal.aborted) throw new Error("ABORTED");
      const {done,value} = await reader.read(); if (done) break;
      size += value.length; if (size > limit) throw new Error("RESPONSE_TOO_LARGE"); chunks.push(value);
    }
    const joined = new Uint8Array(size); let offset = 0;
    for (const c of chunks) { joined.set(c,offset); offset += c.length; }
    return JSON.parse(new TextDecoder().decode(joined));
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
/** Plain text, non-streaming chat only. No tools, implicit fallback or blind network retries. */
export async function runLocalAdapter(p: { endpoint: string; origins: string[]; secret: string; model: string; messages: GatewayMessage[]; maxOutput: number; signal: AbortSignal }, fetcher: typeof fetch = fetch): Promise<LocalResult> {
  let endpoint: string;
  try { endpoint = approvedEndpoint(p.endpoint,p.origins); } catch { return fail("ENDPOINT_NOT_APPROVED",403); }
  if (!p.secret || p.messages.some(m => m.role === "tool" || m.tool_calls?.length)) return fail("LOCAL_OPERATION_UNSUPPORTED",422);
  if (!Number.isInteger(p.maxOutput) || p.maxOutput<1 || p.maxOutput>4096) return fail("LOCAL_REQUEST_INVALID",400);
  const body = JSON.stringify({ model:p.model, messages:p.messages, max_tokens:p.maxOutput, stream:false });
  if (new TextEncoder().encode(body).length > 262_144) return fail("LOCAL_REQUEST_TOO_LARGE",413);
  let r: Response;
  try { r = await fetcher(`${endpoint}/chat/completions`, {method:"POST",redirect:"manual",signal:p.signal,headers:{"Content-Type":"application/json",Authorization:`Bearer ${p.secret}`},body}); }
  catch { return fail(p.signal.aborted ? "LOCAL_TIMEOUT_OR_CANCELLED" : "DISPATCH_OUTCOME_UNCERTAIN",504); }
  if (r.status>=300 && r.status<400) { await r.body?.cancel(); return fail("ENDPOINT_REDIRECT_BLOCKED",403); }
  if (!r.ok) {
    await r.body?.cancel();
    // Only a definite pre-execution rate-limit rejection may be retried/fallbacked.
    return r.status===429 ? fail("LOCAL_RATE_LIMITED",429,true) : fail(r.status===401||r.status===403 ? "LOCAL_AUTH_REJECTED" : r.status===404 ? "LOCAL_MODEL_UNAVAILABLE" : r.status>=500 ? "DISPATCH_OUTCOME_UNCERTAIN" : "LOCAL_REQUEST_REJECTED", r.status>=500?502:r.status);
  }
  try {
    const j = await boundedJson(r,p.signal) as { choices?: { message?: {role?:string;content?:unknown;tool_calls?:unknown}; finish_reason?:string }[]; usage?: {prompt_tokens?:unknown;completion_tokens?:unknown} };
    const c = j.choices?.[0];
    if (!c || c.message?.role !== "assistant" || typeof c.message.content !== "string" || !c.message.content || c.message.tool_calls || !["stop","length"].includes(c.finish_reason ?? "")) return fail("LOCAL_RESPONSE_INVALID");
    const a=j.usage?.prompt_tokens,b=j.usage?.completion_tokens;
    const known=typeof a==="number" && Number.isSafeInteger(a) && a>=0 && typeof b==="number" && Number.isSafeInteger(b) && b>=0 && b<=p.maxOutput;
    if (j.usage && !known) return fail("LOCAL_USAGE_INVALID");
    return {ok:true,text:c.message.content,inputTokens:known ? a as number:0,outputTokens:known ? b as number:0,usageKnown:known,finishReason:c.finish_reason ?? "stop",firstTokenAt:null};
  } catch { return fail(p.signal.aborted?"LOCAL_TIMEOUT_OR_CANCELLED":"LOCAL_RESPONSE_INVALID"); }
}