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
import { diagnose, experiences, explainChange, versionStats, type ImpFeedback, type ImpModel, type ImpTask, type ImpVersion } from "@/lib/improve/diagnose";
import { ChangePanel, DiagnosesPanel, ExperiencesPanel } from "@/components/gateway/ImproveInsights";
import { CandidatesPanel } from "@/components/gateway/ImproveCandidates";
import { OutcomeEvidencePanel } from "@/components/gateway/OutcomeEvidencePanel";
import { EliPanel } from "@/components/gateway/EliPanel";

export const Route = createFileRoute("/_authenticated/app/improve")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Why did it change? — FORTUNE//GATEWAY" },
      { name: "description", content: "Improvement lineage and ELI advisory efficiency evidence: outcomes, costs, candidates and independent release gates." },
      { property: "og:title", content: "Why did it change? — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Trace production changes and inspect ELI efficiency opportunities without automatic activation." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Improve,
});

type V = ImpVersion;
type Stat = { runs: number; ok: number; cost: number; lat: number };

function Improve() {
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const [sel, setSel] = useState<string>("");
  const q = useQuery({
    queryKey: ["improve", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const from = new Date(Date.now() - 30 * 86400_000).toISOString();
      const [a, v, t, f, m] = await Promise.all([
        supabase.from("agents").select("id, name, active_version_id").eq("organization_id", orgId),
        supabase.from("agent_versions").select("id, agent_id, version_number, parent_version_id, change_notes, source, created_at, model_identifier, reasoning_effort, cache_enabled, tool_slugs, system_prompt").eq("organization_id", orgId).order("version_number", { ascending: false }),
        supabase.from("ai_tasks").select("id, status, created_at, cost_amount, latency_ms, input_tokens, output_tokens, error_code, agent_id, metadata").eq("organization_id", orgId).not("agent_id", "is", null).gte("created_at", from).limit(5000),
        supabase.from("run_feedback").select("id, task_id, agent_version_id, rating, correction, comment, source, created_at").eq("organization_id", orgId).gte("created_at", from).limit(5000),
        supabase.from("models").select("model_identifier, input_cost_per_unit, output_cost_per_unit").eq("organization_id", orgId),
      ]);
      const tasks = (t.data ?? []) as ImpTask[]; const fb = (f.data ?? []) as ImpFeedback[]; const versions = (v.data ?? []) as V[];
      const vs = versionStats(tasks, fb);
      const stats = new Map<string, Stat>([...vs].map(([k, x]) => [k, { runs: x.runs, ok: x.ok, cost: x.cost, lat: x.latN ? (x.latSum / x.latN) * x.runs : 0 }]));
      return { agents: a.data ?? [], versions, stats, vs, models: (m.data ?? []) as ImpModel[], diagnoses: diagnose(tasks, fb, versions), exps: experiences(tasks, fb), feedbackCount: fb.length };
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
  const vlabel = (id: string) => { const v = d?.versions.find((x) => x.id === id); return v ? `${agentName(v.agent_id)} v${v.version_number}` : "—"; };
  const fmt = (s?: Stat) => s && s.runs ? `${fmtPct(s.ok / s.runs)} ok · ${fmtUsd(s.cost / s.runs)}/run · ${Math.round(s.lat / s.runs)}ms` : "no runs yet";

  return (
    <AppShell live title="Why did it change?" subtitle="Every live agent version, traced back to the version before it and the reason it changed.">
      {!orgId ? <NoOrg loading={loading} /> : !d ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-4 font-mono text-[11px]">
              <Link to="/app/control-room" className="text-runtime hover:underline">Control room →</Link>
              <Link to="/app/assure/control" className="text-runtime hover:underline">Assurance control room →</Link>
              <Link to="/app/lineage" className="text-runtime hover:underline">Family tree →</Link>
              <Link to="/app/improvement-results" className="text-runtime hover:underline">Results summary →</Link>
            </div>
            <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label="agent versions" value={String(d.versions.length)} note={`${recent30.length} in last 30d`} tone="improve" />
            <Metric label="live versions" value={String(live.size)} note={`of ${d.agents.length} agents`} tone="verified" />
            <Metric label="open diagnoses" value={String(d.diagnoses.length)} note={`${d.feedbackCount} feedback ratings · 30d`} tone="runtime" />
            <Metric label="rollbacks" value={String(rollbacks || d.versions.filter((v) => v.source === "ROLLBACK").length)} note="recorded" tone="verified" />
          </div>

          <EliPanel key={orgId} orgId={orgId} role={role ?? null} />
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
                <p className="mt-2 text-xs text-muted-foreground">Diagnoses and feedback below; experiments and evaluation gates join in the next Improve steps. Today every change is a human decision.</p>
              </Panel>
              <ChangePanel title={sv ? `Why did v${sv.version_number} change? · ${agentName(sv.agent_id)}` : "Why did it change?"}
                x={sv && sv.parent_version_id ? explainChange(sv, d.versions.find((x) => x.id === sv.parent_version_id), d.vs, d.models) : null} />
              <OutcomeEvidencePanel orgId={orgId} days={30} mode="improve" className="mt-6" />
              <DiagnosesPanel diagnoses={d.diagnoses} label={vlabel} />
              <CandidatesPanel orgId={orgId} role={role ?? null} base={sv} label={vlabel} diagnoses={d.diagnoses} models={d.models} />
              <ExperiencesPanel items={d.exps} label={(id) => (id ? vlabel(id) : "no version")} />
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
