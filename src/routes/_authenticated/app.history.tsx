import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrg } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/app/history")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Work history — FORTUNE//GATEWAY" },
      { name: "description", content: "Every objective you've planned and run, ready to reopen, edit and run again." },
      { property: "og:title", content: "Work history — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Saved objectives, plans and results." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: History,
});

const tone = (s: string) => (s === "COMPLETED" ? "verified" : s === "FAILED" ? "blocked" : s === "RUNNING" ? "runtime" : "attention") as "verified" | "blocked" | "runtime" | "attention";

function History() {
  const { orgId } = useCurrentOrg();
  const q = useQuery({
    queryKey: ["work-history", orgId],
    enabled: !!orgId,
    queryFn: async () => (await supabase.from("work_objectives").select("id, objective, status, plan, last_result, updated_at").eq("organization_id", orgId!).order("updated_at", { ascending: false }).limit(100)).data ?? [],
  });
  const rows = q.data ?? [];
  return (
    <AppShell title="History" subtitle="Work you've planned and run. Reopen anything to edit and run it again." live>
      <Panel title="Objectives" bodyClassName="p-0 sm:p-0">
        {q.isLoading ? <p className="p-4 text-sm text-muted-foreground">Loading…</p> : rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Nothing yet. <Link to="/app" className="text-runtime underline">Plan your first piece of work</Link>.</p>
        ) : (
          <DataTable
            columns={["objective", "steps", "last cost", "status", "updated", ""]}
            rows={rows.map((r) => [
              <span key="o" className="line-clamp-2">{r.objective}</span>,
              String((r.plan as unknown[])?.length ?? 0),
              r.last_result ? `$${Number((r.last_result as { cost_usd?: number }).cost_usd ?? 0).toFixed(4)}` : "—",
              <StatusCapsule key="s" tone={tone(r.status)}>{r.status.toLowerCase()}</StatusCapsule>,
              new Date(r.updated_at).toLocaleString(),
              <Link key="l" to="/app" search={{ objective: r.id }} className="text-runtime hover:underline">reopen →</Link>,
            ])}
          />
        )}
      </Panel>
      <p className="mt-3 text-xs text-muted-foreground">Every run here also shows up in Runs and Cost & waste, and is billed the same way.</p>
    </AppShell>
  );
}
