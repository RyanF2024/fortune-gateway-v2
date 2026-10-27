import { generateResponse, GatewayError } from "@lovable.dev/ai-gateway";
import type { GatewayMessage, ReasoningEffort } from "../runtime/gateway-adapter.server";
import type { LocalResult } from "./openai-adapter.server";

export async function runSafeManaged(p: { model: string; messages: GatewayMessage[]; maxOutput: number; effort: ReasoningEffort; signal: AbortSignal; runId: string }): Promise<LocalResult> {
  if (p.model !== "openai/gpt-6-astra" || p.messages.some(m => m.role === "tool" || m.tool_calls?.length)) return { ok: false, status: 422, code: "MANAGED_SAFE_CONTRACT_UNSUPPORTED", message: "The approved managed execution contract is unsupported.", retryable: false };
  try {
    const response = await generateResponse({ model: "openai/gpt-6-astra", input: p.messages.map(m => ({ role: m.role === "tool" ? "user" : m.role, content: m.content })), max_output_tokens: p.maxOutput, reasoning: { effort: p.effort, summary: "auto" } }, { signal: p.signal, runId: p.runId, maxRetries: 0 });
    const usage = response.usage;
    if (response.status !== "completed" || !usage || !Number.isSafeInteger(usage.input_tokens) || usage.input_tokens < 0 || !Number.isSafeInteger(usage.output_tokens) || usage.output_tokens < 0 || usage.output_tokens > p.maxOutput) return { ok: false, status: 502, code: "DISPATCH_OUTCOME_UNCERTAIN", message: "Completion and usage could not be verified; do not resend automatically.", retryable: false };
    let text = "";
    for (const item of response.output) {
      if (item.type === "message") for (const content of item.content) {
        if (content.type === "output_text") text += content.text;
      }
    }
    if (!text) return { ok: false, status: 502, code: "DISPATCH_OUTCOME_UNCERTAIN", message: "No verified text result was available.", retryable: false };
    return { ok: true, text, inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, usageKnown: true, firstTokenAt: null, finishReason: "stop" };
  } catch (error) {
    const notStarted = error instanceof GatewayError && error.outcome === "not_started";
    return { ok: false, status: error instanceof GatewayError ? error.httpStatus ?? 502 : 502, code: notStarted ? "MANAGED_REQUEST_NOT_STARTED" : "DISPATCH_OUTCOME_UNCERTAIN", message: notStarted ? "The managed request was refused before execution." : "The remote result is unknown; do not resend automatically.", retryable: false };
  }
}