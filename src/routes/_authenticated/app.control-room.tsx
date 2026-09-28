import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { useCurrentOrg, atLeast } from "@/lib/registry";
import { supabase } from "@/integrations/supabase/client";
import { fmtUsd, fmtPct } from "@/lib/runtime-queries";
import { useImproveControl, shadowSummary, pctChange } from "@/lib/improve/control-queries";

export const Route = createFileRoute("/_authenticated/app/control-room")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Improvement control room — FORTUNE//GATEWAY" },
      { name: "description", content: "Pending changes, approvals, background tests and rollout status for every agent." },
      { property: "og:title", content: "Improvement control room — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Every agent's pending changes, approvals and rollouts in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ControlRoom,
});

const PENDING = new Set(["PROPOSED", "SCREEN_PASSED", "TESTED"]);

function ControlRoom() {
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const q = useImproveControl(orgId);
  const qc = useQueryClient();
  const admin = atLeast(role, "ADMIN");
  const [form, setForm] = useState({ version: "", pct: 20, max: 50 });
  const d = q.data;
  const agentName = (id: string) => d?.agents.find((a) => a.id === id)?.name ?? "—";
  const vl = (id: string | null) => { const v = d?.versions.find((x) => x.id === id); return v ? `v${v.version_number}` : "—"; };
  const refresh = () => qc.invalidateQueries({ queryKey: ["improve-control", orgId] });

  const startShadow = async () => {
    const { error } = await (supabase as any).rpc("start_shadow_test", { _version: form.version, _sample_pct: form.pct, _max_runs: form.max });
    if (error) return toast.error(error.message);
    toast.success("Background test started"); refresh();
  };
  const stopShadow = async (id: string) => {
    const { error } = await (supabase as any).rpc("stop_shadow_test", { _id: id });
    if (error) return toast.error(error.message);
    refresh();
  };

  return (
    <AppShell live title="Improvement control room" subtitle="What each agent has waiting, what's being tested in the background, and what's rolling out."
      crumbs={[{ label: "Improve", to: "/app/improve" }, { label: "Control room" }] as any}>
      {!orgId ? <NoOrg loading={loading} /> : !d ? <p className="text-sm text-muted-foreground">Loading…</p> : (() => {
        const latest = (cid: string, kind: string) => d.decisions.find((x) => x.candidate_id === cid && x.kind === kind);
        const pending = d.candidates.filter((c) => PENDING.has(c.status));
        const awaitingApproval = d.candidates.filter((c) => latest(c.id, "EVALUATION")?.verdict === "ACCEPT" && !latest(c.id, "HUMAN") && c.status !== "SAVED_AS_VERSION");
        const activeRollouts = d.rollouts.filter((r) => r.status === "ACTIVE");
        const activeShadows = d.shadowTests.filter((s) => s.status === "ACTIVE");
        const liveIds = new Set(d.agents.map((a) => a.active_version_id));
        const shadowable = d.versions.filter((v) => !liveIds.has(v.id));
        return (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-4 font-mono text-[11px]">
                <Link to="/app/improve" className="text-runtime hover:underline">← Improve</Link>
                <Link to="/app/lineage" className="text-runtime hover:underline">Family tree</Link>
                <Link to="/app/improvement-results" className="text-runtime hover:underline">Results summary</Link>
              </div>
              <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Metric label="pending changes" value={String(pending.length)} tone="improve" />
              <Metric label="awaiting approval" value={String(awaitingApproval.length)} tone="attention" />
              <Metric label="background tests" value={String(activeShadows.length)} note="running now" tone="runtime" />
              <Metric label="rollouts" value={String(activeRollouts.length)} note="in progress" tone="verified" />
            </div>

            <Panel title="Per agent" className="mt-6" bodyClassName="p-0">
              <DataTable columns={["agent", "live", "pending changes", "awaiting approval", "background test", "rollout"]}
                rows={d.agents.map((a) => {
                  const ro = activeRollouts.find((r) => r.agent_id === a.id);
                  const sh = activeShadows.find((s) => s.agent_id === a.id);
                  return [
                    <Link key="a" to="/app/agents/$id" params={{ id: a.id }} className="text-runtime hover:underline">{a.name}</Link>,
                    vl(a.active_version_id),
                    pending.filter((c) => c.agent_id === a.id).length,
                    awaitingApproval.filter((c) => c.agent_id === a.id).length,
                    sh ? `${vl(sh.version_id)} · ${sh.runs_done}/${sh.max_runs}` : "—",
                    ro ? <StatusCapsule key="r" tone="runtime" pulse>{vl(ro.version_id)} · {ro.stages[ro.stage_index]}%</StatusCapsule> : "—",
                  ];
                })} />
            </Panel>

            <Panel title="Awaiting approval" className="mt-6" bodyClassName="p-0">
              {awaitingApproval.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Nothing is waiting for a decision.</p> : (
                <DataTable columns={["agent", "change", "scored", ""]}
                  rows={awaitingApproval.map((c) => {
                    const ev = latest(c.id, "EVALUATION")!;
                    return [agentName(c.agent_id), c.title, new Date(ev.created_at).toLocaleString(),
                      <Link key="l" to="/app/improve/experiments/$id" params={{ id: ev.experiment_id }} className="font-mono text-[11px] text-runtime hover:underline">review</Link>];
                  })} />
              )}
            </Panel>

            <Panel title="Pending changes" className="mt-6" bodyClassName="p-0">
              {pending.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No proposed changes. Propose one from the Improve page.</p> : (
                <DataTable columns={["agent", "change", "from", "status", "proposed by", "created"]}
                  rows={pending.map((c) => [agentName(c.agent_id), c.title, vl(c.base_version_id),
                    <StatusCapsule key="s" tone={c.status === "TESTED" ? "verified" : "attention"}>{c.status.replace(/_/g, " ")}</StatusCapsule>,
                    c.origin, new Date(c.created_at).toLocaleDateString()])} />
              )}
            </Panel>

            <Panel title="Background tests" className="mt-6">
              <p className="mb-3 text-xs text-muted-foreground">A share of the agent's real requests is also run on the chosen version. Users only ever see the live answer; the background answer is kept here for comparison and never appears on invoices.</p>
              {admin && (
                <div className="mb-4 flex flex-wrap items-end gap-3">
                  <label className="text-xs">Version
                    <select className="mt-1 block rounded-sm border border-border bg-background px-2 py-1 text-sm" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })}>
                      <option value="">Choose…</option>
                      {shadowable.map((v) => <option key={v.id} value={v.id}>{agentName(v.agent_id)} v{v.version_number}</option>)}
                    </select>
                  </label>
                  <label className="text-xs">Share of requests %
                    <input type="number" min={1} max={100} className="mt-1 block w-24 rounded-sm border border-border bg-background px-2 py-1 text-sm" value={form.pct} onChange={(e) => setForm({ ...form, pct: Number(e.target.value) })} />
                  </label>
                  <label className="text-xs">Max runs
                    <input type="number" min={1} max={1000} className="mt-1 block w-24 rounded-sm border border-border bg-background px-2 py-1 text-sm" value={form.max} onChange={(e) => setForm({ ...form, max: Number(e.target.value) })} />
                  </label>
                  <button disabled={!form.version} onClick={startShadow} className="rounded-sm border border-runtime px-3 py-1.5 font-mono text-[11px] text-runtime disabled:opacity-40">Start background test</button>
                </div>
              )}
              {d.shadowTests.length === 0 ? <p className="text-sm text-muted-foreground">No background tests yet.</p> : d.shadowTests.map((s) => {
                const runs = d.shadowRuns.filter((r) => r.shadow_test_id === s.id);
                const x = shadowSummary(runs);
                return (
                  <div key={s.id} className="mb-3 rounded-sm border border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs">{agentName(s.agent_id)} · {vl(s.version_id)} vs live {vl(s.baseline_version_id)} · {s.sample_pct}% of requests · {s.runs_done}/{s.max_runs} runs</span>
                      <span className="flex items-center gap-2">
                        <StatusCapsule tone={s.status === "ACTIVE" ? "runtime" : "verified"} pulse={s.status === "ACTIVE"}>{s.status}</StatusCapsule>
                        {admin && s.status === "ACTIVE" && <button onClick={() => stopShadow(s.id)} className="font-mono text-[11px] text-blocked hover:underline">stop</button>}
                      </span>
                    </div>
                    {x ? (
                      <div className="mt-2 grid gap-2 font-mono text-[11px] text-muted-foreground sm:grid-cols-4">
                        <span>cost/run {fmtUsd(x.liveCost)} → {fmtUsd(x.shadowCost)} ({pctChange(x.liveCost, x.shadowCost)})</span>
                        <span>speed {Math.round(x.liveLat)}ms → {Math.round(x.shadowLat)}ms ({pctChange(x.liveLat, x.shadowLat)})</span>
                        <span>failures {x.failed}/{x.n}</span>
                        <span>answer similarity {x.similarity == null ? "—" : fmtPct(x.similarity)}</span>
                      </div>
                    ) : <p className="mt-2 text-xs text-muted-foreground">No background runs recorded yet — send requests naming this agent.</p>}
                    {runs.length > 0 && (
                      <details className="mt-2">
                        <summary className="cursor-pointer font-mono text-[11px] text-runtime">latest answers side by side</summary>
                        {runs.slice(0, 5).map((r) => (
                          <div key={r.id} className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                            <div className="rounded-sm bg-muted/30 p-2"><div className="mono-label">live</div>{(r.live_output ?? "").slice(0, 400)}</div>
                            <div className="rounded-sm bg-muted/30 p-2"><div className="mono-label">background</div>{r.shadow_failed ? r.error : (r.shadow_output ?? "").slice(0, 400)}</div>
                          </div>
                        ))}
                      </details>
                    )}
                  </div>
                );
              })}
            </Panel>

            <Panel title="Rollouts" className="mt-6" bodyClassName="p-0">
              {d.rollouts.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No rollouts yet. Start one from an agent's page.</p> : (
                <DataTable columns={["agent", "version", "steps", "status", "reason", "started"]}
                  rows={d.rollouts.slice(0, 30).map((r) => [agentName(r.agent_id), `${vl(r.version_id)} vs ${vl(r.baseline_version_id)}`,
                    r.stages.map((p, i) => (i === r.stage_index && r.status === "ACTIVE" ? `[${p}%]` : `${p}%`)).join(" → "),
                    <StatusCapsule key="s" tone={r.status === "PROMOTED" ? "verified" : r.status === "ROLLED_BACK" ? "blocked" : r.status === "CANCELLED" ? "attention" : "runtime"}>{r.status.replace("_", " ")}</StatusCapsule>,
                    r.reason ?? "—", new Date(r.created_at).toLocaleDateString()])} />
              )}
            </Panel>
          </>
        );
      })()}
    </AppShell>
  );
}
