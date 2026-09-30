import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { NoOrg } from "@/components/gateway/OrgPicker";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrg } from "@/lib/registry";
import { fmtUsd } from "@/lib/runtime-queries";

export const Route = createFileRoute("/_authenticated/app/playbooks/agents")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Playbooks by agent — FORTUNE//GATEWAY" },
      { name: "description", content: "See which playbooks apply to each agent and how their runs went." },
      { property: "og:title", content: "Playbooks by agent — FORTUNE//GATEWAY" },
      { property: "og:description", content: "See which playbooks apply to each agent and how their runs went." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ByAgent,
});

function ByAgent() {
  const { orgId, loading } = useCurrentOrg();
  const q = useQuery({
    queryKey: ["playbook-agent-map", orgId], enabled: !!orgId,
    queryFn: async () => {
      const [a, l, p, r] = await Promise.all([
        supabase.from("agents").select("id, name, status").eq("organization_id", orgId!).order("name"),
        supabase.from("playbook_agents").select("agent_id, playbook_id").eq("organization_id", orgId!),
        supabase.from("playbooks").select("id, name, status").eq("organization_id", orgId!),
        supabase.from("playbook_runs").select("agent_id, playbook_id, status, cost, created_at").eq("organization_id", orgId!).not("agent_id", "is", null).order("created_at", { ascending: false }).limit(1000),
      ]);
      return { agents: a.data ?? [], links: l.data ?? [], playbooks: p.data ?? [], runs: r.data ?? [] };
    },
  });
  if (!loading && !orgId) return <AppShell title="Playbooks by agent" live><NoOrg loading={loading} /></AppShell>;
  const d = q.data;

  return (
    <AppShell title="Playbooks by agent" subtitle="Which playbooks apply to each agent. Link them from a playbook's overview." live>
      <Link to="/app/playbooks" className="mono-label hover:text-foreground">← playbooks</Link>
      <div className="mt-4 space-y-4">
        {!d ? <p className="text-sm text-muted-foreground">Loading…</p> : d.agents.length === 0 ? <p className="text-sm text-muted-foreground">No agents yet.</p> : d.agents.map((a) => {
          const pbs = d.links.filter((l) => l.agent_id === a.id).map((l) => d.playbooks.find((p) => p.id === l.playbook_id)).filter(Boolean) as { id: string; name: string; status: string }[];
          return (
            <Panel key={a.id} title={a.name}>
              {pbs.length === 0 ? <p className="text-sm text-muted-foreground">No playbooks apply to this agent.</p> : (
                <ul className="divide-y divide-border">
                  {pbs.map((p) => {
                    const runs = d.runs.filter((r) => r.agent_id === a.id && r.playbook_id === p.id);
                    return (
                      <li key={p.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                        <Link to="/app/playbooks/$id" params={{ id: p.id }} className="text-runtime hover:underline">{p.name}</Link>
                        <StatusCapsule tone={p.status === "PUBLISHED" ? "verified" : "runtime"}>{p.status.toLowerCase()}</StatusCapsule>
                        <span className="ml-auto text-muted-foreground">{runs.length} runs · {fmtUsd(runs.reduce((s, r) => s + Number(r.cost), 0))}{runs[0] ? ` · last ${new Date(runs[0].created_at).toLocaleDateString()}` : ""}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          );
        })}
      </div>
    </AppShell>
  );
}
