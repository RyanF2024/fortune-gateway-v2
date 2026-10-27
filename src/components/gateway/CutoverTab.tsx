import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Play, Pause, Undo2, RefreshCw, Save, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, Metric, StatusCapsule } from "./primitives";
import { getCutover, changeCutover, type CutoverChange } from "@/lib/fabric/cutover.functions";
import { transitions, compareBaseline, type RolloutConfig, type CutoverState } from "@/lib/fabric/cutover";
import { inputCls } from "@/lib/registry";

const defaults: RolloutConfig = { name: "Canary", allowed_target_ids: [], traffic_percent: 5, max_requests: 50, max_spend_usd: 1, window_hours: 24, min_samples: 20, max_failure_rate: .05, max_fallback_rate: .2, max_p95_latency_ms: 20000, max_avg_cost_usd: null };
const labels: Record<CutoverState, string> = { DISABLED: "Disable", SHADOW: "Shadow", CANARY: "Start canary", EXPANDED: "Expand", PAUSED: "Pause", ROLLED_BACK: "Roll back" };
const cash = (n: number | null) => n === null ? "unknown" : `$${n.toFixed(6)}`;
type Target = { id: string; name: string };

export function CutoverTab({ orgId, isAdmin, targets }: { orgId: string; isAdmin: boolean; targets: Target[] }) {
  const read = useServerFn(getCutover); const change = useServerFn(changeCutover); const qc = useQueryClient();
  const q = useQuery({ queryKey: ["cutover", orgId], queryFn: () => read({ data: { org: orgId } }), refetchInterval: 15000 });
  const [editing, setEditing] = useState<string | null>(null); const [showForm, setShowForm] = useState(false);
  const [config, setConfig] = useState<RolloutConfig>(defaults); const [app, setApp] = useState(""); const [agent, setAgent] = useState("");
  const [reason, setReason] = useState(""); const [traffic, setTraffic] = useState<Record<string, number>>({});
  const [pending, setPending] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["cutover", orgId] });
  async function act(data: CutoverChange) {
    setPending(true); setMsg(null);
    try { await change({ data }); setMsg("Saved and confirmed."); setShowForm(false); await refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "The change could not be confirmed."); }
    finally { setPending(false); }
  }
  function save(e: FormEvent) {
    e.preventDefault(); const row = q.data?.rollouts.find(r => r.id === editing);
    void act({ org: orgId, reason, config, action: row ? "configure" : "create", ...(row ? { id: row.id, version: row.version } : { app, agent: agent || null }) });
  }
  const numeric: { key: Exclude<keyof RolloutConfig, "name" | "allowed_target_ids" | "max_avg_cost_usd">; label: string; min: number; max?: number; step?: number }[] = [
    { key: "traffic_percent", label: "Traffic %", min: 0, max: 100 }, { key: "max_requests", label: "Maximum attempts", min: 1 },
    { key: "max_spend_usd", label: "Reserved spend cap ($)", min: .000001, step: .000001 }, { key: "window_hours", label: "Observation hours", min: 1, max: 720 },
    { key: "min_samples", label: "Minimum samples", min: 1 }, { key: "max_failure_rate", label: "Maximum failure rate (0–1)", min: 0, max: 1, step: .01 },
    { key: "max_fallback_rate", label: "Maximum fallback rate (0–1)", min: 0, max: 1, step: .01 }, { key: "max_p95_latency_ms", label: "Maximum p95 latency (ms)", min: 1 },
  ];
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2"><StatusCapsule tone={q.data?.enabled ? "attention" : "blocked"}>cutover {q.data?.enabled ? "enabled" : "off"}</StatusCapsule><StatusCapsule tone={q.data?.dispatchEnabled ? "attention" : "blocked"}>dispatch {q.data?.dispatchEnabled ? "enabled" : "off"}</StatusCapsule></div>
      <div className="flex gap-2"><Button variant="ghost" size="icon" aria-label="Refresh cutover evidence" title="Refresh evidence" onClick={() => void refresh()}><RefreshCw /></Button>{isAdmin && <Button variant="outline" size="sm" onClick={() => { setEditing(null); setConfig(defaults); setShowForm(true); setApp(""); setAgent(""); }}><Plus />New rollout</Button>}</div>
    </div>
    {q.isPending && <p className="text-sm text-muted-foreground">Loading cutover records…</p>}
    {q.error && <p role="alert" className="text-sm text-blocked">{q.error.message}</p>}
    {msg && <p role="status" className="text-sm text-foreground">{msg}</p>}
    {isAdmin && <label className="block"><span className="mono-label">Review reason</span><input aria-label="Review reason" className={`${inputCls} w-full`} value={reason} onChange={e => setReason(e.target.value)} maxLength={1000} /></label>}
    {showForm && isAdmin && <form onSubmit={save} className="space-y-4 border-y border-border py-4">
      <h3 className="text-sm font-semibold">{editing ? "Edit paused configuration" : "New disabled rollout"}</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label><span className="mono-label">Name</span><input required aria-label="Rollout name" className={`${inputCls} w-full`} value={config.name} onChange={e => setConfig({ ...config, name: e.target.value })} /></label>
        <label><span className="mono-label">Application</span><select required disabled={!!editing} aria-label="Rollout application" className={`${inputCls} w-full`} value={app} onChange={e => { setApp(e.target.value); setAgent(""); }}><option value="">Choose…</option>{q.data?.apps.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label><span className="mono-label">Agent</span><select disabled={!!editing} aria-label="Rollout agent" className={`${inputCls} w-full`} value={agent} onChange={e => setAgent(e.target.value)}><option value="">All agents in application</option>{q.data?.agents.filter(a => a.application_id === app).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        {numeric.map(n => <label key={n.key}><span className="mono-label">{n.label}</span><input required type="number" aria-label={n.label} min={n.min} max={n.max} step={n.step ?? 1} className={`${inputCls} w-full`} value={config[n.key]} onChange={e => setConfig({ ...config, [n.key]: Number(e.target.value) })} /></label>)}
        <label><span className="mono-label">Maximum average cost ($), optional</span><input aria-label="Maximum average cost" type="number" min={0} step="0.000001" className={`${inputCls} w-full`} value={config.max_avg_cost_usd ?? ""} onChange={e => setConfig({ ...config, max_avg_cost_usd: e.target.value === "" ? null : Number(e.target.value) })} /></label>
      </div>
      <fieldset><legend className="mono-label mb-2">Allowed targets</legend><div className="flex flex-wrap gap-4">{targets.map(t => <label key={t.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={config.allowed_target_ids.includes(t.id)} onChange={e => setConfig({ ...config, allowed_target_ids: e.target.checked ? [...config.allowed_target_ids, t.id] : config.allowed_target_ids.filter(id => id !== t.id) })} />{t.name}</label>)}</div></fieldset>
      <p className="text-xs text-attention">Suggested limits — not validated against your workload.</p>
      <div className="flex gap-2"><Button size="sm" disabled={pending || reason.trim().length < 3 || !config.allowed_target_ids.length}><Save />Save disabled configuration</Button><Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button></div>
    </form>}
    {q.data && !q.data.rollouts.length && <p className="border-y border-border py-8 text-sm text-muted-foreground">No cutover rollouts.</p>}
    {q.data?.rollouts.map(r => <section key={r.id} className="space-y-4 border-t border-border pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{r.name} <span className="text-sm font-normal text-muted-foreground">· {q.data.apps.find(a => a.id === r.application_id)?.name} · {r.agent_id ? q.data.agents.find(a => a.id === r.agent_id)?.name : "all agents"}</span></h3><StatusCapsule tone={r.state === "CANARY" || r.state === "EXPANDED" ? "runtime" : r.state === "PAUSED" ? "attention" : "blocked"}>{r.state} · v{r.version} · {r.traffic_percent}%</StatusCapsule></div>
      {r.state_reason && <p className="text-sm text-muted-foreground">{r.state_reason}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Metric label="attempted / succeeded" value={`${r.metrics.attempted} / ${r.metrics.succeeded}`} /><Metric label="failed / timed out" value={`${r.metrics.failed} / ${r.metrics.timed_out}`} tone="attention" /><Metric label="fallback rate" value={`${(r.metrics.fallback_rate * 100).toFixed(1)}%`} /><Metric label="p95 latency" value={r.metrics.samples >= r.min_samples && r.metrics.p95_latency_ms !== null ? `${Math.round(r.metrics.p95_latency_ms)} ms` : "insufficient samples"} /></div>
      <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2 lg:grid-cols-3"><span>Actual {cash(r.metrics.actual_cost_usd)} · estimated {cash(r.metrics.estimated_cost_usd)}</span><span>Unknown cost: {r.metrics.unknown_cost} · pending: {r.metrics.pending} · refusals: {r.metrics.rejected}</span><span>Reserved {cash(r.spend_used_usd)} / {cash(r.max_spend_usd)} · attempts {r.requests_used}/{r.max_requests}</span><span>Baseline: {r.metrics.baseline_samples} · comparable V3: {r.metrics.comparable_samples}</span><span>Window {r.window_hours}h · minimum {r.min_samples} samples</span><span>{r.observation_started_at ? `Started ${new Date(r.observation_started_at).toLocaleString()}` : "Not started"}</span></div>
      <p className="font-mono text-xs text-attention">{compareBaseline(r.metrics, r.min_samples)}{r.expansionBlocks.length ? ` · ${r.expansionBlocks.join(" · ")}` : " · EXPANSION ELIGIBLE"}</p>
      {isAdmin && <div className="flex flex-wrap items-center gap-2">
        {!(["CANARY", "EXPANDED"] as string[]).includes(r.state) && <Button variant="outline" size="sm" onClick={() => { setEditing(r.id); setConfig({ name: r.name, allowed_target_ids: r.allowed_target_ids, traffic_percent: r.traffic_percent, max_requests: r.max_requests, max_spend_usd: r.max_spend_usd, window_hours: r.window_hours, min_samples: r.min_samples, max_failure_rate: r.max_failure_rate, max_fallback_rate: r.max_fallback_rate, max_p95_latency_ms: r.max_p95_latency_ms, max_avg_cost_usd: r.max_avg_cost_usd }); setApp(r.application_id); setAgent(r.agent_id ?? ""); setShowForm(true); }}>Edit limits</Button>}
        {r.state === "CANARY" && <label className="flex items-center gap-2 text-xs">Expand to %<input aria-label={`Expansion percentage for ${r.name}`} className={`${inputCls} w-20`} type="number" min={r.traffic_percent + 1} max={100} value={traffic[r.id] ?? Math.min(100, r.traffic_percent + 5)} onChange={e => setTraffic({ ...traffic, [r.id]: Number(e.target.value) })} /></label>}
        {transitions[r.state].map(to => <Button key={to} size="sm" variant={to === "ROLLED_BACK" ? "destructive" : "outline"} disabled={pending || reason.trim().length < 3 || (to === "EXPANDED" && r.expansionBlocks.length > 0)} onClick={() => { if (["PAUSED", "ROLLED_BACK"].includes(to) && !confirm(`${labels[to]} ${r.name}? New attempts stop; accepted operations are not replayed.`)) return; void act({ org: orgId, action: "transition", id: r.id, version: r.version, to, reason, checkedAt: q.data.checkedAt, ...(to === "EXPANDED" ? { traffic: traffic[r.id] ?? Math.min(100, r.traffic_percent + 5) } : {}) }); }}>{to === "PAUSED" ? <Pause /> : to === "ROLLED_BACK" ? <Undo2 /> : <Play />}{r.state === "PAUSED" && to === "CANARY" ? "Re-enable canary" : labels[to]}</Button>)}
      </div>}
    </section>)}
    {!!q.data?.audit.length && <Panel title="Cutover audit history"><ul className="divide-y divide-border">{q.data.audit.map(a => <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2 text-xs"><span className="font-mono">{a.action}</span><span className="text-muted-foreground">{new Date(a.created_at).toLocaleString()}</span></li>)}</ul></Panel>}
  </div>;
}