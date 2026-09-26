import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/gateway/AppShell";
import { GatewayFabric } from "@/components/gateway/GatewayFabric";
import { Panel } from "@/components/gateway/primitives";

export const Route = createFileRoute("/_authenticated/app/fabric")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Fabric — FORTUNE//GATEWAY" },
      { name: "description", content: "The relationship graph between applications, agents, context, models, tools, evaluations and versions." },
      { property: "og:title", content: "Fabric — FORTUNE//GATEWAY" },
      { property: "og:description", content: "See the intelligence moving." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Fabric,
});

function Fabric() {
  return (
    <AppShell title="Gateway Fabric" subtitle="See the intelligence moving.">
      <GatewayFabric height={420} />
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <Panel title="Filters">
          <p className="text-sm text-muted-foreground">
            Filter the fabric by application, agent, model, tool, evaluation or version. Semantic colour encodes state,
            never decoration.
          </p>
        </Panel>
        <Panel title="Signals">
          <p className="text-sm text-muted-foreground">
            Animated signals follow real execution paths. In this demo environment the traffic is simulated.
          </p>
        </Panel>
        <Panel title="Inspection">
          <p className="text-sm text-muted-foreground">
            Select any node to inspect its live state, then open its execution trace on the Gateway Rail.
          </p>
        </Panel>
      </div>
    </AppShell>
  );
}
