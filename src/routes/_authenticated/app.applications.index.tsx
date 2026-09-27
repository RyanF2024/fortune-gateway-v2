import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { NoOrg, OrgPicker, ReadOnlyNote } from "@/components/gateway/OrgPicker";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast } from "@/lib/org-queries";
import { APP_ENVS, APP_STATUSES, btnPrimary, inputCls, slugify, statusTone, useCurrentOrg, type AppEnv } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/app/applications/")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Applications — FORTUNE//GATEWAY" },
      { name: "description", content: "Register, search and manage the AI applications in your organisation." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AppsPage,
});

function AppsPage() {
  const qc = useQueryClient();
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const canEdit = atLeast(role, "DEVELOPER");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("live");
  const [env, setEnv] = useState<string>("all");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [newEnv, setNewEnv] = useState<AppEnv>("DEVELOPMENT");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apps = useQuery({
    queryKey: ["applications", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("applications")
        .select("id, name, slug, description, status, environment, updated_at, agents(count)")
        .eq("organization_id", orgId)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const rows = (apps.data ?? []).filter(
    (a) =>
      (status === "all" || (status === "live" ? a.status !== "ARCHIVED" : a.status === status)) &&
      (env === "all" || a.environment === env) &&
      (!q || `${a.name} ${a.slug} ${a.description ?? ""}`.toLowerCase().includes(q.toLowerCase())),
  );

  async function create(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (n.length < 2) return setErr("Name needs at least 2 characters.");
    setBusy(true);
    setErr(null);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("applications").insert({
      organization_id: orgId,
      name: n,
      slug: slugify(n),
      description: desc.trim() || null,
      environment: newEnv,
      created_by: u.user!.id,
    });
    if (error) setErr(error.code === "23505" ? "An application with that name already exists." : error.message);
    else {
      setName("");
      setDesc("");
      qc.invalidateQueries({ queryKey: ["applications"] });
    }
    setBusy(false);
  }

  return (
    <AppShell live title="Applications" subtitle="Every AI application belongs to exactly one organisation.">
      {!orgId ? <NoOrg loading={loading} /> : (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Panel title={`Applications (${rows.length})`} action={<OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />}>
            <div className="mb-3 flex flex-wrap gap-2">
              <input className={inputCls + " min-w-0 flex-1"} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search applications" />
              <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
                <option value="live">Not archived</option>
                <option value="all">All statuses</option>
                {APP_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select className={inputCls} value={env} onChange={(e) => setEnv(e.target.value)} aria-label="Environment filter">
                <option value="all">All environments</option>
                {APP_ENVS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            {apps.isLoading ? <p className="mono-label">loading…</p> : rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No applications match. {canEdit && "Create one on the right."}</p>
            ) : (
              <DataTable
                columns={["application", "environment", "agents", "status", "updated"]}
                rows={rows.map((a) => [
                  <Link key="n" to="/app/applications/$id" params={{ id: a.id }} className="text-foreground hover:text-runtime">
                    {a.name}
                    <div className="text-muted-foreground">{a.slug}</div>
                  </Link>,
                  a.environment,
                  String((a.agents as unknown as { count: number }[])?.[0]?.count ?? 0),
                  <StatusCapsule key="s" tone={statusTone(a.status)}>{a.status}</StatusCapsule>,
                  new Date(a.updated_at).toLocaleDateString(),
                ])}
              />
            )}
          </Panel>
          <Panel title="New application">
            {canEdit ? (
              <form onSubmit={create} className="space-y-2">
                <input className={inputCls + " w-full"} placeholder="Support copilot" value={name} onChange={(e) => setName(e.target.value)} aria-label="Application name" maxLength={80} />
                {name && <p className="font-mono text-[11px] text-muted-foreground">slug: {slugify(name)}</p>}
                <textarea className={inputCls + " w-full"} rows={3} placeholder="What does it do? (optional)" value={desc} onChange={(e) => setDesc(e.target.value)} aria-label="Description" maxLength={500} />
                <select className={inputCls + " w-full"} value={newEnv} onChange={(e) => setNewEnv(e.target.value as AppEnv)} aria-label="Environment">
                  {APP_ENVS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                {err && <p className="text-sm text-blocked">{err}</p>}
                <button disabled={busy} className={btnPrimary + " w-full"}>Create application</button>
              </form>
            ) : <ReadOnlyNote />}
          </Panel>
        </div>
      )}
    </AppShell>
  );
}
