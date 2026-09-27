import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/gateway/AppShell";
import { GatewayFabric } from "@/components/gateway/GatewayFabric";
import { WelcomePanel } from "@/components/gateway/WelcomePanel";
import { GatewayRail } from "@/components/gateway/GatewayRail";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import {
  assuranceSummary,
  controlTowerMetrics,
  economicsBreakdown,
  improvementActivity,
  recentExecutions,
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

const statusTone = { success: "verified", degraded: "attention", blocked: "blocked" } as const;

function ControlTower() {
  return (
    <AppShell title="Control Tower" subtitle="Execute. Observe. Improve. Assure.">
      <WelcomePanel />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {controlTowerMetrics.map((m) => (
          <Metric key={m.label} {...m} />
        ))}
      </div>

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
        <Panel title="Recent executions" bodyClassName="p-0 sm:p-0">
          <DataTable
            columns={["execution", "application", "model", "latency", "cost", "status"]}
            rows={recentExecutions.map((r) => [
              r.id,
              r.app,
              r.model,
              r.latency,
              r.cost,
              <StatusCapsule tone={statusTone[r.status as keyof typeof statusTone]}>{r.status}</StatusCapsule>,
            ])}
          />
        </Panel>

        <Panel title="Execution trace · exe_7f31c0a9">
          <GatewayRail />
        </Panel>
      </div>
    </AppShell>
  );
}
