import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { AppShell } from "@/components/gateway/AppShell";
import { GatewayFabric } from "@/components/gateway/GatewayFabric";
import { NoOrg, OrgPicker, ReadOnlyNote } from "@/components/gateway/OrgPicker";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast } from "@/lib/org-queries";
import { btnGhost, btnPrimary, inputCls, slugify, useCurrentOrg } from "@/lib/registry";
import { pageMeta } from "@/lib/seo";
import { changeDispatchAdmin, getDispatchAdmin } from "@/lib/fabric/admin.functions";
import { CutoverTab } from "@/components/gateway/CutoverTab";
import { ContextTab } from "@/components/gateway/ContextTab";
import { Button } from "@/components/ui/button";
import { RuleChangePreview } from "@/components/gateway/RuleChangePreview";

const TABS = ["nodes", "runtimes", "models", "providers", "capabilities", "health", "targets", "strategies", "dispatch", "cutover", "context"] as const;
type Tab = (typeof TABS)[number];
const NODE_TYPES = [
  ["LOCAL_WORKSTATION", "Local workstation (e.g. Mac Studio)"], ["ON_PREM_SERVER", "On-premises server (e.g. Ghost Core)"],
  ["GPU_SERVER", "GPU server"], ["CLOUD_GPU", "Cloud GPU"], ["PROVIDER_CLOUD", "Provider cloud (e.g. OpenAI, Anthropic)"],
  ["EDGE_DEVICE", "Edge device"], ["OTHER", "Other"],
] as const;
const RUNTIME_TYPES = ["OLLAMA", "VLLM", "LLAMA_CPP", "LM_STUDIO", "TGI", "PROVIDER_API", "CUSTOM"];
const PRIVACY = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"];
const TRUST = ["UNTRUSTED", "STANDARD", "TRUSTED", "VERIFIED"];
const tone = (s: string) => (s === "ONLINE" || s === "ACTIVE" || s === "READY" ? "verified" : s === "DEGRADED" || s === "MAINTENANCE" ? "attention" : s === "DISABLED" || s === "OFFLINE" || s === "UNAVAILABLE" ? "blocked" : "runtime") as "verified" | "attention" | "blocked" | "runtime";
const ago = (t: string | null) => (t ? new Date(t).toLocaleString() : "never");

export const Route = createFileRoute("/_authenticated/app/fabric")({
  staticData: { sitemap: false },
  validateSearch: (s) => z.object({ tab: z.enum(TABS).optional() }).parse(s),
  head: () => ({ meta: pageMeta({ title: "Intelligence Fabric — FORTUNE//GATEWAY", description: "Compute targets, governed context and controlled execution in FORTUNE//GATEWAY.", ogDescription: "Inspect compute targets, context evidence and controlled execution.", noindex: true }) }),
  component: Fabric,
});

