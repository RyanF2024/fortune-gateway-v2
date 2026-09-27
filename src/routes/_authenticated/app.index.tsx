import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/gateway/AppShell";
import { GatewayFabric } from "@/components/gateway/GatewayFabric";
import { AlertsPanel } from "@/components/gateway/AlertsPanel";
import { WelcomePanel } from "@/components/gateway/WelcomePanel";
import { GatewayRail } from "@/components/gateway/GatewayRail";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { useCurrentOrg } from "@/lib/registry";
import { fmtMs, fmtPct, fmtUsd, runTone, since, summarize, useRuns } from "@/lib/runtime-queries";
import {
  assuranceSummary,
  economicsBreakdown,
  improvementActivity,
} from "@/lib/gateway-data";

export const Route = createFileRoute("/_authenticated/app/")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Control Tower — FORTUNE//GATEWAY" },
      { name: "description", content: "Live execution, cost, quality and assurance state across every Gateway application." },
      { property: "og:title", content: "Control Tower — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Live execution, cost, quality and assurance state across every Gateway application." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ControlTower,
});

function ControlTower() {
  const { orgId } = useCurrentOrg();
  const runs = useRuns(orgId, 200);
  const all = runs.data ?? [];
  const s = summarize(since(all, 24));
  return (
    <AppShell title="Control Tower" subtitle="Execute. Observe. Improve. Assure.">
      <WelcomePanel />
      <div className="mb-2 mono-label">runtime · last 24h · live data</div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Metric label="runs" value={String(s.total)} note={`${s.failed} failed`} />
        <Metric label="success rate" value={fmtPct(s.successRate)} tone="verified" />
        <Metric label="latency p50" value={fmtMs(s.p50)} note={`p95 ${fmtMs(s.p95)}`} tone="inference" />
        <Metric label="cost" value={fmtUsd(s.cost)} tone="improve" />
        <Metric label="tokens" value={s.tokens.toLocaleString()} tone="context" />
      </div>
      <AlertsPanel orgId={orgId} className="mt-6" />
      <div className="mt-6 mb-2 mono-label">improve · economics · assurance panels below are demo data until those modules go live</div>

      <GatewayFabric className="mt-6" />

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Panel title="Improvement activity">
          <div className="grid grid-cols-2 gap-3">
            {improvementActivity.map((i) => (
              <div key={i.label} className="border border-border p-3">
                <div className="mono-label">{i.label}</div>
                <div className="mt-1 font-mono text-xl">{i.value}</div>
              </div>
            ))}
          </div>
          <Link
            to="/app/improve"
            className="mt-4 inline-block font-mono text-[11px] tracking-[0.16em] text-improve uppercase hover:underline"
          >
            why did it change? →
          </Link>
        </Panel>

        <Panel title="Economics">
          <dl className="space-y-2.5">
            {economicsBreakdown.map((e) => (
              <div key={e.label} className="flex items-baseline justify-between gap-3">
                <dt className="mono-label">{e.label}</dt>
                <dd className="font-mono text-sm">
                  {e.value}
                  {e.note ? <span className="ml-2 text-[10px] text-muted-foreground">{e.note}</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        </Panel>

        <Panel title="Assurance">
          <div className="space-y-2.5">
            {assuranceSummary.map((a) => (
              <div key={a.label} className="flex items-center justify-between gap-3">
                <span className="mono-label">{a.label}</span>
                <StatusCapsule tone={a.tone}>{a.value}</StatusCapsule>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Recent runs" bodyClassName="p-0 sm:p-0">
          {all.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No runs yet. Try the playground on the Developer page.</p> : (
            <DataTable
              columns={["trace", "application", "model", "latency", "cost", "status"]}
              rows={all.slice(0, 8).map((r) => [
                <Link key="l" to="/app/runs/$id" params={{ id: r.id }} className="text-runtime hover:underline">{r.trace_id.slice(0, 14)}</Link>,
                r.applications?.name ?? "—",
                r.models?.model_identifier ?? r.requested_model ?? "—",
                fmtMs(r.latency_ms),
                fmtUsd(Number(r.cost_amount)),
                <StatusCapsule key="s" tone={runTone(r.status)}>{r.error_code ?? r.status}</StatusCapsule>,
              ])}
            />
          )}
        </Panel>

        <Panel title="How a run flows (illustration)">
          <GatewayRail />
        </Panel>
      </div>
    </AppShell>
  );
}
