import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { deploymentStages } from "@/lib/gateway-data";

export const Route = createFileRoute("/_authenticated/app/deployments")({
  head: () => ({
    meta: [
      { title: "Deployment — FORTUNE//GATEWAY" },
      { name: "description", content: "Shadow, canary, promotion, rollback and deployment metrics for every version." },
      { property: "og:title", content: "Deployment — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Shadow → 5% → 25% → 50% → 100%, with rollback authority held by humans." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Deployments,
});

const current = 3; // 50%

const versions = [
  { version: "v27", agent: "desk-triage", stage: "canary 50%", quality: "0.94", cost: "$0.0019", state: "progressing" },
  { version: "v26", agent: "desk-triage", stage: "retired", quality: "0.89", cost: "$0.0024", state: "superseded" },
  { version: "v14", agent: "ledger-reconcile", stage: "production 100%", quality: "0.97", cost: "$0.0011", state: "stable" },
  { version: "v03", agent: "atlas-research", stage: "shadow", quality: "0.81", cost: "$0.0042", state: "evaluating" },
];

function Deployments() {
  return (
    <AppShell title="Deployment" subtitle="Shadow, canary, promotion and rollback — every step recorded.">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="active canaries" value="01" note="desk-triage v27" tone="attention" />
        <Metric label="shadow runs" value="01" note="atlas-research v03" tone="runtime" />
        <Metric label="promotions" value="04" note="last 90d" tone="verified" />
        <Metric label="rollbacks" value="00" note="last 90d" tone="verified" />
      </div>

      <Panel title="Rollout · desk-triage v27" className="mt-6">
        <div className="flex flex-wrap items-center gap-2">
          {deploymentStages.map((s, i) => (
            <div key={s} className="flex items-center gap-2">
              <StatusCapsule tone={i < current ? "verified" : i === current ? "attention" : "runtime"} pulse={i === current}>
                {s}
              </StatusCapsule>
              {i < deploymentStages.length - 1 ? <span className="text-muted-foreground">→</span> : null}
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          Rollback reverses this path and is a protected, human-authorised action.
        </p>
      </Panel>

      <Panel title="Version registry" className="mt-6" bodyClassName="p-0">
        <DataTable
          columns={["version", "agent", "stage", "quality", "cost / task", "state"]}
          rows={versions.map((v) => [v.version, v.agent, v.stage, v.quality, v.cost, v.state])}
        />
      </Panel>
    </AppShell>
  );
}
