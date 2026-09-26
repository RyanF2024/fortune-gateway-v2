import { createFileRoute } from "@tanstack/react-router";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useState, type FormEvent } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/app/troubleshoot")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Troubleshoot — FORTUNE//GATEWAY" },
      { name: "description", content: "Describe a setup or deployment issue and get AI-powered troubleshooting steps." },
      { property: "og:title", content: "Troubleshoot — FORTUNE//GATEWAY" },
      { property: "og:description", content: "AI-powered setup and deployment troubleshooting." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TroubleshootPage,
});

const EXAMPLES = [
  "Gateway returns 401 on every request after rotating the provider key",
  "Rollout stuck at 5% — evaluation gate keeps failing",
  "Latency spiked 3x after enabling the context stage",
];

const transport = new DefaultChatTransport({
  api: "/api/troubleshoot",
  headers: async (): Promise<Record<string, string>> => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  },
});

function TroubleshootPage() {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status, error, stop } = useChat({ transport });
  const busy = status === "submitted" || status === "streaming";

  function submit(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    sendMessage({ text });
    setInput("");
  }

  return (
    <AppShell live title="Troubleshoot" subtitle="Describe a setup or deployment issue — Lovable AI suggests actionable steps.">
      <div className="space-y-4">
        {messages.length === 0 && (
          <Panel>
            <p className="mono-label mb-3">try an example</p>
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => setInput(ex)}
                  className="rounded-sm border border-border px-3 py-1.5 text-left text-xs text-muted-foreground hover:border-primary hover:text-foreground"
                >
                  {ex}
                </button>
              ))}
            </div>
          </Panel>
        )}

        {messages.map((m) => (
          <Panel key={m.id}>
            <p className="mono-label mb-2">{m.role === "user" ? "issue" : "suggested steps"}</p>
            {m.parts.map((p, i) =>
              p.type === "text" ? (
                <div key={i} className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                  {p.text}
                </div>
              ) : p.type === "reasoning" && p.text ? (
                <details key={i} className="mb-2 text-xs text-muted-foreground">
                  <summary className="cursor-pointer">reasoning</summary>
                  <div className="mt-1 whitespace-pre-wrap">{p.text}</div>
                </details>
              ) : null,
            )}
          </Panel>
        ))}

        {status === "submitted" && <p className="mono-label">analysing…</p>}
        {error && <p className="text-sm text-blocked">{error.message || "Something went wrong."}</p>}

        <form onSubmit={submit} className="panel space-y-3 p-4">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={4}
            placeholder="What's happening? Include error messages, the stage that fails, and what you changed recently."
            className="w-full resize-y rounded-sm border border-border bg-void px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
          />
          <div className="flex justify-end gap-2">
            {busy && (
              <button type="button" onClick={stop} className="rounded-sm border border-border px-4 py-2 text-sm text-foreground">
                Stop
              </button>
            )}
            <button
              disabled={busy || !input.trim()}
              className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              Get steps
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
