import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { auditQuery } from "@/lib/org-queries";
import { useCurrentOrg } from "@/lib/use-current-org";

export const Route = createFileRoute("/_authenticated/app/governance")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Governance — FORTUNE//GATEWAY" },
      { name: "description", content: "Organizations, tenancy, autonomy levels, protected surfaces and the immutable audit trail." },
      { property: "og:title", content: "Governance — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Tenancy, autonomy, protected surfaces and auditability." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Governance,
});

const audit = [
  { ts: "12:04:19Z", actor: "user:ryan", action: "version.promote", target: "desk-triage v27", result: "allowed" },
  { ts: "11:58:02Z", actor: "acceptance-engine", action: "candidate.accept", target: "candidate #184", result: "allowed" },
  { ts: "11:41:55Z", actor: "agent:atlas-research", action: "tool.invoke", target: "payments.refund", result: "blocked" },
  { ts: "09:12:07Z", actor: "system", action: "assurance.run", target: "412 threat cases", result: "allowed" },
];

const autonomy = [
  ["L0", "observe only", "no action taken without a human"],
  ["L1", "propose", "candidates require human acceptance"],
  ["L2", "act within policy", "exceptions escalate to a human"],
  ["L3", "act and adapt", "bounded adaptation, reversible only"],
  ["L4", "bounded self-change", "restricted, heavily gated"],
  ["L5", "unrestricted", "research-grade — not implemented"],
];

function Governance() {
  return (
    <AppShell title="Governance" subtitle="Tenancy, autonomy, protected surfaces and audit integrity.">
      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Organization">
          <dl className="space-y-2">
            {[
              ["Organization", "org_fortune"],
              ["organization_type", "INTERNAL"],
              ["billing_mode", "INTERNAL"],
              ["Platform fees", "$0.00"],
              ["Provider consumption", "recorded"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-3">
                <dt className="mono-label">{k}</dt>
                <dd className="font-mono text-xs">{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>

        <Panel title="Autonomy model" className="lg:col-span-2" bodyClassName="p-0">
          <DataTable columns={["level", "operational", "notes"]} rows={autonomy} />
        </Panel>
      </div>

      <Panel title="Audit trail" className="mt-6" bodyClassName="p-0">
        <DataTable
          columns={["timestamp", "actor", "action", "target", "result"]}
          rows={audit.map((a) => [
            a.ts,
            a.actor,
            a.action,
            a.target,
            <StatusCapsule tone={a.result === "blocked" ? "blocked" : "verified"}>{a.result}</StatusCapsule>,
          ])}
        />
      </Panel>

      <Panel title="Protected surfaces" className="mt-6">
        <p className="text-sm text-muted-foreground">
          Authentication, authorization, tenant isolation, billing, financial calculation, security policy, audit
          integrity, database migration and rollback authority are never delegated to AI. Every entry above is
          append-only.
        </p>
      </Panel>
    </AppShell>
  );
}
