import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { pageMeta } from "@/lib/seo";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrg } from "@/lib/registry";
import { atLeast } from "@/lib/org-queries";
import { slugify } from "@/lib/playbooks/types";
import { TEMPLATES, type PbTemplate } from "@/lib/playbooks/templates";
import { fmtUsd } from "@/lib/runtime-queries";

export const Route = createFileRoute("/_authenticated/app/playbooks/agents_/$agentId")({
  staticData: { sitemap: false },
  head: () => ({
    meta: pageMeta({ title: "Agent playbooks — FORTUNE//GATEWAY", description: "The playbooks, templates, roles and runs that belong to one agent.", noindex: true }),
  }),
  component: AgentPlaybooks,
});

const role = (r: string) => r.toLowerCase().replace("_", " ");

function AgentPlaybooks() {
  const { agentId } = Route.useParams();
  const { role: myRole } = useCurrentOrg();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const canDev = atLeast(myRole, "DEVELOPER");
  const q = useQuery({
    queryKey: ["agent-playbooks", agentId],
    queryFn: async () => {
      const [a, l, r] = await Promise.all([
        supabase.from("agents").select("id, name, organization_id").eq("id", agentId).maybeSingle(),
        supabase.from("playbook_agents").select("playbook_id, playbooks(id, name, status, template_key, run_min_role, edit_min_role, publish_min_role)").eq("agent_id", agentId),
        supabase.from("playbook_runs").select("id, playbook_id, status, cost, evaluation_summary, created_at").eq("agent_id", agentId).order("created_at", { ascending: false }).limit(200),
      ]);
      const pbs = (l.data ?? []).map((x: any) => x.playbooks).filter(Boolean) as { id: string; name: string; status: string; template_key: string | null; run_min_role: string; edit_min_role: string; publish_min_role: string }[];
      return { agent: a.data, pbs, runs: r.data ?? [] };
    },
  });
  const d = q.data;
  if (q.isLoading) return <AppShell title="Agent playbooks" live><p className="text-sm text-muted-foreground">Loading…</p></AppShell>;
  if (!d?.agent) return <AppShell title="Agent playbooks" live><p className="text-sm text-muted-foreground">Agent not found. <Link to="/app/playbooks/agents" className="text-runtime">All agents →</Link></p></AppShell>;
  const agent = d.agent;
  const own = TEMPLATES.filter((t) => d.pbs.some((p) => p.template_key === t.key));
  const others = TEMPLATES.filter((t) => !own.includes(t));
  const name = (id: string) => d.pbs.find((p) => p.id === id)?.name ?? "—";
  const checked = d.runs.filter((r) => (r.evaluation_summary as any)?.total > 0);

  const useTemplate = async (t: PbTemplate) => {
    setBusy(t.key);
    try {
      const { data: u } = await supabase.auth.getUser();
      const org = agent.organization_id;
      const { data: pb, error } = await supabase.from("playbooks").insert({ organization_id: org, name: `${t.name} — ${agent.name}`.slice(0, 120), slug: `${slugify(t.name)}-${Math.random().toString(36).slice(2, 6)}`, purpose: t.purpose, category: t.category, template_key: t.key, created_by: u.user!.id }).select("id").single();
      if (error) throw error;
      const { error: e2 } = await supabase.from("playbook_versions").insert({ organization_id: org, playbook_id: pb.id, version_number: 1, purpose: t.purpose, configuration: t.build() as never, change_note: `From template: ${t.name}`, created_by: u.user!.id });
      if (e2) throw e2;
      const { error: e3 } = await supabase.from("playbook_agents").insert({ organization_id: org, playbook_id: pb.id, agent_id: agent.id });
      if (e3) throw e3;
      qc.invalidateQueries({ queryKey: ["agent-playbooks", agentId] });
      toast.success(`Draft created for ${agent.name} — review and publish it`);
      nav({ to: "/app/playbooks/$id", params: { id: pb.id }, search: { tab: "edit" } });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  return (
    <AppShell title={`${agent.name} · playbooks`} subtitle="Only the playbooks, templates, roles and runs that belong to this agent." live>
      <div className="flex gap-4"><Link to="/app/playbooks/agents" className="mono-label hover:text-foreground">← all agents</Link><Link to="/app/accept/control" className="mono-label hover:text-foreground">control room →</Link></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="playbooks" value={String(d.pbs.length)} />
        <Metric label="runs" value={String(d.runs.length)} note={`${d.runs.filter((r) => r.status === "FAILED").length} failed`} />
        <Metric label="passed checks" value={checked.length ? `${Math.round((checked.filter((r) => (r.evaluation_summary as any).passed).length / checked.length) * 100)}%` : "—"} tone="verified" />
        <Metric label="total cost" value={fmtUsd(d.runs.reduce((s, r) => s + Number(r.cost), 0))} tone="improve" />
      </div>

      <Panel title="Playbooks and roles" className="mt-6" bodyClassName="p-0 sm:p-0">
        {!d.pbs.length ? <p className="p-4 text-sm text-muted-foreground">No playbooks belong to this agent yet. Start from a template below.</p> : (
          <DataTable columns={["playbook", "status", "template", "who can run", "who can edit", "who can publish"]}
            rows={d.pbs.map((p) => [
              <Link key="n" to="/app/playbooks/$id" params={{ id: p.id }} className="text-runtime hover:underline">{p.name}</Link>,
              <StatusCapsule key="s" tone={p.status === "PUBLISHED" ? "verified" : p.status === "ARCHIVED" ? "blocked" : "attention"}>{p.status.toLowerCase()}</StatusCapsule>,
              TEMPLATES.find((t) => t.key === p.template_key)?.name ?? "custom",
              `${role(p.run_min_role === "VIEWER" ? "OPERATOR" : p.run_min_role)}+`, `${role(p.edit_min_role)}+`, `${role(p.publish_min_role)}+`,
            ])} />
        )}
      </Panel>

      <Panel title="This agent's templates" className="mt-6">
        {!own.length ? <p className="text-sm text-muted-foreground">None yet.</p> : (
          <ul className="space-y-1 text-sm">{own.map((t) => <li key={t.key}>{t.name} <span className="text-muted-foreground">· {t.category}</span></li>)}</ul>
        )}
        {canDev && others.length ? (
          <div className="mt-4">
            <p className="mono-label">add a template to this agent</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {others.map((t) => <button key={t.key} disabled={busy === t.key} className="rounded-sm border border-border px-3 py-1.5 font-mono text-[11px] uppercase hover:bg-graphite disabled:opacity-50" onClick={() => useTemplate(t)}>{busy === t.key ? "creating…" : t.name}</button>)}
            </div>
          </div>
        ) : null}
      </Panel>

      <Panel title="Runs for this agent" className="mt-6" bodyClassName="p-0 sm:p-0">
        {!d.runs.length ? <p className="p-4 text-sm text-muted-foreground">No runs yet. Choose this agent when running one of its playbooks.</p> : (
          <DataTable columns={["when", "playbook", "status", "checks", "cost"]}
            rows={d.runs.map((r) => {
              const e = r.evaluation_summary as any;
              return [new Date(r.created_at).toLocaleString(),
                <Link key="p" to="/app/playbooks/$id" params={{ id: r.playbook_id }} search={{ tab: "runs" }} className="text-runtime hover:underline">{name(r.playbook_id)}</Link>,
                <StatusCapsule key="s" tone={r.status === "COMPLETED" ? "verified" : r.status === "FAILED" ? "blocked" : "runtime"}>{r.status.toLowerCase()}</StatusCapsule>,
                e?.total ? `${e.passed ? "passed" : "failed"} (${e.total})` : "—", fmtUsd(Number(r.cost))];
            })} />
        )}
      </Panel>
    </AppShell>
  );
}
