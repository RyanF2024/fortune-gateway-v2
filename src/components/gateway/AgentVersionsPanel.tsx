// Agent versions: immutable, numbered configurations. Creating and going live only via RPCs.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { btnGhost, btnPrimary, inputCls } from "@/lib/registry";

type Ver = { id: string; version_number: number; parent_version_id: string | null; system_prompt: string; model_identifier: string | null; reasoning_effort: string | null; cache_enabled: boolean; tool_slugs: string[]; change_notes: string; source: string; created_at: string };
const FIELDS: [keyof Ver, string][] = [["system_prompt", "instruction prompt"], ["model_identifier", "model"], ["reasoning_effort", "thinking level"], ["cache_enabled", "saved answers"], ["tool_slugs", "tools"]];
const show = (v: unknown) => (Array.isArray(v) ? v.join(", ") || "—" : v === null || v === "" ? "—" : String(v));

export function AgentVersionsPanel({ agentId, activeId, canEdit, canActivate }: { agentId: string; activeId: string | null; canEdit: boolean; canActivate: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["agent-versions", agentId],
    queryFn: async () => {
      const { data, error } = await supabase.from("agent_versions").select("*").eq("agent_id", agentId).order("version_number", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Ver[];
    },
  });
  const vers = q.data ?? [];
  const live = vers.find((v) => v.id === activeId) ?? null;
  const [f, setF] = useState({ prompt: "", model: "", effort: "", cache: false, tools: "", notes: "" });
  const [open, setOpen] = useState(false);
  const [cmp, setCmp] = useState<[string, string] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["agent-versions", agentId] }); qc.invalidateQueries({ queryKey: ["agent", agentId] }); qc.invalidateQueries({ queryKey: ["improve"] }); };

  function startFrom(v: Ver | null) {
    setF({ prompt: v?.system_prompt ?? "", model: v?.model_identifier ?? "", effort: v?.reasoning_effort ?? "", cache: v?.cache_enabled ?? false, tools: (v?.tool_slugs ?? []).join("\n"), notes: "" });
    setOpen(true); setMsg(null);
  }
  async function create(activate: boolean) {
    const { error } = await supabase.rpc("create_agent_version", {
      _agent: agentId, _system_prompt: f.prompt, _model: f.model, _effort: f.effort, _cache: f.cache,
      _tools: f.tools.split("\n").map((s) => s.trim()).filter(Boolean), _notes: f.notes.trim(), _activate: activate,
    });
    setMsg(error ? { ok: false, t: error.message } : { ok: true, t: activate ? "Saved and live." : "Saved as a draft version." });
    if (!error) { setOpen(false); refresh(); }
  }
  async function activate(id: string, label: string) {
    if (!confirm(`Make ${label} the live version?`)) return;
    const { error } = await supabase.rpc("activate_agent_version", { _version: id });
    setMsg(error ? { ok: false, t: error.message } : { ok: true, t: `${label} is now live.` });
    refresh();
  }
  const a = cmp && vers.find((v) => v.id === cmp[0]); const b = cmp && vers.find((v) => v.id === cmp[1]);

  return (
    <Panel title="Versions" className="mt-4" action={canEdit && <button className={btnGhost} onClick={() => startFrom(live)}>New version</button>}>
      <p className="mb-3 text-xs text-muted-foreground">
        Requests that name this agent run its live version. Saved versions can't be edited, so every change creates a new version. Settings sent with a request override the version's settings.
      </p>
      {open && (
        <div className="mb-4 space-y-2 rounded-sm border border-border p-3">
          <label className="block"><span className="mono-label">instruction prompt</span>
            <textarea className={inputCls + " w-full text-xs"} rows={5} maxLength={20000} value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} /></label>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block"><span className="mono-label">model (blank = tier default)</span>
              <input className={inputCls + " w-full"} value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder="openai/gpt-6-astra" /></label>
            <label className="block"><span className="mono-label">thinking level</span>
              <select className={inputCls + " w-full"} value={f.effort} onChange={(e) => setF({ ...f, effort: e.target.value })}>
                <option value="">tier default</option>{["low", "medium", "high", "xhigh", "max"].map((x) => <option key={x}>{x}</option>)}
              </select></label>
            <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={f.cache} onChange={(e) => setF({ ...f, cache: e.target.checked })} /> reuse saved answers</label>
          </div>
          <label className="block"><span className="mono-label">tools (one per line, reference only)</span>
            <textarea className={inputCls + " w-full text-xs"} rows={2} value={f.tools} onChange={(e) => setF({ ...f, tools: e.target.value })} /></label>
          <label className="block"><span className="mono-label">what changed and why (required)</span>
            <input className={inputCls + " w-full"} maxLength={500} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
          <div className="flex gap-2">
            <button className={btnGhost} onClick={() => create(false)}>Save draft</button>
            {canActivate && <button className={btnPrimary} onClick={() => create(true)}>Save & make live</button>}
            <button className={btnGhost} onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
      {msg && <p className={`mb-2 text-sm ${msg.ok ? "text-verified" : "text-blocked"}`}>{msg.t}</p>}
      {vers.length === 0 ? <p className="text-sm text-muted-foreground">No versions yet. Requests use the tier's default settings.</p> : (
        <ul className="divide-y divide-border/60">
          {vers.map((v, i) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-mono text-sm">v{v.version_number}
                  {v.id === activeId && <StatusCapsule tone="verified">LIVE</StatusCapsule>}
                  <span className="text-[11px] text-muted-foreground">{v.source} · {new Date(v.created_at).toLocaleString()}</span></div>
                <p className="truncate text-xs text-muted-foreground">{v.change_notes}</p>
              </div>
              <div className="flex gap-2">
                {vers[i + 1] && <button className="font-mono text-[11px] text-runtime hover:underline" onClick={() => setCmp([vers[i + 1]!.id, v.id])}>diff vs v{vers[i + 1]!.version_number}</button>}
                {live && v.id !== activeId && <button className="font-mono text-[11px] text-runtime hover:underline" onClick={() => setCmp([live.id, v.id])}>diff vs live</button>}
                {canActivate && v.id !== activeId && <button className="font-mono text-[11px] text-attention hover:underline" onClick={() => activate(v.id, `v${v.version_number}`)}>{live && v.version_number < live.version_number ? "roll back to this" : "make live"}</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {a && b && (
        <div className="mt-4 rounded-sm border border-border">
          <div className="flex justify-between border-b border-border px-3 py-2 font-mono text-xs"><span>v{a.version_number} → v{b.version_number}</span><button onClick={() => setCmp(null)} className="text-muted-foreground">close</button></div>
          {FIELDS.map(([k, label]) => {
            const x = show(a[k]), y = show(b[k]); const changed = x !== y;
            return (
              <div key={k} className="grid grid-cols-[120px_1fr_1fr] gap-2 border-b border-border/50 px-3 py-2 text-xs last:border-0">
                <span className={`mono-label ${changed ? "text-attention" : ""}`}>{label}{changed ? " •" : ""}</span>
                <pre className="whitespace-pre-wrap break-words text-muted-foreground">{x}</pre>
                <pre className={`whitespace-pre-wrap break-words ${changed ? "text-foreground" : "text-muted-foreground"}`}>{y}</pre>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
