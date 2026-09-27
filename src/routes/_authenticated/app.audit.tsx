import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { auditQuery, myOrgsQuery } from "@/lib/org-queries";

export const Route = createFileRoute("/_authenticated/app/audit")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Audit log — FORTUNE//GATEWAY" },
      { name: "description", content: "Tamper-resistant record of organisation, membership and role changes." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuditPage,
});

function AuditPage() {
  const orgs = useQuery(myOrgsQuery);
  const [orgId, setOrgId] = useState<string>("all");
  const events = useQuery(auditQuery(orgId));
  const [open, setOpen] = useState<string | null>(null);
  const names = new Map((orgs.data ?? []).map((o) => [o.id, o.name]));

  return (
    <AppShell live title="Audit log" subtitle="Every organisation, membership and role change. Records can't be edited or deleted.">
      <Panel
        title="Events"
        action={
          <select
            className="rounded-sm border border-border bg-void px-2 py-1 font-mono text-xs text-foreground"
            value={orgId}
            onChange={(e) => setOrgId(e.target.value)}
            aria-label="Organisation filter"
          >
            <option value="all">All organisations</option>
            {(orgs.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        }
      >
        <p className="mb-3 font-mono text-[11px] text-muted-foreground">Visible to admins and owners of each organisation.</p>
        {events.isLoading ? <p className="mono-label">loading…</p> : events.error ? (
          <p className="text-sm text-blocked">{events.error.message}</p>
        ) : !events.data?.length ? (
          <p className="text-sm text-muted-foreground">No events you can see yet.</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr>{["when", "action", "organisation", "actor"].map((c) => <th key={c} className="mono-label border-b border-border px-3 py-2 font-normal">{c}</th>)}</tr>
            </thead>
            <tbody>
              {events.data.map((e) => (
                <Fragment key={e.id}>
                  <tr className="cursor-pointer hover:bg-graphite/60" onClick={() => setOpen(open === e.id ? null : e.id)}>
                    <td className="border-b border-border/60 px-3 py-2 font-mono text-xs">{new Date(e.created_at).toLocaleString()}</td>
                    <td className="border-b border-border/60 px-3 py-2"><StatusCapsule tone={e.action.includes("removed") ? "blocked" : e.action.includes("changed") ? "attention" : "runtime"}>{e.action}</StatusCapsule></td>
                    <td className="border-b border-border/60 px-3 py-2 font-mono text-xs">{e.organization_id ? names.get(e.organization_id) ?? e.organization_id.slice(0, 8) : "—"}</td>
                    <td className="border-b border-border/60 px-3 py-2 font-mono text-xs">{e.actor_type}{e.actor_user_id ? ` · ${e.actor_user_id.slice(0, 8)}` : ""}</td>
                  </tr>
                  {open === e.id && (
                    <tr>
                      <td colSpan={4} className="bg-void px-3 py-3">
                        <div className="grid gap-3 md:grid-cols-2">
                          <pre className="overflow-auto font-mono text-[11px] text-muted-foreground">before: {JSON.stringify(e.previous_state, null, 2)}</pre>
                          <pre className="overflow-auto font-mono text-[11px] text-foreground">after: {JSON.stringify(e.new_state, null, 2)}</pre>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </AppShell>
  );
}
