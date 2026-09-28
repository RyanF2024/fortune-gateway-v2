import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel } from "@/components/gateway/primitives";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { useCurrentOrg } from "@/lib/registry";
import { fmtUsd, fmtPct } from "@/lib/runtime-queries";
import { useImproveControl, perVersion, shadowSummary, pctChange } from "@/lib/improve/control-queries";

export const Route = createFileRoute("/_authenticated/app/improvement-results")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Improvement results — FORTUNE//GATEWAY" },
      { name: "description", content: "What agent improvements delivered: accept rate, rollouts, rollbacks and cost and speed changes." },
      { property: "og:title", content: "Improvement results — FORTUNE//GATEWAY" },
      { property: "og:description", content: "The measured results of every agent improvement." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Results,
});

function Results() {
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const q = useImproveControl(orgId);
  const d = q.data;
  return (
    <AppShell live title="Improvement results" subtitle="What changes to your agents actually delivered, measured on real runs over the last 30 days.">
      {!orgId ? <NoOrg loading={loading} /> : !d ? <p className="text-sm text-muted-foreground">Loading…</p> : (() => {
        const evals = d.decisions.filter((x) => x.kind === "EVALUATION");
        const accepted = evals.filter((x) => x.verdict === "ACCEPT").length;
        const promoted = d.rollouts.filter((r) => r.status === "PROMOTED");
        const rolledBack = d.rollouts.filter((r) => r.status === "ROLLED_BACK").length;
        const pv = perVersion(d.tasks);
        // Delivered: for each promoted version, (baseline cost/run − new cost/run) × new version's runs.
        const rows = promoted.map((r) => {
          const n = pv.get(r.version_id), b = r.baseline_version_id ? pv.get(r.baseline_version_id) : undefined;
          const nc = n && n.runs ? n.cost / n.runs : 0, bc = b && b.runs ? b.cost / b.runs : 0;
          const nl = n && n.runs ? n.lat / n.runs : 0, bl = b && b.runs ? b.lat / b.runs : 0;
          const saved = n && b && b.runs ? (bc - nc) * n.runs : 0;
          return { r, n, b, nc, bc, nl, bl, saved };
        });
        const totalSaved = rows.reduce((a, x) => a + x.saved, 0);
        const agentName = (id: string) => d.agents.find((a) => a.id === id)?.name ?? "—";
        const vl = (id: string | null) => { const v = d.versions.find((x) => x.id === id); return v ? `v${v.version_number}` : "—"; };
        return (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-4 font-mono text-[11px]">
                <Link to="/app/improve" className="text-runtime hover:underline">← Improve</Link>
                <Link to="/app/control-room" className="text-runtime hover:underline">Control room</Link>
              </div>
              <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <Metric label="changes proposed" value={String(d.candidates.length)} tone="improve" />
              <Metric label="accept rate" value={evals.length ? fmtPct(accepted / evals.length) : "—"} note={`${accepted} of ${evals.length} scored tests`} tone="verified" />
              <Metric label="rollouts promoted" value={String(promoted.length)} tone="verified" />
              <Metric label="rollbacks" value={String(rolledBack)} note="caught automatically" tone="blocked" />
              <Metric label="money saved · 30d" value={fmtUsd(totalSaved)} note="measured on real runs" tone={totalSaved >= 0 ? "verified" : "attention"} />
            </div>
            <Panel title="Promoted versions · measured effect" className="mt-6" bodyClassName="p-0">
              {rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No version has finished a rollout yet.</p> : (
                <DataTable columns={["agent", "change", "cost / run", "speed", "runs on new version", "saved · 30d"]}
                  rows={rows.map((x) => [agentName(x.r.agent_id), `${vl(x.r.baseline_version_id)} → ${vl(x.r.version_id)}`,
                    `${fmtUsd(x.bc)} → ${fmtUsd(x.nc)} (${pctChange(x.bc, x.nc)})`,
                    `${Math.round(x.bl)}ms → ${Math.round(x.nl)}ms (${pctChange(x.bl, x.nl)})`,
                    x.n?.runs ?? 0, fmtUsd(x.saved)])} />
              )}
            </Panel>
            <Panel title="Background test results" className="mt-6" bodyClassName="p-0">
              {d.shadowTests.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No background tests yet.</p> : (
                <DataTable columns={["agent", "version", "runs", "cost / run", "speed", "failures", "similarity"]}
                  rows={d.shadowTests.map((s) => { const x = shadowSummary(d.shadowRuns.filter((r) => r.shadow_test_id === s.id)); return [
                    agentName(s.agent_id), `${vl(s.version_id)} vs ${vl(s.baseline_version_id)}`, x?.n ?? 0,
                    x ? `${fmtUsd(x.liveCost)} → ${fmtUsd(x.shadowCost)}` : "—", x ? `${Math.round(x.liveLat)} → ${Math.round(x.shadowLat)}ms` : "—",
                    x ? `${x.failed}` : "—", x?.similarity == null ? "—" : fmtPct(x.similarity)]; })} />
              )}
            </Panel>
            <p className="mt-4 text-xs text-muted-foreground">Savings compare each promoted version's cost per run with the version it replaced. Background test costs are real AI spend but never appear on invoices or the Economics page.</p>
          </>
        );
      })()}
    </AppShell>
  );
}
