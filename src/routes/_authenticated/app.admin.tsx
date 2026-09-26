import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/app/admin")({
  head: () => ({
    meta: [
      { title: "Admin — FORTUNE//GATEWAY" },
      { name: "description", content: "Admin view of sign-ups, active sessions and AI troubleshooting activity." },
      { property: "og:title", content: "Admin — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Sign-ups, sessions and AI chat diagnostics." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString() : "—");

function useAdminStatus() {
  return useQuery({
    queryKey: ["admin-status"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      const [{ data: isAdmin }, { data: exists }] = await Promise.all([
        supabase.rpc("has_role", { _user_id: uid!, _role: "admin" }),
        supabase.rpc("admin_exists"),
      ]);
      return { isAdmin: !!isAdmin, adminExists: !!exists };
    },
  });
}

function AdminPage() {
  const qc = useQueryClient();
  const status = useAdminStatus();
  const [claimError, setClaimError] = useState<string | null>(null);

  if (status.isLoading) return <AppShell title="Admin"><p className="mono-label">checking access…</p></AppShell>;

  if (!status.data?.isAdmin) {
    return (
      <AppShell title="Admin" subtitle="Restricted to platform administrators.">
        <Panel>
          {status.data?.adminExists ? (
            <p className="text-sm text-muted-foreground">You don't have admin access. Ask an existing admin to grant it.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">No administrator has been set up yet. Claim admin to become the first one.</p>
              <button
                onClick={async () => {
                  const { data, error } = await supabase.rpc("claim_first_admin");
                  if (error || !data) setClaimError(error?.message ?? "An admin already exists.");
                  qc.invalidateQueries({ queryKey: ["admin-status"] });
                }}
                className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
              >
                Claim admin
              </button>
              {claimError && <p className="text-sm text-blocked">{claimError}</p>}
            </div>
          )}
        </Panel>
      </AppShell>
    );
  }
  return <AdminDashboard />;
}

function AdminDashboard() {
  const signups = useQuery({
    queryKey: ["admin-signups"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_signups");
      if (error) throw error;
      return data ?? [];
    },
  });
  const sessions = useQuery({
    queryKey: ["admin-sessions"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_sessions");
      if (error) throw error;
      return data ?? [];
    },
  });
  const logs = useQuery({
    queryKey: ["admin-troubleshoot-logs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("troubleshoot_logs")
        .select("id, user_id, prompt, response_excerpt, status, error, duration_ms, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });
  const [open, setOpen] = useState<string | null>(null);

  const s = signups.data ?? [];
  const l = logs.data ?? [];
  const weekAgo = Date.now() - 7 * 864e5;
  const errors = l.filter((x) => x.status === "error").length;
  const avg = l.length ? Math.round(l.reduce((a, x) => a + (x.duration_ms ?? 0), 0) / l.length) : 0;
  const emailById = new Map(s.map((u) => [u.id, u.email]));
  const selected = l.find((x) => x.id === open);

  return (
    <AppShell title="Admin" subtitle="Live sign-ups, sessions and AI troubleshooting activity.">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Metric label="total users" value={String(s.length)} note={`${s.filter((u) => new Date(u.created_at).getTime() > weekAgo).length} in last 7d`} />
          <Metric label="active sessions" value={String(sessions.data?.length ?? 0)} tone="verified" />
          <Metric label="ai chats" value={String(l.length)} note={`avg ${(avg / 1000).toFixed(1)}s`} tone="inference" />
          <Metric label="ai errors" value={String(errors)} tone={errors ? "blocked" : "verified"} />
        </div>

        <Panel title="Sign-ups">
          {signups.error ? <p className="text-sm text-blocked">{(signups.error as Error).message}</p> : (
            <DataTable
              columns={["email", "method", "confirmed", "signed up", "last sign-in"]}
              rows={s.map((u) => [
                u.email,
                u.provider,
                <StatusCapsule key="c" tone={u.confirmed ? "verified" : "attention"}>{u.confirmed ? "yes" : "pending"}</StatusCapsule>,
                fmt(u.created_at),
                fmt(u.last_sign_in_at),
              ])}
            />
          )}
        </Panel>

        <Panel title="Active sessions">
          {sessions.error ? <p className="text-sm text-blocked">{(sessions.error as Error).message}</p> : (
            <DataTable
              columns={["user", "started", "last active", "ip", "device"]}
              rows={(sessions.data ?? []).map((x) => [
                x.email,
                fmt(x.created_at),
                fmt(x.updated_at),
                x.ip ?? "—",
                <span key="ua" className="line-clamp-1 max-w-xs text-xs text-muted-foreground">{x.user_agent ?? "—"}</span>,
              ])}
            />
          )}
        </Panel>

        <Panel title="AI troubleshooting chats">
          {logs.error ? <p className="text-sm text-blocked">{(logs.error as Error).message}</p> : l.length === 0 ? (
            <p className="text-sm text-muted-foreground">No troubleshooting chats yet.</p>
          ) : (
            <DataTable
              columns={["when", "user", "status", "duration", "issue"]}
              rows={l.map((x) => [
                fmt(x.created_at),
                emailById.get(x.user_id) ?? x.user_id.slice(0, 8),
                <StatusCapsule key="s" tone={x.status === "ok" ? "verified" : x.status === "error" ? "blocked" : "attention"}>{x.status}</StatusCapsule>,
                x.duration_ms != null ? `${(x.duration_ms / 1000).toFixed(1)}s` : "—",
                <button key="p" onClick={() => setOpen(open === x.id ? null : x.id)} className="line-clamp-1 max-w-sm text-left text-sm text-foreground hover:text-primary">
                  {x.prompt}
                </button>,
              ])}
            />
          )}
          {selected && (
            <div className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
              <p className="mono-label">issue</p>
              <p className="whitespace-pre-wrap text-foreground">{selected.prompt}</p>
              {selected.error && (<><p className="mono-label">error</p><p className="text-blocked">{selected.error}</p></>)}
              {selected.response_excerpt && (<><p className="mono-label">response (excerpt)</p><p className="whitespace-pre-wrap text-muted-foreground">{selected.response_excerpt}</p></>)}
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
