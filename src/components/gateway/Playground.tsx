import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { btnPrimary, inputCls } from "@/lib/registry";

/** Sends a real request to this site's runtime API with a key the user pastes. The key stays in memory only. */
export function Playground({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const apps = useQuery({
    queryKey: ["pg-apps", orgId],
    enabled: !!orgId,
    queryFn: async () => (await supabase.from("applications").select("slug, name, environment").eq("organization_id", orgId).order("name")).data ?? [],
  });
  const models = useQuery({
    queryKey: ["pg-models", orgId],
    enabled: !!orgId,
    queryFn: async () => (await supabase.from("models").select("model_identifier").eq("organization_id", orgId).eq("status", "ACTIVE")).data ?? [],
  });
  const [key, setKey] = useState("");
  const [app, setApp] = useState("");
  const [model, setModel] = useState("auto");
  const [system, setSystem] = useState("");
  const [prompt, setPrompt] = useState("Say hello in one short sentence.");
  const [out, setOut] = useState("");
  const [meta, setMeta] = useState<{ status?: string; taskId?: string; info?: string; error?: string }>({});
  const [running, setRunning] = useState(false);

  async function send() {
    setRunning(true); setOut(""); setMeta({});
    // Public API refuses caller system messages; send extra instructions as part of the user turn.
    const input = [{ role: "user", content: system.trim() ? `Instructions: ${system.trim()}\n\n${prompt}` : prompt }];
    try {
      const res = await fetch("/api/public/v1/ai/stream", {
        method: "POST",
        headers: { Authorization: `Bearer ${key.trim()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ application: app || apps.data?.[0]?.slug, input, ...(model !== "auto" ? { model } : {}) }),
      });
      if (!res.ok || !res.body || !res.headers.get("content-type")?.includes("event-stream")) {
        const j = await res.json().catch(() => ({}));
        setMeta({ status: "failed", error: j?.error?.message ?? `HTTP ${res.status}` });
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const frame = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = frame.match(/^event: (.*)$/m)?.[1];
          const raw = frame.match(/^data: (.*)$/m)?.[1];
          if (!ev || !raw) continue;
          let d: any;
          try { d = JSON.parse(raw); } catch { continue; }
          if (ev === "output.delta") setOut((o) => o + d.text);
          else if (ev === "task.created") setMeta((m) => ({ ...m, taskId: d.id ?? d.task_id }));
          else if (ev === "attempt.failed" || ev === "retry" || ev === "fallback") setMeta((m) => ({ ...m, info: `${ev}${d.code ? ` · ${d.code}` : ""}${d.to ? ` → ${d.to}` : ""}` }));
          else if (ev === "task.completed") setMeta((m) => ({ ...m, status: "completed", taskId: d.id ?? m.taskId, info: `${d.latency_ms ?? "?"}ms · ${d.usage?.total_tokens ?? 0} tokens · ${d.model?.name ?? ""}` }));
          else if (ev === "task.failed") setMeta((m) => ({ ...m, status: "failed", error: d.error?.message ?? "Failed", taskId: d.id ?? m.taskId }));
        }
      }
    } catch {
      setMeta({ status: "failed", error: "Could not reach the runtime." });
    } finally {
      setRunning(false);
      qc.invalidateQueries({ queryKey: ["runs"] });
    }
  }

  return (
    <Panel className="mb-6" title="Request playground" action={<StatusCapsule tone="runtime">REAL REQUESTS</StatusCapsule>}>
      <p className="mb-3 text-sm text-muted-foreground">Sends a real, streamed request through the Gateway. Paste a key for a matching application — it stays on this page only and is never saved.</p>
      <div className="grid gap-2 md:grid-cols-3">
        <input className={inputCls} type="password" autoComplete="off" placeholder="API key (gw_test_…)" value={key} onChange={(e) => setKey(e.target.value)} aria-label="API key" />
        <select className={inputCls} value={app} onChange={(e) => setApp(e.target.value)} aria-label="Application">
          {(apps.data ?? []).map((a) => <option key={a.slug} value={a.slug}>{a.name} · {a.environment}</option>)}
        </select>
        <select className={inputCls} value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model">
          <option value="auto">auto (managed default)</option>
          {(models.data ?? []).map((m) => <option key={m.model_identifier}>{m.model_identifier}</option>)}
        </select>
      </div>
      <input className={inputCls + " mt-2 w-full"} placeholder="System instructions (optional)" value={system} onChange={(e) => setSystem(e.target.value)} aria-label="System instructions" />
      <textarea className={inputCls + " mt-2 min-h-[80px] w-full"} value={prompt} onChange={(e) => setPrompt(e.target.value)} aria-label="Prompt" />
      <button className={btnPrimary + " mt-2"} disabled={running || key.trim().length < 10 || !prompt.trim() || !apps.data?.length} onClick={send}>{running ? "Running…" : "Send request"}</button>
      {!apps.data?.length && <p className="mt-2 text-xs text-muted-foreground">Create an application first.</p>}
      {(out || meta.status || meta.error) && (
        <div className="mt-4 border border-border p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 font-mono text-[11px]">
            {meta.status && <StatusCapsule tone={meta.status === "completed" ? "verified" : "blocked"}>{meta.status}</StatusCapsule>}
            {meta.info && <span className="text-muted-foreground">{meta.info}</span>}
            {meta.taskId && <Link to="/app/runs/$id" params={{ id: meta.taskId }} className="text-runtime hover:underline">open trace →</Link>}
          </div>
          {meta.error && <p className="font-mono text-xs text-blocked">{meta.error}</p>}
          <pre className="whitespace-pre-wrap font-mono text-xs">{out}</pre>
        </div>
      )}
    </Panel>
  );
}
