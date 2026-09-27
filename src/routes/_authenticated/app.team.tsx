import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast, membersQuery, myOrgsQuery, ROLE_INFO, ROLE_ORDER, type MemberRole } from "@/lib/org-queries";

export const Route = createFileRoute("/_authenticated/app/team")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Team & roles — FORTUNE//GATEWAY" },
      { name: "description", content: "Manage organisation members and their roles." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TeamPage,
});

const input = "rounded-sm border border-border bg-void px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-primary";

function TeamPage() {
  const qc = useQueryClient();
  const orgs = useQuery(myOrgsQuery);
  const [orgId, setOrgId] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [newOrg, setNewOrg] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("DEVELOPER");
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null));
  }, []);
  useEffect(() => {
    if (!orgId && orgs.data?.[0]) setOrgId(orgs.data[0].id);
  }, [orgs.data, orgId]);

  const org = orgs.data?.find((o) => o.id === orgId);
  const members = useQuery(membersQuery(orgId));
  const canManage = atLeast(org?.role, "ADMIN");
  const isOwner = atLeast(org?.role, "ORG_OWNER");
  const grantable = ROLE_ORDER.filter((r) => r !== "PLATFORM_OWNER" && (r !== "ORG_OWNER" || isOwner));

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setErr(null);
    const { error } = await fn();
    if (error) setErr(error.message);
    await qc.invalidateQueries({ queryKey: ["orgs"] });
    setBusy(false);
    return !error;
  }

  async function createOrg(e: FormEvent) {
    e.preventDefault();
    if (!me || !newOrg.trim()) return;
    if (await run(() => supabase.from("organisations").insert({ name: newOrg.trim(), user_id: me }))) setNewOrg("");
  }

  async function addMember(e: FormEvent) {
    e.preventDefault();
    if (await run(() => supabase.rpc("add_org_member", { _org: orgId, _email: email, _role: role }))) setEmail("");
  }

  return (
    <AppShell live title="Team & roles" subtitle="Who can access each organisation, and what they can do.">
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Panel
            title="Organisation"
            action={
              <select className={input + " py-1 text-xs"} value={orgId} onChange={(e) => setOrgId(e.target.value)} aria-label="Organisation">
                {(orgs.data ?? []).map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            }
          >
            {orgs.isLoading ? <p className="mono-label">loading…</p> : !org ? (
              <p className="text-sm text-muted-foreground">You're not in any organisation yet. Create one on the right.</p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-medium">{org.name}</span>
                <StatusCapsule tone={org.organization_type === "INTERNAL" ? "attention" : "runtime"}>{org.organization_type}</StatusCapsule>
                <StatusCapsule tone="runtime">plan {org.plan}</StatusCapsule>
                <StatusCapsule tone="runtime">billing {org.billing_mode}</StatusCapsule>
                <StatusCapsule tone="verified">platform fee {(Number(org.platform_fee_rate) * 100).toFixed(0)}%</StatusCapsule>
                <StatusCapsule tone={org.status === "ACTIVE" ? "verified" : "blocked"}>{org.status}</StatusCapsule>
                <span className="mono-label ml-auto">your role · {org.role}</span>
              </div>
            )}
          </Panel>

          {org && (
            <Panel title={`Members (${members.data?.length ?? 0})`}>
              {err && <p className="mb-3 text-sm text-blocked">{err}</p>}
              <DataTable
                columns={["member", "role", "since", ""]}
                rows={(members.data ?? []).map((m) => {
                  const locked = m.role === "PLATFORM_OWNER" || !canManage || (m.role === "ORG_OWNER" && !isOwner);
                  return [
                    <div key="n">
                      <div className="text-foreground">{m.display_name || m.email}</div>
                      {m.display_name && <div className="text-muted-foreground">{m.email}</div>}
                    </div>,
                    locked ? (
                      <StatusCapsule key="r" tone={m.role === "PLATFORM_OWNER" ? "attention" : "runtime"}>{m.role}</StatusCapsule>
                    ) : (
                      <select
                        key="r"
                        disabled={busy}
                        className={input + " py-1 text-xs"}
                        value={m.role}
                        aria-label={`Role for ${m.email}`}
                        onChange={(e) => run(() => supabase.rpc("set_member_role", { _member: m.id, _role: e.target.value as MemberRole }))}
                      >
                        {grantable.map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    ),
                    new Date(m.created_at).toLocaleDateString(),
                    (!locked || m.user_id === me) && m.role !== "PLATFORM_OWNER" ? (
                      <button
                        key="x"
                        disabled={busy}
                        onClick={() => confirm(m.user_id === me ? "Leave this organisation?" : `Remove ${m.email}?`) && run(() => supabase.rpc("remove_org_member", { _member: m.id }))}
                        className="text-xs text-muted-foreground hover:text-blocked"
                      >
                        {m.user_id === me ? "Leave" : "Remove"}
                      </button>
                    ) : null,
                  ];
                })}
              />
              {canManage && (
                <form onSubmit={addMember} className="mt-4 flex flex-wrap gap-2">
                  <input className={input + " min-w-0 flex-1"} type="email" required placeholder="teammate@company.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Member email" />
                  <select className={input} value={role} onChange={(e) => setRole(e.target.value as MemberRole)} aria-label="New member role">
                    {grantable.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                  <button disabled={busy} className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">Add member</button>
                  <p className="w-full font-mono text-[11px] text-muted-foreground">They need to have signed up already.</p>
                </form>
              )}
            </Panel>
          )}
        </div>

        <div className="space-y-4">
          <Panel title="New organisation">
            <form onSubmit={createOrg} className="space-y-2">
              <input className={input + " w-full"} required placeholder="Acme AI" value={newOrg} onChange={(e) => setNewOrg(e.target.value)} aria-label="Organisation name" />
              <button disabled={busy} className="w-full rounded-sm border border-border px-4 py-2 text-sm text-foreground hover:border-primary disabled:opacity-50">Create — you become owner</button>
            </form>
          </Panel>
          <Panel title="Roles">
            <ul className="space-y-2">
              {ROLE_ORDER.map((r) => (
                <li key={r}>
                  <div className="font-mono text-[11px] text-foreground">{r}</div>
                  <div className="text-xs text-muted-foreground">{ROLE_INFO[r]}</div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