function Fabric() {
  const { tab = "nodes" } = Route.useSearch();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const canDev = atLeast(role, "DEVELOPER");
  const canOps = atLeast(role, "OPERATOR");
  const [err, setErr] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["fabric", orgId],
    enabled: !!orgId,
    refetchInterval: 15_000,
    queryFn: async () => {
      const [n, r, m, p, nr, rm] = await Promise.all([
        supabase.from("compute_nodes").select("*").eq("organization_id", orgId!).order("name"),
        supabase.from("runtimes").select("*").eq("organization_id", orgId!).order("name"),
        supabase.from("models").select("id, name, model_identifier, status, capabilities, context_window, provider_id").eq("organization_id", orgId!).order("name"),
        supabase.from("providers").select("id, name, provider_type, status, connection_mode, health_status").eq("organisation_id", orgId!).order("name"),
        supabase.from("node_runtimes").select("node_id, runtime_id, status"),
        supabase.from("runtime_models").select("runtime_id, model_id, status"),
      ]);
      const nodeIds = (n.data ?? []).map((x) => x.id);
      const [caps, health] = nodeIds.length ? await Promise.all([
        supabase.from("node_capabilities").select("*").in("node_id", nodeIds).order("capability"),
        supabase.from("node_health").select("*").in("node_id", nodeIds).order("observed_at", { ascending: false }).limit(200),
      ]) : [{ data: [] }, { data: [] }];
      const [tg, st] = await Promise.all([
        supabase.from("execution_targets").select("*").eq("organization_id", orgId!).order("slug"),
        supabase.from("execution_strategies").select("*").eq("organization_id", orgId!).order("created_at", { ascending: false }).limit(50),
      ]);
      return { targets: tg.data ?? [], strategies: st.data ?? [], nodes: n.data ?? [], runtimes: r.data ?? [], models: m.data ?? [], providers: p.data ?? [], nodeRuntimes: nr.data ?? [], runtimeModels: rm.data ?? [], caps: caps.data ?? [], health: health.data ?? [] };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["fabric"] });
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => { setErr(null); const { error } = await p; if (error) setErr(error.message); refresh(); return !error; };
  const d = q.data;

  return (
    <AppShell live title="Intelligence Fabric" subtitle="Where your AI runs: the machines, the software that runs models, and the models themselves.">
      {!orgId ? <NoOrg loading={loading} /> : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <span className="mono-label">{d ? `${d.nodes.length} nodes · ${d.runtimes.length} runtimes · ${d.models.length} models` : "loading…"}</span>
            <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />
          </div>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label="nodes online" value={d ? String(d.nodes.filter((x) => x.status === "ONLINE").length) : "—"} tone="verified" />
            <Metric label="degraded / offline" value={d ? String(d.nodes.filter((x) => x.status === "DEGRADED" || x.status === "OFFLINE").length) : "—"} tone="attention" />
            <Metric label="runtimes" value={d ? String(d.runtimes.length) : "—"} tone="inference" />
            <Metric label="providers" value={d ? String(d.providers.length) : "—"} tone="improve" />
          </div>
          <div className="mb-6 flex gap-1 overflow-x-auto border-b border-border">
            {TABS.map((t) => (
              <Button variant="ghost" key={t} onClick={() => nav({ to: "/app/fabric", search: { tab: t } })} className={`shrink-0 rounded-none whitespace-nowrap px-3 py-2 font-mono text-[11px] uppercase ${tab === t ? "border-b-2 border-runtime text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{t}</Button>
            ))}
          </div>
          {err && <p className="mb-3 text-sm text-blocked">{err}</p>}
          {!d ? <p className="text-sm text-muted-foreground">Loading…</p> : (
            <>
              {tab === "nodes" && <NodesTab d={d} orgId={orgId} canDev={canDev} canOps={canOps} isAdmin={atLeast(role, "ADMIN")} run={run} />}
              {tab === "runtimes" && <RuntimesTab d={d} orgId={orgId} canDev={canDev} run={run} />}
              {tab === "models" && (
                <Panel title="Models and where they run" bodyClassName="p-0 sm:p-0">
                  <DataTable columns={["model", "identifier", "status", "context", "runs on"]} rows={d.models.map((m) => [m.name, <span key="i" className="font-mono text-xs">{m.model_identifier}</span>, <StatusCapsule key="s" tone={tone(m.status)}>{m.status.toLowerCase()}</StatusCapsule>, m.context_window ? `${m.context_window.toLocaleString()} tokens` : "—", d.runtimeModels.filter((x) => x.model_id === m.id).map((x) => d.runtimes.find((r) => r.id === x.runtime_id)?.name).filter(Boolean).join(", ") || "provider only"])} />
                  <p className="p-4 text-xs text-muted-foreground">Add or edit models on the <Link to="/app/models" className="text-runtime">Models page →</Link></p>
                </Panel>
              )}
              {tab === "providers" && (
                <Panel title="Providers" bodyClassName="p-0 sm:p-0">
                  <DataTable columns={["provider", "type", "connection", "status", "health"]} rows={d.providers.map((p) => [p.name, p.provider_type, p.connection_mode.replace("_", " ").toLowerCase(), <StatusCapsule key="s" tone={p.status === "CONFIGURED" ? "verified" : "attention"}>{p.status.replace("_", " ").toLowerCase()}</StatusCapsule>, p.health_status])} />
                  <p className="p-4 text-xs text-muted-foreground">Keys and connection checks live on the <Link to="/app/providers" className="text-runtime">Providers page →</Link>. To treat a provider as a place where AI runs, register it as a "Provider cloud" node.</p>
                </Panel>
              )}
              {tab === "capabilities" && <CapabilitiesTab d={d} canDev={canDev} run={run} />}
              {tab === "health" && (
                <Panel title="Recent check-ins" bodyClassName="p-0 sm:p-0">
                  {d.health.length ? <DataTable columns={["node", "status", "latency", "load", "free memory", "GPU", "when"]} rows={d.health.slice(0, 100).map((h) => [d.nodes.find((n) => n.id === h.node_id)?.name ?? "—", <StatusCapsule key="s" tone={tone(h.status)}>{h.status.toLowerCase()}</StatusCapsule>, h.latency_ms != null ? `${h.latency_ms}ms` : "—", h.load ?? "—", h.available_memory_gb != null ? `${h.available_memory_gb} GB` : "—", h.gpu_utilisation != null ? `${h.gpu_utilisation}%` : "—", ago(h.observed_at)])} />
                    : <p className="p-4 text-sm text-muted-foreground">No check-ins yet. Nodes report their health with an organisation-wide API key: <span className="font-mono text-xs">POST /api/public/v1/nodes/&lt;id&gt;/heartbeat</span>.</p>}
                </Panel>
              )}
              {tab === "targets" && (
                <Panel title="Execution targets and readiness" bodyClassName="p-0 sm:p-0">
                  {d.targets.length ? <DataTable columns={["target", "kind", "model", "runs on", "readiness", "reasons"]} rows={d.targets.map((t: any) => [<span key="n">{t.name}<span className="block font-mono text-[10px] text-muted-foreground">{t.slug}</span></span>, t.target_kind.toLowerCase(), d.models.find((m) => m.id === t.model_id)?.name ?? "—", t.compute_node_id ? (d.nodes.find((n) => n.id === t.compute_node_id)?.name ?? "—") : (d.providers.find((p) => p.id === t.provider_id)?.name ?? "provider"), <StatusCapsule key="r" tone={t.status === "DISABLED" ? "attention" : tone(t.readiness_status ?? "UNKNOWN")}>{t.status === "DISABLED" ? "disabled" : String(t.readiness_status ?? "unknown").toLowerCase()}</StatusCapsule>, (t.readiness_reasons ?? []).join(", ") || "—"])} />
                    : <p className="p-4 text-sm text-muted-foreground">No execution targets yet. A target pairs a model with where it runs: a node and its runtime, or a connected provider.</p>}
                  <p className="p-4 text-xs text-muted-foreground">Readiness is worked out by Gateway from node check-ins and links; it can't be set by hand. Targets are observed only — requests still run on the normal route.</p>
                </Panel>
              )}
              {tab === "strategies" && (
                <Panel title="Shadow strategies vs live choice" bodyClassName="p-0 sm:p-0">
                  {d.strategies.length ? <DataTable columns={["when", "outcome", "would choose", "live model", "match", "reason"]} rows={d.strategies.map((s: any) => {
                    const sel = d.targets.find((t: any) => t.id === s.selected_target_id);
                    const live = d.models.find((m) => m.id === s.live_model_id);
                    const match = s.selected_model_id ? s.selected_model_id === s.live_model_id : null;
                    return [ago(s.created_at), <StatusCapsule key="o" tone={s.status === "EVALUATED" ? "verified" : "attention"}>{s.status.replace(/_/g, " ").toLowerCase()}</StatusCapsule>, sel?.name ?? "—", live?.name ?? "—", match == null ? "—" : match ? "same model" : "different", <span key="r" className="text-xs text-muted-foreground">{s.routing_reason}</span>];
                  })} />
                    : <p className="p-4 text-sm text-muted-foreground">No shadow strategies recorded. Recording is switched off by default and is turned on only by a server setting; when on, each request logs what the fabric would have chosen — nothing is ever sent to a target.</p>}
                </Panel>
              )}
              {tab === "dispatch" && <DispatchTab key={orgId} orgId={orgId} isAdmin={atLeast(role, "ADMIN")} targets={d.targets} nodes={d.nodes} />}
              {tab === "cutover" && <CutoverTab key={orgId} orgId={orgId} isAdmin={atLeast(role, "ADMIN")} targets={d.targets} />}
              {tab === "context" && <ContextTab key={orgId} orgId={orgId} isAdmin={atLeast(role, "ADMIN")} canOperate={canOps} targets={d.targets} />}
            </>
          )}
          <div className="mt-8"><GatewayFabric height={320} /></div>
        </>
      )}
    </AppShell>
  );
}

type D = NonNullable<ReturnType<typeof useQuery<any>>["data"]> & Record<string, any[]>;
type Run = (p: PromiseLike<{ error: { message: string } | null }>) => Promise<boolean>;

function NodesTab({ d, orgId, canDev, canOps, isAdmin, run }: { d: D; orgId: string; canDev: boolean; canOps: boolean; isAdmin: boolean; run: Run }) {
  const [f, setF] = useState({ name: "", node_type: "ON_PREM_SERVER", endpoint: "", region: "", location: "", privacy_class: "INTERNAL", trust_level: "STANDARD" });
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(supabase.from("compute_nodes").insert({ organization_id: orgId, ...f, name: f.name.trim(), slug: slugify(f.name), endpoint: f.endpoint || null, region: f.region || null, location: f.location || null }))) setF({ ...f, name: "", endpoint: "", location: "" });
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {d.nodes.map((n: any) => (
        <div key={n.id} className="panel min-w-0 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><div className="mono-label">{n.node_type.replace(/_/g, " ").toLowerCase()}</div><div className="mt-1 truncate text-lg font-medium">{n.name}</div></div>
            <StatusCapsule tone={tone(n.status)}>{n.status.toLowerCase()}</StatusCapsule>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-y-1 font-mono text-[11px]">
            <dt className="text-muted-foreground">privacy</dt><dd>{n.privacy_class.toLowerCase()}</dd>
            <dt className="text-muted-foreground">trust</dt><dd>{n.trust_level.toLowerCase()}</dd>
            <dt className="text-muted-foreground">where</dt><dd className="truncate">{[n.location, n.region].filter(Boolean).join(" · ") || "—"}</dd>
            <dt className="text-muted-foreground">runtimes</dt><dd>{d.nodeRuntimes.filter((x: any) => x.node_id === n.id).length}</dd>
            <dt className="text-muted-foreground">last check-in</dt><dd>{ago(n.last_heartbeat_at)}</dd>
            <dt className="text-muted-foreground">node id</dt><dd className="truncate" title={n.id}>{n.id.slice(0, 8)}…</dd>
          </dl>
          {canOps && (
            <div className="mt-3 flex flex-wrap gap-2">
              {n.status === "MAINTENANCE" || n.status === "DISABLED"
                ? <button className={btnGhost} onClick={() => run(supabase.from("compute_nodes").update({ status: "OFFLINE" }).eq("id", n.id))}>Return to service</button>
                : <><button className={btnGhost} onClick={() => run(supabase.from("compute_nodes").update({ status: "MAINTENANCE" }).eq("id", n.id))}>Maintenance</button>
                  <button className={btnGhost} onClick={() => confirm("Disable this node?") && run(supabase.from("compute_nodes").update({ status: "DISABLED" }).eq("id", n.id))}>Disable</button></>}
              {isAdmin && <select className={inputCls} aria-label="Trust level" value={n.trust_level} onChange={(e) => run(supabase.from("compute_nodes").update({ trust_level: e.target.value }).eq("id", n.id))}>{TRUST.map((t) => <option key={t}>{t}</option>)}</select>}
            </div>
          )}
        </div>
      ))}
      <div className="panel p-4">
        <div className="mono-label mb-2">register a node</div>
        {canDev ? (
          <form onSubmit={add} className="space-y-2">
            <input required maxLength={120} className={inputCls + " w-full"} placeholder="Name (e.g. Ghost Core, Mac Studio)" aria-label="Node name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <select className={inputCls + " w-full"} aria-label="Node type" value={f.node_type} onChange={(e) => setF({ ...f, node_type: e.target.value })}>{NODE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <input className={inputCls + " w-full"} placeholder="Address (optional)" aria-label="Endpoint" value={f.endpoint} onChange={(e) => setF({ ...f, endpoint: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <input className={inputCls} placeholder="Region" aria-label="Region" value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} />
              <input className={inputCls} placeholder="Location" aria-label="Location" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} />
            </div>
            <select className={inputCls + " w-full"} aria-label="Privacy" value={f.privacy_class} onChange={(e) => setF({ ...f, privacy_class: e.target.value })}>{PRIVACY.map((p) => <option key={p}>{p}</option>)}</select>
            <button className={btnPrimary + " w-full"} disabled={!f.name.trim()}>Register node</button>
            <p className="font-mono text-[10px] text-muted-foreground">New nodes start offline until they check in.</p>
          </form>
        ) : <ReadOnlyNote />}
      </div>
    </div>
  );
}

function RuntimesTab({ d, orgId, canDev, run }: { d: D; orgId: string; canDev: boolean; run: Run }) {
  const [f, setF] = useState({ name: "", runtime_type: "OLLAMA", version: "", endpoint: "" });
  const [attach, setAttach] = useState<Record<string, { node: string; model: string }>>({});
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(supabase.from("runtimes").insert({ organization_id: orgId, name: f.name.trim(), slug: slugify(f.name), runtime_type: f.runtime_type, version: f.version || null, endpoint: f.endpoint || null }))) setF({ ...f, name: "", version: "", endpoint: "" });
  };
  return (
    <div className="space-y-4">
      {d.runtimes.map((r: any) => {
        const a = attach[r.id] ?? { node: "", model: "" };
        const nodes = d.nodeRuntimes.filter((x: any) => x.runtime_id === r.id);
        const models = d.runtimeModels.filter((x: any) => x.runtime_id === r.id);
        return (
          <Panel key={r.id} title={`${r.name} · ${r.runtime_type.replace(/_/g, " ").toLowerCase()}${r.version ? ` ${r.version}` : ""}`}>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="min-w-0">
                <div className="mono-label mb-1">runs on</div>
                <div className="flex flex-wrap gap-2">{nodes.length ? nodes.map((x: any) => <span key={x.node_id} className="flex items-center gap-1 rounded-sm border border-border px-2 py-1 text-xs">{d.nodes.find((n: any) => n.id === x.node_id)?.name}{canDev && <button aria-label="Detach node" className="text-muted-foreground hover:text-blocked" onClick={() => run(supabase.from("node_runtimes").delete().eq("node_id", x.node_id).eq("runtime_id", r.id))}>×</button>}</span>) : <span className="text-sm text-muted-foreground">no nodes yet</span>}</div>
                {canDev && <div className="mt-2 flex gap-2"><select className={inputCls + " min-w-0 flex-1"} aria-label="Node" value={a.node} onChange={(e) => setAttach({ ...attach, [r.id]: { ...a, node: e.target.value } })}><option value="">Add to node…</option>{d.nodes.filter((n: any) => !nodes.some((x: any) => x.node_id === n.id)).map((n: any) => <option key={n.id} value={n.id}>{n.name}</option>)}</select><button className={btnGhost} disabled={!a.node} onClick={() => run(supabase.from("node_runtimes").insert({ node_id: a.node, runtime_id: r.id }))}>Attach</button></div>}
              </div>
              <div className="min-w-0">
                <div className="mono-label mb-1">serves models</div>
                <div className="flex flex-wrap gap-2">{models.length ? models.map((x: any) => <span key={x.model_id} className="flex items-center gap-1 rounded-sm border border-border px-2 py-1 text-xs">{d.models.find((m: any) => m.id === x.model_id)?.name}{canDev && <button aria-label="Detach model" className="text-muted-foreground hover:text-blocked" onClick={() => run(supabase.from("runtime_models").delete().eq("model_id", x.model_id).eq("runtime_id", r.id))}>×</button>}</span>) : <span className="text-sm text-muted-foreground">no models yet</span>}</div>
                {canDev && <div className="mt-2 flex gap-2"><select className={inputCls + " min-w-0 flex-1"} aria-label="Model" value={a.model} onChange={(e) => setAttach({ ...attach, [r.id]: { ...a, model: e.target.value } })}><option value="">Add model…</option>{d.models.filter((m: any) => !models.some((x: any) => x.model_id === m.id)).map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}</select><button className={btnGhost} disabled={!a.model} onClick={() => run(supabase.from("runtime_models").insert({ runtime_id: r.id, model_id: a.model }))}>Attach</button></div>}
              </div>
            </div>
          </Panel>
        );
      })}
      <Panel title="Register a runtime">
        {canDev ? (
          <form onSubmit={add} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <input required maxLength={120} className={inputCls} placeholder="Name (e.g. vLLM on Ghost Core)" aria-label="Runtime name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <select className={inputCls} aria-label="Runtime type" value={f.runtime_type} onChange={(e) => setF({ ...f, runtime_type: e.target.value })}>{RUNTIME_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
            <input className={inputCls} placeholder="Version" aria-label="Version" value={f.version} onChange={(e) => setF({ ...f, version: e.target.value })} />
            <input className={inputCls} placeholder="Address (optional)" aria-label="Endpoint" value={f.endpoint} onChange={(e) => setF({ ...f, endpoint: e.target.value })} />
            <button className={btnPrimary} disabled={!f.name.trim()}>Register</button>
          </form>
        ) : <ReadOnlyNote />}
      </Panel>
    </div>
  );
}

function CapabilitiesTab({ d, canDev, run }: { d: D; canDev: boolean; run: Run }) {
  const [node, setNode] = useState("");
  const [cap, setCap] = useState("");
  return (
    <Panel title="Node capabilities" bodyClassName="p-0 sm:p-0">
      {d.caps.length ? <DataTable columns={["node", "capability", "value", "source", "seen", ""]} rows={d.caps.map((c: any) => [d.nodes.find((n: any) => n.id === c.node_id)?.name ?? "—", c.capability, <span key="v" className="font-mono text-xs">{JSON.stringify(c.value)}</span>, c.source === "OBSERVED" ? "reported by node" : "declared", ago(c.observed_at), canDev && c.source === "DECLARED" ? <button key="x" className="mono-label hover:text-blocked" onClick={() => run(supabase.from("node_capabilities").delete().eq("id", c.id))}>remove</button> : ""])} />
        : <p className="p-4 text-sm text-muted-foreground">No capabilities yet.</p>}
      {canDev && d.nodes.length > 0 && (
        <form className="flex flex-wrap gap-2 p-4" onSubmit={async (e) => { e.preventDefault(); if (await run(supabase.from("node_capabilities").insert({ node_id: node, capability: cap.trim().slice(0, 80) }))) setCap(""); }}>
          <select required className={inputCls} aria-label="Node" value={node} onChange={(e) => setNode(e.target.value)}><option value="">Node…</option>{d.nodes.map((n: any) => <option key={n.id} value={n.id}>{n.name}</option>)}</select>
          <input required className={inputCls} placeholder="Capability (e.g. gpu, vision)" aria-label="Capability" value={cap} onChange={(e) => setCap(e.target.value)} />
          <button className={btnGhost} disabled={!node || !cap.trim()}>Declare</button>
        </form>
      )}
    </Panel>
  );
}

const MODES = ["MANAGED_ONLY", "LOCAL_PREFERRED", "LOCAL_ONLY", "EXPLICIT_TARGET"];

function DispatchTab({ orgId, isAdmin, targets, nodes }: { orgId: string; isAdmin: boolean; targets: any[]; nodes: any[] }) {
  const qc = useQueryClient();
  const change = useServerFn(changeDispatchAdmin);
  const [err, setErr] = useState<string | null>(null);
  const [rawKey, setRawKey] = useState<string | null>(null);
  const [checkApp, setCheckApp] = useState("");
  const [checkAgent, setCheckAgent] = useState("");
  const blank = { id: "", version: 1, scope: "org", app: "", agent: "", mode: "LOCAL_PREFERRED", targetIds: [] as string[], dataIds: [] as string[], explicit: "", external: false, deadline: 90000, maxOut: 1024, maxCost: "", privacy: "INTERNAL", region: "any", active: true };
  const [rule, setRule] = useState(blank);
  const [appr, setAppr] = useState<Record<string, { endpoint: string; secret: string; inRate: string; outRate: string }>>({});
  const q = useQuery({ queryKey: ["dispatch-admin", orgId], enabled: isAdmin, refetchInterval: 15_000, queryFn: () => getDispatchAdmin({ data: { org: orgId } }) });
  const scopeCheck = useQuery({ queryKey: ["dispatch-admin", orgId, checkApp, checkAgent], enabled: isAdmin && !!checkApp, refetchInterval: 15_000, queryFn: () => getDispatchAdmin({ data: { org: orgId, app: checkApp, agent: checkAgent || null } }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["dispatch-admin", orgId] });
  const act = async (input: Record<string, unknown>) => {
    setErr(null);
    try {
      const r = await change({ data: { org: orgId, ...input } as never });
      if (r.rawKey) setRawKey(r.rawKey);
      refresh();
      return true;
    } catch (e) { setErr(e instanceof Error ? e.message : "The change could not be saved."); return false; }
  };
  if (!isAdmin) return <Panel title="Controlled dispatch"><ReadOnlyNote /></Panel>;
  const d = q.data;
  const nodeTargets = targets.filter((t: any) => t.target_kind === "NODE");
  const checks: [string, boolean | null, string][] = d ? [
    ["sending switch", d.controls.enabled, "EXECUTION_FABRIC_DISPATCH"],
    ["outside connections confirmed", d.controls.egress, "EXECUTION_FABRIC_EGRESS_VERIFIED"],
    ["approved machine addresses", d.controls.origins.length > 0, `${d.controls.origins.length} origin${d.controls.origins.length === 1 ? "" : "s"}`],
    ["go-live list", checkApp ? scopeCheck.data?.controls.scoped ?? null : null, !checkApp ? "Choose an application" : scopeCheck.isError ? "Scope check unavailable" : !scopeCheck.data ? "Checking selected scope…" : "EXECUTION_FABRIC_ALLOWLIST · selected application + agent"],
  ] : [];
  const saveRule = async () => {
    const policy = {
      id: rule.id || crypto.randomUUID(), organization_id: orgId,
      application_id: rule.scope === "org" ? null : rule.app || null, agent_id: rule.scope === "agent" ? rule.agent || null : null,
      mode: rule.mode, allowed_target_ids: rule.targetIds, explicit_target_id: rule.mode === "EXPLICIT_TARGET" ? rule.explicit || null : null,
      allow_managed_fallback: false, version: rule.version, active: rule.active,
      max_output_tokens: rule.maxOut, max_task_cost_usd: rule.maxCost === "" ? null : Number(rule.maxCost),
      hybrid_safety: { version: 1, input_contract: "SUPPLIED_MESSAGES_ONLY", data_target_ids: rule.dataIds, allow_external_transfer: rule.external, max_attempts: 1, max_fallbacks: 0, deadline_ms: rule.deadline },
      constraints: { privacyClass: rule.privacy, residencyRegion: rule.region.trim() || "any", maxHealthAgeSeconds: 60 },
    };
    if (await act({ action: "save_rule", ...(rule.id ? { id: rule.id } : {}), policy })) setRule(blank);
  };
  return (
    <div className="space-y-4">
      <Panel title="Go-live checklist">
        <div className="mb-3 grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-muted-foreground">Application to check
            <select className={inputCls + " mt-1 w-full"} aria-label="Checklist application" value={checkApp} onChange={(e) => { setCheckApp(e.target.value); setCheckAgent(""); }}>
              <option value="">Choose an application…</option>
              {d?.apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-muted-foreground">Agent to check
            <select className={inputCls + " mt-1 w-full"} aria-label="Checklist agent" disabled={!checkApp} value={checkAgent} onChange={(e) => setCheckAgent(e.target.value)}>
              <option value="">No agent</option>
              {d?.agents.filter((a) => a.application_id === checkApp).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        </div>
        {!d ? <p className="text-sm text-muted-foreground">Loading…</p> : (
          <>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {checks.map(([label, on, hint]) => (
                <div key={label} className="rounded-sm border border-border p-3">
                  <StatusCapsule tone={on === null ? "attention" : on ? "verified" : "blocked"}>{on === null ? "not checked" : on ? "on" : "off"}</StatusCapsule>
                  <div className="mt-2 text-sm">{label}</div>
                  <div className="mt-1 font-mono text-[10px] text-muted-foreground">{hint}</div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Real sending stays off until every switch is on. These are server settings, changed by the platform operator — not from this page. Even then, every request re-checks the rule, the machine's approval, the safety approval and the go-live permit before anything is sent.</p>
          </>
        )}
      </Panel>
      {err && <p className="text-sm text-blocked">{err}</p>}
      {rawKey && (
        <Panel title="Machine key — shown once">
          <p className="mb-2 text-xs text-muted-foreground">Copy this now. It is stored only as a hash and cannot be shown again. The machine sends it with every check-in.</p>
          <code className="block break-all rounded-sm border border-border bg-background p-2 font-mono text-xs">{rawKey}</code>
          <button className={btnGhost + " mt-2"} onClick={() => setRawKey(null)}>Done</button>
        </Panel>
      )}
      <Panel title="Execution rules" bodyClassName="p-0 sm:p-0">
        {d?.policies.length ? <DataTable columns={["scope", "mode", "version", "data authority", "max cost", "status", ""]} rows={d.policies.map((p: any) => [
          p.agent_id ? `agent ${d.agents.find((a: any) => a.id === p.agent_id)?.name ?? ""}` : p.application_id ? `app ${d.apps.find((a: any) => a.id === p.application_id)?.name ?? ""}` : "whole organisation",
          p.mode.replace(/_/g, " ").toLowerCase(), p.version, p.hybrid_safety ? `${p.hybrid_safety.data_target_ids?.length ?? 0} destinations · 1 attempt · no fallback` : "BLOCKED · safety contract missing", p.max_task_cost_usd == null ? "missing" : `$${p.max_task_cost_usd}`,
          <StatusCapsule key="s" tone={!p.active ? "blocked" : p.hybrid_safety ? "attention" : "blocked"}>{!p.active ? "off" : p.hybrid_safety ? "conditional" : "blocked"}</StatusCapsule>,
          <span key="x" className="flex gap-2"><Button variant="ghost" onClick={() => setRule({ id: p.id, version: p.version, scope: p.agent_id ? "agent" : p.application_id ? "app" : "org", app: p.application_id ?? "", agent: p.agent_id ?? "", mode: p.mode, targetIds: p.allowed_target_ids, dataIds: p.hybrid_safety?.data_target_ids ?? [], explicit: p.explicit_target_id ?? "", external: p.hybrid_safety?.allow_external_transfer ?? false, deadline: p.hybrid_safety?.deadline_ms ?? 90000, maxOut: p.max_output_tokens, maxCost: p.max_task_cost_usd == null ? "" : String(p.max_task_cost_usd), privacy: p.constraints.privacyClass, region: p.constraints.residencyRegion, active: p.active })}>Edit</Button>{p.active && <RuleChangePreview orgId={orgId!} kind="execution_policy" ruleId={p.id} label="Switch off" className={btnGhost} onConfirm={() => { void act({ action: "disable_rule", id: p.id }); }} />}</span>,
        ])} /> : <p className="p-4 text-sm text-muted-foreground">No rules yet. Without a rule, requests run on the normal route and nothing is dispatched.</p>}
        <form onSubmit={(e: FormEvent) => e.preventDefault()} className="space-y-2 border-t border-border p-4">
          <div className="mono-label">{rule.id ? `edit rule · version ${rule.version}` : "new rule"}</div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <select className={inputCls} aria-label="Scope" value={rule.scope} onChange={(e) => setRule({ ...rule, scope: e.target.value })}>
              <option value="org">Whole organisation</option><option value="app">One application</option><option value="agent">One agent</option>
            </select>
            {rule.scope !== "org" && <select required className={inputCls} aria-label="Application" value={rule.app} onChange={(e) => setRule({ ...rule, app: e.target.value, agent: "" })}><option value="">Application…</option>{d?.apps.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
            {rule.scope === "agent" && <select required className={inputCls} aria-label="Agent" value={rule.agent} onChange={(e) => setRule({ ...rule, agent: e.target.value })}><option value="">Agent…</option>{d?.agents.filter((a: any) => a.application_id === rule.app).map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
            <select className={inputCls} aria-label="Mode" value={rule.mode} onChange={(e) => setRule({ ...rule, mode: e.target.value, external: e.target.value === "LOCAL_ONLY" ? false : rule.external })}>{MODES.map((m) => <option key={m} value={m}>{m.replace(/_/g, " ").toLowerCase()}</option>)}</select>
            {rule.mode === "EXPLICIT_TARGET" && <select required className={inputCls} aria-label="Explicit target" value={rule.explicit} onChange={(e) => setRule({ ...rule, explicit: e.target.value })}><option value="">Target…</option>{targets.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
            <input type="number" min={1} max={4096} className={inputCls} aria-label="Max output tokens" value={rule.maxOut} onChange={(e) => setRule({ ...rule, maxOut: Number(e.target.value) })} placeholder="Max output tokens" />
            <input required type="number" min={0} step="0.000001" className={inputCls} aria-label="Max cost per task" value={rule.maxCost} onChange={(e) => setRule({ ...rule, maxCost: e.target.value })} placeholder="Max $ per task (required)" />
            <label className="text-xs text-muted-foreground">Total deadline (ms)<input required type="number" min={1000} max={120000} className={inputCls + " mt-1 w-full"} aria-label="Total deadline" value={rule.deadline} onChange={(e) => setRule({ ...rule, deadline: Number(e.target.value) })} /></label>
            <select className={inputCls} aria-label="Privacy" value={rule.privacy} onChange={(e) => setRule({ ...rule, privacy: e.target.value })}>{PRIVACY.map((p) => <option key={p}>{p}</option>)}</select>
            <input className={inputCls} aria-label="Residency region" value={rule.region} onChange={(e) => setRule({ ...rule, region: e.target.value })} placeholder="Residency region" />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="mono-label">allowed targets</span>
            {targets.map((t: any) => (
              <label key={t.id} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={rule.targetIds.includes(t.id)} onChange={(e) => setRule({ ...rule, targetIds: e.target.checked ? [...rule.targetIds, t.id] : rule.targetIds.filter((x) => x !== t.id), dataIds: e.target.checked ? rule.dataIds : rule.dataIds.filter(x => x !== t.id) })} />{t.name}</label>
            ))}
          </div>
          <fieldset className="space-y-2 border-t border-border pt-3"><legend className="mono-label">supplied-message destination authority</legend><div className="flex flex-wrap gap-3">{targets.filter(t => rule.targetIds.includes(t.id)).map(t => <label key={t.id} className="flex items-center gap-1 text-xs"><input type="checkbox" aria-label={`Allow messages to ${t.name}`} checked={rule.dataIds.includes(t.id)} onChange={e => setRule({ ...rule, dataIds: e.target.checked ? [...rule.dataIds, t.id] : rule.dataIds.filter(id => id !== t.id) })} />{t.name}</label>)}</div><label className="flex items-center gap-1 text-xs"><input type="checkbox" disabled={rule.mode === "LOCAL_ONLY"} aria-label="Allow external message transfer" checked={rule.external} onChange={e => setRule({ ...rule, external: e.target.checked })} />Permit supplied messages to selected managed destinations</label><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={rule.active} onChange={e => setRule({ ...rule, active: e.target.checked })} />Rule active</label></fieldset>
          <div className="flex gap-2"><RuleChangePreview orgId={orgId!} kind="execution_policy" ruleId={rule.id || null} label="Save rule" className={btnPrimary} disabled={!rule.targetIds.length || !rule.dataIds.length || rule.maxCost === ""} onConfirm={saveRule} />{rule.id && <Button type="button" variant="ghost" onClick={() => setRule(blank)}>Cancel edit</Button>}</div>
        </form>
      </Panel>
      <Panel title="Machine approvals" bodyClassName="p-0 sm:p-0">
        {nodeTargets.length ? <DataTable columns={["target", "address", "approval", "last check", "actions"]} rows={nodeTargets.map((t: any) => {
          const tr = d?.transports.find((x: any) => x.target_id === t.id && !x.revoked_at);
          const a = appr[t.id] ?? { endpoint: "", secret: "", inRate: "", outRate: "" };
          return [t.name, tr?.endpoint ?? "—",
            <StatusCapsule key="a" tone={tr?.validated_at ? "verified" : tr ? "attention" : "blocked"}>{tr?.validated_at ? "approved + tested" : tr ? "awaiting test" : "not approved"}</StatusCapsule>,
            tr?.validated_at ? ago(tr.validated_at) : tr?.validation_error ?? "—",
            <span key="act" className="flex flex-wrap gap-2">
              {tr && !tr.validated_at && <button className={btnGhost} onClick={() => act({ action: "probe", id: t.id })}>Run test</button>}
              {tr && <button className={btnGhost} onClick={() => confirm("Withdraw this approval? Sending to this machine stops immediately.") && act({ action: "withdraw", id: t.id })}>Withdraw</button>}
            </span>];
        })} /> : <p className="p-4 text-sm text-muted-foreground">No machine targets yet. Add one on the Targets tab first.</p>}
        {nodeTargets.length > 0 && (
          <div className="border-t border-border p-4">
            <div className="mono-label mb-2">approve a machine address</div>
            <div className="space-y-3">
              {nodeTargets.map((t: any) => {
                const a = appr[t.id] ?? { endpoint: "", secret: "", inRate: "", outRate: "" };
                const set = (v: Partial<typeof a>) => setAppr({ ...appr, [t.id]: { ...a, ...v } });
                return (
                  <div key={t.id} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
                    <span className="self-center text-sm">{t.name}</span>
                    <input className={inputCls} placeholder="https://…" aria-label="Endpoint" value={a.endpoint} onChange={(e) => set({ endpoint: e.target.value })} />
                    <input className={inputCls} type="password" placeholder="Access key" aria-label="Secret" value={a.secret} onChange={(e) => set({ secret: e.target.value })} />
                    <input type="number" min={0} step="0.01" className={inputCls} placeholder="$ / 1M in" aria-label="Input rate" value={a.inRate} onChange={(e) => set({ inRate: e.target.value })} />
                    <input type="number" min={0} step="0.01" className={inputCls} placeholder="$ / 1M out" aria-label="Output rate" value={a.outRate} onChange={(e) => set({ outRate: e.target.value })} />
                    <button className={btnGhost} disabled={!a.endpoint || !a.secret || a.inRate === "" || a.outRate === ""} onClick={() => act({ action: "approve", id: t.id, endpoint: a.endpoint, secret: a.secret, inputRate: Number(a.inRate), outputRate: Number(a.outRate) })}>Approve</button>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Approving records the address, key and prices, then a short test message must confirm the machine answers. Any later change to the machine's setup cancels the approval.</p>
          </div>
        )}
      </Panel>
      <Panel title="Machine keys" bodyClassName="p-0 sm:p-0">
        {d?.credentials.length ? <DataTable columns={["machine", "key", "expires", "last check-in", "status", ""]} rows={d.credentials.map((c: any) => [
          nodes.find((n: any) => n.id === c.node_id)?.name ?? "—", <span key="k" className="font-mono text-xs">{c.token_prefix}…</span>, ago(c.expires_at), ago(c.last_verified_at),
          <StatusCapsule key="s" tone={c.revoked_at ? "blocked" : "verified"}>{c.revoked_at ? "withdrawn" : (c.last_status ?? "issued").toLowerCase()}</StatusCapsule>,
          !c.revoked_at ? <button key="x" className="mono-label hover:text-blocked" onClick={() => confirm("Withdraw this key? The machine can no longer check in.") && act({ action: "withdraw_key", id: c.id })}>withdraw</button> : "",
        ])} /> : <p className="p-4 text-sm text-muted-foreground">No machine keys yet. A machine needs a key before its check-ins count toward dispatch readiness.</p>}
        {nodes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border p-4">
            <span className="mono-label">issue key for</span>
            {nodes.map((n: any) => <button key={n.id} className={btnGhost} onClick={() => act({ action: "issue_key", id: n.id, days: 30 })}>{n.name}</button>)}
          </div>
        )}
      </Panel>
    </div>
  );
}
