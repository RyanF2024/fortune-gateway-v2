import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/gateway/AppShell";
import { Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { DataTable } from "@/components/gateway/primitives";
import { useCurrentOrg } from "@/lib/registry";
import { fmtUsd, fmtPct } from "@/lib/runtime-queries";

export const Route = createFileRoute("/_authenticated/app/improve")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Why did it change? — FORTUNE//GATEWAY" },
      { name: "description", content: "Full improvement lineage: observation, diagnosis, candidate, experiment, evaluation, acceptance and deployment." },
      { property: "og:title", content: "Why did it change? — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Every production version traced back to the evidence that justified it." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Improve,
});

type V = { id: string; agent_id: string; version_number: number; parent_version_id: string | null; change_notes: string; source: string; created_at: string; model_identifier: string | null; reasoning_effort: string | null };
type Stat = { runs: number; ok: number; cost: number; lat: number };

function Improve() {
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const [sel, setSel] = useState<string>("");
  const q = useQuery({
    queryKey: ["improve", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const from = new Date(Date.now() - 30 * 86400_000).toISOString();
      const [a, v, t] = await Promise.all([
        supabase.from("agents").select("id, name, active_version_id").eq("organization_id", orgId),
        supabase.from("agent_versions").select("id, agent_id, version_number, parent_version_id, change_notes, source, created_at, model_identifier, reasoning_effort").eq("organization_id", orgId).order("version_number", { ascending: false }),
        supabase.from("ai_tasks").select("status, cost_amount, latency_ms, metadata").eq("organization_id", orgId).not("agent_id", "is", null).gte("created_at", from).limit(5000),
      ]);
      const stats = new Map<string, Stat>();
      for (const r of t.data ?? []) {
        const id = (r.metadata as any)?.agent_version_id; if (!id) continue;
        const s = stats.get(id) ?? { runs: 0, ok: 0, cost: 0, lat: 0 };
        s.runs++; if (r.status === "COMPLETED") s.ok++; s.cost += Number(r.cost_amount || 0); s.lat += r.latency_ms ?? 0; stats.set(id, s);
      }
      return { agents: a.data ?? [], versions: (v.data ?? []) as V[], stats };
    },
  });
  const d = q.data;
  const agentName = (id: string) => d?.agents.find((a) => a.id === id)?.name ?? "—";
  const live = new Set((d?.agents ?? []).map((a) => a.active_version_id).filter(Boolean));
  const recent30 = (d?.versions ?? []).filter((v) => Date.parse(v.created_at) > Date.now() - 30 * 86400_000);
  const rollbacks = 0;
  const sv = d?.versions.find((v) => v.id === sel) ?? d?.versions.find((v) => live.has(v.id)) ?? d?.versions[0];
  const chain: V[] = [];
  for (let c = sv; c && chain.length < 20; c = d?.versions.find((x) => x.id === c!.parent_version_id)) chain.push(c);
  const st = (id: string) => d?.stats.get(id);
  const fmt = (s?: Stat) => s && s.runs ? `${fmtPct(s.ok / s.runs)} ok · ${fmtUsd(s.cost / s.runs)}/run · ${Math.round(s.lat / s.runs)}ms` : "no runs yet";

  return (
    <AppShell live title="Why did it change?" subtitle="Every live agent version, traced back to the version before it and the reason it changed.">
      {!orgId ? <NoOrg loading={loading} /> : !d ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <>
          <div className="mb-4 flex justify-end"><OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} /></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label="agent versions" value={String(d.versions.length)} note={`${recent30.length} in last 30d`} tone="improve" />
            <Metric label="live versions" value={String(live.size)} note={`of ${d.agents.length} agents`} tone="verified" />
            <Metric label="candidates / experiments" value="—" note="arrive in Improve steps 2–3" tone="runtime" />
            <Metric label="rollbacks" value={String(rollbacks || d.versions.filter((v) => v.source === "ROLLBACK").length)} note="recorded" tone="verified" />
          </div>

          {d.versions.length === 0 ? (
            <Panel title="Get started" className="mt-6">
              <p className="text-sm text-muted-foreground">No agent versions yet. Open an agent on the <Link to="/app/agents" className="text-runtime hover:underline">Agents</Link> page and create its first version (instruction prompt, model, thinking level). Requests naming that agent then run the live version, and every change shows up here.</p>
            </Panel>
          ) : (
            <>
              <Panel title={sv ? `Lineage · ${agentName(sv.agent_id)} v${sv.version_number}` : "Lineage"} className="mt-6">
                <ol>
                  {chain.map((v, i) => (
                    <li key={v.id} className="relative pl-7">
                      {i < chain.length - 1 && <span className="absolute top-4 bottom-0 left-[5px] w-px bg-primary/50" />}
                      <span className={`absolute top-2.5 left-0 h-[11px] w-[11px] rounded-full ${live.has(v.id) ? "bg-verified" : "bg-primary/60"}`} />
                      <div className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                        <span className="font-mono text-[11px] tracking-[0.18em]">v{v.version_number}{live.has(v.id) ? " · LIVE" : ""} · {v.source}</span>
                        <span className="text-xs text-muted-foreground">{v.change_notes}</span>
                        <span className="mono-label">{fmt(st(v.id))}</span>
                      </div>
                    </li>
                  ))}
                </ol>
                <p className="mt-2 text-xs text-muted-foreground">Evidence, experiments and evaluation gates join each step as the next Improve steps land. Today every change is a human decision.</p>
              </Panel>
              <Panel title="All versions · last 30 days of runs" className="mt-6" bodyClassName="p-0">
                <DataTable columns={["agent", "version", "model / thinking", "runs", "outcome", "created", ""]}
                  rows={d.versions.slice(0, 50).map((v) => [
                    agentName(v.agent_id),
                    <span key="v">v{v.version_number} {live.has(v.id) && <StatusCapsule tone="verified">LIVE</StatusCapsule>}</span>,
                    `${v.model_identifier ?? "tier default"} / ${v.reasoning_effort ?? "tier"}`,
                    st(v.id)?.runs ?? 0, fmt(st(v.id)), new Date(v.created_at).toLocaleDateString(),
                    <button key="b" className="font-mono text-[11px] text-runtime hover:underline" onClick={() => setSel(v.id)}>lineage</button>,
                  ])} />
              </Panel>
            </>
          )}
        </>
      )}
    </AppShell>
  );
}
