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

const TABS = ["nodes", "runtimes", "models", "providers", "capabilities", "health", "targets", "strategies", "dispatch"] as const;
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
  head: () => ({ meta: pageMeta({ title: "Intelligence Fabric — FORTUNE//GATEWAY", description: "Compute nodes, runtimes, models and providers: where your AI runs and how.", ogDescription: "Where your AI runs, and how.", noindex: true }) }),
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
              <button key={t} onClick={() => nav({ to: "/app/fabric", search: { tab: t } })} className={`shrink-0 whitespace-nowrap px-3 py-2 font-mono text-[11px] uppercase tracking-[0.14em] ${tab === t ? "border-b-2 border-runtime text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{t}</button>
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
              {tab === "dispatch" && <DispatchTab orgId={orgId} isAdmin={atLeast(role, "ADMIN")} targets={d.targets} nodes={d.nodes} />}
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
