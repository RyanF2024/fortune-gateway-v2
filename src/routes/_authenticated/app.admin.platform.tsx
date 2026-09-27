import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/app/admin/platform")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Platform overview — FORTUNE//GATEWAY Admin" },
      { name: "description", content: "Platform-wide counts of organisations, users, applications, agents, providers, models and plans." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PlatformPage,
});

function PlatformPage() {
  const counts = useQuery({
    queryKey: ["admin", "platform-counts"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_platform_counts");
      if (error) throw error;
      return data as Record<string, number>;
    },
  });
  const orgs = useQuery({
    queryKey: ["admin", "orgs"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_organisations");
      if (error) throw error;
      return data ?? [];
    },
  });
  const c = counts.data ?? {};
  const tiles: [string, string][] = [
    ["organizations", "Organisations"], ["users", "Users"], ["applications", "Applications"], ["agents", "Agents"],
    ["providers", "Providers"], ["models", "Models"], ["plans", "Plans"], ["api_keys", "Active API keys"],
  ];

  return (
    <div className="space-y-4">
      {counts.error && <p className="text-sm text-blocked">{(counts.error as Error).message}</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(([k, label]) => (
          <Metric key={k} label={label} value={counts.isLoading ? "…" : String(c[k] ?? 0)} />
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="System status">
          <div className="flex items-center gap-2">
            <StatusCapsule tone={counts.error ? "blocked" : "verified"}>{counts.error ? "database unreachable" : "database reachable"}</StatusCapsule>
            <StatusCapsule tone="runtime">runtime — phase 2</StatusCapsule>
          </div>
        </Panel>
        <Panel title="Audit">
          <p className="font-mono text-sm">{c['audit_events'] ?? 0} events total · {c['audit_24h'] ?? 0} in the last 24h</p>
        </Panel>
      </div>
      <Panel title="Organisations">
        <p className="mb-3 text-xs text-muted-foreground">Read-only in Phase 1. Destructive actions need later governance work.</p>
        {orgs.isLoading ? <p className="mono-label">loading…</p> : (
          <DataTable
            columns={["organisation", "type", "plan", "billing", "members", "apps", "agents", "status", "created"]}
            rows={(orgs.data ?? []).map((o) => [
              o.name, o.organization_type, o.plan, o.billing_mode, String(o.member_count), String(o.application_count),
              String(o.agent_count), o.status, new Date(o.created_at).toLocaleDateString(),
            ])}
          />
        )}
      </Panel>
    </div>
  );
}
