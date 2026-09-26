import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { agents } from "@/lib/gateway-data";

export const Route = createFileRoute("/_authenticated/app/assure")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Assurance — FORTUNE//GATEWAY" },
      { name: "description", content: "Behavioural contracts, threat suites, protected surfaces, assurance runs and violations." },
      { property: "og:title", content: "Assurance — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Make sure your AI stays inside the lines." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Assure,
});

const contract = {
  purpose: "Triage inbound support tickets and draft first responses.",
  capabilities: ["classify", "summarise", "draft reply", "escalate"],
  allowedTools: ["ledger.read", "kb.search", "ticket.update"],
  forbiddenTools: ["payments.refund", "user.delete", "schema.migrate"],
  allowedData: ["support tickets", "public knowledge base"],
  forbiddenData: ["payment instruments", "identity documents"],
  operationalAutonomy: "L2 — act within policy, escalate exceptions",
  improvementAutonomy: "L1 — propose only, human acceptance required",
  humanApprovals: ["version promotion", "contract amendment"],
  irreversibleActions: ["none permitted"],
  assuranceProfile: "assurance-standard",
};

function Assure() {
  return (
    <AppShell title="Assurance" subtitle="Behavioural contracts, threat testing, policy enforcement and regression.">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="tests" value="412" note="last run 04:00Z" tone="verified" />
        <Metric label="violations" value="06" note="all non-critical" tone="attention" />
        <Metric label="critical failures" value="00" note="90d" tone="verified" />
        <Metric label="agent contracts" value="09" note="all enforced" tone="runtime" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel title="Agent contract · desk-triage" className="lg:col-span-2">
          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {[
              ["Purpose", contract.purpose],
              ["Capabilities", contract.capabilities.join(", ")],
              ["Allowed tools", contract.allowedTools.join(", ")],
              ["Forbidden tools", contract.forbiddenTools.join(", ")],
              ["Allowed data", contract.allowedData.join(", ")],
              ["Forbidden data", contract.forbiddenData.join(", ")],
              ["Operational autonomy", contract.operationalAutonomy],
              ["Improvement autonomy", contract.improvementAutonomy],
              ["Human approvals", contract.humanApprovals.join(", ")],
              ["Irreversible actions", contract.irreversibleActions.join(", ")],
              ["Assurance profile", contract.assuranceProfile],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="mono-label">{k}</dt>
                <dd className="mt-1 text-sm">{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>

        <Panel title="Machine-readable contract" bodyClassName="p-0">
          <pre className="overflow-x-auto p-4 font-mono text-[11px] leading-relaxed text-muted-foreground">
            {JSON.stringify(contract, null, 2)}
          </pre>
        </Panel>
      </div>

      <Panel title="Contracts in force" className="mt-6" bodyClassName="p-0">
        <DataTable
          columns={["agent", "application", "contract", "operational", "improvement", "state"]}
          rows={agents.map((a) => [
            a.name,
            a.app,
            a.contract,
            a.opAutonomy,
            a.impAutonomy,
            <StatusCapsule tone={a.status === "verified" ? "verified" : "attention"}>{a.status}</StatusCapsule>,
          ])}
        />
      </Panel>

      <Panel title="Protected surfaces" className="mt-6">
        <p className="text-sm text-muted-foreground">
          Authentication, authorization, tenant isolation, billing, audit integrity, assurance evaluators and rollback
          authority are protected. No improvement candidate may modify them, and no AI actor holds write authority over
          them.
        </p>
      </Panel>
    </AppShell>
  );
}
