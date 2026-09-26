import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/gateway/AppShell";
import { GatewayRail } from "@/components/gateway/GatewayRail";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { agents, providers, recentExecutions } from "@/lib/gateway-data";

export const Route = createFileRoute("/_authenticated/app/runtime")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Runtime — FORTUNE//GATEWAY" },
      { name: "description", content: "Requests, executions, agents, models, providers, routing, context and tools in one runtime plane." },
      { property: "og:title", content: "Runtime — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Requests, executions, agents, models, providers, routing, context and tools." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Runtime,
});

const statusTone = { success: "verified", degraded: "attention", blocked: "blocked" } as const;
const healthTone = { healthy: "verified", degraded: "attention" } as const;

function Runtime() {
  return (
    <AppShell title="Runtime" subtitle="Make AI execute — models, routing, context, tools and agents.">
      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Executions" className="xl:col-span-2" bodyClassName="p-0">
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

        <Panel title="Trace · exe_7f31c0a9">
          <GatewayRail />
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Providers & models" bodyClassName="p-0">
          <DataTable
            columns={["provider", "models", "billing", "health", "spend"]}
            rows={providers.map((p) => [
              p.name,
              p.models,
              p.mode,
              <StatusCapsule tone={healthTone[p.health as keyof typeof healthTone]}>{p.health}</StatusCapsule>,
              p.spend,
            ])}
          />
        </Panel>

        <Panel title="Agents" bodyClassName="p-0">
          <DataTable
            columns={["agent", "application", "op autonomy", "improve autonomy", "contract"]}
            rows={agents.map((a) => [a.name, a.app, a.opAutonomy, a.impAutonomy, a.contract])}
          />
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <Panel title="Routing">
          <p className="font-mono text-xs text-muted-foreground">
            policy production-v4 · quality-weighted · 3 candidates · fallback chain armed
          </p>
        </Panel>
        <Panel title="Context">
          <p className="font-mono text-xs text-muted-foreground">
            4 sources · 12 retrieved / 7 used · 31.4% context waste
          </p>
        </Panel>
        <Panel title="Tools">
          <p className="font-mono text-xs text-muted-foreground">9 registered · 0 denied · 0 contract breaches</p>
        </Panel>
      </div>
    </AppShell>
  );
}
