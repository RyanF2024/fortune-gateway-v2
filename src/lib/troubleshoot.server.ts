import { createOpenAI } from "@ai-sdk/openai";
import { convertToModelMessages, streamText, type UIMessage } from "ai";
import { createClient } from "@supabase/supabase-js";
import {
  createLovableAiGatewayRunIdFetch,
  getLovableAiGatewayRunId,
  withLovableAiGatewayRunIdHeader,
} from "./run-id.server";

const SYSTEM = `You are the FORTUNE//GATEWAY setup and deployment troubleshooting assistant.
The platform routes AI requests through a 9-stage rail (REQUEST, AUTH, ROUTE, CONTEXT, MODEL, TOOL, EVALUATE, ASSURE, OUTCOME) and rolls out versions SHADOW -> 5% -> 25% -> 50% -> 100%.
Given a user's issue description:
1. Briefly state the most likely causes (ranked).
2. Give numbered, concrete troubleshooting steps the user can act on, deterministic checks first (config, credentials, logs, rollback) before anything else.
3. Say what to check to confirm the fix, and when to roll back.
Never suggest bypassing authorization, tenant isolation, billing, audit or security policies. Keep answers under ~350 words, using Markdown headings and lists.`;

export async function handleTroubleshoot(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return new Response("Unauthorized", { status: 401 });
  const sb = createClient(process.env["SUPABASE_URL"]!, process.env["SUPABASE_PUBLISHABLE_KEY"]!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: claims, error: authError } = await sb.auth.getClaims(token);
  if (authError || !claims?.claims?.sub) return new Response("Unauthorized", { status: 401 });

  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) return new Response("AI is not configured", { status: 500 });

  let messages: UIMessage[];
  try {
    ({ messages } = (await request.json()) as { messages: UIMessage[] });
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 40) throw new Error();
    // Only user/assistant turns are accepted; system instructions are fixed server-side.
    if (messages.some((m) => !m || (m.role !== "user" && m.role !== "assistant") || !Array.isArray(m.parts))) throw new Error();
    messages = messages.map((m) => ({ ...m, parts: m.parts.filter((p) => p.type === "text") }));
  } catch {
    return new Response("Invalid request", { status: 400 });
  }

  const userId = claims.claims.sub as string;
  const last = [...messages].reverse().find((m) => m.role === "user");
  const prompt = (last?.parts ?? [])
    .map((p) => (p.type === "text" ? p.text : ""))
    .join(" ")
    .slice(0, 4000);
  const started = Date.now();
  let logged = false;
  const log = async (status: "ok" | "error" | "aborted", extra: { response_excerpt?: string; error?: string }) => {
    if (logged) return;
    logged = true;
    await sb.from("troubleshoot_logs").insert({
      user_id: userId,
      prompt,
      status,
      duration_ms: Date.now() - started,
      ...extra,
    });
  };

  const runIdFetch = createLovableAiGatewayRunIdFetch(getLovableAiGatewayRunId(request));
  const provider = createOpenAI({
    baseURL: "https://ai.gateway.lovable.dev/v1",
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: runIdFetch.fetch,
  });

  const result = streamText({
    model: provider.responses("openai/gpt-6-astra"),
    system: SYSTEM,
    messages: await convertToModelMessages(messages),
    abortSignal: request.signal,
    onFinish: ({ text }) => log("ok", { response_excerpt: text.slice(0, 1500) }),
    onError: ({ error }) => {
      const e = error as { statusCode?: number; message?: string };
      void log("error", { error: `${e?.statusCode ?? ""} ${e?.message ?? String(error)}`.trim().slice(0, 1000) });
    },
    onAbort: () => log("aborted", {}),
    providerOptions: {
      openai: {
        forceReasoning: true,
        reasoningEffort: "low",
        reasoningSummary: "auto",
        store: false,
        include: ["reasoning.encrypted_content"],
      },
    },
  });

  return withLovableAiGatewayRunIdHeader(
    result.toUIMessageStreamResponse({
      sendReasoning: true,
      onError: (err) => {
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 402) return "AI credits are exhausted. Add credits in Settings → Plans & credits.";
        if (status === 429) return "Too many requests right now — please wait a moment and try again.";
        if (status === 403) return "AI access is currently blocked for this workspace.";
        return "The assistant could not complete this request.";
      },
    }),
    runIdFetch,
  );
}
