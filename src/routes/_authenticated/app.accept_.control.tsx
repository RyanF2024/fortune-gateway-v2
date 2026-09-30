import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { NoOrg } from "@/components/gateway/OrgPicker";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrg } from "@/lib/registry";
import { atLeast } from "@/lib/org-queries";
import { buildAcceptControl } from "@/lib/accept/control";

export const Route = createFileRoute("/_authenticated/app/accept_/control")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Acceptance control room — FORTUNE//GATEWAY" },
      { name: "description", content: "Per-agent change requests, go-live permissions and automatic limits in one view." },
      { property: "og:title", content: "Acceptance control room — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Per-agent change requests, go-live permissions and automatic limits in one view." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AcceptControl,
});

type Lim = { agent_id: string; max_traffic_percent: number; allowed_modes: string[]; max_permits_per_day: number; frozen: boolean };
const MODES = ["SHADOW", "CANARY", "FULL"];
const inputCls = "rounded-sm border border-border bg-obsidian px-2 py-1 font-mono text-xs";

function AcceptControl() {
  const { orgId, role, loading } = useCurrentOrg();
  const qc = useQueryClient();
  const isAdmin = atLeast(role, "ADMIN");
  const q = useQuery({
    queryKey: ["accept-control", orgId], enabled: !!orgId, refetchInterval: 15000,
    queryFn: async () => {
      const [a, r, p, l, pr] = await Promise.all([
        supabase.from("agents").select("id, name, active_version_id").eq("organization_id", orgId!).order("name"),
        supabase.from("accept_requests").select("id, agent_id, version_id, status, deployment_mode, requested_traffic_percent, risk_class, change_class, created_at").eq("organization_id", orgId!).order("created_at", { ascending: false }).limit(500),
        supabase.from("accept_permits").select("id, agent_id, version_id, request_id, deployment_mode, max_traffic_percent, issued_at, expires_at, used_at, used_for, revoked_at").eq("organization_id", orgId!).order("issued_at", { ascending: false }).limit(500),
        supabase.from("accept_agent_limits").select("agent_id, max_traffic_percent, allowed_modes, max_permits_per_day, frozen").eq("organization_id", orgId!),
        supabase.from("playbook_runs").select("id, agent_id, playbook_id, status, cost, evaluation_summary, created_at").eq("organization_id", orgId!).not("agent_id", "is", null).order("created_at", { ascending: false }).limit(1000),
      ]);
      return { limits: (l.data ?? []) as Lim[], view: buildAcceptControl({ agents: a.data ?? [], requests: r.data ?? [], permits: p.data ?? [], limits: (l.data ?? []) as Lim[], playbookRuns: pr.data ?? [] }) };
    },
  });
  const [edit, setEdit] = useState<(Lim & { name: string }) | null>(null);

  const save = async (v: Lim, confirmFreeze = false) => {
    if (confirmFreeze && !confirm("Freeze this agent? All open go-live permissions are withdrawn and new-version traffic stops at once.")) return;
    const { error } = await supabase.from("accept_agent_limits").upsert({ organization_id: orgId!, ...v }, { onConflict: "agent_id" });
    if (error) return void toast.error(error.message);
    toast.success(v.frozen ? "Agent frozen" : "Limits saved");
    setEdit(null);
    qc.invalidateQueries({ queryKey: ["accept-control", orgId] });
  };

  if (!loading && !orgId) return <AppShell title="Acceptance control room" live><NoOrg loading={loading} /></AppShell>;
  const v = q.data?.view;
  const lim = (id: string): Lim => q.data?.limits.find((l) => l.agent_id === id) ?? { agent_id: id, max_traffic_percent: 100, allowed_modes: MODES, max_permits_per_day: 10, frozen: false };

  return (
    <AppShell title="Acceptance control room" subtitle="What each agent is allowed to ship, what's waiting, and why each live version is live." live>
      <Link to="/app/accept" className="mono-label hover:text-foreground">← change requests</Link>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="open requests" value={String(v?.totals.open_requests ?? 0)} />
        <Metric label="waiting for a person" value={String(v?.totals.awaiting_people ?? 0)} tone="improve" />
        <Metric label="valid permissions" value={String(v?.totals.valid_permits ?? 0)} tone="verified" />
        <Metric label="frozen agents" value={String(v?.totals.frozen_agents ?? 0)} tone="inference" />
      </div>

      <Panel title="Agents" className="mt-6" bodyClassName="p-0 sm:p-0">
        {!v?.agents.length ? <p className="p-4 text-sm text-muted-foreground">No agents yet.</p> : (
          <DataTable
            columns={["agent", "live version", "open", "valid permits", "last 24h", "playbook runs", "limits", ""]}
            rows={v.agents.map((a) => [
              a.name,
              a.live_version_id ? <Link key="w" to="/app/accept/live/$agentId" params={{ agentId: a.agent_id }} className="text-runtime hover:underline">why is this live? →</Link> : "none",
              a.awaiting_people ? `${a.open_requests} (${a.awaiting_people} need a person)` : String(a.open_requests),
              String(a.valid_permits),
              `${a.permits_last_24h}${a.limits ? ` / ${a.limits.max_permits_per_day}` : ""}`,
              a.playbook_runs.total ? (
                <span key="pb" className="flex flex-col">
                  <span>{a.playbook_runs.total} run{a.playbook_runs.total === 1 ? "" : "s"}{a.playbook_runs.checked ? ` · ${a.playbook_runs.passed_checks}/${a.playbook_runs.checked} passed` : ""}{a.playbook_runs.failed ? ` · ${a.playbook_runs.failed} failed` : ""}</span>
                  {a.playbook_runs.latest ? <Link to="/app/playbooks/$id" params={{ id: a.playbook_runs.latest.playbook_id }} search={{ tab: "runs" }} className="text-xs text-runtime hover:underline">last {new Date(a.playbook_runs.latest.at).toLocaleString()} · {a.playbook_runs.latest.status.toLowerCase()} →</Link> : null}
                </span>
              ) : "none",
              a.frozen ? <StatusCapsule key="f" tone="blocked">frozen</StatusCapsule> : a.limits ? `≤${a.limits.max_traffic_percent}% · ${a.limits.allowed_modes.join("/").toLowerCase()}` : "default",
              isAdmin ? (
                <span key="b" className="flex gap-3">
                  <button className="mono-label hover:text-foreground" onClick={() => setEdit({ ...lim(a.agent_id), name: a.name })}>limits</button>
                  <button className="mono-label text-blocked hover:underline" onClick={() => save({ ...lim(a.agent_id), frozen: !a.frozen }, !a.frozen)}>{a.frozen ? "unfreeze" : "freeze"}</button>
                </span>
              ) : "",
            ])}
          />
        )}
      </Panel>

      {edit ? (
        <Panel title={`Automatic limits — ${edit.name}`} className="mt-6">
          <div className="flex flex-wrap items-end gap-4">
            <label className="mono-label">max traffic %<br /><input type="number" min={0} max={100} className={inputCls} value={edit.max_traffic_percent} onChange={(e) => setEdit({ ...edit, max_traffic_percent: Number(e.target.value) })} /></label>
            <label className="mono-label">permissions per 24h<br /><input type="number" min={0} className={inputCls} value={edit.max_permits_per_day} onChange={(e) => setEdit({ ...edit, max_permits_per_day: Number(e.target.value) })} /></label>
            <div className="mono-label">allowed modes<br />
              {MODES.map((m) => (
                <label key={m} className="mr-3 normal-case"><input type="checkbox" checked={edit.allowed_modes.includes(m)} onChange={(e) => setEdit({ ...edit, allowed_modes: e.target.checked ? [...edit.allowed_modes, m] : edit.allowed_modes.filter((x) => x !== m) })} /> {m.toLowerCase()}</label>
              ))}
            </div>
            <button className="rounded-sm bg-runtime px-3 py-1.5 font-mono text-[11px] uppercase text-primary-foreground" onClick={() => save(edit)}>save</button>
            <button className="mono-label" onClick={() => setEdit(null)}>cancel</button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Limits are checked when a request is evaluated and again by the database when a permission is issued. Traffic above the limit is capped.</p>
        </Panel>
      ) : null}
    </AppShell>
  );
}
