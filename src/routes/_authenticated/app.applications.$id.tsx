import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast, myOrgsQuery } from "@/lib/org-queries";
import { APP_ENVS, btnGhost, btnPrimary, inputCls, statusTone, type AppEnv, type AppStatus } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/app/applications/$id")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Application — FORTUNE//GATEWAY" },
      { name: "description", content: "Application detail: environment, status, agents, models and providers." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AppDetail,
});

function AppDetail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const orgs = useQuery(myOrgsQuery);
  const app = useQuery({
    queryKey: ["application", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("applications")
        .select("*, agents(id, name, status, operational_autonomy_level, improvement_autonomy_level)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const counts = useQuery({
    queryKey: ["org-counts", app.data?.organization_id],
    enabled: !!app.data,
    queryFn: async () => {
      const org = app.data!.organization_id;
      const [m, p] = await Promise.all([
        supabase.from("models").select("id", { count: "exact", head: true }).eq("organization_id", org),
        supabase.from("providers").select("id", { count: "exact", head: true }).eq("organisation_id", org),
      ]);
      return { models: m.count ?? 0, providers: p.count ?? 0 };
    },
  });

  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [env, setEnv] = useState<AppEnv>("DEVELOPMENT");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  useEffect(() => {
    if (app.data) {
      setName(app.data.name);
      setDesc(app.data.description ?? "");
      setEnv(app.data.environment);
    }
  }, [app.data]);

  const role = orgs.data?.find((o) => o.id === app.data?.organization_id)?.role;
  const canEdit = atLeast(role, "DEVELOPER");

  async function update(patch: { name?: string; description?: string | null; environment?: AppEnv; status?: AppStatus }) {
    setMsg(null);
    const { error } = await supabase.from("applications").update(patch).eq("id", id);
    setMsg(error ? { ok: false, t: error.message } : { ok: true, t: "Saved." });
    qc.invalidateQueries({ queryKey: ["application", id] });
    qc.invalidateQueries({ queryKey: ["applications"] });
  }

  if (app.isLoading) return <AppShell live title="Application"><p className="mono-label">loading…</p></AppShell>;
  if (!app.data)
    return (
      <AppShell live title="Application">
        <p className="text-sm text-muted-foreground">Not found, or you don't have access. <Link to="/app/applications" className="text-runtime underline">Back to applications</Link></p>
      </AppShell>
    );
  const a = app.data;

  return (
    <AppShell live title={a.name} subtitle={a.description ?? "Application"}>
      <Link to="/app/applications" className="mono-label hover:text-foreground">← applications</Link>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="environment" value={a.environment} />
        <Metric label="status" value={a.status} tone={statusTone(a.status)} />
        <Metric label="agents" value={String(a.agents.length)} note={`${counts.data?.models ?? "–"} models · ${counts.data?.providers ?? "–"} providers in org`} />
        <Metric label="runtime" value="FOUNDATION READY" tone="attention" note="live traffic arrives in phase 2" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Agents" action={<Link to="/app/agents" search={{ app: a.id }} className="mono-label hover:text-foreground">add agent →</Link>}>
          {a.agents.length === 0 ? <p className="text-sm text-muted-foreground">No agents yet.</p> : (
            <DataTable
              columns={["agent", "operational", "improvement", "status"]}
              rows={a.agents.map((g) => [
                <Link key="n" to="/app/agents/$id" params={{ id: g.id }} className="text-foreground hover:text-runtime">{g.name}</Link>,
                g.operational_autonomy_level,
                g.improvement_autonomy_level,
                <StatusCapsule key="s" tone={statusTone(g.status)}>{g.status}</StatusCapsule>,
              ])}
            />
          )}
        </Panel>

        <Panel title="Settings">
          <div className="space-y-2">
            <input className={inputCls + " w-full"} value={name} disabled={!canEdit} onChange={(e) => setName(e.target.value)} aria-label="Name" maxLength={80} />
            <textarea className={inputCls + " w-full"} rows={3} value={desc} disabled={!canEdit} onChange={(e) => setDesc(e.target.value)} aria-label="Description" maxLength={500} />
            <select className={inputCls + " w-full"} value={env} disabled={!canEdit} onChange={(e) => setEnv(e.target.value as AppEnv)} aria-label="Environment">
              {APP_ENVS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            {msg && <p className={`text-sm ${msg.ok ? "text-verified" : "text-blocked"}`}>{msg.t}</p>}
            {canEdit && (
              <div className="flex flex-wrap gap-2 pt-1">
                <button className={btnPrimary} disabled={name.trim().length < 2} onClick={() => update({ name: name.trim(), description: desc.trim() || null, environment: env })}>Save</button>
                {a.status === "ACTIVE" && <button className={btnGhost} onClick={() => update({ status: "PAUSED" })}>Pause</button>}
                {a.status !== "ACTIVE" && <button className={btnGhost} onClick={() => update({ status: "ACTIVE" })}>{a.status === "ARCHIVED" ? "Restore" : "Resume"}</button>}
                {a.status !== "ARCHIVED" && <button className={btnGhost} onClick={() => confirm("Archive this application?") && update({ status: "ARCHIVED" })}>Archive</button>}
              </div>
            )}
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}
