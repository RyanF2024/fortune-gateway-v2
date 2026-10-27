import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { auditQuery } from "@/lib/org-queries";
import { useCurrentOrg } from "@/lib/registry";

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

const auditLiveQuery = (orgId: string) => ({
  ...auditQuery(orgId),
  refetchInterval: 15_000,
});

const autonomy = [
  ["L0", "observe only", "no action taken without a human"],
  ["L1", "propose", "candidates require human acceptance"],
  ["L2", "act within policy", "exceptions escalate to a human"],
  ["L3", "act and adapt", "bounded adaptation, reversible only"],
  ["L4", "bounded self-change", "restricted, heavily gated"],
  ["L5", "unrestricted", "research-grade — not implemented"],
];

function Governance() {
  const { orgId } = useCurrentOrg();
  const events = useQuery(auditLiveQuery(orgId ?? "all"));

  return (
    <AppShell live title="Governance" subtitle="Tenancy, autonomy, protected surfaces and audit integrity.">
      <div className="mb-6 flex flex-wrap gap-4 text-sm">
        <Link to="/app/governance/overview" className="underline underline-offset-4">Governance overview →</Link>
        <Link to="/app/governance/permitted-runs" className="underline underline-offset-4">Runs under an ACCEPT permit →</Link>
      </div>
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
        {events.isLoading ? (
          <p className="mono-label p-4">loading…</p>
        ) : events.error ? (
          <p className="p-4 text-sm text-blocked">{events.error.message}</p>
        ) : !events.data?.length ? (
          <p className="p-4 text-sm text-muted-foreground">No audit events yet. Changes to members, roles and registry rows will appear here.</p>
        ) : (
          <DataTable
            columns={["timestamp", "actor", "action", "target"]}
            rows={events.data.map((e) => [
              new Date(e.created_at).toLocaleString(),
              `${e.actor_type}${e.actor_user_id ? ` · ${e.actor_user_id.slice(0, 8)}` : ""}`,
              <StatusCapsule tone={e.action.includes("removed") || e.action.includes("revoked") ? "blocked" : e.action.includes("changed") ? "attention" : "verified"}>{e.action}</StatusCapsule>,
              `${e.entity_type}${e.entity_id ? ` · ${e.entity_id.slice(0, 8)}` : ""}`,
            ])}
          />
        )}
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
