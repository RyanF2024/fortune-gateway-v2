import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel } from "@/components/gateway/primitives";
import { economicsBreakdown, providers } from "@/lib/gateway-data";

export const Route = createFileRoute("/_authenticated/app/economics")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Economics — FORTUNE//GATEWAY" },
      { name: "description", content: "Usage, cost, waste detection, optimization savings and cost per successful task." },
      { property: "og:title", content: "Economics — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Where the money went: usage, cost, waste and optimization." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Economics,
});

const waste = [
  { source: "context over-retrieval", detected: "$14.20", recoverable: "$11.10", action: "reduce retrieval budget" },
  { source: "oversized model for simple tasks", detected: "$9.84", recoverable: "$7.30", action: "route to flash tier" },
  { source: "retry storms", detected: "$4.92", recoverable: "$3.10", action: "tighten timeout policy" },
  { source: "cache misses", detected: "$2.72", recoverable: "$1.40", action: "enable semantic cache" },
];

function Economics() {
  return (
    <AppShell title="Economics" subtitle="Every AI request has a price. Gateway tells you where the money went.">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Metric label="ai spend" value="$184.22" note="current cycle" tone="attention" />
        <Metric label="gateway cost" value="$0.00" note="INTERNAL tenant" tone="runtime" />
        <Metric label="waste" value="$31.68" note="17.2% of spend" tone="attention" />
        <Metric label="savings" value="$22.90" note="applied optimizations" tone="verified" />
        <Metric label="cost / success" value="$0.0019" note="per successful task" tone="inference" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel title="Waste detection" className="lg:col-span-2" bodyClassName="p-0">
          <DataTable
            columns={["source", "detected", "recoverable", "proposed action"]}
            rows={waste.map((w) => [w.source, w.detected, w.recoverable, w.action])}
          />
        </Panel>

        <Panel title="Breakdown">
          <dl className="space-y-2.5">
            {economicsBreakdown.map((e) => (
              <div key={e.label} className="flex items-baseline justify-between gap-3">
                <dt className="mono-label">{e.label}</dt>
                <dd className="font-mono text-sm">{e.value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>

      <Panel title="Spend by provider" className="mt-6" bodyClassName="p-0">
        <DataTable
          columns={["provider", "billing mode", "models", "spend"]}
          rows={providers.map((p) => [p.name, p.mode, p.models, p.spend])}
        />
      </Panel>
    </AppShell>
  );
}
