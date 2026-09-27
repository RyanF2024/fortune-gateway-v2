import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { AppShell } from "@/components/gateway/AppShell";
import { NoOrg, OrgPicker, ReadOnlyNote } from "@/components/gateway/OrgPicker";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast } from "@/lib/org-queries";
import { AGENT_STATUSES, AUTONOMY, btnGhost, btnPrimary, inputCls, slugify, statusTone, useCurrentOrg, type AgentStatus, type Autonomy } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/app/agents/")({
  staticData: { sitemap: false },
  validateSearch: z.object({ app: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Agents — FORTUNE//GATEWAY" },
      { name: "description", content: "Register agents with purpose, autonomy levels and contracts." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AgentsPage,
});

function AgentsPage() {
  const search = Route.useSearch();
  const qc = useQueryClient();
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const canEdit = atLeast(role, "DEVELOPER");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("live");
  const [appFilter, setAppFilter] = useState(search.app ?? "all");
  const [form, setForm] = useState({ name: "", purpose: "", app: search.app ?? "", op: "L1" as Autonomy, imp: "L1" as Autonomy });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apps = useQuery({
    queryKey: ["applications", orgId, "lite"],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("applications").select("id, name, status").eq("organization_id", orgId).neq("status", "ARCHIVED").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
  useEffect(() => {
    if (!form.app && apps.data?.[0]) setForm((f) => ({ ...f, app: apps.data![0]!.id }));
  }, [apps.data, form.app]);

  const agents = useQuery({
    queryKey: ["agents", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agents")
        .select("id, name, slug, purpose, status, operational_autonomy_level, improvement_autonomy_level, application_id, applications(name)")
        .eq("organization_id", orgId)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const rows = (agents.data ?? []).filter(
    (a) =>
      (status === "all" || (status === "live" ? a.status !== "ARCHIVED" : a.status === status)) &&
      (appFilter === "all" || a.application_id === appFilter) &&
      (!q || `${a.name} ${a.purpose}`.toLowerCase().includes(q.toLowerCase())),
  );

  async function setAgentStatus(id: string, s: AgentStatus) {
    const { error } = await supabase.from("agents").update({ status: s }).eq("id", id);
    if (error) setErr(error.message);
    qc.invalidateQueries({ queryKey: ["agents"] });
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    const n = form.name.trim();
    if (n.length < 2) return setErr("Name needs at least 2 characters.");
    if (form.purpose.trim().length < 10) return setErr("Describe the purpose in at least 10 characters.");
    if (!form.app) return setErr("Create an application first.");
    setBusy(true);
    setErr(null);
    const { data: u } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from("agents")
      .insert({
        organization_id: orgId,
        application_id: form.app,
        name: n,
        slug: slugify(n),
        purpose: form.purpose.trim(),
        operational_autonomy_level: form.op,
        improvement_autonomy_level: form.imp,
        created_by: u.user!.id,
      })
      .select("id")
      .single();
    if (!error && data) await supabase.from("agent_contracts").insert({ agent_id: data.id, organization_id: orgId });
    if (error) setErr(error.code === "23505" ? "That application already has an agent with this name." : error.message);
    else setForm((f) => ({ ...f, name: "", purpose: "" }));
    qc.invalidateQueries({ queryKey: ["agents"] });
    setBusy(false);
  }

  return (
    <AppShell live title="Agents" subtitle="Each agent has a purpose, separate operational and improvement autonomy, and a contract.">
      {!orgId ? <NoOrg loading={loading} /> : (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Panel title={`Agents (${rows.length})`} action={<OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />}>
            <div className="mb-3 flex flex-wrap gap-2">
              <input className={inputCls + " min-w-0 flex-1"} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search agents" />
              <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
                <option value="live">Not archived</option>
                <option value="all">All statuses</option>
                {AGENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select className={inputCls} value={appFilter} onChange={(e) => setAppFilter(e.target.value)} aria-label="Application filter">
                <option value="all">All applications</option>
                {(apps.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            {err && <p className="mb-2 text-sm text-blocked">{err}</p>}
            {agents.isLoading ? <p className="mono-label">loading…</p> : rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No agents match.</p>
            ) : (
              <DataTable
                columns={["agent", "application", "op / imp", "status", ""]}
                rows={rows.map((a) => [
                  <Link key="n" to="/app/agents/$id" params={{ id: a.id }} className="text-foreground hover:text-runtime">
                    {a.name}
                    <div className="line-clamp-1 max-w-xs text-muted-foreground">{a.purpose}</div>
                  </Link>,
                  a.applications?.name ?? "—",
                  `${a.operational_autonomy_level} / ${a.improvement_autonomy_level}`,
                  <StatusCapsule key="s" tone={statusTone(a.status)}>{a.status}</StatusCapsule>,
                  canEdit ? (
                    <div key="x" className="flex gap-1">
                      {a.status !== "ACTIVE" && a.status !== "ARCHIVED" && <button className={btnGhost} onClick={() => setAgentStatus(a.id, "ACTIVE")}>Activate</button>}
                      {a.status === "ACTIVE" && <button className={btnGhost} onClick={() => setAgentStatus(a.id, "PAUSED")}>Pause</button>}
                      {a.status !== "ARCHIVED" && <button className={btnGhost} onClick={() => confirm(`Archive ${a.name}?`) && setAgentStatus(a.id, "ARCHIVED")}>Archive</button>}
                    </div>
                  ) : null,
                ])}
              />
            )}
          </Panel>
          <Panel title="New agent">
            {!canEdit ? <ReadOnlyNote /> : !apps.data?.length ? (
              <p className="text-sm text-muted-foreground">Agents belong to an application. <Link to="/app/applications" className="text-runtime underline">Create an application</Link> first.</p>
            ) : (
              <form onSubmit={create} className="space-y-2">
                <select className={inputCls + " w-full"} value={form.app} onChange={(e) => setForm({ ...form, app: e.target.value })} aria-label="Application">
                  {apps.data.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <input className={inputCls + " w-full"} placeholder="Refund triage agent" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Agent name" maxLength={80} />
                <textarea className={inputCls + " w-full"} rows={3} placeholder="Purpose — what it may do and why" value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} aria-label="Purpose" maxLength={1000} />
                <div className="grid grid-cols-2 gap-2">
                  <label><span className="mono-label">operational</span>
                    <select className={inputCls + " w-full"} value={form.op} onChange={(e) => setForm({ ...form, op: e.target.value as Autonomy })}>{AUTONOMY.map((l) => <option key={l}>{l}</option>)}</select>
                  </label>
                  <label><span className="mono-label">improvement</span>
                    <select className={inputCls + " w-full"} value={form.imp} onChange={(e) => setForm({ ...form, imp: e.target.value as Autonomy })}>{AUTONOMY.map((l) => <option key={l}>{l}</option>)}</select>
                  </label>
                </div>
                <p className="font-mono text-[11px] text-muted-foreground">New agents start as DRAFT.</p>
                <button disabled={busy} className={btnPrimary + " w-full"}>Create agent</button>
              </form>
            )}
          </Panel>
        </div>
      )}
    </AppShell>
  );
}
