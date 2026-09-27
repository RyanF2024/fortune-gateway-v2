import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { DataTable, Panel } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast, ROLE_ORDER } from "@/lib/org-queries";
import { planByCode } from "@/lib/plans";
import { APP_ENVS, btnPrimary, inputCls, slugify, useCurrentOrg } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/app/settings")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Organisation settings — FORTUNE//GATEWAY" },
      { name: "description", content: "Organisation profile, members, roles, environments, billing, API keys and audit in one place." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsPage,
});

const ROLE_INFO: Record<string, string> = {
  PLATFORM_OWNER: "Runs the platform. Internal organisation only.",
  ORG_OWNER: "Full control, including other owners.",
  ADMIN: "Manage members, providers, keys and production.",
  DEVELOPER: "Create and change applications, agents, models and non-production keys.",
  OPERATOR: "Run and rerun deployments.",
  VIEWER: "Read-only.",
};

function SettingsPage() {
  const qc = useQueryClient();
  const { orgs, loading, orgId, setOrgId, org, role } = useCurrentOrg();
  const isAdmin = atLeast(role, "ADMIN");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => { setName(org?.name ?? ""); setSlug(org?.slug ?? ""); }, [org?.id, org?.name, org?.slug]);

  const stats = useQuery({
    queryKey: ["org-settings", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const [m, apps, keys, audit] = await Promise.all([
        supabase.from("organization_members").select("role").eq("organization_id", orgId),
        supabase.from("applications").select("environment").eq("organization_id", orgId).neq("status", "ARCHIVED"),
        atLeast(role, "DEVELOPER")
          ? supabase.from("api_keys").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "ACTIVE")
          : Promise.resolve({ count: null }),
        supabase.from("audit_events").select("id, action, created_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(5),
      ]);
      return { members: m.data ?? [], apps: apps.data ?? [], keys: keys.count, audit: audit.data ?? [] };
    },
  });

  async function save() {
    if (name.trim().length < 2) return setMsg("Name needs at least 2 characters.");
    const { error } = await supabase.from("organisations").update({ name: name.trim(), slug: slugify(slug || name) }).eq("id", orgId);
    setMsg(error ? error.message : "Saved.");
    qc.invalidateQueries({ queryKey: ["orgs"] });
  }

  const s = stats.data;
  const count = (r: string) => s?.members.filter((m) => m.role === r).length ?? 0;

  return (
    <AppShell live title="Organisation settings" subtitle="Everything about this organisation in one place.">
      {!orgId ? <NoOrg loading={loading} /> : (
        <div className="space-y-4">
          <div className="flex justify-end"><OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} /></div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Organisation profile">
              <div className="space-y-3">
                <label className="block"><span className="mono-label">name</span>
                  <input className={inputCls + " w-full"} value={name} disabled={!isAdmin} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
                <label className="block"><span className="mono-label">slug</span>
                  <input className={inputCls + " w-full"} value={slug} disabled={!isAdmin} maxLength={60} onChange={(e) => setSlug(e.target.value)} /></label>
                <p className="font-mono text-[11px] text-muted-foreground">Type {org?.organization_type} · status {org?.status}. Type, plan and status are set by the platform.</p>
                {isAdmin ? <button onClick={save} className={btnPrimary}>Save</button> : <p className="text-xs text-muted-foreground">Admins can edit the profile.</p>}
                {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
              </div>
            </Panel>
            <Panel title="Members" action={<Link to="/app/team" className="font-mono text-[11px] uppercase text-runtime">Manage →</Link>}>
              <p className="font-mono text-2xl">{s?.members.length ?? "…"}</p>
              <p className="text-xs text-muted-foreground">people in this organisation</p>
            </Panel>
          </div>
          <Panel title="Roles">
            <DataTable columns={["role", "people", "can"]} rows={ROLE_ORDER.slice().reverse().map((r) => [r, String(count(r)), ROLE_INFO[r] ?? ""])} />
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Environments">
              <DataTable columns={["environment", "applications"]} rows={APP_ENVS.map((e) => [e, String(s?.apps.filter((a) => a.environment === e).length ?? 0)])} />
              <p className="mt-2 text-xs text-muted-foreground">Keys and applications stay in one environment — development never silently becomes production.</p>
            </Panel>
            <Panel title="Billing" action={<Link to="/app/billing" className="font-mono text-[11px] uppercase text-runtime">Open →</Link>}>
              <p className="font-mono text-lg">{planByCode(org?.plan).name.toUpperCase()}</p>
              <p className="text-xs text-muted-foreground">Billing mode {org?.billing_mode}</p>
            </Panel>
            <Panel title="API keys" action={<Link to="/app/developer" className="font-mono text-[11px] uppercase text-runtime">Open →</Link>}>
              <p className="font-mono text-lg">{s?.keys ?? "—"}</p>
              <p className="text-xs text-muted-foreground">{s?.keys == null ? "Developers and above can see keys." : "active keys"}</p>
            </Panel>
            <Panel title="Audit" action={<Link to="/app/audit" className="font-mono text-[11px] uppercase text-runtime">Open →</Link>}>
              {!s?.audit.length ? <p className="text-sm text-muted-foreground">No events yet.</p> : (
                <ul className="space-y-1">{s.audit.map((a) => (
                  <li key={a.id} className="flex justify-between font-mono text-[11px]"><span>{a.action}</span><span className="text-muted-foreground">{new Date(a.created_at).toLocaleString()}</span></li>
                ))}</ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </AppShell>
  );
}
