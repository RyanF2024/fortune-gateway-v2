// Managed provider adapter: Lovable AI Gateway (OpenAI Responses, streamed).
// Translates provider output into the Gateway's normalized shape.

export type GatewayMessage = { role: "system" | "user" | "assistant"; content: string };

export type AdapterResult =
  | {
      ok: true;
      text: string;
      inputTokens: number;
      outputTokens: number;
      finishReason: string;
      firstTokenAt: number | null;
    }
  | { ok: false; status: number; code: string; message: string; retryable: boolean };

export async function runManagedAdapter(
  modelIdentifier: string,
  messages: GatewayMessage[],
  signal: AbortSignal,
  onDelta?: (text: string) => void,
): Promise<AdapterResult> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) return { ok: false, status: 500, code: "PROVIDER_NOT_CONFIGURED", message: "Managed AI is not configured.", retryable: false };

  let response: Response;
  try {
    response = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "fetch" },
      body: JSON.stringify({
        model: modelIdentifier,
        input: messages.map((m) => ({ role: m.role, content: m.content })),
        stream: true,
        store: false,
        reasoning: { effort: "low", summary: "auto" },
        include: ["reasoning.encrypted_content"],
      }),
    });
  } catch (e) {
    if (signal.aborted) return { ok: false, status: 504, code: "TIMEOUT", message: "The provider did not respond in time.", retryable: true };
    return { ok: false, status: 502, code: "PROVIDER_UNREACHABLE", message: "Could not reach the provider.", retryable: true };
  }

  if (!response.ok || !response.body) {
    const raw = await response.text().catch(() => "");
    let msg = "Provider error.";
    try { msg = JSON.parse(raw)?.error?.message ?? JSON.parse(raw)?.message ?? msg; } catch { /* keep default */ }
    const s = response.status;
    const code = s === 429 ? "PROVIDER_RATE_LIMITED" : s === 402 ? "PROVIDER_CREDITS_EXHAUSTED" : s === 403 ? "PROVIDER_DENIED" : s === 400 ? "PROVIDER_REJECTED_REQUEST" : "PROVIDER_ERROR";
    return { ok: false, status: s >= 500 ? 502 : s, code, message: msg, retryable: s === 429 || s >= 500 };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let text = "";
  let inputTokens = 0;
  let outputTokens = 0;
  let finishReason = "stop";
  let firstTokenAt: number | null = null;
  let failure: AdapterResult | null = null;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf("\n\n")) >= 0) {
        const frame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const data = frame.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
        if (!data || data === "[DONE]") continue;
        let ev: any;
        try { ev = JSON.parse(data); } catch { continue; }
        if (ev.type === "response.output_text.delta" && typeof ev.delta === "string") {
          if (firstTokenAt === null) firstTokenAt = Date.now();
          text += ev.delta;
          onDelta?.(ev.delta);
        } else if (ev.type === "response.completed" || ev.type === "response.incomplete") {
          inputTokens = ev.response?.usage?.input_tokens ?? 0;
          outputTokens = ev.response?.usage?.output_tokens ?? 0;
          if (ev.type === "response.incomplete") finishReason = ev.response?.incomplete_details?.reason ?? "incomplete";
        } else if (ev.type === "response.failed" || ev.type === "error") {
          const m = ev.response?.error?.message ?? ev.message ?? "Provider failed.";
          failure = { ok: false, status: 502, code: "PROVIDER_ERROR", message: m, retryable: false };
        } else if (ev.type === "response.refusal.delta") {
          finishReason = "refusal";
        }
      }
    }
  } catch {
    if (signal.aborted) return { ok: false, status: 504, code: "TIMEOUT", message: "The provider did not respond in time.", retryable: true };
    return { ok: false, status: 502, code: "PROVIDER_STREAM_INTERRUPTED", message: "The provider stream was interrupted.", retryable: true };
  }
  if (failure) return failure;
  return { ok: true, text, inputTokens, outputTokens, finishReason, firstTokenAt };
}
